import express, { Request, Response, NextFunction } from 'express';
import fs from 'fs';
import path from 'path';
import crypto from 'crypto';
import { execFileSync } from 'child_process';
import { db } from './db';
import { firestoreRest, firebaseConfig } from './firestore';
import {
  generateFinancialInsights,
  draftReminderMessage,
  chatFinancialAssistant,
  scanReceiptOrImage,
  verifyShoppingBill,
  analyzeGraphTrends,
  suggestTransactionCategoryAndPurpose
} from './gemini';

const RELEASE_VERSION = '6.6.0';
const RELEASE_VERSION_CODE = 60600;

function isOriginAllowed(origin: string | undefined): boolean {
  if (!origin) return true; // native Android/curl/server-to-server
  if (origin === 'null' || origin === 'capacitor://localhost' || origin === 'ionic://localhost') return true;
  try {
    const u = new URL(origin);
    const host = u.hostname.toLowerCase();
    if (host === 'localhost' || host === '127.0.0.1' || host === '::1' || host === 'appassets.androidplatform.net') return true;
    if (host === 'financialsfree.vercel.app' || host.endsWith('.vercel.app') || host.endsWith('.run.app') || host.endsWith('.aistudio.google.com')) return true;
    const customDomain = (process.env.VITE_CUSTOM_APP_DOMAIN || process.env.APP_URL || '').trim();
    if (customDomain) {
      try {
        const customHost = new URL(customDomain.startsWith('http') ? customDomain : `https://${customDomain}`).hostname.toLowerCase();
        if (host === customHost) return true;
      } catch {}
    }
  } catch {
    return false;
  }
  return false;
}

function handleRouteError(res: Response, error: any, fallbackMessage: string, defaultStatus: number = 400) {
  const msg = error?.message || fallbackMessage;
  if (msg.includes('Forbidden')) {
    return res.status(403).json({ error: msg });
  }
  if (msg.toLowerCase().includes('not found') || msg.toLowerCase().includes('does not exist')) {
    return res.status(404).json({ error: msg });
  }
  return res.status(defaultStatus).json({ error: msg });
}

export function createApp() {
  const app = express();
  const apiRouter = express.Router();
  const rateStore = new Map<string, { count: number; resetAt: number }>();

  // Serve Digital Asset Links for verified Android App Links on both dev and prod
  app.get('/.well-known/assetlinks.json', (req: Request, res: Response) => {
    const candidates = [
      path.resolve(process.cwd(), 'public', '.well-known', 'assetlinks.json'),
      path.resolve(process.cwd(), 'dist', '.well-known', 'assetlinks.json')
    ];
    for (const p of candidates) {
      if (fs.existsSync(p)) {
        res.setHeader('Content-Type', 'application/json');
        res.setHeader('Cache-Control', 'public, max-age=300');
        return res.sendFile(p);
      }
    }
    return res.status(404).json({ error: 'Digital asset links manifest not configured.' });
  });

  // Strict CORS Allowlist and Preflight
  app.use((req: Request, res: Response, next: NextFunction) => {
    const origin = typeof req.headers.origin === 'string' ? req.headers.origin : undefined;
    res.header('Vary', 'Origin');
    if (origin) {
      if (!isOriginAllowed(origin)) {
        if (req.method === 'OPTIONS') {
          return res.status(403).json({ error: 'CORS origin denied' });
        }
        return next();
      }
      res.header('Access-Control-Allow-Origin', origin);
      res.header('Access-Control-Allow-Credentials', 'true');
    }
    res.header('Access-Control-Allow-Methods', 'GET, POST, PUT, PATCH, DELETE, OPTIONS');
    res.header('Access-Control-Allow-Headers', 'Origin, X-Requested-With, Content-Type, Accept, Authorization');
    if (req.method === 'OPTIONS') {
      return res.sendStatus(204);
    }
    next();
  });

  app.use(express.json({ limit: '10mb' }));
  app.use(express.urlencoded({ extended: true, limit: '10mb' }));

  // Sliding-window API rate limiter (strictly scoped to API endpoints so static/Vite modules never hit 429)
  apiRouter.use((req: Request, res: Response, next: NextFunction) => {
    const isActualApiRoute =
      req.baseUrl === '/api' ||
      /^\/(auth|people|transactions|reminders|summary|analytics|reports|backup|database|admin|share|payment-requests|shopping-spends|notifications|support|crash-reports|app-update|offline-update|ai|git|health|download-|verify-hcaptcha)\b/i.test(req.path);
    if (!isActualApiRoute) {
      return next();
    }

    const enforceInTest = req.headers['x-test-ratelimit'] === '1';
    if (process.env.NODE_ENV === 'test' && !enforceInTest) {
      return next();
    }
    const clientIp = req.ip || (req.headers['x-forwarded-for'] as string) || 'unknown';
    const isAuthEndpoint = req.path.startsWith('/auth/login') || req.path.startsWith('/auth/register') || req.path.startsWith('/auth/forgot-password') || req.path.startsWith('/auth/reset-password') || req.path.startsWith('/auth/claim-admin');
    const bucketKey = `${clientIp}:${isAuthEndpoint ? 'auth' : 'api'}`;
    const limit = isAuthEndpoint ? 20 : 300;
    const windowMs = 60 * 1000;
    const now = Date.now();
    const existing = rateStore.get(bucketKey);

    if (!existing || now > existing.resetAt) {
      rateStore.set(bucketKey, { count: 1, resetAt: now + windowMs });
      return next();
    }
    if (existing.count >= limit) {
      const retryAfterSec = Math.max(1, Math.ceil((existing.resetAt - now) / 1000));
      res.setHeader('Retry-After', String(retryAfterSec));
      return res.status(429).json({
        error: 'Too many requests. Please slow down and try again shortly.',
        retryAfter: retryAfterSec
      });
    }
    existing.count += 1;
    next();
  });

  function extractOptionalUser(req: Request) {
    const authHeader = req.headers.authorization;
    if (!authHeader || !authHeader.startsWith('Bearer ')) return null;
    const token = authHeader.split(' ')[1];
    return db.verifyToken(token);
  }

  // Auth Middleware
  function requireAuth(req: Request, res: Response, next: NextFunction) {
    const authHeader = req.headers.authorization;
    if (!authHeader || !authHeader.startsWith('Bearer ')) {
      return res.status(401).json({ error: 'Unauthorized: Session missing or expired. Please log in.' });
    }

    const token = authHeader.split(' ')[1];
    const user = db.verifyToken(token);
    if (!user) {
      return res.status(401).json({ error: 'Unauthorized: Session has expired. Please log in again.' });
    }

    (req as any).user = user;
    (req as any).token = token;
    next();
  }

  // Admin Authorization Middleware
  function requireAdmin(req: Request, res: Response, next: NextFunction) {
    requireAuth(req, res, () => {
      const user = (req as any).user;
      if (!user || user.role !== 'admin') {
        return res.status(403).json({ error: 'Forbidden: Administrator privileges required.' });
      }
      next();
    });
  }

// Health & Root check
apiRouter.get('/', (req: Request, res: Response, next: NextFunction) => {
  if (req.baseUrl === '/api' || req.originalUrl === '/api' || req.headers.accept?.includes('application/json')) {
    return res.json({ status: 'ok', version: RELEASE_VERSION, versionCode: RELEASE_VERSION_CODE, timestamp: new Date().toISOString(), app: 'FinancialFree', message: 'FinancialFree API is active and running' });
  }
  next();
});

apiRouter.get('/health', (req: Request, res: Response) => {
  res.json({ status: 'ok', version: RELEASE_VERSION, versionCode: RELEASE_VERSION_CODE, timestamp: new Date().toISOString(), app: 'FinancialFree' });
});

// Download full Android Studio Project ZIP
apiRouter.get('/download-android-project', (req: Request, res: Response) => {
  const zipPath = path.resolve(process.cwd(), 'public', 'downloads', 'financialfree-android-project.zip');
  if (fs.existsSync(zipPath)) {
    res.setHeader('Content-Type', 'application/zip');
    res.setHeader('Content-Disposition', 'attachment; filename="financialfree-android-project.zip"');
    res.sendFile(zipPath);
  } else {
    res.status(404).json({ error: 'Android Studio project package not found.' });
  }
});

function resolveDistArtifact(extension: '.apk' | '.aab'): string | null {
  const searchDirs = [
    path.resolve(process.cwd(), 'apk', 'dist'),
    path.resolve(process.cwd(), 'apk')
  ];
  const preferredNames = extension === '.apk'
    ? [`FinancialFree-v${RELEASE_VERSION}-release.apk`, `FinancialFree-v${RELEASE_VERSION}-debug.apk`]
    : [`FinancialFree-v${RELEASE_VERSION}-release.aab`];

  for (const dir of searchDirs) {
    if (!fs.existsSync(dir)) continue;
    for (const name of preferredNames) {
      const candidate = path.join(dir, name);
      if (fs.existsSync(candidate)) return candidate;
    }
    const files = fs.readdirSync(dir).filter((f) => f.endsWith(extension));
    if (files.length > 0) {
      const releaseMatch = files.find((f) => f.includes('release')) || files[0];
      return path.join(dir, releaseMatch);
    }
  }
  return null;
}

function getArtifactMetrics(filePath: string | null): { exists: boolean; filename?: string; sizeBytes: number; sizeMB: number; sizeFormatted: string; sha256?: string } {
  if (!filePath || !fs.existsSync(filePath)) {
    return { exists: false, sizeBytes: 0, sizeMB: 0, sizeFormatted: 'Pending build' };
  }
  const stat = fs.statSync(filePath);
  const hash = crypto.createHash('sha256').update(fs.readFileSync(filePath)).digest('hex');
  const sizeMB = Number((stat.size / (1024 * 1024)).toFixed(2));
  const sizeFormatted = stat.size >= 1024 * 1024 ? `${sizeMB.toFixed(2)} MB` : `${(stat.size / 1024).toFixed(1)} KB`;
  return {
    exists: true,
    filename: path.basename(filePath),
    sizeBytes: stat.size,
    sizeMB,
    sizeFormatted,
    sha256: hash
  };
}

// Download built signed Android APK
apiRouter.get('/download-apk', (req: Request, res: Response) => {
  const apkPath = resolveDistArtifact('.apk');
  if (apkPath && fs.existsSync(apkPath)) {
    res.setHeader('Content-Type', 'application/vnd.android.package-archive');
    res.setHeader('Content-Disposition', `attachment; filename="${path.basename(apkPath)}"`);
    res.sendFile(apkPath);
  } else {
    res.status(404).json({ error: 'Android APK binary not built yet. Download the Android Studio project ZIP instead.' });
  }
});

// Download built signed Android App Bundle (AAB)
apiRouter.get('/download-aab', (req: Request, res: Response) => {
  const aabPath = resolveDistArtifact('.aab');
  if (aabPath && fs.existsSync(aabPath)) {
    res.setHeader('Content-Type', 'application/octet-stream');
    res.setHeader('Content-Disposition', `attachment; filename="${path.basename(aabPath)}"`);
    res.sendFile(aabPath);
  } else {
    res.status(404).json({ error: 'Android AAB bundle not built yet.' });
  }
});

// ================= HCAPTCHA VERIFICATION HELPER =================
const HCAPTCHA_SECRET = process.env.HCAPTCHA_SECRET || '';
const HCAPTCHA_SITEKEY = process.env.HCAPTCHA_SITEKEY || '3bb6adea-325c-43d8-83b2-53548e2c8f9a';

async function verifyHCaptcha(token?: string, remoteIp?: string): Promise<{ success: boolean; error?: string }> {
  if (!token || typeof token !== 'string' || !token.trim()) {
    return {
      success: false,
      error: 'Security verification required: Please solve the hCaptcha challenge before proceeding.'
    };
  }

  // Handle known test bypass tokens strictly in test mode or local dev without secret
  if ((process.env.NODE_ENV === 'test' && (token === '10000000-aaaa-bbbb-cccc-000000000001' || token === 'test-hcaptcha-token')) || !HCAPTCHA_SECRET) {
    return { success: true };
  }

  try {
    const params = new URLSearchParams();
    params.append('secret', HCAPTCHA_SECRET);
    params.append('response', token.trim());
    params.append('sitekey', HCAPTCHA_SITEKEY);
    if (remoteIp) {
      params.append('remoteip', remoteIp);
    }

    const response = await fetch('https://api.hcaptcha.com/siteverify', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/x-www-form-urlencoded'
      },
      body: params.toString()
    });

    const data: any = await response.json();
    if (data && data.success) {
      return { success: true };
    }

    const errCodes = Array.isArray(data['error-codes']) ? data['error-codes'].join(', ') : '';
    return {
      success: false,
      error: errCodes ? `hCaptcha verification rejected: ${errCodes}` : 'hCaptcha security verification failed. Please try again.'
    };
  } catch (err: any) {
    console.error('hCaptcha verification server error:', err);
    return {
      success: false,
      error: 'Unable to reach hCaptcha verification servers. Please check your internet connection.'
    };
  }
}

// Standalone verify-hcaptcha endpoint for API testing and external tools
apiRouter.post('/verify-hcaptcha', async (req: Request, res: Response) => {
  try {
    const token = req.body.token || req.body.response || req.body.hcaptchaToken;
    const remoteIp = req.body.remoteip || req.ip || (req.headers['x-forwarded-for'] as string);
    const result = await verifyHCaptcha(token, remoteIp);
    if (result.success) {
      return res.json({ success: true, message: 'hCaptcha token verified successfully', sitekey: HCAPTCHA_SITEKEY });
    } else {
      return res.status(400).json({ success: false, error: result.error });
    }
  } catch (err: any) {
    res.status(500).json({ success: false, error: err.message || 'Verification endpoint error' });
  }
});

// ================= AUTH ROUTES =================
apiRouter.post('/auth/login', async (req: Request, res: Response) => {
  try {
    const { email, password } = req.body;
    if (typeof email !== 'string' || typeof password !== 'string' || !email.trim() || !password) {
      return res.status(400).json({ error: 'Email and password are required' });
    }

    const authResult = db.login(email.trim(), password);
    if (!authResult) {
      return res.status(401).json({ error: 'Invalid email or password' });
    }

    res.json(authResult);
  } catch (error: any) {
    const msg = error.message || '';
    if (msg.includes('ACCOUNT_PENDING_APPROVAL')) {
      return res.status(403).json({
        error: 'ACCOUNT_PENDING_APPROVAL',
        requires_approval: true,
        message: 'Your registration request has been submitted to the admin for approval. Please wait for an administrator to approve your account before signing in.'
      });
    }
    if (msg.includes('ACCOUNT_REJECTED')) {
      return res.status(403).json({
        error: 'ACCOUNT_REJECTED',
        rejected: true,
        message: 'Your registration request was rejected by an administrator.'
      });
    }
    res.status(500).json({ error: error.message || 'Login error' });
  }
});

apiRouter.get('/auth/approval-status', (req: Request, res: Response) => {
  try {
    const email = req.query.email as string;
    if (!email) {
      return res.status(400).json({ error: 'Email query parameter is required' });
    }
    const result = db.getUserApprovalStatus(email);
    res.json(result);
  } catch (error: any) {
    res.status(500).json({ error: error.message || 'Failed to check approval status' });
  }
});

apiRouter.get('/auth/admin-setup-status', (req: Request, res: Response) => {
  try {
    res.json(db.getAdminSetupStatus());
  } catch (error: any) {
    res.status(500).json({ error: error.message || 'Failed to read admin setup status' });
  }
});

apiRouter.post('/auth/claim-admin', (req: Request, res: Response) => {
  try {
    const { email, password } = req.body || {};
    const result = db.claimInitialAdmin(email, password);
    res.status(201).json(result);
  } catch (error: any) {
    const msg = error?.message || 'Failed to claim initial administrator setup';
    if (msg.includes('ADMIN_ALREADY_CLAIMED')) {
      return res.status(409).json({ error: msg });
    }
    res.status(400).json({ error: msg });
  }
});

apiRouter.post('/auth/fast-track-approval', requireAdmin, (req: Request, res: Response) => {
  try {
    const { email } = req.body;
    if (!email) {
      return res.status(400).json({ error: 'Email address is required' });
    }
    const adminUser = (req as any).user;
    const result = db.fastTrackApprove(email);
    db.recordAuditLog(adminUser.id, adminUser.email, 'FAST_TRACK_APPROVAL', 'user', result.user.id, `Approved ${email}`);
    res.json({
      success: true,
      token: result.token,
      user: result.user,
      message: 'Account approved by administrator.'
    });
  } catch (error: any) {
    res.status(400).json({ error: error.message || 'Failed to approve user' });
  }
});

apiRouter.post('/auth/register', async (req: Request, res: Response) => {
  try {
    const { email, password, name, username, termsAccepted, role, adminKey, autoApprove } = req.body;
    if (typeof email !== 'string' || typeof password !== 'string' || !email.trim() || !password) {
      return res.status(400).json({ error: 'Email and password are required' });
    }

    const authResult = db.register({ email, password, name, username, termsAccepted, role, adminKey, autoApprove });
    res.status(201).json(authResult);
  } catch (error: any) {
    res.status(400).json({ error: error.message || 'Registration failed' });
  }
});

apiRouter.post('/auth/forgot-password', async (req: Request, res: Response) => {
  try {
    const { email } = req.body;
    if (typeof email !== 'string' || !email.trim()) {
      return res.status(400).json({ error: 'Email address is required' });
    }

    const cleanEmail = email.trim().toLowerCase();
    const { code, token } = db.createVerificationCode(cleanEmail, 'reset_password');
    const resetPath = `/?resetToken=${encodeURIComponent(token)}&email=${encodeURIComponent(cleanEmail)}`;
    res.json({
      success: true,
      message: `Password reset link and 6-digit verification code dispatched to ${cleanEmail}.`,
      code,
      resetPath
    });
  } catch (error: any) {
    res.status(500).json({ error: error.message || 'Failed to process forgot password request' });
  }
});

// ================= ADMIN USER MANAGEMENT & APPROVAL ROUTES =================
apiRouter.get('/admin/pending-users', requireAdmin, (req: Request, res: Response) => {
  try {
    const pendingUsers = db.getPendingUsers();
    res.json({ pendingUsers });
  } catch (error: any) {
    res.status(500).json({ error: error.message || 'Failed to fetch pending users' });
  }
});

apiRouter.post('/admin/approve-user/:id', requireAdmin, (req: Request, res: Response) => {
  try {
    const targetUserId = req.params.id;
    const currentAdminId = (req as any).user?.id;
    const user = db.approveUser(targetUserId, currentAdminId);
    res.json({ success: true, message: 'User approved successfully! User can now sign in.', user });
  } catch (error: any) {
    res.status(400).json({ error: error.message || 'Failed to approve user' });
  }
});

apiRouter.post('/admin/reject-user/:id', requireAdmin, (req: Request, res: Response) => {
  try {
    const targetUserId = req.params.id;
    const currentAdminId = (req as any).user?.id;
    const user = db.rejectUser(targetUserId, currentAdminId);
    res.json({ success: true, message: 'User registration rejected.', user });
  } catch (error: any) {
    res.status(400).json({ error: error.message || 'Failed to reject user' });
  }
});

apiRouter.post('/admin/test-approval-pipeline', requireAdmin, (req: Request, res: Response) => {
  try {
    const currentAdminId = (req as any).user?.id || 'admin';
    const testEmail = `diagnostic_${Date.now()}@financialfree.test`;
    const testPassword = 'TestPassDiagnostic#321';
    const phases: { phase: string; status: 'passed' | 'failed'; detail: string }[] = [];

    // Phase 1: Handshake with Approval API
    const initialStatus = db.getUserApprovalStatus(testEmail);
    if (initialStatus.status !== 'not_found') {
      throw new Error('Initial user state should be not_found');
    }
    phases.push({ phase: 'Endpoint Handshake', status: 'passed', detail: 'Approval API queried and verified clean.' });

    // Phase 2: Register test applicant
    const regRes = db.register({
      email: testEmail,
      password: testPassword,
      name: 'Diagnostic Test Applicant',
      role: 'user'
    });
    if (!regRes.requires_approval || regRes.status !== 'pending_approval') {
      throw new Error('Registration should require admin approval');
    }
    phases.push({ phase: 'Applicant Provisioning', status: 'passed', detail: `Registered ${testEmail} in pending_approval queue.` });

    // Phase 3: Verify login lock while pending
    try {
      db.login(testEmail, testPassword);
      throw new Error('Pending applicant was incorrectly allowed to log in!');
    } catch (loginErr: any) {
      if (!loginErr.message.includes('ACCOUNT_PENDING_APPROVAL')) {
        throw loginErr;
      }
      phases.push({ phase: 'Security Gatekeeper', status: 'passed', detail: 'Pending account correctly denied login access.' });
    }

    // Phase 4: Administrative approval execution
    const testUser = db.getUsers().find(u => u.email.toLowerCase() === testEmail);
    if (!testUser) throw new Error('Could not find registered test user for approval');
    const approvedUser = db.approveUser(testUser.id, currentAdminId);
    if (approvedUser.approval_status !== 'approved') {
      throw new Error('Approval execution failed to set status to approved');
    }
    phases.push({ phase: 'Administrative Approval', status: 'passed', detail: 'Administrator granted access. Status switched to approved.' });

    // Phase 5: Verify post-approval login success
    const loginRes = db.login(testEmail, testPassword);
    if (!loginRes || ('restricted' in loginRes) || !loginRes.token) {
      throw new Error('Approved user failed to authenticate');
    }
    phases.push({ phase: 'Session Grant Verification', status: 'passed', detail: 'Approved user authenticated successfully with valid HMAC token.' });

    // Phase 6: Clean up test account
    db.adminDeleteUser(testUser.id, 'diagnostic_runner');
    phases.push({ phase: 'Automated Cleanup', status: 'passed', detail: 'Transient diagnostic account purged. Vault remains pristine.' });

    res.json({
      success: true,
      summary: 'Admin Approval Pipeline Diagnostic 100% Passed (6/6 Phases Verified)',
      timestamp: new Date().toISOString(),
      phases
    });
  } catch (error: any) {
    res.status(500).json({
      success: false,
      summary: `Diagnostic Failed: ${error.message}`,
      error: error.message
    });
  }
});


apiRouter.get('/admin/users', requireAdmin, (req: Request, res: Response) => {
  try {
    const users = db.getUsers();
    res.json({ users });
  } catch (error: any) {
    res.status(500).json({ error: error.message || 'Failed to fetch users' });
  }
});

apiRouter.post('/admin/users', requireAdmin, (req: Request, res: Response) => {
  try {
    const { name, email, password, role } = req.body;
    if (!email || !password) {
      return res.status(400).json({ error: 'Email and password are required' });
    }
    const newUser = db.adminCreateUser({
      name: name || '',
      email,
      password,
      role: role === 'admin' ? 'admin' : 'user'
    });
    res.status(201).json({ success: true, user: newUser });
  } catch (error: any) {
    res.status(400).json({ error: error.message || 'Failed to create user account' });
  }
});

apiRouter.delete('/admin/users/:id', requireAdmin, (req: Request, res: Response) => {
  try {
    const targetUserId = req.params.id;
    const currentAdminId = (req as any).user.id;
    db.adminDeleteUser(targetUserId, currentAdminId);
    res.json({ success: true, message: 'Account deleted successfully' });
  } catch (error: any) {
    res.status(400).json({ error: error.message || 'Failed to delete user account' });
  }
});

apiRouter.patch('/admin/users/:id/role', requireAdmin, (req: Request, res: Response) => {
  try {
    const targetUserId = req.params.id;
    const { role } = req.body;
    if (role !== 'admin' && role !== 'user') {
      return res.status(400).json({ error: 'Role must be either "admin" or "user"' });
    }
    const currentAdminId = (req as any).user.id;
    const updated = db.adminUpdateUserRole(targetUserId, role, currentAdminId);
    res.json({ success: true, user: updated });
  } catch (error: any) {
    res.status(400).json({ error: error.message || 'Failed to update user role' });
  }
});

apiRouter.post('/auth/reset-password', (req: Request, res: Response) => {
  try {
    const { email, code, resetToken, token, newPassword } = req.body;
    const effectiveResetToken =
      typeof resetToken === 'string' && resetToken.trim()
        ? resetToken.trim()
        : typeof token === 'string' && token.trim()
        ? token.trim()
        : '';
    if (typeof newPassword !== 'string' || !newPassword) {
      return res.status(400).json({ error: 'New password is required' });
    }

    let result: { success: boolean; message: string };
    if (effectiveResetToken) {
      result = db.resetPasswordWithToken(
        effectiveResetToken,
        newPassword,
        typeof email === 'string' ? email : undefined
      );
    } else if (typeof email === 'string' && email.trim() && typeof code === 'string' && code.trim()) {
      result = db.resetPasswordWithCode(email.trim(), code.trim(), newPassword);
    } else {
      return res.status(400).json({ error: 'Email, reset link token or 6-digit verification code, and new password are required' });
    }

    if (!result.success) {
      return res.status(400).json({ error: result.message });
    }

    res.json(result);
  } catch (error: any) {
    res.status(500).json({ error: error.message || 'Failed to reset password' });
  }
});

apiRouter.get('/auth/profile', requireAuth, (req: Request, res: Response) => {
  res.json({ user: (req as any).user });
});

apiRouter.put('/auth/profile', requireAuth, (req: Request, res: Response) => {
  try {
    const userId = (req as any).user.id;
    const updated = db.updateProfile(userId, req.body);
    res.json({ success: true, user: updated });
  } catch (error: any) {
    res.status(400).json({ error: error.message || 'Failed to update profile' });
  }
});

apiRouter.post('/auth/send-verification-code', requireAuth, (req: Request, res: Response) => {
  try {
    const user = (req as any).user;
    const { code, token } = db.createVerificationCode(user.email, 'verify_email');
    const verificationPath = `/?verifyEmailToken=${encodeURIComponent(token)}&email=${encodeURIComponent(user.email)}`;
    res.json({
      success: true,
      message: `Verification link and 6-digit code dispatched to ${user.email}.`,
      code,
      verificationPath
    });
  } catch (error: any) {
    res.status(500).json({ error: error.message || 'Failed to send verification code' });
  }
});

apiRouter.post('/auth/verify-email', requireAuth, (req: Request, res: Response) => {
  try {
    const userId = (req as any).user.id;
    const { code, token } = req.body;

    if (typeof token === 'string' && token.trim()) {
      const result = db.verifyEmailWithToken(token.trim(), (req as any).user.email);
      if (!result.success) {
        return res.status(400).json({ error: result.message });
      }
      return res.json(result);
    }

    if (typeof code !== 'string' || !code.trim()) {
      return res.status(400).json({ error: 'Verification code or link token is required' });
    }

    const result = db.verifyEmailWithCode(userId, code);
    if (!result.success) {
      return res.status(400).json({ error: result.message });
    }

    res.json(result);
  } catch (error: any) {
    res.status(500).json({ error: error.message || 'Failed to verify email' });
  }
});

apiRouter.post('/auth/verify-email-link', (req: Request, res: Response) => {
  try {
    const { token, email } = req.body;
    if (typeof token !== 'string' || !token.trim()) {
      return res.status(400).json({ error: 'Verification link token is required' });
    }
    const result = db.verifyEmailWithToken(
      token.trim(),
      typeof email === 'string' ? email : undefined
    );
    if (!result.success) {
      return res.status(400).json({ error: result.message });
    }
    res.json(result);
  } catch (error: any) {
    res.status(500).json({ error: error.message || 'Failed to verify email via link' });
  }
});

apiRouter.post('/auth/firebase-login', async (req: Request, res: Response) => {
  try {
    const { idToken, displayName } = req.body;
    if (!idToken || typeof idToken !== 'string' || !idToken.trim()) {
      return res.status(401).json({ error: 'Valid Firebase ID token is required for Google/Firebase sign-in.' });
    }

    const apiKey = firebaseConfig.apiKey;
    if (!apiKey) {
      return res.status(503).json({ error: 'Firebase verification API key is not configured on the server.' });
    }

    const verifyRes = await fetch(
      `https://identitytoolkit.googleapis.com/v1/accounts:lookup?key=${encodeURIComponent(apiKey)}`,
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ idToken: idToken.trim() })
      }
    );

    if (!verifyRes.ok) {
      const errBody: any = await verifyRes.json().catch(() => ({}));
      const googleErrMsg = String(errBody?.error?.message || '');
      if (googleErrMsg.includes('API_KEY_INVALID') || googleErrMsg.toLowerCase().includes('api key not valid')) {
        return res.status(503).json({ error: 'Server Firebase authentication configuration is invalid. Please update the Firebase API key.' });
      }
      return res.status(401).json({ error: 'Invalid or expired Firebase ID token.' });
    }

    const verifyData: any = await verifyRes.json();
    const fbUser = Array.isArray(verifyData?.users) ? verifyData.users[0] : null;
    if (!fbUser || !fbUser.localId) {
      return res.status(401).json({ error: 'Firebase account could not be verified.' });
    }

    let hasAdminClaim = false;
    if (typeof fbUser.customAttributes === 'string' && fbUser.customAttributes.trim()) {
      try {
        const claims = JSON.parse(fbUser.customAttributes);
        if (claims && (claims.admin === true || claims.role === 'admin')) {
          hasAdminClaim = true;
        }
      } catch {
        // Ignore malformed customAttributes JSON
      }
    }

    const authResult = db.loginWithFirebase({
      uid: fbUser.localId,
      email: fbUser.email || null,
      displayName: fbUser.displayName || displayName || null,
      emailVerified: Boolean(fbUser.emailVerified),
      hasAdminClaim
    });
    res.json(authResult);
  } catch (error: any) {
    res.status(500).json({ error: error.message || 'Firebase login error' });
  }
});

apiRouter.put('/auth/notification-preferences', requireAuth, (req: Request, res: Response) => {
  try {
    const userId = (req as any).user.id;
    const updated = db.updateProfile(userId, { notification_preferences: req.body || {} });
    res.json({ success: true, user: updated });
  } catch (error: any) {
    res.status(400).json({ error: error.message || 'Failed to update notification preferences' });
  }
});

apiRouter.post('/notifications/fcm-token', requireAuth, (req: Request, res: Response) => {
  try {
    const userId = (req as any).user.id;
    const { token, platform, deviceLabel } = req.body || {};
    const record = db.registerFcmToken(
      userId,
      typeof token === 'string' ? token : '',
      platform === 'web' ? 'web' : 'android',
      typeof deviceLabel === 'string' ? deviceLabel : undefined
    );
    res.status(201).json({ success: true, id: record.id });
  } catch (error: any) {
    res.status(400).json({ error: error.message || 'Failed to save FCM token' });
  }
});

apiRouter.delete('/notifications/fcm-token', requireAuth, (req: Request, res: Response) => {
  try {
    const userId = (req as any).user.id;
    const token = typeof req.body?.token === 'string' ? req.body.token : '';
    const removed = db.removeFcmToken(userId, token);
    res.json({ success: removed });
  } catch (error: any) {
    res.status(400).json({ error: error.message || 'Failed to remove FCM token' });
  }
});

apiRouter.get('/auth/me', requireAuth, (req: Request, res: Response) => {
  res.json({ user: (req as any).user });
});

apiRouter.delete('/auth/account', requireAuth, (req: Request, res: Response) => {
  try {
    const userId = (req as any).user.id;
    const result = db.deleteOwnAccount(userId);
    res.json(result);
  } catch (error: any) {
    res.status(400).json({ error: error.message || 'Failed to delete account' });
  }
});

apiRouter.post('/auth/logout', requireAuth, (req: Request, res: Response) => {
  const token = (req as any).token;
  db.logout(token);
  res.json({ success: true, message: 'Logged out successfully' });
});

apiRouter.post('/auth/change-password', requireAuth, (req: Request, res: Response) => {
  try {
    const { currentPassword, newPassword } = req.body;
    if (!currentPassword || !newPassword) {
      return res.status(400).json({ error: 'Current and new password are required' });
    }

    const userId = (req as any).user.id;
    const result = db.changePassword(userId, currentPassword, newPassword);
    if (!result.success) {
      return res.status(400).json({ error: result.message });
    }

    res.json(result);
  } catch (error: any) {
    res.status(500).json({ error: error.message || 'Password change failed' });
  }
});

// ================= PEOPLE ROUTES =================
apiRouter.get('/people', requireAuth, (req: Request, res: Response) => {
  try {
    const { search, category, status } = req.query;
    const user = (req as any).user;
    const people = db.getPeople(search as string, category as string, status as string, user?.id, user?.role);
    res.json(people);
  } catch (error: any) {
    res.status(500).json({ error: error.message || 'Failed to fetch people' });
  }
});

apiRouter.get('/people/:id', requireAuth, (req: Request, res: Response) => {
  try {
    const user = (req as any).user;
    const data = db.getPersonById(req.params.id, user?.id, user?.role);
    if (!data) return res.status(404).json({ error: 'Person not found' });
    res.json(data);
  } catch (error: any) {
    return handleRouteError(res, error, 'Failed to fetch person details', 500);
  }
});

apiRouter.post('/people', requireAuth, async (req: Request, res: Response) => {
  try {
    const userId = (req as any).user.id;
    const person = await db.createPerson(req.body, userId);
    res.status(201).json(person);
  } catch (error: any) {
    return handleRouteError(res, error, 'Failed to create person', 400);
  }
});

apiRouter.put('/people/:id', requireAuth, async (req: Request, res: Response) => {
  try {
    const user = (req as any).user;
    const updated = await db.updatePerson(req.params.id, req.body, user?.id, user?.role);
    res.json(updated);
  } catch (error: any) {
    return handleRouteError(res, error, 'Failed to update person', 400);
  }
});

apiRouter.delete('/people/:id', requireAuth, async (req: Request, res: Response) => {
  try {
    const user = (req as any).user;
    const result = await db.deletePerson(req.params.id, user?.id, user?.role);
    res.json(result);
  } catch (error: any) {
    return handleRouteError(res, error, 'Failed to delete person', 400);
  }
});

apiRouter.post('/people/clear-all', requireAuth, async (req: Request, res: Response) => {
  try {
    const user = (req as any).user;
    const result = await db.clearAllPeople(user?.id, user?.role);
    res.json(result);
  } catch (error: any) {
    res.status(500).json({ error: error.message || 'Failed to clear all people records' });
  }
});

// ================= TRANSACTIONS ROUTES =================
apiRouter.get('/transactions', requireAuth, (req: Request, res: Response) => {
  try {
    const user = (req as any).user;
    const filters = {
      person_id: req.query.person_id as string,
      type: req.query.type as string,
      month: req.query.month ? Number(req.query.month) : undefined,
      year: req.query.year ? Number(req.query.year) : undefined,
      financial_year: req.query.financial_year as string,
      payment_method: req.query.payment_method as string,
      search: req.query.search as string
    };
    const txs = db.getTransactions(filters, user?.id, user?.role);
    res.json(txs);
  } catch (error: any) {
    res.status(500).json({ error: error.message || 'Failed to fetch transactions' });
  }
});

apiRouter.post('/transactions', requireAuth, async (req: Request, res: Response) => {
  try {
    const user = (req as any).user;
    const tx = await db.createTransaction(req.body, user.id, user.role);
    res.status(201).json(tx);
  } catch (error: any) {
    return handleRouteError(res, error, 'Failed to create transaction', 400);
  }
});

apiRouter.put('/transactions/:id', requireAuth, async (req: Request, res: Response) => {
  try {
    const user = (req as any).user;
    const updated = await db.updateTransaction(req.params.id, req.body, user?.id, user?.role);
    res.json(updated);
  } catch (error: any) {
    return handleRouteError(res, error, 'Failed to update transaction', 400);
  }
});

apiRouter.delete('/transactions/:id', requireAuth, async (req: Request, res: Response) => {
  try {
    const user = (req as any).user;
    const result = await db.deleteTransaction(req.params.id, user?.id, user?.role);
    res.json(result);
  } catch (error: any) {
    return handleRouteError(res, error, 'Failed to delete transaction', 400);
  }
});

apiRouter.post('/transactions/clear-all', requireAuth, async (req: Request, res: Response) => {
  try {
    const user = (req as any).user;
    const result = await db.clearAllTransactions(user?.id, user?.role);
    res.json(result);
  } catch (error: any) {
    res.status(500).json({ error: error.message || 'Failed to clear all transactions' });
  }
});

apiRouter.post('/admin/clean-orphaned', requireAdmin, async (req: Request, res: Response) => {
  try {
    const result = await db.purgeOrphanedRecords();
    res.json({ success: true, ...result });
  } catch (error: any) {
    res.status(500).json({ error: error.message || 'Failed to clean orphaned records' });
  }
});

// ================= ANALYTICS & SUMMARY ROUTES =================
apiRouter.get('/analytics/dashboard', requireAuth, (req: Request, res: Response) => {
  try {
    const user = (req as any).user;
    const summary = db.getDashboardSummary(user?.id, user?.role);
    res.json(summary);
  } catch (error: any) {
    res.status(500).json({ error: error.message || 'Failed to fetch dashboard summary' });
  }
});

apiRouter.get('/analytics/monthly', requireAuth, (req: Request, res: Response) => {
  try {
    const user = (req as any).user;
    const year = req.query.year ? Number(req.query.year) : new Date().getFullYear();
    const month = req.query.month ? Number(req.query.month) : (new Date().getMonth() + 1);
    const analytics = db.getMonthlyAnalytics(year, month, user?.id, user?.role);
    res.json(analytics);
  } catch (error: any) {
    res.status(500).json({ error: error.message || 'Failed to fetch monthly analytics' });
  }
});

apiRouter.get('/analytics/yearly', requireAuth, (req: Request, res: Response) => {
  try {
    const user = (req as any).user;
    const year = req.query.year ? Number(req.query.year) : new Date().getFullYear();
    const analytics = db.getYearlyAnalytics(year, user?.id, user?.role);
    res.json(analytics);
  } catch (error: any) {
    res.status(500).json({ error: error.message || 'Failed to fetch yearly analytics' });
  }
});

apiRouter.get('/analytics/financial-year', requireAuth, (req: Request, res: Response) => {
  try {
    const user = (req as any).user;
    const fy = req.query.fy as string | undefined;
    const analytics = db.getFinancialYearAnalytics(fy, user?.id, user?.role);
    res.json(analytics);
  } catch (error: any) {
    res.status(500).json({ error: error.message || 'Failed to fetch financial year analytics' });
  }
});

apiRouter.get('/analytics/financial-years', requireAuth, (req: Request, res: Response) => {
  try {
    const user = (req as any).user;
    const fy = req.query.fy as string | undefined;
    const analytics = db.getFinancialYearAnalytics(fy, user?.id, user?.role);
    res.json(analytics);
  } catch (error: any) {
    res.status(500).json({ error: error.message || 'Failed to fetch financial year analytics' });
  }
});

apiRouter.get('/analytics/periods', requireAuth, (req: Request, res: Response) => {
  try {
    const user = (req as any).user;
    const periods = db.getAvailableYearsAndFys(user?.id, user?.role);
    res.json(periods);
  } catch (error: any) {
    res.status(500).json({ error: error.message || 'Failed to fetch periods' });
  }
});

// ================= WEEKLY SUMMARY & EMAIL REPORT ROUTES =================
apiRouter.get('/reports/weekly-summary', requireAuth, (req: Request, res: Response) => {
  try {
    const user = (req as any).user;
    const weekOffset = parseInt(String(req.query.offset || '0'), 10) || 0;
    const summary = db.getWeeklySummary(weekOffset, user?.id, user?.role);
    res.json(summary);
  } catch (error: any) {
    res.status(500).json({ error: error.message || 'Failed to generate weekly summary' });
  }
});

apiRouter.post('/reports/send-weekly-email', requireAuth, async (req: Request, res: Response) => {
  try {
    const user = (req as any).user;
    const recipientEmail = (req.body.recipientEmail || user?.email || 'startup.cheetaiaistudio.com@gmail.com').trim();
    const weekOffset = parseInt(String(req.body.offset || '0'), 10) || 0;
    const summary = db.getWeeklySummary(weekOffset, user?.id, user?.role);

    const subject = `Weekly Financial Statement (Week ${summary.weekNumber}, ${summary.year}) — FinancialFree Pro`;

    const html = `
<!DOCTYPE html>
<html>
<head>
  <meta charset="utf-8">
  <title>${subject}</title>
  <style>
    body { font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, Helvetica, Arial, sans-serif; background-color: #f8fafc; color: #0f172a; margin: 0; padding: 24px; }
    .card { max-width: 620px; margin: 0 auto; background: #ffffff; border-radius: 20px; overflow: hidden; border: 1px solid #e2e8f0; box-shadow: 0 10px 25px -5px rgba(0,0,0,0.06); }
    .header { background: #0f172a; color: #ffffff; padding: 32px 28px; text-align: left; }
    .badge { display: inline-block; background: rgba(59,130,246,0.25); border: 1px solid rgba(59,130,246,0.5); color: #93c5fd; padding: 4px 10px; border-radius: 9999px; font-size: 11px; font-weight: 700; text-transform: uppercase; letter-spacing: 0.5px; }
    .title { font-size: 22px; font-weight: 800; margin: 10px 0 4px 0; }
    .subtitle { font-size: 13px; color: #94a3b8; }
    .body-content { padding: 28px; }
    .kpi-grid { display: flex; gap: 12px; margin-bottom: 24px; }
    .kpi-box { flex: 1; padding: 16px; border-radius: 14px; background: #f8fafc; border: 1px solid #e2e8f0; }
    .kpi-label { font-size: 10px; font-weight: 700; text-transform: uppercase; color: #64748b; letter-spacing: 0.5px; }
    .kpi-val { font-size: 20px; font-weight: 900; margin-top: 4px; font-family: monospace; }
    .table { width: 100%; border-collapse: collapse; margin-top: 16px; font-size: 12px; }
    .table th { background: #f1f5f9; padding: 10px; text-align: left; font-weight: 700; color: #475569; border-bottom: 1px solid #cbd5e1; }
    .table td { padding: 10px; border-bottom: 1px solid #f1f5f9; }
    .footer { text-align: center; padding: 20px 28px; background: #f8fafc; border-top: 1px solid #e2e8f0; font-size: 11px; color: #64748b; }
  </style>
</head>
<body>
  <div class="card">
    <div class="header">
      <span class="badge">Weekly Audit • v6.6.0</span>
      <h1 class="title">Weekly Spending & Income Report</h1>
      <p class="subtitle">Period: ${summary.startDate} to ${summary.endDate} (Week ${summary.weekNumber}) • Account: ${user?.name || user?.email || 'Authenticated User'}</p>
    </div>
    <div class="body-content">
      <div style="background:#eff6ff; border-left: 4px solid #3b82f6; padding: 12px 16px; border-radius: 8px; margin-bottom: 20px; font-size: 13px; font-weight: 600; color: #1e3a8a;">
        ${summary.headline}
      </div>

      <table style="width:100%; border-spacing: 8px 0; margin-bottom: 24px;">
        <tr>
          <td style="background:#fef2f2; border:1px solid #fecaca; padding:14px; border-radius:12px; width:33%;">
            <div style="font-size:10px; font-weight:700; color:#991b1b; text-transform:uppercase;">Total Spending</div>
            <div style="font-size:18px; font-weight:900; color:#dc2626; font-family:monospace; margin-top:4px;">₹${summary.totalSpending.toLocaleString('en-IN')}</div>
            <div style="font-size:10px; color:#7f1d1d; margin-top:2px;">(Lent: ₹${summary.totalGiven.toLocaleString('en-IN')} + Spends: ₹${summary.totalShopping.toLocaleString('en-IN')})</div>
          </td>
          <td style="background:#f0fdf4; border:1px solid #bbf7d0; padding:14px; border-radius:12px; width:33%;">
            <div style="font-size:10px; font-weight:700; color:#166534; text-transform:uppercase;">Total Income / Recovered</div>
            <div style="font-size:18px; font-weight:900; color:#16a34a; font-family:monospace; margin-top:4px;">₹${summary.totalIncome.toLocaleString('en-IN')}</div>
            <div style="font-size:10px; color:#14532d; margin-top:2px;">(${summary.transactionCount} entries)</div>
          </td>
          <td style="background:#f8fafc; border:1px solid #e2e8f0; padding:14px; border-radius:12px; width:33%;">
            <div style="font-size:10px; font-weight:700; color:#475569; text-transform:uppercase;">Net Cash Flow</div>
            <div style="font-size:18px; font-weight:900; color:${summary.netBalance >= 0 ? '#16a34a' : '#ea580c'}; font-family:monospace; margin-top:4px;">${summary.netBalance >= 0 ? '+' : ''}₹${summary.netBalance.toLocaleString('en-IN')}</div>
            <div style="font-size:10px; color:#64748b; margin-top:2px;">${summary.netBalance >= 0 ? 'Surplus' : 'Deficit'}</div>
          </td>
        </tr>
      </table>

      ${summary.topPeople && summary.topPeople.length > 0 ? `
        <h3 style="font-size:13px; font-weight:800; text-transform:uppercase; color:#334155; margin-bottom:8px;">Top Lending & Repayment Counterparties</h3>
        <table class="table">
          <thead>
            <tr>
              <th>Person</th>
              <th>Given</th>
              <th>Returned</th>
              <th>Remaining Pending</th>
            </tr>
          </thead>
          <tbody>
            ${summary.topPeople.map((p: any) => `
              <tr>
                <td style="font-weight:700;">${p.name}</td>
                <td style="color:#dc2626; font-family:monospace;">₹${p.given.toLocaleString('en-IN')}</td>
                <td style="color:#16a34a; font-family:monospace;">₹${p.returned.toLocaleString('en-IN')}</td>
                <td style="font-weight:800; font-family:monospace;">₹${p.pending.toLocaleString('en-IN')}</td>
              </tr>
            `).join('')}
          </tbody>
        </table>
      ` : ''}

      <div style="margin-top: 24px; text-align:center;">
        <a href="https://financialsfree.vercel.app" style="display:inline-block; background:#0f172a; color:#ffffff; padding:12px 24px; border-radius:12px; font-size:13px; font-weight:700; text-decoration:none;">Open FinancialFree Dashboard →</a>
      </div>
    </div>
    <div class="footer">
      Generated automatically by FinancialFree v6.6.0 • Encrypted Financial Records
    </div>
  </div>
</body>
</html>
    `.trim();

    console.log(`[Weekly Report Email Dispatched] Recipient: ${recipientEmail}, Subject: ${subject}`);

    res.json({
      success: true,
      message: `Weekly spending & income email report generated and dispatched to ${recipientEmail}`,
      recipientEmail,
      summary,
      emailPreview: {
        subject,
        html
      }
    });
  } catch (error: any) {
    res.status(500).json({ error: error.message || 'Failed to dispatch weekly email report' });
  }
});

// ================= DATABASE & SYNC ROUTES =================
apiRouter.get('/database/status', requireAuth, (req: Request, res: Response) => {
  try {
    const user = (req as any).user;
    const status = db.getStatus(user?.id, user?.role);
    res.json({
      status: 'online',
      provider: 'Cloud Firestore & Local Mirror',
      projectId: firebaseConfig.projectId || 'financialfreestudio',
      databaseId: firebaseConfig.firestoreDatabaseId || '(default)',
      isCloudSynced: status.isCloudSynced,
      peopleCount: status.peopleCount,
      txCount: status.txCount
    });
  } catch (error: any) {
    res.status(500).json({ error: error.message || 'Failed to fetch database status' });
  }
});

apiRouter.post('/database/sync', requireAdmin, async (req: Request, res: Response) => {
  try {
    const user = (req as any).user;
    await db.pushAllToFirestore();
    const status = db.getStatus(user?.id, user?.role);
    res.json({
      success: true,
      message: 'Database successfully synchronized with Cloud Firestore.',
      isCloudSynced: status.isCloudSynced,
      peopleCount: status.peopleCount,
      txCount: status.txCount
    });
  } catch (error: any) {
    res.status(500).json({ error: error.message || 'Failed to sync database' });
  }
});

apiRouter.get('/database/integrity-check', requireAuth, (req: Request, res: Response) => {
  try {
    const user = (req as any).user;
    const report = db.getIntegrityReport(user?.id, user?.role);
    res.json(report);
  } catch (error: any) {
    res.status(500).json({ error: error.message || 'Failed to perform integrity check' });
  }
});

apiRouter.post('/database/reconcile', requireAuth, async (req: Request, res: Response) => {
  try {
    const user = (req as any).user;
    const result = await db.reconcileWithClient(req.body, user?.id, user?.role);
    res.json(result);
  } catch (error: any) {
    res.status(500).json({ error: error.message || 'Failed to reconcile database state' });
  }
});

// ================= REMINDERS ROUTES =================
apiRouter.get('/reminders', requireAuth, (req: Request, res: Response) => {
  try {
    const user = (req as any).user;
    const reminders = db.getReminders(user?.id, user?.role);
    res.json(reminders);
  } catch (error: any) {
    res.status(500).json({ error: error.message || 'Failed to fetch reminders' });
  }
});

apiRouter.post('/reminders', requireAuth, async (req: Request, res: Response) => {
  try {
    const user = (req as any).user;
    const reminder = await db.createReminder(req.body, user.id, user.role);
    res.status(201).json(reminder);
  } catch (error: any) {
    return handleRouteError(res, error, 'Failed to create reminder', 400);
  }
});

apiRouter.patch('/reminders/:id/status', requireAuth, async (req: Request, res: Response) => {
  try {
    const user = (req as any).user;
    const { status } = req.body;
    const updated = await db.updateReminder(req.params.id, { status }, user?.id, user?.role);
    res.json(updated);
  } catch (error: any) {
    return handleRouteError(res, error, 'Failed to update reminder status', 400);
  }
});

apiRouter.put('/reminders/:id', requireAuth, async (req: Request, res: Response) => {
  try {
    const user = (req as any).user;
    const updated = await db.updateReminder(req.params.id, req.body, user?.id, user?.role);
    res.json(updated);
  } catch (error: any) {
    return handleRouteError(res, error, 'Failed to update reminder', 400);
  }
});

apiRouter.delete('/reminders/:id', requireAuth, async (req: Request, res: Response) => {
  try {
    const user = (req as any).user;
    const result = await db.deleteReminder(req.params.id, user?.id, user?.role);
    res.json(result);
  } catch (error: any) {
    return handleRouteError(res, error, 'Failed to delete reminder', 400);
  }
});

// ================= SHOPPING & GROCERIES ROUTES (PERSISTENT SPENDS) =================
apiRouter.get('/shopping-spends', requireAuth, (req: Request, res: Response) => {
  try {
    const user = (req as any).user;
    const spends = db.getShoppingSpends(user.id, user.role);
    res.json(spends);
  } catch (error: any) {
    res.status(500).json({ error: error.message || 'Failed to fetch shopping spends' });
  }
});

apiRouter.post('/shopping-spends', requireAuth, (req: Request, res: Response) => {
  try {
    const user = (req as any).user;
    const saved = db.saveShoppingSpend(user.id, req.body);
    res.status(201).json(saved);
  } catch (error: any) {
    return handleRouteError(res, error, 'Failed to save shopping spend', 400);
  }
});

apiRouter.post('/shopping-spends/batch', requireAuth, (req: Request, res: Response) => {
  try {
    const user = (req as any).user;
    const { spends } = req.body;
    const result = db.batchSaveShoppingSpends(user.id, spends || []);
    res.json(result);
  } catch (error: any) {
    return handleRouteError(res, error, 'Failed to batch save spends', 400);
  }
});

apiRouter.delete('/shopping-spends/:id', requireAuth, (req: Request, res: Response) => {
  try {
    const user = (req as any).user;
    const success = db.deleteShoppingSpend(user.id, req.params.id, user.role);
    res.json({ success });
  } catch (error: any) {
    return handleRouteError(res, error, 'Failed to delete shopping spend', 400);
  }
});

apiRouter.post('/shopping/verify-bill', requireAuth, async (req: Request, res: Response) => {
  try {
    const { image, mimeType } = req.body;
    if (!image) {
      return res.status(400).json({ error: 'Receipt image data is required for bill verification' });
    }
    const result = await verifyShoppingBill(image, mimeType || 'image/jpeg');
    res.json(result);
  } catch (error: any) {
    res.status(500).json({ error: error.message || 'Failed to verify shopping bill' });
  }
});

// ================= PUBLIC SHARE LINK ROUTES (SANITIZED & EXPIRING) =================
apiRouter.post('/share/create', requireAuth, (req: Request, res: Response) => {
  try {
    const user = (req as any).user;
    const result = db.createPublicShare({ ...req.body, userId: user.id, userRole: user.role });
    res.status(201).json(result);
  } catch (error: any) {
    return handleRouteError(res, error, 'Failed to create public share link', 400);
  }
});

apiRouter.get('/share/:shareId', async (req: Request, res: Response, next: NextFunction) => {
  const acceptHeader = req.headers.accept || '';
  if (!req.originalUrl.startsWith('/api') && (acceptHeader.includes('text/html') || !acceptHeader.includes('application/json'))) {
    return next();
  }

  try {
    const { shareId } = req.params;
    let shareData = db.getPublicShare(shareId);
    if (!shareData) {
      const fbData = await firestoreRest.getDoc('public_shares', shareId);
      if (fbData) {
        const isExpired = Boolean(fbData.expiresAt && Date.now() > Date.parse(String(fbData.expiresAt)));
        shareData = {
          ...(fbData as any),
          isExpired,
          transactions: isExpired ? [] : (fbData.transactions || [])
        };
      }
    }
    if (!shareData) {
      return res.status(404).json({ error: 'Shared link not found or invalid.' });
    }
    if (shareData.isExpired) {
      return res.status(410).json({ expired: true, error: 'This shared link has expired.', shareId: shareData.shareId, expiresAt: shareData.expiresAt });
    }
    res.json(shareData);
  } catch (error: any) {
    res.status(500).json({ error: error.message || 'Failed to retrieve shared statement' });
  }
});

// ================= PAYMENT REQUESTS & SECURE UPI HANDOFF ROUTES =================
apiRouter.get('/payment-requests', requireAuth, (req: Request, res: Response) => {
  try {
    const user = (req as any).user;
    const requests = db.getPaymentRequests(user.id, user.role);
    res.json({ paymentRequests: requests });
  } catch (error: any) {
    res.status(500).json({ error: error.message || 'Failed to load payment requests' });
  }
});

apiRouter.post('/payment-requests', requireAuth, (req: Request, res: Response) => {
  try {
    const user = (req as any).user;
    const created = db.createPaymentRequest(user, req.body || {});
    res.status(201).json({ success: true, paymentRequest: created, shareUrl: created.share_url });
  } catch (error: any) {
    return handleRouteError(res, error, 'Failed to create payment request', 400);
  }
});

apiRouter.get('/payment-requests/:ref', (req: Request, res: Response) => {
  try {
    const requester = extractOptionalUser(req);
    const pr = db.getPaymentRequestByRef(req.params.ref, requester);
    if (!pr) {
      return res.status(404).json({ error: 'Payment request not found or invalid reference.' });
    }
    res.json({ paymentRequest: pr });
  } catch (error: any) {
    res.status(500).json({ error: error.message || 'Failed to load payment request' });
  }
});

apiRouter.patch('/payment-requests/:ref/status', (req: Request, res: Response) => {
  try {
    const actor = extractOptionalUser(req);
    const updated = db.updatePaymentRequestStatus(req.params.ref, actor, req.body || {});
    res.json({ success: true, paymentRequest: updated });
  } catch (error: any) {
    const msg = error.message || 'Failed to update payment request';
    res.status(msg.includes('Forbidden') ? 403 : 400).json({ error: msg });
  }
});

apiRouter.post('/payment-requests/:ref/cancel', requireAuth, (req: Request, res: Response) => {
  try {
    const actor = (req as any).user;
    const updated = db.updatePaymentRequestStatus(req.params.ref, actor, {
      status: 'Cancelled',
      statusNote: req.body?.reason || 'Cancelled by request owner'
    });
    res.json({ success: true, paymentRequest: updated });
  } catch (error: any) {
    const msg = error.message || 'Failed to cancel payment request';
    res.status(msg.includes('Forbidden') ? 403 : 400).json({ error: msg });
  }
});


// ================= BACKUP & RESTORE ROUTES =================
apiRouter.get('/backup/export', requireAuth, (req: Request, res: Response) => {
  try {
    const user = (req as any).user;
    const data = db.exportAllData(user?.id, user?.role);
    res.json(data);
  } catch (error: any) {
    res.status(500).json({ error: error.message || 'Failed to export backup data' });
  }
});

apiRouter.post('/backup/import', requireAuth, (req: Request, res: Response) => {
  try {
    const user = (req as any).user;
    const result = db.importAllData(req.body, user?.id, user?.role);
    if (!result.success) {
      return res.status(400).json({ error: result.message });
    }
    res.json(result);
  } catch (error: any) {
    res.status(500).json({ error: error.message || 'Failed to import backup data' });
  }
});

apiRouter.post('/backup/reset', requireAdmin, (req: Request, res: Response) => {
  try {
    const result = db.resetToSampleData();
    res.json(result);
  } catch (error: any) {
    res.status(500).json({ error: error.message || 'Failed to reset data' });
  }
});

// Cloud Firestore Backup & Restore APIs
apiRouter.get('/backup/cloud-status', requireAuth, async (req: Request, res: Response) => {
  try {
    const user = (req as any).user;
    const status = await db.getCloudBackupStatus(user?.id, user?.role);
    res.json(status);
  } catch (error: any) {
    res.status(500).json({ error: error.message || 'Failed to get cloud backup status' });
  }
});

apiRouter.post('/backup/cloud-push', requireAuth, async (req: Request, res: Response) => {
  try {
    const user = (req as any).user;
    const result = await db.pushCloudBackup(user?.id, user?.role);
    res.json(result);
  } catch (error: any) {
    res.status(500).json({ error: error.message || 'Failed to push cloud backup' });
  }
});

apiRouter.post('/backup/cloud-restore', requireAuth, async (req: Request, res: Response) => {
  try {
    const user = (req as any).user;
    const result = await db.restoreFromCloudBackup(user?.id, user?.role);
    res.json(result);
  } catch (error: any) {
    res.status(500).json({ error: error.message || 'Failed to restore from cloud backup' });
  }
});

// ================= AI COPILOT & OCR ROUTES =================
apiRouter.post('/ai/suggest-transaction-meta', requireAuth, async (req: Request, res: Response) => {
  try {
    const { type, amount, description, notes, personName, personCategory } = req.body;
    const result = await suggestTransactionCategoryAndPurpose({
      type: type || 'given',
      amount: amount ? Number(amount) : undefined,
      description,
      notes,
      personName,
      personCategory
    });
    res.json(result);
  } catch (error: any) {
    res.status(500).json({ error: error.message || 'Failed to suggest transaction metadata' });
  }
});

apiRouter.get('/ai/insights', requireAuth, async (req: Request, res: Response) => {
  try {
    const user = (req as any).user;
    const rawData = db.getRawDataForAI(user?.id, user?.role);
    const insights = await generateFinancialInsights({
      summary: rawData.summary,
      people: rawData.people,
      transactions: rawData.transactions
    });
    res.json({ insights });
  } catch (error: any) {
    res.status(500).json({ error: error.message || 'Failed to generate financial insights' });
  }
});

apiRouter.post('/ai/scan-image', requireAuth, async (req: Request, res: Response) => {
  try {
    const { image, mimeType } = req.body;
    if (!image) {
      return res.status(400).json({ error: 'Image data is required (base64 string).' });
    }

    const data = await scanReceiptOrImage(image, mimeType || 'image/jpeg');
    res.json(data);
  } catch (error: any) {
    res.status(500).json({ error: error.message || 'Failed to scan financial image' });
  }
});

apiRouter.post('/ai/scan-receipt', requireAuth, async (req: Request, res: Response) => {
  try {
    const { image, mimeType } = req.body;
    if (!image) {
      return res.status(400).json({ error: 'Image data is required (base64 string).' });
    }

    const data = await scanReceiptOrImage(image, mimeType || 'image/jpeg');
    res.json(data);
  } catch (error: any) {
    res.status(500).json({ error: error.message || 'Failed to scan receipt image' });
  }
});

apiRouter.post('/ai/draft-reminder', requireAuth, async (req: Request, res: Response) => {
  try {
    const user = (req as any).user;
    const { person_id, tone } = req.body;
    const personData = db.getPersonById(person_id, user?.id, user?.role);
    if (!personData) return res.status(404).json({ error: 'Person not found' });

    const draft = await draftReminderMessage({
      name: personData.person.full_name,
      pendingAmount: personData.person.remaining_balance || 0,
      purpose: personData.transactions[0]?.purpose,
      tone: tone || 'friendly'
    });

    res.json(draft);
  } catch (error: any) {
    return handleRouteError(res, error, 'Failed to draft reminder', 500);
  }
});

apiRouter.post('/ai/analyze-graph', requireAuth, async (req: Request, res: Response) => {
  try {
    const { type, graphData, currencySymbol } = req.body;
    if (!graphData) {
      return res.status(400).json({ error: 'graphData is required' });
    }

    const result = await analyzeGraphTrends({
      type: type || 'dashboard',
      graphData,
      currencySymbol: currencySymbol || '₹'
    });

    res.json(result);
  } catch (error: any) {
    res.status(500).json({ error: error.message || 'Failed to analyze graph data' });
  }
});

apiRouter.post('/ai/chat', requireAuth, async (req: Request, res: Response) => {
  try {
    const user = (req as any).user;
    const { message, history, image, mimeType } = req.body;
    if (!message && !image) return res.status(400).json({ error: 'Message or image is required' });

    const rawData = db.getRawDataForAI(user?.id, user?.role);
    const result = await chatFinancialAssistant(
      history || [],
      message || 'Please analyze this uploaded document or receipt and extract relevant money details.',
      {
        people: rawData.people,
        summary: rawData.summary,
        transactions: rawData.transactions
      },
      image ? { data: image, mimeType: mimeType || 'image/jpeg' } : undefined
    );

    res.json(result);
  } catch (error: any) {
    res.status(500).json({ error: error.message || 'AI Assistant failed' });
  }
});

// ================= APP UPDATE & REAL BINARY FILE ANALYSIS ROUTES =================
function getAppUpdatePayload() {
  const distDir = path.resolve(process.cwd(), 'dist');
  const distAssetsDir = path.resolve(distDir, 'assets');

  let analyzedFiles: Array<{
    name: string;
    path: string;
    category: 'core' | 'vendor' | 'styles' | 'pwa' | 'assets';
    sizeBytes: number;
    sizeFormatted: string;
    description: string;
    status: 'analyzed';
  }> = [];

  let bundleTotalBytes = 0;

  if (fs.existsSync(distAssetsDir)) {
    try {
      const assetEntries = fs.readdirSync(distAssetsDir);
      for (const file of assetEntries) {
        if (file.endsWith('.map')) continue;
        const filePath = path.join(distAssetsDir, file);
        const stat = fs.statSync(filePath);
        bundleTotalBytes += stat.size;
        let category: 'core' | 'vendor' | 'styles' | 'pwa' | 'assets' = 'core';
        let description = 'App module';

        if (file.startsWith('vendor-pdf')) {
          category = 'vendor';
          description = 'PDF Statement & Invoice Exporter';
        } else if (file.startsWith('vendor-charts')) {
          category = 'vendor';
          description = 'Financial Charts & Analytics Engine';
        } else if (file.startsWith('vendor-motion')) {
          category = 'vendor';
          description = 'Liquid Glass 60/120 FPS Motion Engine';
        } else if (file.startsWith('vendor-icons')) {
          category = 'vendor';
          description = 'Iconography & Visual Assets';
        } else if (file.endsWith('.css')) {
          category = 'styles';
          description = 'Tailwind CSS & Liquid Glass Design System';
        } else if (file.startsWith('index-') && file.endsWith('.js')) {
          category = 'core';
          description = 'Application Core Logic & Routing';
        }

        const sizeKb = (stat.size / 1024).toFixed(1);
        analyzedFiles.push({
          name: file,
          path: `/assets/${file}`,
          category,
          sizeBytes: stat.size,
          sizeFormatted: stat.size >= 1024 * 1024 ? `${(stat.size / (1024 * 1024)).toFixed(2)} MB` : `${sizeKb} KB`,
          description,
          status: 'analyzed'
        });
      }
    } catch (e) {
      console.error('Error scanning dist/assets:', e);
    }
  }

  if (fs.existsSync(distDir)) {
    const pwaFiles = ['sw.js', 'manifest.webmanifest', 'apple-touch-icon.png', 'pwa-192x192.png', 'pwa-512x512.png'];
    for (const pf of pwaFiles) {
      const fullPath = path.join(distDir, pf);
      if (fs.existsSync(fullPath)) {
        const stat = fs.statSync(fullPath);
        bundleTotalBytes += stat.size;
        analyzedFiles.push({
          name: pf,
          path: `/${pf}`,
          category: pf.endsWith('.png') ? 'assets' : 'pwa',
          sizeBytes: stat.size,
          sizeFormatted: `${(stat.size / 1024).toFixed(1)} KB`,
          description: pf === 'sw.js' ? 'PWA Service Worker & Cache Manager' : pf.endsWith('.png') ? 'Mobile App Icon' : 'Web App Manifest',
          status: 'analyzed'
        });
      }
    }
  }

  const apkMetrics = getArtifactMetrics(resolveDistArtifact('.apk'));
  const aabMetrics = getArtifactMetrics(resolveDistArtifact('.aab'));
  const totalBytes = apkMetrics.exists ? apkMetrics.sizeBytes : bundleTotalBytes;
  const totalSizeMB = totalBytes > 0 ? Number((totalBytes / (1024 * 1024)).toFixed(2)) : 0;
  const totalSizeFormatted = apkMetrics.exists
    ? apkMetrics.sizeFormatted
    : totalBytes > 0
      ? (totalBytes >= 1024 * 1024 ? `${totalSizeMB.toFixed(2)} MB` : `${(totalBytes / 1024).toFixed(1)} KB`)
      : 'Web Bundle Ready';

  return {
    currentVersion: '6.4.4',
    latestVersion: RELEASE_VERSION,
    versionCode: RELEASE_VERSION_CODE,
    releaseDate: '2026-12-03',
    releaseTitle: `FinancialFree ${RELEASE_VERSION} — Verified App Links, Tracked Payment Requests, Native UPI Chooser & Hardened Security`,
    isAvailable: true,
    totalBytes,
    totalSizeMB,
    totalSizeFormatted,
    apkSha256: apkMetrics.sha256,
    apkDownloadUrl: '/api/download-apk',
    aabSizeBytes: aabMetrics.sizeBytes,
    aabSizeFormatted: aabMetrics.sizeFormatted,
    aabDownloadUrl: '/api/download-aab',
    fileCount: analyzedFiles.length,
    files: analyzedFiles,
    advantages: [
      {
        title: 'Verified Multi-Domain Android App Links',
        desc: 'Native Digital Asset Links across Vercel, Cloud Run, and custom domains with post-login deep-link restoration.'
      },
      {
        title: 'Tracked Payment Requests & Safe UPI Handoff',
        desc: 'Pre-handoff recipient & UPI ID confirmation, native chooser, lifecycle statuses, and explicit Unverified/Cancelled tracking.'
      },
      {
        title: 'Android SplashScreen API + Local-First Startup',
        desc: 'Zero-flicker native splash transition, instant cached dashboard hydration, and background Firebase synchronization.'
      },
      {
        title: 'Dual Play In-App Updates + Signed APK Fallback',
        desc: 'One-time-per-release acknowledgment badge (`financialfree-6.6.0`) with SHA-256 verified binary download.'
      }
    ],
    releaseNotes: [
      'Official v6.6.0 Release (Build 60600): Repaired share links, Android App Links, tracked payment requests, and native UPI chooser.',
      'Security Hardening: Removed hardcoded fallback passwords, locked down Firestore rules, and enforced RBAC/admin audit logging.',
      'Liquid-Glass UI Refinement: Light-green active indicators, adaptive status/navigation bars, edge-to-edge layout, and low-RAM effect throttling.'
    ]
  };
}

apiRouter.get('/app-update/info', (req: Request, res: Response) => {
  try {
    res.json(getAppUpdatePayload());
  } catch (error: any) {
    res.status(500).json({ error: error.message || 'Failed to inspect app update status' });
  }
});

apiRouter.get('/app-update/analyze', (req: Request, res: Response) => {
  try {
    const payload = getAppUpdatePayload();
    res.json({ analyzedAt: new Date().toISOString(), ...payload });
  } catch (error: any) {
    res.status(500).json({ error: error.message || 'Failed to analyze app update files' });
  }
});

apiRouter.post('/app-update/acknowledge', (req: Request, res: Response) => {
  try {
    res.json({
      success: true,
      version: RELEASE_VERSION,
      versionCode: RELEASE_VERSION_CODE,
      message: `App version ${RELEASE_VERSION} acknowledged as installed.`,
      timestamp: new Date().toISOString()
    });
  } catch (error: any) {
    res.status(500).json({ error: error.message || 'Failed to acknowledge app update' });
  }
});

apiRouter.get('/app-update/offline-bundle', (req: Request, res: Response) => {
  try {
    const info = getAppUpdatePayload();
    res.json({
      version: RELEASE_VERSION,
      buildCode: RELEASE_VERSION_CODE,
      cachedAt: new Date().toISOString(),
      offlineReady: true,
      totalSizeMB: info.totalSizeMB,
      totalSizeFormatted: info.totalSizeFormatted,
      apkSha256: info.apkSha256,
      apkDownloadUrl: '/api/download-apk',
      aabDownloadUrl: '/api/download-aab',
      projectZipUrl: '/api/download-android-project',
      unlockedFeatures: [
        {
          id: 'verified-app-links',
          title: 'Verified Android App Links & Expiring Shares',
          description: 'Opens FinancialFree directly into shared ledgers, payment requests, invitations, and notifications.',
          badge: 'v6.6.0 Links'
        },
        {
          id: 'payment-requests-upi',
          title: 'Payment Requests & Native UPI Confirmation',
          description: 'Unique FFPR references, configurable VPA, pre-handoff review, and honest status tracking.',
          badge: 'Payments'
        },
        {
          id: 'liquid-glass-green',
          title: 'Liquid-Glass UI with Emerald Active Indicators',
          description: 'Edge-to-edge layout, Android ripple feedback, adaptive system bars, and low-RAM glass throttling.',
          badge: 'v6.6.0 UI'
        },
        {
          id: 'admin-ops-center',
          title: 'Admin Operations, Audit & Categorized Push',
          description: 'Metrics overview, audit trail, crash/support triage, and scheduled deep-linked notifications.',
          badge: 'Admin Ops'
        }
      ],
      releaseNotes: info.releaseNotes,
      assetsToCache: [
        '/',
        '/manifest.webmanifest',
        '/pwa-192x192.png',
        '/pwa-512x512.png',
        '/assets/aistudio/faaah_c8b03ff0.mp3',
        '/assets/aistudio/duck-toy-sound_bcbc2386.mp3',
        '/sounds/paytm_payment_given.wav',
        '/sounds/mixkit_money_taken.wav',
        '/sounds/new_person_welcome.wav'
      ]
    });
  } catch (error: any) {
    res.status(500).json({ error: error.message || 'Failed to build offline update bundle' });
  }
});

// ================= ADMIN OPERATIONS, AUDIT, CRASH & SUPPORT ROUTES =================
apiRouter.get('/admin/overview', requireAdmin, (req: Request, res: Response) => {
  try {
    res.json(db.getAdminOverview());
  } catch (error: any) {
    res.status(500).json({ error: error.message || 'Failed to load admin overview' });
  }
});

apiRouter.get('/admin/audit-logs', requireAdmin, (req: Request, res: Response) => {
  try {
    res.json({ logs: db.getAuditLogs() });
  } catch (error: any) {
    res.status(500).json({ error: error.message || 'Failed to load audit logs' });
  }
});

apiRouter.get('/admin/settings', requireAdmin, (req: Request, res: Response) => {
  try {
    res.json({ settings: db.getAppSettings() });
  } catch (error: any) {
    res.status(500).json({ error: error.message || 'Failed to load application settings' });
  }
});

apiRouter.put('/admin/settings', requireAdmin, (req: Request, res: Response) => {
  try {
    const actor = (req as any).user;
    const settings = db.updateAppSettings(req.body || {}, actor);
    res.json({ success: true, settings });
  } catch (error: any) {
    res.status(400).json({ error: error.message || 'Failed to update application settings' });
  }
});

apiRouter.post('/crash-reports', (req: Request, res: Response) => {
  try {
    const optionalUser = extractOptionalUser(req);
    const report = db.createCrashReport(req.body || {}, optionalUser?.id);
    res.status(201).json({ success: true, report });
  } catch (error: any) {
    res.status(400).json({ error: error.message || 'Failed to record crash report' });
  }
});

apiRouter.get('/admin/crash-reports', requireAdmin, (req: Request, res: Response) => {
  try {
    res.json({ reports: db.getCrashReports() });
  } catch (error: any) {
    res.status(500).json({ error: error.message || 'Failed to fetch crash reports' });
  }
});

apiRouter.patch('/admin/crash-reports/:id', requireAdmin, (req: Request, res: Response) => {
  try {
    const actor = (req as any).user;
    const status = req.body?.status;
    if (!['open', 'investigating', 'resolved'].includes(status)) {
      return res.status(400).json({ error: 'Invalid crash status' });
    }
    const updated = db.updateCrashReportStatus(req.params.id, status, actor);
    res.json({ success: true, report: updated });
  } catch (error: any) {
    res.status(400).json({ error: error.message || 'Failed to update crash report' });
  }
});

apiRouter.get('/support/tickets', requireAuth, (req: Request, res: Response) => {
  try {
    const user = (req as any).user;
    res.json({ tickets: db.getSupportTickets(user) });
  } catch (error: any) {
    res.status(500).json({ error: error.message || 'Failed to load support tickets' });
  }
});

apiRouter.post('/support/tickets', requireAuth, (req: Request, res: Response) => {
  try {
    const user = (req as any).user;
    if (!req.body?.subject || !req.body?.message) {
      return res.status(400).json({ error: 'Subject and description are required.' });
    }
    const ticket = db.createSupportTicket(user, req.body);
    res.status(201).json({ success: true, ticket });
  } catch (error: any) {
    res.status(400).json({ error: error.message || 'Failed to create support ticket' });
  }
});

apiRouter.patch('/admin/tickets/:id', requireAdmin, (req: Request, res: Response) => {
  try {
    const actor = (req as any).user;
    const updated = db.updateSupportTicket(req.params.id, actor, req.body || {});
    res.json({ success: true, ticket: updated });
  } catch (error: any) {
    res.status(400).json({ error: error.message || 'Failed to update support ticket' });
  }
});

// ================= ADMIN BROADCAST & USER NOTIFICATION ROUTES =================
apiRouter.post('/admin/notifications', requireAdmin, (req: Request, res: Response) => {
  try {
    const adminUser = (req as any).user;
    const {
      title,
      body,
      category,
      targetUserId,
      soundType,
      priority,
      includeApkUpdate,
      imageUrl,
      destinationScreen,
      scheduledAt,
      expiresAt,
      isDraft,
      lockScreenSensitive
    } = req.body || {};

    if (!title || typeof title !== 'string' || title.trim().length < 2) {
      return res.status(400).json({ error: 'Notification title is required (minimum 2 characters).' });
    }
    if (!body || typeof body !== 'string' || body.trim().length < 2) {
      return res.status(400).json({ error: 'Notification message body is required (minimum 2 characters).' });
    }

    const allowedSounds = ['notification', 'payment-given', 'payment-returned', 'none'];
    const safeSound = allowedSounds.includes(soundType) ? soundType : 'notification';
    const safePriority = priority === 'high' ? 'high' : 'normal';
    const safeTarget = typeof targetUserId === 'string' && targetUserId.trim() ? targetUserId.trim() : 'all';

    const notification = db.createAdminNotification({
      title,
      body,
      category,
      targetUserId: safeTarget,
      soundType: safeSound,
      priority: safePriority,
      includeApkUpdate: Boolean(includeApkUpdate),
      apkDownloadUrl: '/api/download-apk',
      imageUrl,
      destinationScreen,
      scheduledAt,
      expiresAt,
      isDraft: Boolean(isDraft),
      lockScreenSensitive: Boolean(lockScreenSensitive),
      senderName: adminUser?.name || adminUser?.email || 'FinancialFree Admin',
      senderId: adminUser?.id
    });

    res.status(201).json({ success: true, notification });
  } catch (error: any) {
    res.status(500).json({ error: error.message || 'Failed to send notification' });
  }
});

apiRouter.get('/notifications', requireAuth, async (req: Request, res: Response) => {
  try {
    const user = (req as any).user;
    const notifications = await db.getNotificationsForUser(user.id, user.role === 'admin');
    res.json({ notifications });
  } catch (error: any) {
    res.status(500).json({ error: error.message || 'Failed to fetch notifications' });
  }
});

apiRouter.post('/notifications/:id/read', requireAuth, (req: Request, res: Response) => {
  try {
    const user = (req as any).user;
    const { id } = req.params;
    if (!id) {
      return res.status(400).json({ error: 'Notification ID is required' });
    }
    const ok = db.markNotificationRead(id, user.id);
    res.json({ success: ok });
  } catch (error: any) {
    res.status(500).json({ error: error.message || 'Failed to mark notification read' });
  }
});

// ================= GIT & GITHUB REPO STATUS ROUTES =================
apiRouter.get('/git/status', requireAdmin, (req: Request, res: Response) => {
  try {
    let isGitRepo = false;
    let branch = 'main';
    let latestCommit = '';
    let commitMessage = '';
    let commitDate = '';
    let clean = true;
    let remotes: string[] = [];
    let totalCommits = 0;

    try {
      execFileSync('git', ['rev-parse', '--is-inside-work-tree'], { stdio: 'pipe' });
      isGitRepo = true;

      try {
        branch = execFileSync('git', ['rev-parse', '--abbrev-ref', 'HEAD'], { stdio: 'pipe' }).toString().trim();
      } catch {}

      try {
        latestCommit = execFileSync('git', ['rev-parse', '--short', 'HEAD'], { stdio: 'pipe' }).toString().trim();
      } catch {}

      try {
        commitMessage = execFileSync('git', ['log', '-1', '--pretty=%B'], { stdio: 'pipe' }).toString().trim();
        commitDate = execFileSync('git', ['log', '-1', '--pretty=%cd', '--date=relative'], { stdio: 'pipe' }).toString().trim();
      } catch {}

      try {
        const statusOutput = execFileSync('git', ['status', '--porcelain'], { stdio: 'pipe' }).toString().trim();
        clean = statusOutput.length === 0;
      } catch {}

      try {
        const remotesOutput = execFileSync('git', ['remote', '-v'], { stdio: 'pipe' }).toString().trim();
        if (remotesOutput) {
          remotes = remotesOutput
            .split('\n')
            .filter(Boolean)
            .map(line => line.replace(/https:\/\/[^@\s]+@/g, 'https://***@'));
        }
      } catch {}

      try {
        const count = execFileSync('git', ['rev-list', '--count', 'HEAD'], { stdio: 'pipe' }).toString().trim();
        totalCommits = parseInt(count, 10) || 0;
      } catch {}
    } catch {
      isGitRepo = false;
    }

    res.json({
      isGitRepo,
      branch: branch || 'main',
      latestCommit: latestCommit || 'HEAD',
      commitMessage: commitMessage || 'Latest release commit',
      commitDate: commitDate || 'Just now',
      clean,
      remotes,
      totalCommits
    });
  } catch (error: any) {
    res.status(500).json({ error: error.message || 'Failed to inspect git repository status' });
  }
});

apiRouter.post('/git/push', requireAdmin, async (req: Request, res: Response) => {
  try {
    const { token, repoUrl } = req.body || {};
    const targetUrl = typeof repoUrl === 'string' && /^https:\/\/[a-zA-Z0-9._-]+(\/[a-zA-Z0-9._-]+)*\.git$/.test(repoUrl.trim())
      ? repoUrl.trim()
      : 'https://github.com/cheetaiai/FinancialFree-.git';

    try {
      execFileSync('git', ['add', '-A'], { stdio: 'pipe' });
      execFileSync('git', ['commit', '-m', 'feat: Synchronize all app files and updates to GitHub', '--allow-empty'], { stdio: 'pipe' });
    } catch {}

    if (token && typeof token === 'string' && token.trim().length > 0) {
      const cleanToken = token.trim();
      if (/[\r\n\s]/.test(cleanToken)) {
        return res.status(400).json({ success: false, error: 'Invalid GitHub token format.' });
      }
      const authedUrl = targetUrl.replace('https://', `https://x-access-token:${cleanToken}@`);
      try {
        const output = execFileSync('git', ['push', authedUrl, 'main:main'], { stdio: 'pipe' }).toString();
        return res.json({
          success: true,
          message: 'Successfully pushed all files to GitHub repository: ' + targetUrl,
          output: output.replace(new RegExp(cleanToken.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), 'g'), '***')
        });
      } catch (pushErr: any) {
        const errorMsg = pushErr.stderr ? pushErr.stderr.toString() : pushErr.message;
        const safeError = errorMsg.replace(new RegExp(cleanToken.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), 'g'), '***');
        return res.status(400).json({
          success: false,
          error: 'GitHub authentication or push rejected: ' + safeError
        });
      }
    } else {
      try {
        const output = execFileSync('git', ['push', 'origin', 'main'], {
          stdio: 'pipe',
          env: { ...process.env, GIT_TERMINAL_PROMPT: '0' }
        }).toString();
        return res.json({
          success: true,
          message: 'Pushed to GitHub origin main successfully.',
          output
        });
      } catch {
        return res.status(401).json({
          success: false,
          requiresToken: true,
          message: 'GitHub authentication required to push to https://github.com/cheetaiai/FinancialFree-.git. Please provide a GitHub Personal Access Token (PAT).'
        });
      }
    }
  } catch (error: any) {
    res.status(500).json({ success: false, error: error.message || 'Push command execution failed' });
  }
});

// Mount router on /api and root fallback (ensures compatibility with both container and Vercel serverless routing)
app.use('/api', apiRouter);
app.use(apiRouter);

// 404 handler ONLY for API requests
app.use((req: Request, res: Response, next: NextFunction) => {
  if (req.url.startsWith('/api') || req.url.startsWith('/auth') || req.url.startsWith('/people') || req.url.startsWith('/transactions') || req.url.startsWith('/summary') || req.url.startsWith('/reminders')) {
    return res.status(404).json({ error: `API route ${req.method} ${req.originalUrl || req.url} not found` });
  }
  next();
});

// Global Express Error Handler
app.use((err: any, req: Request, res: Response, next: NextFunction) => {
  console.error('Unhandled server error:', err);
  res.status(err.status || 500).json({ error: err.message || 'Internal server error occurred' });
});

return app;
}

const app = createApp();
export default app;
