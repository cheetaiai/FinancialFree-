import fs from 'fs';
import path from 'path';
import crypto from 'crypto';
import {
  Person,
  Transaction,
  Reminder,
  User,
  DashboardSummary,
  MonthlyAnalytics,
  YearlyAnalytics,
  FinancialYearAnalytics,
  BackupData,
  AdminNotification,
  NotificationCategory,
  PublicShareKind,
  PaymentRequest,
  PaymentRequestStatus,
  AdminAuditLog,
  CrashReport,
  SupportTicket,
  AdminOverviewMetrics,
  NotificationPreferences,
  AppSettings
} from '../src/types';
import { firestoreRest } from './firestore';

export interface UserRecord {
  id: string;
  email: string;
  username?: string;
  account_number?: string;
  name?: string;
  phone?: string;
  upi_id?: string;
  role?: 'admin' | 'user';
  email_verified?: boolean;
  approval_status?: 'pending' | 'approved' | 'rejected';
  avatar_url?: string;
  mfa_enabled?: boolean;
  firebase_uid?: string;
  terms_accepted_at?: string;
  notification_preferences?: NotificationPreferences;
  last_active_at?: string;
  password_hash: string;
  salt: string;
  password_is_unclaimed?: boolean;
  created_at: string;
  updated_at: string;
}

export interface FcmTokenRecord {
  id: string;
  user_id: string;
  token: string;
  platform: 'android' | 'web';
  device_label?: string;
  updated_at: string;
  created_at: string;
}

export interface VerificationCodeRecord {
  email: string;
  code: string;
  token?: string;
  type: 'reset_password' | 'verify_email';
  expiresAt: number;
}

export interface PublicShareRecord {
  shareId: string;
  kind?: PublicShareKind;
  userId?: string;
  personId?: string;
  personName: string;
  recipientName?: string;
  upiId?: string;
  referenceCode?: string;
  totalGiven: number;
  totalReturned: number;
  netBalance: number;
  currency: string;
  status: 'receivable' | 'payable' | 'settled';
  note?: string;
  expiresAt?: string;
  isExpired?: boolean;
  transactions: Array<{
    id?: string;
    date: string;
    type: 'given' | 'returned';
    amount: number;
    category?: string;
    notes?: string;
  }>;
  createdAt: string;
  updatedAt?: string;
}

interface DatabaseSchema {
  users: UserRecord[];
  admin_claimed?: boolean;
  verificationCodes?: VerificationCodeRecord[];
  people: Person[];
  transactions: Transaction[];
  reminders: Reminder[];
  shopping_spends?: any[];
  public_shares?: PublicShareRecord[];
  notifications?: AdminNotification[];
  payment_requests?: PaymentRequest[];
  audit_logs?: AdminAuditLog[];
  crash_reports?: CrashReport[];
  support_tickets?: SupportTicket[];
  fcm_tokens?: FcmTokenRecord[];
  app_settings?: AppSettings;
}

function getDatabaseFilePaths(): Array<{ dir: string; file: string }> {
  const customDir = (process.env.FINANCIALFREE_DATA_DIR || '').trim();
  if (customDir) {
    const resolved = path.resolve(customDir);
    return [{ dir: resolved, file: path.join(resolved, 'database.json') }];
  }
  const paths: Array<{ dir: string; file: string }> = [];
  try {
    const localDir = path.join(process.cwd(), 'data');
    paths.push({ dir: localDir, file: path.join(localDir, 'database.json') });
  } catch {
    // ignore
  }
  try {
    const tmpDir = path.join('/tmp', 'financialfree-data');
    paths.push({ dir: tmpDir, file: path.join(tmpDir, 'database.json') });
  } catch {
    // ignore
  }
  return paths;
}

function resolveBackupDir(): string {
  const customDir = (process.env.FINANCIALFREE_DATA_DIR || '').trim();
  if (customDir) {
    return path.join(path.resolve(customDir), 'backups');
  }
  return path.join(process.cwd(), 'data', 'backups');
}

// Helper to hash passwords securely using Node scrypt while remaining backward-compatible with legacy pbkdf2 hashes
export function hashPassword(password: string, salt?: string): { hash: string; salt: string } {
  const currentSalt = salt || crypto.randomBytes(16).toString('hex');
  const derived = crypto.scryptSync(password, currentSalt, 64).toString('hex');
  return { hash: `scrypt:${derived}`, salt: currentSalt };
}

export function verifyPassword(password: string, hash: string, salt: string): boolean {
  try {
    if (!password || !hash || !salt) return false;
    if (hash.startsWith('scrypt:')) {
      const expectedHex = hash.slice('scrypt:'.length);
      const derivedHex = crypto.scryptSync(password, salt, 64).toString('hex');
      const a = Buffer.from(expectedHex, 'hex');
      const b = Buffer.from(derivedHex, 'hex');
      return a.length === b.length && crypto.timingSafeEqual(a, b);
    }
    const checkHash = crypto.pbkdf2Sync(password, salt, 1000, 64, 'sha512').toString('hex');
    const a = Buffer.from(hash, 'hex');
    const b = Buffer.from(checkHash, 'hex');
    return a.length === b.length && crypto.timingSafeEqual(a, b);
  } catch {
    return false;
  }
}

const EPHEMERAL_FALLBACK_SECRET = crypto.randomBytes(32).toString('hex');
const SESSION_SECRET = process.env.SESSION_SECRET || process.env.ADMIN_SETUP_KEY || `ff_${firebaseConfigProjectSeed()}_${EPHEMERAL_FALLBACK_SECRET}`;

function firebaseConfigProjectSeed(): string {
  const candidate = (process.env.VITE_FIREBASE_PROJECT_ID || process.env.FIREBASE_PROJECT_ID || '').trim();
  if (candidate && candidate !== 'financialfree-c171e') {
    return candidate;
  }
  return 'financialfreestudio';
}

export function createSignedToken(userId: string, email: string): string {
  const expiresAt = Date.now() + 30 * 24 * 60 * 60 * 1000; // 30 days
  const payloadStr = JSON.stringify({ userId, email, expiresAt });
  const payloadB64 = Buffer.from(payloadStr).toString('base64url');
  const signature = crypto.createHmac('sha256', SESSION_SECRET).update(payloadB64).digest('base64url');
  return `ff_jwt.${payloadB64}.${signature}`;
}

export function verifySignedToken(token: string): { userId: string; email: string; expiresAt: number } | null {
  if (!token || !token.startsWith('ff_jwt.')) return null;
  const parts = token.split('.');
  if (parts.length !== 3) return null;
  const [, payloadB64, signature] = parts;
  const expectedSig = crypto.createHmac('sha256', SESSION_SECRET).update(payloadB64).digest('base64url');
  if (signature !== expectedSig) return null;
  try {
    const payload = JSON.parse(Buffer.from(payloadB64, 'base64url').toString('utf8'));
    if (!payload.userId || !payload.expiresAt || Date.now() > payload.expiresAt) {
      return null;
    }
    return payload;
  } catch {
    return null;
  }
}

// Helper to calculate Indian Financial Year
export function calculateFinancialYear(dateStr: string): { fy: string; month: number; year: number } {
  const date = new Date(dateStr);
  const month = date.getMonth() + 1; // 1-12
  const year = date.getFullYear();

  let fyStartYear: number;
  if (month >= 4) {
    fyStartYear = year;
  } else {
    fyStartYear = year - 1;
  }
  const fyEndYearShort = String(fyStartYear + 1).slice(-2);
  const fy = `FY ${fyStartYear}-${fyEndYearShort}`;

  return { fy, month, year };
}

const MONTH_NAMES = [
  'January', 'February', 'March', 'April', 'May', 'June',
  'July', 'August', 'September', 'October', 'November', 'December'
];

class DatabaseService {
  private data: DatabaseSchema = {
    users: [],
    people: [],
    transactions: [],
    reminders: [],
    shopping_spends: [],
    public_shares: [],
    notifications: [],
    payment_requests: [],
    audit_logs: [],
    crash_reports: [],
    support_tickets: []
  };

  private sessions: Map<string, { userId: string; email: string; expiresAt: number }> = new Map();
  private isCloudSynced: boolean = false;
  private backupDebounceTimer: NodeJS.Timeout | null = null;

  constructor() {
    this.init();
  }

  private init() {
    this.seedInitialData();

    try {
      const paths = getDatabaseFilePaths();
      for (const { dir, file } of paths) {
        if (!fs.existsSync(dir)) {
          try {
            fs.mkdirSync(dir, { recursive: true });
          } catch {
            // ignore
          }
        }

        if (fs.existsSync(file)) {
          try {
            const fileContent = fs.readFileSync(file, 'utf-8');
            const parsed = JSON.parse(fileContent);
            if (parsed && (Array.isArray(parsed.people) || Array.isArray(parsed.transactions) || Array.isArray(parsed.users))) {
              this.data = {
                users: Array.isArray(parsed.users) ? parsed.users : [],
                admin_claimed: Boolean(parsed.admin_claimed),
                verificationCodes: Array.isArray(parsed.verificationCodes) ? parsed.verificationCodes : [],
                people: Array.isArray(parsed.people) ? parsed.people : [],
                transactions: Array.isArray(parsed.transactions) ? parsed.transactions : [],
                reminders: Array.isArray(parsed.reminders) ? parsed.reminders : [],
                shopping_spends: Array.isArray(parsed.shopping_spends) ? parsed.shopping_spends : [],
                public_shares: Array.isArray(parsed.public_shares) ? parsed.public_shares : [],
                notifications: Array.isArray(parsed.notifications) ? parsed.notifications : [],
                payment_requests: Array.isArray(parsed.payment_requests) ? parsed.payment_requests : [],
                audit_logs: Array.isArray(parsed.audit_logs) ? parsed.audit_logs : [],
                crash_reports: Array.isArray(parsed.crash_reports) ? parsed.crash_reports : [],
                support_tickets: Array.isArray(parsed.support_tickets) ? parsed.support_tickets : []
              };
              break;
            }
          } catch {
            // ignore corrupted cache file
          }
        }
      }
    } catch (err) {
      console.warn('Local database initialization note:', err);
    }

    // Ensure authorized admin credentials always exist in data
    this.ensureAdminCredentials();

    // Auto-Recovery: If primary database has 0 people, check latest_backup.json
    if (this.data.people.length === 0) {
      try {
        const backupFile = path.join(resolveBackupDir(), 'latest_backup.json');
        if (fs.existsSync(backupFile)) {
          const backupRaw = fs.readFileSync(backupFile, 'utf-8');
          const backupParsed = JSON.parse(backupRaw);
          if (backupParsed && Array.isArray(backupParsed.people) && backupParsed.people.length > 0) {
            this.data.people = backupParsed.people;
            if (Array.isArray(backupParsed.transactions) && backupParsed.transactions.length > 0) {
              this.data.transactions = backupParsed.transactions;
            }
            if (Array.isArray(backupParsed.reminders)) {
              this.data.reminders = backupParsed.reminders;
            }
            if (Array.isArray(backupParsed.shopping_spends)) {
              this.data.shopping_spends = backupParsed.shopping_spends;
            }
            console.log(`[Zero-Data-Loss Vault] Auto-recovered ${this.data.people.length} people & ${this.data.transactions.length} transactions from latest_backup.json`);
          }
        }
      } catch (backupErr) {
        console.warn('Backup recovery check notice:', backupErr);
      }
    }

    // Purge only explicit mock demo records (e.g. Rohan Verma p1 / t1)
    this.data.people = this.data.people.filter(p => {
      const n = (p.full_name || '').toLowerCase();
      return !n.includes('rohan') && !n.includes('verma') && !n.includes('varma') && p.id !== '1';
    });

    // Clean mock 't1' only - never delete user transactions
    this.data.transactions = this.data.transactions.filter(t => t.id !== 't1');
    firestoreRest.deleteDoc('transactions', 't1').catch(() => {});
    this.saveToFile();

    // Trigger cloud synchronization in background (non-blocking)
    try {
      this.syncWithFirestore().catch(e => {
        console.warn('Firestore cloud sync notice:', e.message);
      });
    } catch {
      // ignore
    }

    // Start automated 24-hour periodic cloud backup routine
    setInterval(() => {
      this.pushCloudBackup().catch(err => {
        console.warn('Automated 24-hour periodic cloud backup notice:', err.message || err);
      });
    }, 24 * 60 * 60 * 1000);
  }

  public async syncWithFirestore(): Promise<void> {
    try {
      // 1. Fetch Collections
      const cloudPeople = (await firestoreRest.getCollection('people')) as Person[];
      const cloudTransactions = (await firestoreRest.getCollection('transactions')) as Transaction[];
      const cloudReminders = (await firestoreRest.getCollection('reminders')) as Reminder[];
      const cloudShopping = (await firestoreRest.getCollection('shopping')) as any[];

      // Merge people safely (do not delete local data if cloud is empty)
      if (Array.isArray(cloudPeople) && cloudPeople.length > 0) {
        for (const cp of cloudPeople) {
          const idx = this.data.people.findIndex(p => p.id === cp.id || (p.full_name.toLowerCase() === cp.full_name.toLowerCase() && (!p.phone || !cp.phone || p.phone === cp.phone)));
          if (idx === -1) {
            this.data.people.push(cp);
          } else {
            const localUpdated = new Date(this.data.people[idx].updated_at || 0).getTime();
            const cloudUpdated = new Date(cp.updated_at || 0).getTime();
            if (cloudUpdated >= localUpdated) {
              this.data.people[idx] = cp;
            }
          }
        }
      }

      // Purge any mock entries (e.g. Rohan Verma) that might be in cloud collection
      this.data.people = this.data.people.filter(p => {
        const n = (p.full_name || '').toLowerCase();
        return !n.includes('rohan') && !n.includes('verma') && !n.includes('varma') && p.id !== '1';
      });

      // Clean legacy mock demo transactions only - never delete real user records
      this.data.transactions = this.data.transactions.filter(t => t.id !== 't1');
      firestoreRest.deleteDoc('transactions', 't1').catch(() => {});

      // Merge transactions safely
      if (Array.isArray(cloudTransactions) && cloudTransactions.length > 0) {
        for (const ct of cloudTransactions) {
          const idx = this.data.transactions.findIndex(t => t.id === ct.id);
          if (idx === -1) {
            this.data.transactions.push(ct);
          } else {
            const localUpdated = new Date(this.data.transactions[idx].updated_at || 0).getTime();
            const cloudUpdated = new Date(ct.updated_at || 0).getTime();
            if (cloudUpdated >= localUpdated) {
              this.data.transactions[idx] = ct;
            }
          }
        }
      }

      // Merge reminders safely
      if (Array.isArray(cloudReminders) && cloudReminders.length > 0) {
        for (const cr of cloudReminders) {
          const idx = this.data.reminders.findIndex(r => r.id === cr.id);
          if (idx === -1) {
            this.data.reminders.push(cr);
          } else {
            this.data.reminders[idx] = cr;
          }
        }
      }

      // Merge shopping spends & scanned products safely
      if (Array.isArray(cloudShopping) && cloudShopping.length > 0) {
        if (!this.data.shopping_spends) this.data.shopping_spends = [];
        for (const cs of cloudShopping) {
          if (!cs || !cs.id) continue;
          const idx = this.data.shopping_spends.findIndex(s => s.id === cs.id);
          if (idx === -1) {
            this.data.shopping_spends.push(cs);
          } else {
            const localUpdated = new Date(this.data.shopping_spends[idx].updated_at || 0).getTime();
            const cloudUpdated = new Date(cs.updated_at || 0).getTime();
            if (cloudUpdated >= localUpdated) {
              this.data.shopping_spends[idx] = cs;
            }
          }
        }
      }

      this.ensureAdminCredentials();
      this.saveToFile();

      // Push all records to ensure Firestore is completely in sync with local
      await this.pushAllToFirestore();
      this.isCloudSynced = true;
    } catch (error: any) {
      console.warn('Firestore sync notice:', error.message || error);
    }
  }

  public async pushAllToFirestore(): Promise<void> {
    try {
      // Push users
      for (const u of this.data.users) {
        await firestoreRest.setDoc('users', u.id, u);
      }
      // Push people
      for (const p of this.data.people) {
        await firestoreRest.setDoc('people', p.id, p);
      }
      // Push transactions
      for (const t of this.data.transactions) {
        await firestoreRest.setDoc('transactions', t.id, t);
      }
      // Push reminders
      for (const r of this.data.reminders) {
        await firestoreRest.setDoc('reminders', r.id, r);
      }
      // Push shopping spends & scanned products
      if (this.data.shopping_spends && Array.isArray(this.data.shopping_spends)) {
        for (const s of this.data.shopping_spends) {
          await firestoreRest.setDoc('shopping', s.id, s);
        }
      }
      this.isCloudSynced = true;
    } catch (err: any) {
      console.warn('Sync push to Firestore notice:', err.message || err);
    }
  }

  private saveToFile() {
    try {
      const paths = getDatabaseFilePaths();
      const serialized = JSON.stringify(this.data, null, 2);
      for (const { dir, file } of paths) {
        try {
          if (!fs.existsSync(dir)) {
            fs.mkdirSync(dir, { recursive: true });
          }
          // Atomic file write prevents file corruption during server restarts
          const tempFile = `${file}.tmp.${Date.now()}.${Math.random().toString(36).slice(2, 7)}`;
          fs.writeFileSync(tempFile, serialized, 'utf-8');
          fs.renameSync(tempFile, file);

          // Update rolling backup
          const backupDir = path.join(dir, 'backups');
          if (!fs.existsSync(backupDir)) {
            fs.mkdirSync(backupDir, { recursive: true });
          }
          const backupFile = path.join(backupDir, 'latest_backup.json');
          const backupTemp = `${backupFile}.tmp.${Date.now()}`;
          fs.writeFileSync(backupTemp, serialized, 'utf-8');
          fs.renameSync(backupTemp, backupFile);
        } catch (singleErr) {
          console.warn('Path write warning:', singleErr);
        }
      }
    } catch (err) {
      console.warn('Database saveToFile warning:', err);
    }

    // Schedule automated cloud backup push to Firestore
    this.scheduleAutomatedBackup();
  }

  private generateAccountNumber(seed?: string): string {
    const hash = crypto
      .createHash('sha256')
      .update(`${seed || ''}:${Date.now()}:${crypto.randomBytes(6).toString('hex')}`)
      .digest('hex')
      .toUpperCase();
    return `FF-${hash.slice(0, 6)}-${hash.slice(6, 10)}`;
  }

  private ensureAccountNumber(user: UserRecord): string {
    if (!user.account_number || !/^FF-[A-Z0-9]{6}-[A-Z0-9]{4}$/.test(user.account_number)) {
      const deterministicHex = crypto
        .createHash('sha256')
        .update(`ff_acc:${user.id}:${user.email.toLowerCase()}`)
        .digest('hex')
        .toUpperCase();
      user.account_number = `FF-${deterministicHex.slice(0, 6)}-${deterministicHex.slice(6, 10)}`;
    }
    return user.account_number;
  }

  private formatSafeUser(user: UserRecord, overrides?: Partial<User>): User {
    const accountNumber = this.ensureAccountNumber(user);
    return {
      id: user.id,
      email: user.email,
      username: user.username,
      account_number: accountNumber,
      name: user.name || user.email.split('@')[0],
      phone: user.phone || '',
      upi_id: user.upi_id || '',
      role: user.role || 'user',
      email_verified: !!user.email_verified,
      approval_status: user.approval_status || 'approved',
      avatar_url: user.avatar_url,
      mfa_enabled: Boolean(user.mfa_enabled),
      firebase_uid: user.firebase_uid,
      terms_accepted_at: user.terms_accepted_at,
      notification_preferences: user.notification_preferences || {
        payments: true,
        reminders: true,
        security: true,
        announcements: true
      },
      last_active_at: user.last_active_at,
      created_at: user.created_at,
      updated_at: user.updated_at,
      ...overrides
    };
  }

  private getAdminAliases(): string[] {
    return [
      'startup.cheetaiaistudio.com@gmail.com',
      'financifinancial@free.com',
      'financial@free.com',
      'financialfree@com',
      'noorjahan77027@gmail.com'
    ];
  }

  private ensureAdminCredentials() {
    const envSetupKey = (process.env.ADMIN_SETUP_KEY || '').trim();
    const adminDefs = [
      {
        id: 'usr_admin_cheeta',
        email: 'startup.cheetaiaistudio.com@gmail.com',
        name: 'Cheeta Admin',
        phone: '+91 9876543210',
        role: 'admin' as const,
        email_verified: true,
        aliases: ['startup.cheetaiaistudio.com@gmail.com']
      },
      {
        id: 'usr_admin_financialfree',
        email: 'Financial@free.com',
        name: 'FinancialFree Admin',
        phone: '+91 9988776655',
        role: 'admin' as const,
        email_verified: true,
        aliases: ['financial@free.com', 'financifinancial@free.com', 'financialfree@com']
      },
      {
        id: 'usr_admin_noorjahan',
        email: 'noorjahan77027@gmail.com',
        name: 'Noorjahan Admin',
        phone: '+91 7702700000',
        role: 'admin' as const,
        email_verified: true,
        aliases: ['noorjahan77027@gmail.com']
      }
    ];

    let modified = false;
    const updatedUsers: UserRecord[] = [];

    for (const def of adminDefs) {
      const existingUser = this.data.users.find(u =>
        u.id === def.id ||
        def.aliases.some(alias => u.email.toLowerCase() === alias.toLowerCase())
      );

      if (existingUser) {
        let userChanged = false;
        if (existingUser.email !== def.email) { existingUser.email = def.email; userChanged = true; }
        if (!existingUser.name) { existingUser.name = def.name; userChanged = true; }
        if (!existingUser.phone) { existingUser.phone = def.phone; userChanged = true; }
        if (existingUser.role !== 'admin') { existingUser.role = 'admin'; userChanged = true; }
        if (!existingUser.email_verified) { existingUser.email_verified = true; userChanged = true; }
        if (existingUser.approval_status !== 'approved') { existingUser.approval_status = 'approved'; userChanged = true; }
        const hadAcc = Boolean(existingUser.account_number);
        this.ensureAccountNumber(existingUser);
        if (!hadAcc && existingUser.account_number) userChanged = true;
        if (!existingUser.password_hash || !existingUser.salt) {
          const seedPass = envSetupKey || crypto.randomBytes(24).toString('hex');
          const seededAuth = hashPassword(seedPass);
          existingUser.password_hash = seededAuth.hash;
          existingUser.salt = seededAuth.salt;
          existingUser.password_is_unclaimed = !envSetupKey;
          userChanged = true;
        }
        if (userChanged) {
          existingUser.updated_at = new Date().toISOString();
          modified = true;
          updatedUsers.push(existingUser);
        }
      } else {
        const seedPass = envSetupKey || crypto.randomBytes(24).toString('hex');
        const seededAuth = hashPassword(seedPass);
        const newAdmin: UserRecord = {
          id: def.id,
          email: def.email,
          name: def.name,
          phone: def.phone,
          role: def.role,
          email_verified: def.email_verified,
          approval_status: 'approved',
          password_hash: seededAuth.hash,
          salt: seededAuth.salt,
          password_is_unclaimed: !envSetupKey,
          created_at: new Date().toISOString(),
          updated_at: new Date().toISOString()
        };
        this.ensureAccountNumber(newAdmin);
        this.data.users.push(newAdmin);
        modified = true;
        updatedUsers.push(newAdmin);
      }
    }

    if (envSetupKey) {
      this.data.admin_claimed = true;
      for (const u of this.data.users) {
        if (u.role === 'admin' && u.password_is_unclaimed) {
          u.password_is_unclaimed = false;
          modified = true;
        }
      }
    }

    for (const u of this.data.users) {
      const hadAcc = Boolean(u.account_number);
      this.ensureAccountNumber(u);
      if (!hadAcc && u.account_number) {
        modified = true;
        updatedUsers.push(u);
      }
    }

    if (modified) {
      this.saveToFile();
      for (const u of updatedUsers) {
        firestoreRest.setDoc('users', u.id, u).catch(() => {});
      }
    }
  }

  private seedInitialData() {
    const envSetupKey = (process.env.ADMIN_SETUP_KEY || '').trim();
    const seedPass = envSetupKey || crypto.randomBytes(24).toString('hex');
    const defaultAuth = hashPassword(seedPass);
    const nowIso = new Date().toISOString();

    const user1: UserRecord = {
      id: 'usr_admin_cheeta',
      email: 'startup.cheetaiaistudio.com@gmail.com',
      name: 'Cheeta Admin',
      phone: '+91 9876543210',
      role: 'admin',
      email_verified: true,
      approval_status: 'approved',
      password_hash: defaultAuth.hash,
      salt: defaultAuth.salt,
      password_is_unclaimed: !envSetupKey,
      created_at: nowIso,
      updated_at: nowIso
    };
    this.ensureAccountNumber(user1);

    const user2: UserRecord = {
      id: 'usr_admin_financialfree',
      email: 'Financial@free.com',
      name: 'FinancialFree Admin',
      phone: '+91 9988776655',
      role: 'admin',
      email_verified: true,
      approval_status: 'approved',
      password_hash: defaultAuth.hash,
      salt: defaultAuth.salt,
      password_is_unclaimed: !envSetupKey,
      created_at: nowIso,
      updated_at: nowIso
    };
    this.ensureAccountNumber(user2);

    const user3: UserRecord = {
      id: 'usr_admin_noorjahan',
      email: 'noorjahan77027@gmail.com',
      name: 'Noorjahan Admin',
      phone: '+91 7702700000',
      role: 'admin',
      email_verified: true,
      approval_status: 'approved',
      password_hash: defaultAuth.hash,
      salt: defaultAuth.salt,
      password_is_unclaimed: !envSetupKey,
      created_at: nowIso,
      updated_at: nowIso
    };
    this.ensureAccountNumber(user3);

    this.data = {
      users: [user1, user2, user3],
      admin_claimed: Boolean(envSetupKey),
      verificationCodes: [],
      people: [],
      transactions: [],
      reminders: [],
      shopping_spends: [],
      public_shares: [],
      notifications: [],
      payment_requests: [],
      audit_logs: [],
      crash_reports: [],
      support_tickets: []
    };
  }

  public getAdminSetupStatus(): {
    hasEnvAdminKey: boolean;
    hasConfiguredAdmin: boolean;
    requiresAdminClaim: boolean;
    unclaimedAdminEmails: string[];
  } {
    this.ensureAdminCredentials();
    const hasEnvAdminKey = Boolean((process.env.ADMIN_SETUP_KEY || '').trim());
    const adminUsers = this.data.users.filter(u => u.role === 'admin' && u.email_verified);
    const hasConfiguredAdmin = adminUsers.length > 0;
    const unclaimedAdmins = adminUsers.filter(u => u.password_is_unclaimed === true);
    const requiresAdminClaim = !hasEnvAdminKey && !this.data.admin_claimed && unclaimedAdmins.length > 0;
    return {
      hasEnvAdminKey,
      hasConfiguredAdmin,
      requiresAdminClaim,
      unclaimedAdminEmails: requiresAdminClaim ? unclaimedAdmins.map(u => u.email) : []
    };
  }

  public claimInitialAdmin(email: string, newPassword: string): { token: string; user: User } {
    this.ensureAdminCredentials();
    const envAdminKey = (process.env.ADMIN_SETUP_KEY || '').trim();
    if (envAdminKey) {
      throw new Error('ADMIN_ALREADY_CLAIMED: Admin setup is locked because ADMIN_SETUP_KEY is configured on the server.');
    }

    const cleanEmail = (email || '').trim().toLowerCase();
    if (!cleanEmail) {
      throw new Error('Please choose an administrator email address to claim.');
    }
    if (!newPassword || newPassword.trim().length < 8) {
      throw new Error('Administrator password must be at least 8 characters long.');
    }

    const adminUsers = this.data.users.filter(u => u.role === 'admin');
    const unclaimedAdmins = adminUsers.filter(u => u.password_is_unclaimed === true);
    if (this.data.admin_claimed || unclaimedAdmins.length === 0) {
      throw new Error('ADMIN_ALREADY_CLAIMED: Initial administrator setup has already been completed and locked.');
    }

    const target = adminUsers.find(u =>
      u.email.toLowerCase() === cleanEmail ||
      (cleanEmail === 'financial@free.com' && u.email.toLowerCase() === 'financifinancial@free.com') ||
      (cleanEmail === 'financifinancial@free.com' && u.email.toLowerCase() === 'financial@free.com')
    );
    if (!target) {
      throw new Error('Only pre-authorized administrator accounts can be claimed during initial setup.');
    }

    const { hash, salt } = hashPassword(newPassword.trim());
    const nowIso = new Date().toISOString();
    for (const adm of adminUsers) {
      if (adm.password_is_unclaimed) {
        adm.password_hash = hash;
        adm.salt = salt;
        adm.password_is_unclaimed = false;
        adm.updated_at = nowIso;
      }
    }
    this.data.admin_claimed = true;
    this.recordAuditLog(target.id, target.email, 'ADMIN_BOOTSTRAP_CLAIMED', 'user', target.id, `Claimed initial admin setup for ${target.email}`);
    this.saveToFile();
    for (const adm of adminUsers) {
      firestoreRest.setDoc('users', adm.id, adm).catch(() => {});
    }

    const token = createSignedToken(target.id, target.email);
    const expiresAt = Date.now() + 30 * 24 * 60 * 60 * 1000;
    this.sessions.set(token, { userId: target.id, email: target.email, expiresAt });

    return {
      token,
      user: this.formatSafeUser(target, { role: 'admin', email_verified: true, approval_status: 'approved' })
    };
  }

  // --- Auth & Admin Methods ---
  public login(email: string, password: string): { token: string; user: User } | { restricted: true; error: string } | null {
    if (!email || !password) return null;
    const cleanEmail = email.trim().toLowerCase();
    const cleanPassword = password.trim();

    this.ensureAdminCredentials();

    let user = this.data.users.find(u =>
      u.email.toLowerCase() === cleanEmail ||
      (cleanEmail === 'financial@free.com' && u.email.toLowerCase() === 'financifinancial@free.com') ||
      (cleanEmail === 'financifinancial@free.com' && u.email.toLowerCase() === 'financial@free.com')
    );

    if (!user) return null;

    const envAdminKey = (process.env.ADMIN_SETUP_KEY || '').trim();
    if (user.role === 'admin' && user.password_is_unclaimed && !envAdminKey) {
      return null;
    }

    let isValid =
      verifyPassword(cleanPassword, user.password_hash, user.salt) ||
      (password !== cleanPassword && verifyPassword(password, user.password_hash, user.salt));
    if (!isValid && user.role === 'admin' && envAdminKey && cleanPassword === envAdminKey) {
      isValid = true;
    }

    if (!isValid) return null;

    const adminAliases = this.getAdminAliases();
    const isPreApprovedAdmin = adminAliases.includes(cleanEmail);
    const isAdmin = user.role === 'admin' || isPreApprovedAdmin;
    if (!isAdmin) {
      if (user.approval_status === 'pending') {
        throw new Error('ACCOUNT_PENDING_APPROVAL: Your registration request has been submitted to the admin for approval. Please wait for an administrator to approve your account before signing in.');
      }
      if (user.approval_status === 'rejected') {
        throw new Error('ACCOUNT_REJECTED: Your registration request was rejected by an administrator.');
      }
    }

    if (user.role !== 'admin' && adminAliases.includes(user.email.toLowerCase())) {
      user.role = 'admin';
      user.email_verified = true;
      user.approval_status = 'approved';
      this.saveToFile();
    }

    user.last_active_at = new Date().toISOString();
    this.saveToFile();

    const token = createSignedToken(user.id, user.email);
    const expiresAt = Date.now() + 30 * 24 * 60 * 60 * 1000;
    this.sessions.set(token, { userId: user.id, email: user.email, expiresAt });

    return {
      token,
      user: this.formatSafeUser(user, { role: user.role || 'user' })
    };
  }

  public register(data: { email: string; password: string; name?: string; username?: string; termsAccepted?: boolean; role?: 'admin' | 'user'; adminKey?: string; autoApprove?: boolean }): { token: string; user: User; requires_approval?: boolean; status?: string; message?: string } {
    if (!data.email || !data.email.trim()) {
      throw new Error('Email address is required');
    }
    const cleanEmail = data.email.trim().toLowerCase();
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(cleanEmail)) {
      throw new Error('Please provide a valid email address');
    }

    if (!data.password || data.password.length < 6) {
      throw new Error('Password must be at least 6 characters long');
    }

    let cleanUsername: string | undefined;
    if (typeof data.username === 'string' && data.username.trim()) {
      cleanUsername = data.username.trim().toLowerCase();
      if (!/^[a-z0-9._-]{3,30}$/.test(cleanUsername)) {
        throw new Error('Username must be 3–30 characters using letters, numbers, dots, underscores, or hyphens.');
      }
      const existingUsername = this.data.users.find(u => (u.username || '').toLowerCase() === cleanUsername);
      if (existingUsername) {
        throw new Error('This username is already taken. Please choose another username.');
      }
    }

    this.ensureAdminCredentials();

    const adminAliases = this.getAdminAliases();
    const isSelectingAdmin = data.role === 'admin';
    const envAdminKey = (process.env.ADMIN_SETUP_KEY || '').trim();
    const enteredKey = (data.adminKey || '').trim();
    const adminAccounts = this.data.users.filter(u => u.role === 'admin');

    const isValidAdminKey = Boolean(enteredKey) && (
      (envAdminKey && enteredKey === envAdminKey) ||
      adminAccounts.some(adminUser => verifyPassword(enteredKey, adminUser.password_hash, adminUser.salt))
    );

    const isPreApprovedAdmin = adminAliases.includes(cleanEmail);

    if (isSelectingAdmin && !isValidAdminKey) {
      throw new Error('Valid server-configured ADMIN_SETUP_KEY or active administrator verification is required to register an Administrator account.');
    }

    const existing = this.data.users.find(u => u.email.toLowerCase() === cleanEmail);
    if (existing) {
      throw new Error('An account with this email address already exists. Please sign in instead.');
    }

    const settings = this.getAppSettings();
    const isAutoApproved =
      (isSelectingAdmin && isValidAdminKey) ||
      (data.autoApprove === true && isValidAdminKey) ||
      settings.registrationMode === 'auto_approve';
    const targetRole: 'admin' | 'user' = (isSelectingAdmin && isValidAdminKey) || isPreApprovedAdmin ? 'admin' : 'user';
    const approvalStatus: 'pending' | 'approved' = isAutoApproved ? 'approved' : 'pending';

    const auth = hashPassword(data.password);
    const nowIso = new Date().toISOString();
    const newUserId = 'usr_' + crypto.randomBytes(8).toString('hex');
    const newUser: UserRecord = {
      id: newUserId,
      email: cleanEmail,
      username: cleanUsername,
      account_number: this.generateAccountNumber(`${newUserId}:${cleanEmail}`),
      name: data.name?.trim() || cleanEmail.split('@')[0],
      phone: '',
      upi_id: '',
      role: targetRole,
      email_verified: isAutoApproved,
      approval_status: approvalStatus,
      terms_accepted_at: data.termsAccepted ? nowIso : undefined,
      notification_preferences: {
        payments: true,
        reminders: true,
        security: true,
        announcements: true
      },
      last_active_at: nowIso,
      password_hash: auth.hash,
      salt: auth.salt,
      created_at: nowIso,
      updated_at: nowIso
    };

    this.data.users.push(newUser);
    this.saveToFile();
    firestoreRest.setDoc('users', newUser.id, newUser).catch(() => {});

    if (!isAutoApproved) {
      return {
        token: '',
        requires_approval: true,
        status: 'pending_approval',
        message: 'Your registration request has been submitted to the admin for approval. You will be able to log in once an administrator approves your account.',
        user: this.formatSafeUser(newUser, { email_verified: false, approval_status: 'pending' })
      };
    }

    const token = createSignedToken(newUser.id, newUser.email);
    const expiresAt = Date.now() + 30 * 24 * 60 * 60 * 1000;
    this.sessions.set(token, { userId: newUser.id, email: newUser.email, expiresAt });

    return {
      token,
      requires_approval: false,
      user: this.formatSafeUser(newUser, { email_verified: true, approval_status: 'approved' })
    };
  }

  // --- Admin User Management & Approval Methods ---
  public getPendingUsers(): User[] {
    this.ensureAdminCredentials();
    return this.data.users
      .filter(u => u.approval_status === 'pending')
      .slice()
      .sort((a, b) => new Date(b.created_at).getTime() - new Date(a.created_at).getTime())
      .map(u => this.formatSafeUser(u, { approval_status: 'pending' }));
  }

  public approveUser(targetUserId: string, adminId?: string): User {
    const user = this.data.users.find(u => u.id === targetUserId);
    if (!user) throw new Error('User not found');
    user.approval_status = 'approved';
    user.email_verified = true;
    this.ensureAccountNumber(user);
    user.updated_at = new Date().toISOString();
    this.saveToFile();
    firestoreRest.setDoc('users', user.id, user).catch(() => {});
    return this.formatSafeUser(user, { email_verified: true, approval_status: 'approved' });
  }

  public fastTrackApprove(email: string): { token: string; user: User } {
    const cleanEmail = email.trim().toLowerCase();
    const user = this.data.users.find(u => u.email.toLowerCase() === cleanEmail);
    if (!user) {
      throw new Error('Account not found for email: ' + email);
    }
    user.approval_status = 'approved';
    user.email_verified = true;
    this.ensureAccountNumber(user);
    user.updated_at = new Date().toISOString();
    this.saveToFile();
    firestoreRest.setDoc('users', user.id, user).catch(() => {});

    const token = createSignedToken(user.id, user.email);
    const expiresAt = Date.now() + 30 * 24 * 60 * 60 * 1000;
    this.sessions.set(token, { userId: user.id, email: user.email, expiresAt });

    return {
      token,
      user: this.formatSafeUser(user, { email_verified: true, approval_status: 'approved' })
    };
  }

  public rejectUser(targetUserId: string, adminId?: string): User {
    const user = this.data.users.find(u => u.id === targetUserId);
    if (!user) throw new Error('User not found');
    user.approval_status = 'rejected';
    this.ensureAccountNumber(user);
    user.updated_at = new Date().toISOString();
    this.saveToFile();
    firestoreRest.setDoc('users', user.id, user).catch(() => {});
    return this.formatSafeUser(user, { email_verified: false, approval_status: 'rejected' });
  }

  public getUserApprovalStatus(email: string): { status: 'pending' | 'approved' | 'rejected' | 'not_found'; name?: string } {
    const cleanEmail = email.trim().toLowerCase();
    const user = this.data.users.find(u => u.email.toLowerCase() === cleanEmail);
    if (!user) return { status: 'not_found' };
    const adminAliases = [
      'startup.cheetaiaistudio.com@gmail.com',
      'financifinancial@free.com',
      'financial@free.com',
      'financialfree@com',
      'noorjahan77027@gmail.com'
    ];
    if (user.role === 'admin' || adminAliases.includes(cleanEmail)) {
      return { status: 'approved', name: user.name };
    }
    return { status: user.approval_status || 'approved', name: user.name };
  }

  public getUsers(): User[] {
    this.ensureAdminCredentials();
    return this.data.users
      .slice()
      .sort((a, b) => new Date(b.created_at).getTime() - new Date(a.created_at).getTime())
      .map(u => this.formatSafeUser(u));
  }

  public adminCreateUser(data: { name: string; email: string; password: string; role: 'admin' | 'user' }): User {
    if (!data.email || !data.email.trim()) {
      throw new Error('Email address is required');
    }
    const cleanEmail = data.email.trim().toLowerCase();
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(cleanEmail)) {
      throw new Error('Please enter a valid email address');
    }
    if (!data.password || data.password.length < 6) {
      throw new Error('Password must be at least 6 characters long');
    }

    const existing = this.data.users.find(u => u.email.toLowerCase() === cleanEmail);
    if (existing) {
      throw new Error('An account with this email address already exists.');
    }

    const auth = hashPassword(data.password);
    const nowIso = new Date().toISOString();
    const newUserId = 'usr_' + crypto.randomBytes(8).toString('hex');
    const newUser: UserRecord = {
      id: newUserId,
      email: cleanEmail,
      account_number: this.generateAccountNumber(`${newUserId}:${cleanEmail}`),
      name: data.name?.trim() || cleanEmail.split('@')[0],
      phone: '',
      role: data.role || 'user',
      email_verified: data.role === 'admin',
      approval_status: 'approved',
      password_hash: auth.hash,
      salt: auth.salt,
      created_at: nowIso,
      updated_at: nowIso
    };

    this.data.users.unshift(newUser);
    this.saveToFile();
    firestoreRest.setDoc('users', newUser.id, newUser).catch(() => {});

    return this.formatSafeUser(newUser);
  }

  public adminDeleteUser(userId: string, currentAdminId: string): boolean {
    if (userId === currentAdminId) {
      throw new Error('You cannot delete your own logged-in admin account.');
    }

    const index = this.data.users.findIndex(u => u.id === userId);
    if (index === -1) {
      throw new Error('User not found.');
    }

    const userToDelete = this.data.users[index];
    // Safeguard primary admin
    if (userToDelete.email.toLowerCase() === 'startup.cheetaiaistudio.com@gmail.com') {
      throw new Error('Primary system administrator account cannot be deleted.');
    }

    this.data.users.splice(index, 1);
    this.saveToFile();
    firestoreRest.deleteDoc('users', userId).catch(() => {});
    return true;
  }

  public adminUpdateUserRole(userId: string, newRole: 'admin' | 'user', currentAdminId: string): User {
    const user = this.data.users.find(u => u.id === userId);
    if (!user) {
      throw new Error('User account not found.');
    }

    if (userId === currentAdminId && newRole !== 'admin') {
      throw new Error('You cannot remove administrator privileges from your own active session.');
    }

    user.role = newRole;
    user.updated_at = new Date().toISOString();
    this.saveToFile();
    firestoreRest.setDoc('users', userId, user).catch(() => {});

    return this.formatSafeUser(user);
  }

  public updateProfile(userId: string, updates: { name?: string; username?: string; phone?: string; upi_id?: string; mfa_enabled?: boolean; avatar_url?: string; notification_preferences?: Partial<NotificationPreferences> }): User {
    const user = this.data.users.find(u => u.id === userId);
    if (!user) {
      throw new Error('User account not found');
    }

    if (updates.name !== undefined) user.name = updates.name.trim();
    if (updates.username !== undefined) {
      const cleanUsername = String(updates.username || '').trim().toLowerCase();
      if (cleanUsername) {
        if (!/^[a-z0-9._-]{3,30}$/.test(cleanUsername)) {
          throw new Error('Username must be 3–30 characters using letters, numbers, dots, underscores, or hyphens.');
        }
        const conflict = this.data.users.find(u => u.id !== userId && (u.username || '').toLowerCase() === cleanUsername);
        if (conflict) {
          throw new Error('This username is already taken.');
        }
        user.username = cleanUsername;
      } else {
        user.username = undefined;
      }
    }
    if (updates.phone !== undefined) user.phone = updates.phone.trim();
    if (updates.upi_id !== undefined) {
      const cleanUpi = updates.upi_id.trim();
      if (cleanUpi && !/^[a-zA-Z0-9._-]{2,256}@[a-zA-Z0-9._-]{2,64}$/.test(cleanUpi)) {
        throw new Error('Please enter a valid UPI ID (e.g. name@bank or number@upi).');
      }
      user.upi_id = cleanUpi;
    }
    if (updates.mfa_enabled !== undefined) user.mfa_enabled = Boolean(updates.mfa_enabled);
    if (updates.avatar_url !== undefined) user.avatar_url = updates.avatar_url;
    if (updates.notification_preferences && typeof updates.notification_preferences === 'object') {
      const current = user.notification_preferences || { payments: true, reminders: true, security: true, announcements: true };
      user.notification_preferences = {
        payments: updates.notification_preferences.payments !== undefined ? Boolean(updates.notification_preferences.payments) : current.payments,
        reminders: updates.notification_preferences.reminders !== undefined ? Boolean(updates.notification_preferences.reminders) : current.reminders,
        security: updates.notification_preferences.security !== undefined ? Boolean(updates.notification_preferences.security) : current.security,
        announcements: updates.notification_preferences.announcements !== undefined ? Boolean(updates.notification_preferences.announcements) : current.announcements
      };
    }
    this.ensureAccountNumber(user);
    user.updated_at = new Date().toISOString();

    this.saveToFile();
    firestoreRest.setDoc('users', userId, user).catch(() => {});

    return this.formatSafeUser(user);
  }

  public deleteOwnAccount(userId: string): { success: boolean; message: string } {
    const index = this.data.users.findIndex(u => u.id === userId);
    if (index === -1) {
      throw new Error('User account not found.');
    }
    const target = this.data.users[index];
    const adminCount = this.data.users.filter(u => u.role === 'admin').length;
    if (target.role === 'admin' && adminCount <= 1) {
      throw new Error('Cannot delete the only remaining administrator account.');
    }
    this.data.users.splice(index, 1);
    for (const [tok, sess] of this.sessions.entries()) {
      if (sess.userId === userId) this.sessions.delete(tok);
    }
    this.recordAuditLog(userId, target.email, 'USER_ACCOUNT_DELETED', 'user', userId, `Account ${target.email} deleted by owner`);
    this.saveToFile();
    firestoreRest.deleteDoc('users', userId).catch(() => {});
    return { success: true, message: 'Account deleted permanently.' };
  }

  public createVerificationCode(email: string, type: 'reset_password' | 'verify_email'): { code: string; token: string } {
    const cleanEmail = email.trim().toLowerCase();
    if (!this.data.verificationCodes) {
      this.data.verificationCodes = [];
    }

    // Clean up expired codes for this email and type
    this.data.verificationCodes = this.data.verificationCodes.filter(
      c => c.expiresAt > Date.now() && !(c.email.toLowerCase() === cleanEmail && c.type === type)
    );

    // Generate secure 6-digit numeric OTP code + cryptographic link token
    const code = Math.floor(100000 + Math.random() * 900000).toString();
    const token = crypto.randomBytes(24).toString('hex');
    const expiresAt = Date.now() + 15 * 60 * 1000; // 15 minutes

    this.data.verificationCodes.push({
      email: cleanEmail,
      code,
      token,
      type,
      expiresAt
    });

    this.saveToFile();
    return { code, token };
  }

  public resetPasswordWithCode(email: string, code: string, newPass: string): { success: boolean; message: string } {
    const cleanEmail = email.trim().toLowerCase();
    const cleanCode = code.trim();

    if (!newPass || newPass.length < 6) {
      return { success: false, message: 'New password must be at least 6 characters' };
    }

    if (!this.data.verificationCodes || this.data.verificationCodes.length === 0) {
      return { success: false, message: 'No verification request found. Please request a new code.' };
    }

    const recordIndex = this.data.verificationCodes.findIndex(
      c => c.email.toLowerCase() === cleanEmail && c.code === cleanCode && c.type === 'reset_password'
    );

    if (recordIndex === -1) {
      return { success: false, message: 'Invalid 6-digit verification code. Please check and try again.' };
    }

    const record = this.data.verificationCodes[recordIndex];
    if (Date.now() > record.expiresAt) {
      this.data.verificationCodes.splice(recordIndex, 1);
      return { success: false, message: 'Verification code has expired. Please request a new code.' };
    }

    let user = this.data.users.find(u => u.email.toLowerCase() === cleanEmail);
    if (!user) {
      this.ensureAdminCredentials();
      user = this.data.users.find(u => u.email.toLowerCase() === cleanEmail);
    }

    if (!user) {
      return { success: false, message: 'No user account found with this email address.' };
    }

    const { hash, salt } = hashPassword(newPass);
    user.password_hash = hash;
    user.salt = salt;
    user.updated_at = new Date().toISOString();

    // Remove used code
    this.data.verificationCodes.splice(recordIndex, 1);
    this.saveToFile();
    firestoreRest.setDoc('users', user.id, user).catch(() => {});

    return { success: true, message: 'Password has been reset successfully. You can now sign in.' };
  }

  public resetPasswordWithToken(resetToken: string, newPass: string, email?: string): { success: boolean; message: string } {
    const cleanToken = resetToken.trim();
    if (!cleanToken) {
      return { success: false, message: 'Reset token is required.' };
    }
    if (!newPass || newPass.length < 6) {
      return { success: false, message: 'New password must be at least 6 characters.' };
    }
    if (!this.data.verificationCodes || this.data.verificationCodes.length === 0) {
      return { success: false, message: 'Password reset link has expired or is invalid. Please request a new reset link.' };
    }

    const cleanEmail = email ? email.trim().toLowerCase() : null;
    const recordIndex = this.data.verificationCodes.findIndex(
      c => c.type === 'reset_password' && c.token === cleanToken && (!cleanEmail || c.email.toLowerCase() === cleanEmail)
    );

    if (recordIndex === -1) {
      return { success: false, message: 'Invalid or already used password reset link.' };
    }

    const record = this.data.verificationCodes[recordIndex];
    if (Date.now() > record.expiresAt) {
      this.data.verificationCodes.splice(recordIndex, 1);
      this.saveToFile();
      return { success: false, message: 'Password reset link has expired. Please request a new reset link.' };
    }

    let user = this.data.users.find(u => u.email.toLowerCase() === record.email.toLowerCase());
    if (!user) {
      this.ensureAdminCredentials();
      user = this.data.users.find(u => u.email.toLowerCase() === record.email.toLowerCase());
    }
    if (!user) {
      return { success: false, message: 'User account not found for this reset link.' };
    }

    const { hash, salt } = hashPassword(newPass);
    user.password_hash = hash;
    user.salt = salt;
    user.updated_at = new Date().toISOString();

    this.data.verificationCodes.splice(recordIndex, 1);
    this.saveToFile();
    firestoreRest.setDoc('users', user.id, user).catch(() => {});

    return { success: true, message: 'Password reset successfully via email link! You can now sign in.' };
  }

  public verifyEmailWithCode(userId: string, code: string): { success: boolean; message: string; user?: User } {
    let user = this.data.users.find(u => u.id === userId);
    if (!user) {
      this.ensureAdminCredentials();
      user = this.data.users.find(u => u.id === userId);
    }
    if (!user) return { success: false, message: 'User account not found.' };

    const cleanCode = code.trim().replace(/\s+/g, '');
    if (!this.data.verificationCodes) {
      this.data.verificationCodes = [];
    }

    const recordIndex = this.data.verificationCodes.findIndex(
      c => c.type === 'verify_email' && c.email.toLowerCase() === user.email.toLowerCase() && c.code === cleanCode
    );

    if (recordIndex === -1) {
      return { success: false, message: 'Invalid 6-digit verification code. Please check or request a new code.' };
    }

    const record = this.data.verificationCodes[recordIndex];
    if (Date.now() > record.expiresAt) {
      this.data.verificationCodes.splice(recordIndex, 1);
      this.saveToFile();
      return { success: false, message: 'Verification code expired. Please request a new code.' };
    }
    this.data.verificationCodes.splice(recordIndex, 1);

    user.email_verified = true;
    this.ensureAccountNumber(user);
    user.updated_at = new Date().toISOString();
    this.saveToFile();
    firestoreRest.setDoc('users', user.id, user).catch(() => {});

    return {
      success: true,
      message: 'Email address verified successfully!',
      user: this.formatSafeUser(user, { email_verified: true })
    };
  }

  public verifyEmailWithToken(token: string, email?: string): { success: boolean; message: string; user?: User } {
    const cleanToken = token.trim();
    if (!cleanToken) {
      return { success: false, message: 'Verification link token is missing.' };
    }
    if (!this.data.verificationCodes) {
      this.data.verificationCodes = [];
    }

    const cleanEmail = email ? email.trim().toLowerCase() : null;
    const recordIndex = this.data.verificationCodes.findIndex(
      c => c.type === 'verify_email' && c.token === cleanToken && (!cleanEmail || c.email.toLowerCase() === cleanEmail)
    );

    if (recordIndex === -1) {
      return { success: false, message: 'Verification link is invalid or already used.' };
    }

    const record = this.data.verificationCodes[recordIndex];
    if (Date.now() > record.expiresAt) {
      this.data.verificationCodes.splice(recordIndex, 1);
      this.saveToFile();
      return { success: false, message: 'Verification link expired. Please request a fresh link.' };
    }

    let user = this.data.users.find(u => u.email.toLowerCase() === record.email.toLowerCase());
    if (!user) {
      this.ensureAdminCredentials();
      user = this.data.users.find(u => u.email.toLowerCase() === record.email.toLowerCase());
    }
    if (!user) {
      return { success: false, message: 'User account not found for this verification link.' };
    }

    this.data.verificationCodes.splice(recordIndex, 1);
    user.email_verified = true;
    this.ensureAccountNumber(user);
    user.updated_at = new Date().toISOString();
    this.saveToFile();
    firestoreRest.setDoc('users', user.id, user).catch(() => {});

    return {
      success: true,
      message: 'Email address verified via direct link!',
      user: this.formatSafeUser(user, { email_verified: true })
    };
  }

  public loginWithFirebase(firebaseData: { uid: string; email?: string | null; displayName?: string | null; emailVerified?: boolean; hasAdminClaim?: boolean }): { token: string; user: User } {
    const email = (firebaseData.email || `${firebaseData.uid}@financialfree.app`).trim().toLowerCase();

    this.ensureAdminCredentials();

    let user = this.data.users.find(u => u.email.toLowerCase() === email || u.id === `usr_fb_${firebaseData.uid}` || u.firebase_uid === firebaseData.uid);
    const nowIso = new Date().toISOString();
    const isVerifiedAdminEmail = Boolean(firebaseData.emailVerified) && this.getAdminAliases().includes(email);
    const shouldBeAdmin = Boolean(firebaseData.hasAdminClaim) || isVerifiedAdminEmail;

    if (!user) {
      const auth = hashPassword(crypto.randomBytes(16).toString('hex'));
      const newId = `usr_fb_${firebaseData.uid}`;
      user = {
        id: newId,
        firebase_uid: firebaseData.uid,
        email,
        account_number: this.generateAccountNumber(`${newId}:${email}`),
        name: firebaseData.displayName || email.split('@')[0],
        phone: '',
        upi_id: '',
        role: shouldBeAdmin ? 'admin' : 'user',
        email_verified: Boolean(firebaseData.emailVerified ?? true),
        approval_status: 'approved',
        notification_preferences: {
          payments: true,
          reminders: true,
          security: true,
          announcements: true
        },
        last_active_at: nowIso,
        password_hash: auth.hash,
        salt: auth.salt,
        created_at: nowIso,
        updated_at: nowIso
      };
      this.data.users.push(user);
      this.saveToFile();
      firestoreRest.setDoc('users', user.id, user).catch(() => {});
    } else {
      if (!user.firebase_uid) { user.firebase_uid = firebaseData.uid; }
      if (shouldBeAdmin && user.role !== 'admin') { user.role = 'admin'; }
      if (firebaseData.emailVerified && !user.email_verified) { user.email_verified = true; }
      user.last_active_at = nowIso;
      user.updated_at = nowIso;
      this.ensureAccountNumber(user);
      this.saveToFile();
      firestoreRest.setDoc('users', user.id, user).catch(() => {});
    }

    const token = createSignedToken(user.id, user.email);
    const expiresAt = Date.now() + 30 * 24 * 60 * 60 * 1000;
    this.sessions.set(token, { userId: user.id, email: user.email, expiresAt });

    return {
      token,
      user: this.formatSafeUser(user)
    };
  }

  public verifyToken(token: string): User | null {
    if (!token) return null;

    const session = this.sessions.get(token);
    if (session && Date.now() <= session.expiresAt) {
      const user = this.data.users.find(u => u.id === session.userId);
      if (user) {
        if (user.role !== 'admin' && (user.approval_status === 'rejected' || user.approval_status === 'pending')) {
          this.sessions.delete(token);
          return null;
        }
        return this.formatSafeUser(user);
      }
    }

    const verified = verifySignedToken(token);
    if (verified) {
      let user = this.data.users.find(u => u.id === verified.userId || u.email.toLowerCase() === verified.email.toLowerCase());
      if (!user) {
        this.ensureAdminCredentials();
        user = this.data.users.find(u => u.email.toLowerCase() === verified.email.toLowerCase());
      }
      if (user) {
        if (user.role !== 'admin' && (user.approval_status === 'rejected' || user.approval_status === 'pending')) {
          return null;
        }
        return this.formatSafeUser(user);
      }
      const fallbackHex = crypto
        .createHash('sha256')
        .update(`ff_acc:${verified.userId}:${verified.email.toLowerCase()}`)
        .digest('hex')
        .toUpperCase();
      return {
        id: verified.userId,
        email: verified.email,
        account_number: `FF-${fallbackHex.slice(0, 6)}-${fallbackHex.slice(6, 10)}`,
        name: verified.email.split('@')[0],
        phone: '',
        role: 'user',
        email_verified: false,
        created_at: new Date().toISOString(),
        updated_at: new Date().toISOString()
      };
    }

    return null;
  }

  public logout(token: string) {
    this.sessions.delete(token);
  }

  public changePassword(userId: string, currentPass: string, newPass: string): { success: boolean; message: string } {
    const user = this.data.users.find(u => u.id === userId);
    if (!user) return { success: false, message: 'User not found' };

    const trimmedCurr = currentPass.trim();
    const isMatch =
      verifyPassword(currentPass, user.password_hash, user.salt) ||
      (trimmedCurr !== currentPass && verifyPassword(trimmedCurr, user.password_hash, user.salt));

    if (!isMatch) {
      return { success: false, message: 'Current password is incorrect' };
    }

    if (newPass.length < 6) {
      return { success: false, message: 'New password must be at least 6 characters' };
    }

    const { hash, salt } = hashPassword(newPass);
    user.password_hash = hash;
    user.salt = salt;
    user.updated_at = new Date().toISOString();
    this.saveToFile();

    firestoreRest.setDoc('users', userId, user).catch(() => {});

    return { success: true, message: 'Password updated successfully' };
  }

  // --- Balance & Calculations ---
  public getPersonBalance(personId: string, excludeTxId?: string): { totalGiven: number; totalReturned: number; remaining: number } {
    const personTxs = this.data.transactions.filter(t => t.person_id === personId && t.id !== excludeTxId);
    let totalGiven = 0;
    let totalReturned = 0;

    for (const t of personTxs) {
      if (t.transaction_type === 'given') {
        totalGiven += Number(t.amount) || 0;
      } else if (t.transaction_type === 'returned') {
        totalReturned += Number(t.amount) || 0;
      }
    }

    // Floating-point precision safety
    totalGiven = Math.round(totalGiven * 100) / 100;
    totalReturned = Math.round(totalReturned * 100) / 100;
    const remaining = Math.max(0, Math.round((totalGiven - totalReturned) * 100) / 100);

    return { totalGiven, totalReturned, remaining };
  }

  public enrichPerson(person: Person): Person {
    const balance = this.getPersonBalance(person.id);
    const personTxs = this.data.transactions
      .filter(t => t.person_id === person.id)
      .sort((a, b) => new Date(b.transaction_date).getTime() - new Date(a.transaction_date).getTime());

    let status: 'Pending' | 'Partially Paid' | 'Paid' | 'No Balance' = 'No Balance';
    if (balance.remaining > 0) {
      status = balance.totalReturned > 0 ? 'Partially Paid' : 'Pending';
    } else if (balance.totalGiven > 0 && balance.remaining === 0) {
      status = 'Paid';
    }

    return {
      ...person,
      total_given: balance.totalGiven,
      total_returned: balance.totalReturned,
      remaining_balance: balance.remaining,
      status,
      transaction_count: personTxs.length,
      last_transaction_date: personTxs[0]?.transaction_date || person.created_at.split('T')[0]
    };
  }

  private canAccessRecord(recordUserId: string | undefined, requesterId?: string, requesterRole?: string): boolean {
    if (requesterRole === 'admin') return true;
    if (!requesterId) return false;
    return recordUserId === requesterId;
  }

  // --- People Operations ---
  public getPeople(search?: string, category?: string, statusFilter?: string, userId?: string, userRole?: string): Person[] {
    let source = this.data.people;
    if (userRole !== 'admin') {
      if (!userId) return [];
      source = source.filter(p => p.user_id === userId);
    }
    let result = source.map(p => this.enrichPerson(p));

    if (search) {
      const q = search.toLowerCase().trim();
      result = result.filter(p =>
        p.full_name.toLowerCase().includes(q) ||
        p.phone.toLowerCase().includes(q) ||
        (p.notes && p.notes.toLowerCase().includes(q)) ||
        (p.email && p.email.toLowerCase().includes(q))
      );
    }

    if (category && category !== 'All') {
      result = result.filter(p => p.category === category);
    }

    if (statusFilter && statusFilter !== 'All') {
      result = result.filter(p => p.status === statusFilter);
    }

    // Sort by remaining balance descending, then by name
    return result.sort((a, b) => (b.remaining_balance || 0) - (a.remaining_balance || 0) || a.full_name.localeCompare(b.full_name));
  }

  public getPersonById(id: string, userId?: string, userRole?: string): { person: Person; transactions: Transaction[]; reminders: Reminder[] } | null {
    const raw = this.data.people.find(p => p.id === id);
    if (!raw) return null;
    if (userId !== undefined || userRole !== undefined) {
      if (!this.canAccessRecord(raw.user_id, userId, userRole)) {
        throw new Error('Forbidden: You do not have access to this contact.');
      }
    }

    const person = this.enrichPerson(raw);

    // Get transactions sorted chronologically to calculate running balance accurately
    const rawTxs = this.data.transactions
      .filter(t => t.person_id === id)
      .sort((a, b) => new Date(a.transaction_date).getTime() - new Date(b.transaction_date).getTime() || new Date(a.created_at).getTime() - new Date(b.created_at).getTime());

    let running = 0;
    const enrichedTxs: Transaction[] = rawTxs.map(t => {
      if (t.transaction_type === 'given') {
        running += Number(t.amount);
      } else {
        running -= Number(t.amount);
      }
      running = Math.max(0, Math.round(running * 100) / 100);
      return {
        ...t,
        person_name: person.full_name,
        running_balance: running
      };
    });

    // Return transactions in reverse chronological order for table/timeline display
    const transactions = enrichedTxs.reverse();
    const reminders = this.data.reminders.filter(r => r.person_id === id);

    return { person, transactions, reminders };
  }

  public async createPerson(data: Partial<Person>, userId: string): Promise<Person> {
    if (!data.full_name || !data.full_name.trim()) {
      throw new Error('Full name is required');
    }

    const cleanName = data.full_name.trim();
    const cleanPhone = data.phone?.trim() || '';

    // Check for duplicate person within the same user's ledger
    const existingIndex = this.data.people.findIndex(p =>
      p.user_id === userId &&
      p.full_name.toLowerCase() === cleanName.toLowerCase() &&
      (!cleanPhone || !p.phone || p.phone === cleanPhone)
    );

    if (existingIndex !== -1) {
      const existing = this.data.people[existingIndex];
      const updated: Person = {
        ...existing,
        full_name: cleanName,
        phone: cleanPhone || existing.phone,
        email: data.email?.trim() || existing.email,
        address: data.address?.trim() || existing.address,
        notes: data.notes?.trim() || existing.notes,
        category: data.category || existing.category,
        avatar_color: data.avatar_color || existing.avatar_color,
        avatar_url: data.avatar_url !== undefined ? data.avatar_url : existing.avatar_url,
        updated_at: new Date().toISOString()
      };
      this.data.people[existingIndex] = updated;
      this.saveToFile();
      await firestoreRest.setDoc('people', updated.id, updated).catch(() => {});
      return this.enrichPerson(updated);
    }

    const newPerson: Person = {
      id: 'per_' + crypto.randomBytes(8).toString('hex'),
      user_id: userId,
      full_name: cleanName,
      phone: cleanPhone,
      email: data.email?.trim() || '',
      address: data.address?.trim() || '',
      notes: data.notes?.trim() || '',
      category: data.category || 'Friends',
      avatar_color: data.avatar_color || '#3B82F6',
      avatar_url: data.avatar_url || '',
      created_at: new Date().toISOString(),
      updated_at: new Date().toISOString()
    };

    this.data.people.push(newPerson);

    const openingAmount = Number((data as any).initial_amount || (data as any).amount || (data as any).total_given || 0);
    if (openingAmount > 0) {
      const now = new Date();
      const openingTx: Transaction = {
        id: 'tx_' + crypto.randomBytes(8).toString('hex'),
        user_id: userId,
        person_id: newPerson.id,
        amount: openingAmount,
        transaction_type: 'given',
        transaction_date: now.toISOString().split('T')[0],
        month: now.getMonth() + 1,
        year: now.getFullYear(),
        notes: data.notes || 'Opening balance',
        payment_method: 'Cash',
        created_at: now.toISOString(),
        updated_at: now.toISOString()
      };
      this.data.transactions.push(openingTx);
      firestoreRest.setDoc('transactions', openingTx.id, openingTx).catch(() => {});
    }

    this.saveToFile();

    await firestoreRest.setDoc('people', newPerson.id, newPerson).catch((err) => {
      console.warn('Firestore setDoc notice for new person:', err.message || err);
    });

    return this.enrichPerson(newPerson);
  }

  public async updatePerson(id: string, data: Partial<Person>, userId?: string, userRole?: string): Promise<Person> {
    const index = this.data.people.findIndex(p => p.id === id);
    if (index === -1) throw new Error('Person not found');

    const existing = this.data.people[index];
    if (userId !== undefined || userRole !== undefined) {
      if (!this.canAccessRecord(existing.user_id, userId, userRole)) {
        throw new Error('Forbidden: You do not have permission to modify this contact.');
      }
    }

    const updated: Person = {
      ...existing,
      full_name: data.full_name?.trim() || existing.full_name,
      phone: data.phone !== undefined ? data.phone.trim() : existing.phone,
      email: data.email !== undefined ? data.email.trim() : existing.email,
      address: data.address !== undefined ? data.address.trim() : existing.address,
      notes: data.notes !== undefined ? data.notes.trim() : existing.notes,
      category: data.category || existing.category,
      avatar_color: data.avatar_color || existing.avatar_color,
      avatar_url: data.avatar_url !== undefined ? data.avatar_url : existing.avatar_url,
      updated_at: new Date().toISOString()
    };

    this.data.people[index] = updated;
    this.saveToFile();

    await firestoreRest.setDoc('people', id, updated).catch((err) => {
      console.warn('Firestore setDoc notice for update person:', err.message || err);
    });

    return this.enrichPerson(this.data.people[index]);
  }

  public async deletePerson(id: string, userId?: string, userRole?: string): Promise<{ success: boolean; deletedTransactions: number }> {
    const personIndex = this.data.people.findIndex(p => p.id === id);
    if (personIndex === -1) throw new Error('Person not found');

    const existing = this.data.people[personIndex];
    if (userId !== undefined || userRole !== undefined) {
      if (!this.canAccessRecord(existing.user_id, userId, userRole)) {
        throw new Error('Forbidden: You do not have permission to delete this contact.');
      }
    }

    const txsToDelete = this.data.transactions.filter(t => t.person_id === id);
    const remindersToDelete = this.data.reminders.filter(r => r.person_id === id);

    this.data.people.splice(personIndex, 1);
    this.data.transactions = this.data.transactions.filter(t => t.person_id !== id);
    this.data.reminders = this.data.reminders.filter(r => r.person_id !== id);

    this.saveToFile();

    await firestoreRest.deleteDoc('people', id).catch(() => {});
    for (const t of txsToDelete) {
      await firestoreRest.deleteDoc('transactions', t.id).catch(() => {});
    }
    for (const r of remindersToDelete) {
      await firestoreRest.deleteDoc('reminders', r.id).catch(() => {});
    }

    return { success: true, deletedTransactions: txsToDelete.length };
  }

  public async clearAllPeople(userId?: string, userRole?: string): Promise<{ success: boolean; deletedPeople: number; deletedTransactions: number }> {
    const isAdmin = userRole === 'admin';
    if (!isAdmin && !userId) {
      return { success: true, deletedPeople: 0, deletedTransactions: 0 };
    }

    const peopleToDelete = isAdmin ? this.data.people : this.data.people.filter(p => p.user_id === userId);
    const personIdSet = new Set(peopleToDelete.map(p => p.id));
    const txsToDelete = isAdmin
      ? this.data.transactions
      : this.data.transactions.filter(t => t.user_id === userId || personIdSet.has(t.person_id));
    const remindersToDelete = isAdmin
      ? this.data.reminders
      : this.data.reminders.filter(r => r.user_id === userId || personIdSet.has(r.person_id));

    const countPeople = peopleToDelete.length;
    const countTxs = txsToDelete.length;

    const peopleIds = peopleToDelete.map(p => p.id);
    const txIds = txsToDelete.map(t => t.id);
    const reminderIds = remindersToDelete.map(r => r.id);

    if (isAdmin) {
      this.data.people = [];
      this.data.transactions = [];
      this.data.reminders = [];
    } else {
      const txIdSet = new Set(txIds);
      const remIdSet = new Set(reminderIds);
      this.data.people = this.data.people.filter(p => !personIdSet.has(p.id));
      this.data.transactions = this.data.transactions.filter(t => !txIdSet.has(t.id));
      this.data.reminders = this.data.reminders.filter(r => !remIdSet.has(r.id));
    }

    this.saveToFile();

    for (const pId of peopleIds) {
      await firestoreRest.deleteDoc('people', pId).catch(() => {});
    }
    for (const tId of txIds) {
      await firestoreRest.deleteDoc('transactions', tId).catch(() => {});
    }
    for (const rId of reminderIds) {
      await firestoreRest.deleteDoc('reminders', rId).catch(() => {});
    }

    return {
      success: true,
      deletedPeople: countPeople,
      deletedTransactions: countTxs
    };
  }

  // --- Transactions Operations ---
  public getTransactions(filters: {
    person_id?: string;
    type?: string;
    month?: number;
    year?: number;
    financial_year?: string;
    payment_method?: string;
    search?: string;
  }, userId?: string, userRole?: string): Transaction[] {
    const peopleMap = new Map<string, string>(this.data.people.map(p => [p.id, p.full_name]));

    // Preserve all real user transactions - assign fallback name if person record is loading
    let list = this.data.transactions
      .filter(t => t.id !== 't1')
      .map(t => ({
        ...t,
        person_name: peopleMap.get(t.person_id) || (t as any).person_name || 'Borrower/Lender'
      }));

    if (userRole !== 'admin') {
      if (!userId) return [];
      list = list.filter(t => t.user_id === userId);
    }

    if (filters.person_id) {
      list = list.filter(t => t.person_id === filters.person_id);
    }
    if (filters.type && filters.type !== 'all') {
      list = list.filter(t => t.transaction_type === filters.type);
    }
    if (filters.month) {
      list = list.filter(t => t.month === Number(filters.month));
    }
    if (filters.year) {
      list = list.filter(t => t.year === Number(filters.year));
    }
    if (filters.financial_year) {
      list = list.filter(t => t.financial_year === filters.financial_year);
    }
    if (filters.payment_method && filters.payment_method !== 'all') {
      list = list.filter(t => t.payment_method === filters.payment_method);
    }
    if (filters.search) {
      const q = filters.search.toLowerCase().trim();
      list = list.filter(t =>
        t.person_name?.toLowerCase().includes(q) ||
        (t.purpose && t.purpose.toLowerCase().includes(q)) ||
        (t.notes && t.notes.toLowerCase().includes(q)) ||
        t.amount.toString().includes(q) ||
        t.payment_method.toLowerCase().includes(q)
      );
    }

    return list.sort((a, b) => new Date(b.transaction_date).getTime() - new Date(a.transaction_date).getTime() || new Date(b.created_at).getTime() - new Date(a.created_at).getTime());
  }

  public async createTransaction(data: {
    person_id: string;
    transaction_type: 'given' | 'returned';
    amount: number;
    transaction_date: string;
    payment_method: any;
    category?: string;
    purpose?: string;
    notes?: string;
    receipt_image?: string;
  }, userId: string, userRole?: string): Promise<Transaction> {
    if (!data.person_id) throw new Error('Please select a person.');
    const person = this.data.people.find(p => p.id === data.person_id);
    if (!person) throw new Error('Selected person does not exist.');
    if (!this.canAccessRecord(person.user_id, userId, userRole)) {
      throw new Error('Forbidden: You do not have access to record transactions for this contact.');
    }

    const amount = Number(data.amount);
    if (isNaN(amount) || amount <= 0) {
      throw new Error('Please enter a valid amount greater than 0.');
    }

    if (!data.transaction_date) {
      throw new Error('Please select a transaction date.');
    }

    if (data.transaction_type === 'returned') {
      const balance = this.getPersonBalance(data.person_id);
      if (amount > balance.remaining) {
        throw new Error(
          `This return amount (₹${amount.toLocaleString('en-IN')}) is greater than the outstanding balance of ₹${balance.remaining.toLocaleString('en-IN')}.`
        );
      }
    }

    const { fy, month, year } = calculateFinancialYear(data.transaction_date);

    const newTx: Transaction = {
      id: 'tx_' + crypto.randomBytes(8).toString('hex'),
      user_id: userId,
      person_id: data.person_id,
      person_name: person.full_name,
      transaction_type: data.transaction_type,
      amount: Math.round(amount * 100) / 100,
      transaction_date: data.transaction_date,
      month,
      year,
      financial_year: fy,
      payment_method: data.payment_method || 'UPI',
      category: data.category?.trim() || '',
      purpose: data.purpose?.trim() || '',
      notes: data.notes?.trim() || '',
      receipt_image: data.receipt_image || '',
      created_at: new Date().toISOString(),
      updated_at: new Date().toISOString()
    };

    this.data.transactions.push(newTx);
    this.saveToFile();

    await firestoreRest.setDoc('transactions', newTx.id, newTx).catch((err) => {
      console.warn('Firestore setDoc notice for new transaction:', err.message || err);
    });

    return newTx;
  }

  public async updateTransaction(id: string, data: Partial<Transaction>, userId?: string, userRole?: string): Promise<Transaction> {
    const index = this.data.transactions.findIndex(t => t.id === id);
    if (index === -1) throw new Error('Transaction not found.');

    const existing = this.data.transactions[index];
    if (userId !== undefined || userRole !== undefined) {
      if (!this.canAccessRecord(existing.user_id, userId, userRole)) {
        throw new Error('Forbidden: You do not have permission to update this transaction.');
      }
    }

    const personId = data.person_id || existing.person_id;
    const targetPerson = this.data.people.find(p => p.id === personId);
    if (!targetPerson) throw new Error('Selected person does not exist.');
    if (userId !== undefined || userRole !== undefined) {
      if (!this.canAccessRecord(targetPerson.user_id, userId, userRole)) {
        throw new Error('Forbidden: You do not have access to the selected contact.');
      }
    }

    const type = data.transaction_type || existing.transaction_type;
    const amount = data.amount !== undefined ? Number(data.amount) : existing.amount;
    const dateStr = data.transaction_date || existing.transaction_date;

    if (isNaN(amount) || amount <= 0) {
      throw new Error('Please enter a valid amount greater than 0.');
    }

    if (type === 'returned') {
      const balance = this.getPersonBalance(personId, id);
      if (amount > balance.remaining) {
        throw new Error(
          `This updated return amount (₹${amount.toLocaleString('en-IN')}) exceeds the outstanding balance of ₹${balance.remaining.toLocaleString('en-IN')}.`
        );
      }
    }

    const { fy, month, year } = calculateFinancialYear(dateStr);

    const updated: Transaction = {
      ...existing,
      person_id: personId,
      person_name: targetPerson?.full_name || existing.person_name,
      transaction_type: type,
      amount: Math.round(amount * 100) / 100,
      transaction_date: dateStr,
      month,
      year,
      financial_year: fy,
      payment_method: data.payment_method || existing.payment_method,
      category: data.category !== undefined ? data.category.trim() : existing.category,
      purpose: data.purpose !== undefined ? data.purpose.trim() : existing.purpose,
      notes: data.notes !== undefined ? data.notes.trim() : existing.notes,
      receipt_image: data.receipt_image !== undefined ? data.receipt_image : existing.receipt_image,
      updated_at: new Date().toISOString()
    };

    this.data.transactions[index] = updated;
    this.saveToFile();

    await firestoreRest.setDoc('transactions', id, updated).catch((err) => {
      console.warn('Firestore setDoc notice for update transaction:', err.message || err);
    });

    return this.data.transactions[index];
  }

  public async deleteTransaction(id: string, userId?: string, userRole?: string): Promise<{ success: boolean; message: string }> {
    const index = this.data.transactions.findIndex(t => t.id === id);
    if (index === -1) throw new Error('Transaction not found.');

    const existing = this.data.transactions[index];
    if (userId !== undefined || userRole !== undefined) {
      if (!this.canAccessRecord(existing.user_id, userId, userRole)) {
        throw new Error('Forbidden: You do not have permission to delete this transaction.');
      }
    }

    this.data.transactions.splice(index, 1);
    this.saveToFile();

    await firestoreRest.deleteDoc('transactions', id).catch(() => {});

    return { success: true, message: 'Transaction deleted successfully.' };
  }

  public async purgeOrphanedRecords(): Promise<{ purgedTransactions: number; purgedReminders: number }> {
    const validPersonIds = new Set(this.data.people.map(p => p.id));
    const initialTxCount = this.data.transactions.length;
    const initialRemCount = this.data.reminders.length;

    this.data.transactions = this.data.transactions.filter(t => {
      if (t.id === 't1' || t.person_id === 'p1' || t.person_id === '1') return false;
      return validPersonIds.has(t.person_id);
    });

    this.data.reminders = this.data.reminders.filter(r => validPersonIds.has(r.person_id));
    this.saveToFile();
    await firestoreRest.deleteDoc('transactions', 't1').catch(() => {});

    return {
      purgedTransactions: Math.max(0, initialTxCount - this.data.transactions.length),
      purgedReminders: Math.max(0, initialRemCount - this.data.reminders.length)
    };
  }

  public async clearAllTransactions(userId?: string, userRole?: string): Promise<{ success: boolean; deletedTransactions: number }> {
    const isAdmin = userRole === 'admin';
    if (!isAdmin && !userId) {
      return { success: true, deletedTransactions: 0 };
    }

    const txsToDelete = isAdmin ? this.data.transactions : this.data.transactions.filter(t => t.user_id === userId);
    const countTxs = txsToDelete.length;
    const txIds = txsToDelete.map(t => t.id);

    if (isAdmin) {
      this.data.transactions = [];
    } else {
      const txIdSet = new Set(txIds);
      this.data.transactions = this.data.transactions.filter(t => !txIdSet.has(t.id));
    }
    this.saveToFile();

    for (const tId of txIds) {
      await firestoreRest.deleteDoc('transactions', tId).catch(() => {});
    }

    return {
      success: true,
      deletedTransactions: countTxs
    };
  }

  // --- Reminders Operations ---
  public getReminders(userId?: string, userRole?: string): Reminder[] {
    const peopleMap = new Map<string, string>(this.data.people.map(p => [p.id, p.full_name]));
    let list = this.data.reminders;
    if (userRole !== 'admin') {
      if (!userId) return [];
      const allowedPersonIds = new Set(this.data.people.filter(p => p.user_id === userId).map(p => p.id));
      list = list.filter(r => r.user_id === userId || allowedPersonIds.has(r.person_id));
    }
    return list.map(r => ({
      ...r,
      person_name: peopleMap.get(r.person_id) || 'Unknown Person'
    })).sort((a, b) => new Date(a.reminder_date).getTime() - new Date(b.reminder_date).getTime());
  }

  public async createReminder(data: { person_id: string; reminder_date: string; note?: string }, userId: string, userRole?: string): Promise<Reminder> {
    const person = this.data.people.find(p => p.id === data.person_id);
    if (!person) throw new Error('Person not found.');
    if (!this.canAccessRecord(person.user_id, userId, userRole)) {
      throw new Error('Forbidden: You do not have permission to create a reminder for this contact.');
    }

    const balance = this.getPersonBalance(data.person_id);
    if (balance.remaining <= 0) {
      throw new Error('This person has no pending balance.');
    }

    const newReminder: Reminder = {
      id: 'rem_' + crypto.randomBytes(8).toString('hex'),
      user_id: userId,
      person_id: data.person_id,
      person_name: person.full_name,
      pending_amount: balance.remaining,
      reminder_date: data.reminder_date,
      note: data.note?.trim() || '',
      status: 'pending',
      created_at: new Date().toISOString(),
      updated_at: new Date().toISOString()
    };

    this.data.reminders.push(newReminder);
    this.saveToFile();

    await firestoreRest.setDoc('reminders', newReminder.id, newReminder).catch(() => {});

    return newReminder;
  }

  public async updateReminderStatus(id: string, status: 'pending' | 'completed' | 'dismissed', userId?: string, userRole?: string): Promise<Reminder> {
    const rem = this.data.reminders.find(r => r.id === id);
    if (!rem) throw new Error('Reminder not found.');
    if (userId !== undefined || userRole !== undefined) {
      if (!this.canAccessRecord(rem.user_id, userId, userRole)) {
        throw new Error('Forbidden: You do not have permission to update this reminder.');
      }
    }
    rem.status = status;
    rem.updated_at = new Date().toISOString();
    this.saveToFile();

    await firestoreRest.setDoc('reminders', id, rem).catch(() => {});

    return rem;
  }

  public async updateReminder(id: string, data: Partial<Reminder>, userId?: string, userRole?: string): Promise<Reminder> {
    const rem = this.data.reminders.find(r => r.id === id);
    if (!rem) throw new Error('Reminder not found.');
    if (userId !== undefined || userRole !== undefined) {
      if (!this.canAccessRecord(rem.user_id, userId, userRole)) {
        throw new Error('Forbidden: You do not have permission to update this reminder.');
      }
    }
    if (data.status) rem.status = data.status;
    if (data.note !== undefined) rem.note = data.note;
    if (data.reminder_date) rem.reminder_date = data.reminder_date;
    rem.updated_at = new Date().toISOString();
    this.saveToFile();

    await firestoreRest.setDoc('reminders', id, rem).catch(() => {});
    return rem;
  }

  public async deleteReminder(id: string, userId?: string, userRole?: string): Promise<boolean> {
    const index = this.data.reminders.findIndex(r => r.id === id);
    if (index === -1) return false;
    const rem = this.data.reminders[index];
    if (userId !== undefined || userRole !== undefined) {
      if (!this.canAccessRecord(rem.user_id, userId, userRole)) {
        throw new Error('Forbidden: You do not have permission to delete this reminder.');
      }
    }
    this.data.reminders.splice(index, 1);
    this.saveToFile();

    await firestoreRest.deleteDoc('reminders', id).catch(() => {});

    return true;
  }

  // --- Analytics & Summaries ---
  public getDashboardSummary(userId?: string, userRole?: string): DashboardSummary {
    const activeTransactions = this.getTransactions({}, userId, userRole);
    let totalGiven = 0;
    let totalReturned = 0;

    for (const t of activeTransactions) {
      if (t.transaction_type === 'given') totalGiven += Number(t.amount);
      else if (t.transaction_type === 'returned') totalReturned += Number(t.amount);
    }

    const totalPending = Math.max(0, Math.round((totalGiven - totalReturned) * 100) / 100);
    let peopleList = this.data.people;
    if (userRole !== 'admin') {
      peopleList = userId ? peopleList.filter(p => p.user_id === userId) : [];
    }
    const enrichedPeople = peopleList.map(p => this.enrichPerson(p));
    const activeBorrowers = enrichedPeople.filter(p => (p.remaining_balance || 0) > 0);

    // Current Date reference
    const now = new Date();
    const curMonth = now.getMonth() + 1;
    const curYear = now.getFullYear();
    const { fy: currentFy } = calculateFinancialYear(now.toISOString().split('T')[0]);

    // This month metrics
    const thisMonthTxs = activeTransactions.filter(t => t.month === curMonth && t.year === curYear);
    let thisMonthGiven = 0;
    let thisMonthReturned = 0;
    for (const t of thisMonthTxs) {
      if (t.transaction_type === 'given') thisMonthGiven += Number(t.amount);
      else if (t.transaction_type === 'returned') thisMonthReturned += Number(t.amount);
    }

    // This year metrics
    const thisYearTxs = activeTransactions.filter(t => t.year === curYear);
    let thisYearGiven = 0;
    let thisYearReturned = 0;
    for (const t of thisYearTxs) {
      if (t.transaction_type === 'given') thisYearGiven += Number(t.amount);
      else if (t.transaction_type === 'returned') thisYearReturned += Number(t.amount);
    }

    // Current FY metrics
    const currentFyTxs = activeTransactions.filter(t => t.financial_year === currentFy);
    let fyGiven = 0;
    let fyReturned = 0;
    for (const t of currentFyTxs) {
      if (t.transaction_type === 'given') fyGiven += Number(t.amount);
      else if (t.transaction_type === 'returned') fyReturned += Number(t.amount);
    }

    // Monthly Trend for last 6 months
    const monthlyTrend = [];
    for (let i = 5; i >= 0; i--) {
      const d = new Date(curYear, curMonth - 1 - i, 1);
      const m = d.getMonth() + 1;
      const y = d.getFullYear();
      const txs = activeTransactions.filter(t => t.month === m && t.year === y);
      let g = 0;
      let r = 0;
      for (const t of txs) {
        if (t.transaction_type === 'given') g += Number(t.amount);
        else if (t.transaction_type === 'returned') r += Number(t.amount);
      }
      monthlyTrend.push({
        month: m,
        month_name: MONTH_NAMES[m - 1],
        year: y,
        given: g,
        returned: r,
        net: g - r
      });
    }

    const recentTransactions = activeTransactions.slice(0, 7);
    const topDebtors = activeBorrowers.sort((a, b) => (b.remaining_balance || 0) - (a.remaining_balance || 0)).slice(0, 5);

    return {
      total_given: totalGiven,
      total_returned: totalReturned,
      total_pending: totalPending,
      people_count: peopleList.length,
      active_borrowers_count: activeBorrowers.length,
      this_month: {
        month: curMonth,
        year: curYear,
        given: thisMonthGiven,
        returned: thisMonthReturned,
        pending: Math.max(0, thisMonthGiven - thisMonthReturned),
        transaction_count: thisMonthTxs.length
      },
      this_year: {
        year: curYear,
        given: thisYearGiven,
        returned: thisYearReturned,
        pending: Math.max(0, thisYearGiven - thisYearReturned),
        transaction_count: thisYearTxs.length
      },
      current_financial_year: {
        label: currentFy,
        given: fyGiven,
        returned: fyReturned,
        pending: Math.max(0, fyGiven - fyReturned)
      },
      recent_transactions: recentTransactions,
      top_debtors: topDebtors,
      monthly_trend: monthlyTrend
    };
  }

  public getMonthlyAnalytics(year?: number, month?: number, userId?: string, userRole?: string): MonthlyAnalytics {
    const now = new Date();
    const curYear = year || now.getFullYear();
    const curMonth = month || (now.getMonth() + 1);
    const txs = this.getTransactions({ year: curYear, month: curMonth }, userId, userRole);
    let totalGiven = 0;
    let totalReturned = 0;

    const peopleInvolvedMap = new Map<string, { id: string; name: string; given: number; returned: number }>();
    const byMethod: Record<string, { given: number; returned: number }> = {
      'Cash': { given: 0, returned: 0 },
      'Bank Transfer': { given: 0, returned: 0 },
      'UPI': { given: 0, returned: 0 },
      'Other': { given: 0, returned: 0 }
    };

    for (const t of txs) {
      const amt = Number(t.amount);
      if (t.transaction_type === 'given') {
        totalGiven += amt;
        if (byMethod[t.payment_method]) byMethod[t.payment_method].given += amt;
      } else {
        totalReturned += amt;
        if (byMethod[t.payment_method]) byMethod[t.payment_method].returned += amt;
      }

      if (!peopleInvolvedMap.has(t.person_id)) {
        peopleInvolvedMap.set(t.person_id, {
          id: t.person_id,
          name: t.person_name || 'Person',
          given: 0,
          returned: 0
        });
      }
      const pEntry = peopleInvolvedMap.get(t.person_id)!;
      if (t.transaction_type === 'given') pEntry.given += amt;
      else pEntry.returned += amt;
    }

    const peopleInvolved = Array.from(peopleInvolvedMap.values()).map(p => {
      const bal = this.getPersonBalance(p.id);
      return {
        ...p,
        current_pending: bal.remaining
      };
    });

    return {
      month: curMonth,
      month_name: MONTH_NAMES[curMonth - 1],
      year: curYear,
      total_given: totalGiven,
      total_returned: totalReturned,
      net_balance: totalGiven - totalReturned,
      transaction_count: txs.length,
      people_count: peopleInvolved.length,
      people_involved: peopleInvolved,
      transactions: txs,
      by_payment_method: byMethod as any
    };
  }

  public getWeeklySummary(weekOffset: number = 0, userId?: string, userRole?: string) {
    const now = new Date();
    const dayOfWeek = now.getDay();
    const distanceToMonday = (dayOfWeek + 6) % 7;
    const targetMonday = new Date(now);
    targetMonday.setDate(now.getDate() - distanceToMonday - (weekOffset * 7));
    targetMonday.setHours(0, 0, 0, 0);

    const targetSunday = new Date(targetMonday);
    targetSunday.setDate(targetMonday.getDate() + 6);
    targetSunday.setHours(23, 59, 59, 999);

    const startStr = targetMonday.toISOString().split('T')[0];
    const endStr = targetSunday.toISOString().split('T')[0];

    const allTxs = this.getTransactions({}, userId, userRole);
    const weeklyTxs = allTxs.filter(t => (t.transaction_date || '') >= startStr && (t.transaction_date || '') <= endStr);

    let totalGiven = 0;
    let totalReturned = 0;
    const peopleMap = new Map<string, { id: string; name: string; given: number; returned: number }>();

    for (const t of weeklyTxs) {
      const amt = Number(t.amount) || 0;
      if (t.transaction_type === 'given') {
        totalGiven += amt;
      } else {
        totalReturned += amt;
      }

      if (!peopleMap.has(t.person_id)) {
        peopleMap.set(t.person_id, {
          id: t.person_id,
          name: t.person_name || 'Person',
          given: 0,
          returned: 0
        });
      }
      const entry = peopleMap.get(t.person_id)!;
      if (t.transaction_type === 'given') entry.given += amt;
      else entry.returned += amt;
    }

    const shoppingSpends = this.getShoppingSpends(userId, userRole);
    const weeklyShopping = shoppingSpends.filter(s => s.date >= startStr && s.date <= endStr);
    let totalShopping = 0;
    const catMap: Record<string, number> = {};

    for (const s of weeklyShopping) {
      const amt = Number(s.amount) || 0;
      totalShopping += amt;
      const cat = s.category || 'other';
      catMap[cat] = (catMap[cat] || 0) + amt;
    }

    const topPeople = Array.from(peopleMap.values()).map(p => {
      const bal = this.getPersonBalance(p.id);
      return {
        ...p,
        pending: bal.remaining
      };
    }).sort((a, b) => (b.given + b.returned) - (a.given + a.returned)).slice(0, 5);

    const categoryBreakdown = Object.entries(catMap).map(([category, amount]) => ({
      category,
      amount
    })).sort((a, b) => b.amount - a.amount);

    const totalSpending = totalGiven + totalShopping;
    const totalIncome = totalReturned;
    const netBalance = totalIncome - totalSpending;

    const firstJan = new Date(targetMonday.getFullYear(), 0, 1);
    const pastDaysOfYear = (targetMonday.getTime() - firstJan.getTime()) / 86400000;
    const weekNumber = Math.ceil((pastDaysOfYear + firstJan.getDay() + 1) / 7);

    let headline = '';
    if (netBalance >= 0) {
      headline = `Positive net flow of +₹${netBalance.toLocaleString('en-IN')} this week. Recoveries exceeded new spends.`;
    } else {
      headline = `Net expenditure of ₹${Math.abs(netBalance).toLocaleString('en-IN')} (Lent: ₹${totalGiven.toLocaleString('en-IN')}, Groceries: ₹${totalShopping.toLocaleString('en-IN')}).`;
    }

    return {
      startDate: startStr,
      endDate: endStr,
      weekNumber,
      year: targetMonday.getFullYear(),
      totalGiven,
      totalReturned,
      totalShopping,
      totalSpending,
      totalIncome,
      netBalance,
      transactionCount: weeklyTxs.length,
      shoppingCount: weeklyShopping.length,
      topPeople,
      categoryBreakdown,
      headline,
      generatedAt: new Date().toISOString()
    };
  }

  public getYearlyAnalytics(year?: number, userId?: string, userRole?: string): YearlyAnalytics {
    const curYear = year || new Date().getFullYear();
    const yearTxs = this.getTransactions({ year: curYear }, userId, userRole);
    let totalGiven = 0;
    let totalReturned = 0;

    const peopleMap = new Map<string, { id: string; name: string; given: number; returned: number }>();

    const monthlyBreakdown = Array.from({ length: 12 }, (_, idx) => {
      const m = idx + 1;
      const mTxs = yearTxs.filter(t => t.month === m);
      let g = 0;
      let r = 0;
      for (const t of mTxs) {
        if (t.transaction_type === 'given') g += Number(t.amount);
        else r += Number(t.amount);
      }
      return {
        month: m,
        month_name: MONTH_NAMES[idx],
        given: g,
        returned: r,
        net: g - r,
        transaction_count: mTxs.length
      };
    });

    for (const t of yearTxs) {
      const amt = Number(t.amount);
      if (t.transaction_type === 'given') totalGiven += amt;
      else totalReturned += amt;

      if (!peopleMap.has(t.person_id)) {
        peopleMap.set(t.person_id, {
          id: t.person_id,
          name: t.person_name || 'Person',
          given: 0,
          returned: 0
        });
      }
      const entry = peopleMap.get(t.person_id)!;
      if (t.transaction_type === 'given') entry.given += amt;
      else entry.returned += amt;
    }

    return {
      year: curYear,
      total_given: totalGiven,
      total_returned: totalReturned,
      total_pending: Math.max(0, totalGiven - totalReturned),
      transaction_count: yearTxs.length,
      people_count: peopleMap.size,
      monthly_breakdown: monthlyBreakdown,
      top_people: Array.from(peopleMap.values()).sort((a, b) => b.given - a.given).slice(0, 6)
    };
  }

  public getFinancialYearAnalytics(financialYear?: string, userId?: string, userRole?: string): FinancialYearAnalytics {
    const curFy = financialYear || calculateFinancialYear(new Date().toISOString().split('T')[0]).fy;
    const parts = curFy.replace('FY ', '').split('-');
    const startYear = parseInt(parts[0], 10);
    const endYear = startYear + 1;

    const fyTxs = this.getTransactions({ financial_year: curFy }, userId, userRole);
    let totalGiven = 0;
    let totalReturned = 0;

    const peopleSet = new Set<string>();

    const fyMonths = [
      { month: 4, year: startYear },
      { month: 5, year: startYear },
      { month: 6, year: startYear },
      { month: 7, year: startYear },
      { month: 8, year: startYear },
      { month: 9, year: startYear },
      { month: 10, year: startYear },
      { month: 11, year: startYear },
      { month: 12, year: startYear },
      { month: 1, year: endYear },
      { month: 2, year: endYear },
      { month: 3, year: endYear }
    ];

    const monthlyBreakdown = fyMonths.map(({ month, year }) => {
      const mTxs = fyTxs.filter(t => t.month === month && t.year === year);
      let g = 0;
      let r = 0;
      for (const t of mTxs) {
        if (t.transaction_type === 'given') g += Number(t.amount);
        else r += Number(t.amount);
        peopleSet.add(t.person_id);
      }
      totalGiven += g;
      totalReturned += r;
      return {
        month,
        month_name: MONTH_NAMES[month - 1],
        year,
        given: g,
        returned: r,
        net: g - r,
        transaction_count: mTxs.length
      };
    });

    return {
      financial_year: curFy,
      start_year: startYear,
      end_year: endYear,
      total_given: totalGiven,
      total_returned: totalReturned,
      total_pending: Math.max(0, totalGiven - totalReturned),
      transaction_count: fyTxs.length,
      people_count: peopleSet.size,
      monthly_breakdown: monthlyBreakdown
    };
  }

  public getAvailableYearsAndFys(userId?: string, userRole?: string): { years: number[]; financial_years: string[] } {
    const yearsSet = new Set<number>();
    const fySet = new Set<string>();

    yearsSet.add(new Date().getFullYear());
    yearsSet.add(2026);
    yearsSet.add(2025);

    const scopedTxs = (userId !== undefined || userRole !== undefined)
      ? this.getTransactions({}, userId, userRole)
      : this.data.transactions;

    for (const t of scopedTxs) {
      if (t.year) yearsSet.add(t.year);
      if (t.financial_year) fySet.add(t.financial_year);
    }

    const { fy: curFy } = calculateFinancialYear(new Date().toISOString().split('T')[0]);
    fySet.add(curFy);
    fySet.add('FY 2026-27');
    fySet.add('FY 2025-26');

    return {
      years: Array.from(yearsSet).sort((a, b) => b - a),
      financial_years: Array.from(fySet).sort().reverse()
    };
  }

  // --- Export & Backup ---
  public exportBackup(userId?: string, userRole?: string): BackupData {
    const isAdmin = userRole === 'admin';
    const owner = userId ? this.data.users.find(u => u.id === userId) : this.data.users[0];
    const people = (isAdmin || (!userId && !userRole))
      ? this.data.people
      : this.data.people.filter(p => p.user_id === userId);
    const transactions = (isAdmin || (!userId && !userRole))
      ? this.data.transactions
      : this.data.transactions.filter(t => t.user_id === userId);
    const reminders = (isAdmin || (!userId && !userRole))
      ? this.data.reminders
      : this.data.reminders.filter(r => r.user_id === userId);

    return {
      version: '1.0.0',
      export_date: new Date().toISOString(),
      user: {
        email: owner?.email || 'Financial@free.com',
        account_number: owner ? this.ensureAccountNumber(owner) : undefined
      },
      people,
      transactions,
      reminders
    };
  }

  public exportAllData(userId?: string, userRole?: string): BackupData {
    return this.exportBackup(userId, userRole);
  }

  public async importBackup(payload: BackupData, userId?: string, userRole?: string): Promise<{ success: boolean; peopleCount: number; txCount: number }> {
    if (!payload.people || !Array.isArray(payload.people) || !payload.transactions || !Array.isArray(payload.transactions)) {
      throw new Error('Invalid backup file structure: missing people or transactions arrays.');
    }

    const isAdmin = userRole === 'admin' || (!userId && !userRole);
    const importedPeople = userId && !isAdmin
      ? payload.people.map(p => ({ ...p, user_id: userId }))
      : payload.people;
    const importedTxs = userId && !isAdmin
      ? payload.transactions.map(t => ({ ...t, user_id: userId }))
      : payload.transactions;
    const importedReminders = userId && !isAdmin
      ? (payload.reminders || []).map(r => ({ ...r, user_id: userId }))
      : (payload.reminders || []);

    if (isAdmin) {
      this.data.people = importedPeople;
      this.data.transactions = importedTxs;
      this.data.reminders = importedReminders;
    } else {
      this.data.people = [...this.data.people.filter(p => p.user_id !== userId), ...importedPeople];
      this.data.transactions = [...this.data.transactions.filter(t => t.user_id !== userId), ...importedTxs];
      this.data.reminders = [...this.data.reminders.filter(r => r.user_id !== userId), ...importedReminders];
    }

    this.saveToFile();
    await this.pushAllToFirestore();

    return {
      success: true,
      peopleCount: importedPeople.length,
      txCount: importedTxs.length
    };
  }

  public importAllData(payload: BackupData, userId?: string, userRole?: string): { success: boolean; message?: string } {
    try {
      this.importBackup(payload, userId, userRole).catch(() => {});
      return { success: true };
    } catch (e: any) {
      return { success: false, message: e.message };
    }
  }

  public scheduleAutomatedBackup() {
    if (this.backupDebounceTimer) {
      clearTimeout(this.backupDebounceTimer);
    }
    this.backupDebounceTimer = setTimeout(() => {
      this.pushCloudBackup().catch(err => {
        console.warn('Background automated backup notice:', err.message || err);
      });
    }, 4000);
  }

  /**
   * Automated & Manual Cloud Backup to Firestore
   * Pushes a full serialized snapshot of people, transactions, and reminders
   * to Firestore 'backups' collection under 'latest_backup' and 'backup_<timestamp>'
   */
  public async pushCloudBackup(userId?: string, userRole?: string): Promise<{
    success: boolean;
    timestamp: string;
    peopleCount: number;
    txCount: number;
    reminderCount: number;
    totalGiven: number;
    totalReturned: number;
  }> {
    const timestamp = new Date().toISOString();
    const isAdmin = userRole === 'admin' || (!userId && !userRole);
    const people = isAdmin ? this.getPeople(undefined, undefined, undefined, userId, 'admin') : this.getPeople(undefined, undefined, undefined, userId, userRole);
    const transactions = isAdmin ? this.getTransactions({}, userId, 'admin') : this.getTransactions({}, userId, userRole);
    const reminders = isAdmin ? this.getReminders(userId, 'admin') : this.getReminders(userId, userRole);
    const shoppingSpends = isAdmin ? this.getShoppingSpends(undefined, 'admin') : this.getShoppingSpends(userId, userRole);
    const docId = userId && !isAdmin ? `user_backup_${userId}` : 'latest_backup';
    const owner = userId ? this.data.users.find(u => u.id === userId) : this.data.users[0];

    const totalGiven = transactions
      .filter(t => t.transaction_type === 'given')
      .reduce((sum, t) => sum + (Number(t.amount) || 0), 0);
    const totalReturned = transactions
      .filter(t => t.transaction_type === 'returned')
      .reduce((sum, t) => sum + (Number(t.amount) || 0), 0);

    const snapshotPayload = {
      id: docId,
      user_id: userId || undefined,
      version: '2.0',
      created_at: timestamp,
      updated_at: timestamp,
      people_count: people.length,
      tx_count: transactions.length,
      reminder_count: reminders.length,
      shopping_count: shoppingSpends.length,
      total_given: totalGiven,
      total_returned: totalReturned,
      people_preview: people.slice(0, 10).map(p => ({ id: p.id, name: p.full_name, balance: p.remaining_balance })),
      data_json: JSON.stringify({
        version: '2.0',
        export_date: timestamp,
        user: {
          email: owner?.email || 'Financial@free.com',
          account_number: owner ? this.ensureAccountNumber(owner) : undefined
        },
        people,
        transactions,
        reminders,
        shopping_spends: shoppingSpends
      })
    };

    try {
      await firestoreRest.setDoc('backups', docId, snapshotPayload);
      if (isAdmin) {
        const historyId = `backup_${Date.now()}`;
        await firestoreRest.setDoc('backups', historyId, {
          ...snapshotPayload,
          id: historyId
        }).catch(() => {});
      }
    } catch (err: any) {
      console.warn('Firestore cloud backup push notice:', err.message || err);
    }

    try {
      const backupDir = resolveBackupDir();
      if (!fs.existsSync(backupDir)) {
        fs.mkdirSync(backupDir, { recursive: true });
      }
      fs.writeFileSync(path.join(backupDir, `${docId}.json`), JSON.stringify(snapshotPayload, null, 2));
    } catch {
      // ignore
    }

    return {
      success: true,
      timestamp,
      peopleCount: people.length,
      txCount: transactions.length,
      reminderCount: reminders.length,
      totalGiven,
      totalReturned
    };
  }

  public async getCloudBackupStatus(userId?: string, userRole?: string): Promise<{
    hasBackup: boolean;
    timestamp?: string;
    peopleCount: number;
    txCount: number;
    reminderCount: number;
    totalGiven?: number;
    totalReturned?: number;
    provider: string;
  }> {
    const isAdmin = userRole === 'admin';
    const docId = userId && !isAdmin ? `user_backup_${userId}` : 'latest_backup';
    const scopedPeople = this.getPeople(undefined, undefined, undefined, userId, userRole);
    const scopedTxs = this.getTransactions({}, userId, userRole);
    const scopedReminders = this.getReminders(userId, userRole);

    try {
      const doc = await firestoreRest.getDoc('backups', docId);
      if (doc && (doc.created_at || doc.updated_at)) {
        return {
          hasBackup: true,
          timestamp: doc.created_at || doc.updated_at,
          peopleCount: doc.people_count || 0,
          txCount: doc.tx_count || 0,
          reminderCount: doc.reminder_count || 0,
          totalGiven: doc.total_given || 0,
          totalReturned: doc.total_returned || 0,
          provider: 'Google Cloud Firestore'
        };
      }
    } catch (e: any) {
      console.warn('Could not read Firestore backup status:', e.message);
    }

    try {
      const filePath = path.join(resolveBackupDir(), `${docId}.json`);
      if (fs.existsSync(filePath)) {
        const parsed = JSON.parse(fs.readFileSync(filePath, 'utf-8'));
        return {
          hasBackup: true,
          timestamp: parsed.created_at,
          peopleCount: parsed.people_count || 0,
          txCount: parsed.tx_count || 0,
          reminderCount: parsed.reminder_count || 0,
          totalGiven: parsed.total_given || 0,
          totalReturned: parsed.total_returned || 0,
          provider: 'Local Disk Cache Backup'
        };
      }
    } catch {
      // ignore
    }

    return {
      hasBackup: false,
      peopleCount: scopedPeople.length,
      txCount: scopedTxs.length,
      reminderCount: scopedReminders.length,
      provider: 'Google Cloud Firestore'
    };
  }

  public async restoreFromCloudBackup(userId?: string, userRole?: string): Promise<{
    success: boolean;
    restoredPeopleCount: number;
    restoredTxCount: number;
    restoredReminderCount: number;
    timestamp: string;
    message: string;
    people: Person[];
    transactions: Transaction[];
    reminders: Reminder[];
  }> {
    const isAdmin = userRole === 'admin';
    const docId = userId && !isAdmin ? `user_backup_${userId}` : 'latest_backup';
    let payload: BackupData | null = null;
    let backupTimestamp = new Date().toISOString();

    try {
      const doc = await firestoreRest.getDoc('backups', docId);
      if (doc) {
        if (doc.created_at) backupTimestamp = doc.created_at;
        if (doc.data_json) {
          payload = JSON.parse(doc.data_json);
        } else if (doc.people && Array.isArray(doc.people)) {
          payload = {
            version: '2.0',
            export_date: doc.created_at || new Date().toISOString(),
            user: { email: 'Financial@free.com' },
            people: doc.people,
            transactions: doc.transactions || [],
            reminders: doc.reminders || []
          };
        }
      }
    } catch (e: any) {
      console.warn('Firestore backup read failed:', e.message);
    }

    if (!payload && isAdmin) {
      try {
        const cloudPeople = (await firestoreRest.getCollection('people')) as Person[];
        const cloudTransactions = (await firestoreRest.getCollection('transactions')) as Transaction[];
        const cloudReminders = (await firestoreRest.getCollection('reminders')) as Reminder[];

        if (cloudPeople.length > 0 || cloudTransactions.length > 0) {
          payload = {
            version: '2.0',
            export_date: new Date().toISOString(),
            user: { email: 'Financial@free.com' },
            people: cloudPeople,
            transactions: cloudTransactions,
            reminders: cloudReminders
          };
        }
      } catch (e: any) {
        console.warn('Firestore direct collection fetch failed:', e.message);
      }
    }

    if (!payload) {
      try {
        const filePath = path.join(resolveBackupDir(), `${docId}.json`);
        if (fs.existsSync(filePath)) {
          const parsed = JSON.parse(fs.readFileSync(filePath, 'utf-8'));
          if (parsed.data_json) {
            payload = JSON.parse(parsed.data_json);
            backupTimestamp = parsed.created_at || backupTimestamp;
          }
        }
      } catch {
        // ignore
      }
    }

    if (!payload || ((!payload.people || payload.people.length === 0) && (!payload.transactions || payload.transactions.length === 0))) {
      throw new Error('No cloud backup found to restore. Please perform a cloud backup first.');
    }

    if (isAdmin) {
      this.data.people = payload.people || [];
      this.data.transactions = payload.transactions || [];
      this.data.reminders = payload.reminders || [];
      if (payload.shopping_spends && Array.isArray(payload.shopping_spends)) {
        this.data.shopping_spends = payload.shopping_spends;
      }
    } else if (userId) {
      const taggedPeople = (payload.people || []).map(p => ({ ...p, user_id: userId }));
      const taggedTxs = (payload.transactions || []).map(t => ({ ...t, user_id: userId }));
      const taggedRems = (payload.reminders || []).map(r => ({ ...r, user_id: userId }));
      this.data.people = [...this.data.people.filter(p => p.user_id !== userId), ...taggedPeople];
      this.data.transactions = [...this.data.transactions.filter(t => t.user_id !== userId), ...taggedTxs];
      this.data.reminders = [...this.data.reminders.filter(r => r.user_id !== userId), ...taggedRems];
    }

    this.saveToFile();
    await this.pushAllToFirestore().catch(() => {});

    const restoredPeople = this.getPeople(undefined, undefined, undefined, userId, userRole);
    const restoredTxs = this.getTransactions({}, userId, userRole);
    const restoredRems = this.getReminders(userId, userRole);

    return {
      success: true,
      restoredPeopleCount: restoredPeople.length,
      restoredTxCount: restoredTxs.length,
      restoredReminderCount: restoredRems.length,
      timestamp: backupTimestamp,
      message: `Successfully restored ${restoredPeople.length} contacts and ${restoredTxs.length} transactions from cloud backup.`,
      people: restoredPeople,
      transactions: restoredTxs,
      reminders: restoredRems
    };
  }

  public resetToSampleData(): { success: boolean; message: string } {
    this.seedInitialData();
    this.saveToFile();
    return { success: true, message: 'Database reset successfully' };
  }

  public getRawDataForAI(userId?: string, userRole?: string): { people: Person[]; transactions: Transaction[]; summary: DashboardSummary } {
    return {
      people: this.getPeople(undefined, undefined, undefined, userId, userRole),
      transactions: this.getTransactions({}, userId, userRole),
      summary: this.getDashboardSummary(userId, userRole)
    };
  }

  public getStatus(userId?: string, userRole?: string): { isCloudSynced: boolean; peopleCount: number; txCount: number } {
    if (userRole === 'admin' || (!userId && !userRole)) {
      return {
        isCloudSynced: this.isCloudSynced,
        peopleCount: this.data.people.length,
        txCount: this.data.transactions.length
      };
    }
    return {
      isCloudSynced: this.isCloudSynced,
      peopleCount: this.getPeople(undefined, undefined, undefined, userId, userRole).length,
      txCount: this.getTransactions({}, userId, userRole).length
    };
  }

  public getIntegrityReport(userId?: string, userRole?: string): {
    serverPeopleCount: number;
    serverTxCount: number;
    serverReminderCount: number;
    serverPeople: Array<{ id: string; full_name: string; phone?: string; updated_at: string; remaining_balance: number }>;
    serverTransactions: Array<{ id: string; person_id: string; amount: number; transaction_type: string; transaction_date: string; updated_at: string }>;
    isCloudSynced: boolean;
    timestamp: string;
  } {
    const scopedPeople = this.getPeople(undefined, undefined, undefined, userId, userRole);
    const scopedTxs = this.getTransactions({}, userId, userRole);
    const scopedReminders = this.getReminders(userId, userRole);
    return {
      serverPeopleCount: scopedPeople.length,
      serverTxCount: scopedTxs.length,
      serverReminderCount: scopedReminders.length,
      serverPeople: scopedPeople.map(p => ({
        id: p.id,
        full_name: p.full_name,
        phone: p.phone,
        updated_at: p.updated_at || p.created_at,
        remaining_balance: p.remaining_balance || 0
      })),
      serverTransactions: scopedTxs.map(t => ({
        id: t.id,
        person_id: t.person_id,
        amount: t.amount,
        transaction_type: t.transaction_type,
        transaction_date: t.transaction_date,
        updated_at: t.updated_at || t.created_at
      })),
      isCloudSynced: this.isCloudSynced,
      timestamp: new Date().toISOString()
    };
  }

  public async reconcileWithClient(payload: {
    action: 'merge' | 'push_local' | 'pull_remote';
    localPeople?: Person[];
    localTransactions?: Transaction[];
    localReminders?: Reminder[];
  }, userId?: string, userRole?: string): Promise<{
    success: boolean;
    actionTaken: string;
    peopleCount: number;
    txCount: number;
    people: Person[];
    transactions: Transaction[];
    reminders: Reminder[];
  }> {
    const isAdmin = userRole === 'admin';
    const { action, localPeople = [], localTransactions = [], localReminders = [] } = payload;

    const tagPerson = (lp: Person): Person => (userId && !isAdmin ? { ...lp, user_id: userId } : { ...lp, user_id: lp.user_id || userId });
    const tagTx = (lt: Transaction): Transaction => (userId && !isAdmin ? { ...lt, user_id: userId } : { ...lt, user_id: lt.user_id || userId });
    const tagRem = (lr: Reminder): Reminder => (userId && !isAdmin ? { ...lr, user_id: userId } : { ...lr, user_id: lr.user_id || userId });

    if (action === 'push_local') {
      if (isAdmin) {
        this.data.people = localPeople.map(tagPerson);
        this.data.transactions = localTransactions.map(tagTx);
        this.data.reminders = localReminders.map(tagRem);
      } else if (userId) {
        this.data.people = [...this.data.people.filter(p => p.user_id !== userId), ...localPeople.map(tagPerson)];
        this.data.transactions = [...this.data.transactions.filter(t => t.user_id !== userId), ...localTransactions.map(tagTx)];
        this.data.reminders = [...this.data.reminders.filter(r => r.user_id !== userId), ...localReminders.map(tagRem)];
      }
    } else if (action === 'merge') {
      for (const lpRaw of localPeople) {
        if (!lpRaw.full_name) continue;
        const lp = tagPerson(lpRaw);
        const cleanName = lp.full_name.trim().toLowerCase();
        const cleanPhone = (lp.phone || '').trim();
        const existingIdx = this.data.people.findIndex(p =>
          (isAdmin || p.user_id === userId) && (
            p.id === lp.id ||
            (p.full_name.trim().toLowerCase() === cleanName && (!cleanPhone || !p.phone || p.phone.trim() === cleanPhone))
          )
        );
        if (existingIdx === -1) {
          this.data.people.push(lp);
        } else {
          const localUpdated = new Date(lp.updated_at || lp.created_at || 0).getTime();
          const serverUpdated = new Date(this.data.people[existingIdx].updated_at || this.data.people[existingIdx].created_at || 0).getTime();
          if (localUpdated >= serverUpdated) {
            this.data.people[existingIdx] = { ...this.data.people[existingIdx], ...lp };
          }
        }
      }

      for (const ltRaw of localTransactions) {
        if (!ltRaw.id || !ltRaw.person_id) continue;
        const lt = tagTx(ltRaw);
        const existingIdx = this.data.transactions.findIndex(t => t.id === lt.id && (isAdmin || t.user_id === userId));
        if (existingIdx === -1) {
          this.data.transactions.push(lt);
        } else {
          const localUpdated = new Date(lt.updated_at || lt.created_at || 0).getTime();
          const serverUpdated = new Date(this.data.transactions[existingIdx].updated_at || this.data.transactions[existingIdx].created_at || 0).getTime();
          if (localUpdated >= serverUpdated) {
            this.data.transactions[existingIdx] = { ...this.data.transactions[existingIdx], ...lt };
          }
        }
      }

      for (const lrRaw of localReminders) {
        if (!lrRaw.id) continue;
        const lr = tagRem(lrRaw);
        const existingIdx = this.data.reminders.findIndex(r => r.id === lr.id && (isAdmin || r.user_id === userId));
        if (existingIdx === -1) {
          this.data.reminders.push(lr);
        } else {
          this.data.reminders[existingIdx] = { ...this.data.reminders[existingIdx], ...lr };
        }
      }
    }

    this.saveToFile();
    await this.pushAllToFirestore().catch(() => {});

    const scopedPeople = this.getPeople(undefined, undefined, undefined, userId, userRole);
    const scopedTxs = this.getTransactions({}, userId, userRole);
    const scopedReminders = this.getReminders(userId, userRole);

    return {
      success: true,
      actionTaken: action,
      peopleCount: scopedPeople.length,
      txCount: scopedTxs.length,
      people: scopedPeople,
      transactions: scopedTxs,
      reminders: scopedReminders
    };
  }

  // ================= SHOPPING & GROCERIES METHODS =================
  public getShoppingSpends(userId?: string, userRole?: string): any[] {
    const list = Array.isArray(this.data.shopping_spends) ? this.data.shopping_spends : [];
    if (userRole === 'admin') return list;
    if (!userId) return [];
    return list.filter(s => s.user_id === userId);
  }

  public saveShoppingSpend(userId: string, spend: any): any {
    if (!this.data.shopping_spends) {
      this.data.shopping_spends = [];
    }
    const now = new Date().toISOString();
    const newSpend = {
      id: spend.id || `sp_${Date.now()}_${Math.random().toString(36).substring(2, 7)}`,
      user_id: userId,
      title: spend.title || 'Untitled Spend',
      amount: Number(spend.amount) || 0,
      category: spend.category || 'groceries',
      merchant: spend.merchant || spend.brand || '',
      brand: spend.brand || undefined,
      mrp: typeof spend.mrp === 'number' ? spend.mrp : (spend.mrp ? parseFloat(spend.mrp) : undefined),
      selling_price: typeof spend.selling_price === 'number' ? spend.selling_price : undefined,
      discount_amount: typeof spend.discount_amount === 'number' ? spend.discount_amount : undefined,
      net_quantity: spend.net_quantity || undefined,
      mfg_date: spend.mfg_date || undefined,
      expiry_date: spend.expiry_date || undefined,
      batch_number: spend.batch_number || undefined,
      fssai_lic_no: spend.fssai_lic_no || undefined,
      is_product_scan: Boolean(spend.is_product_scan),
      date: spend.date || now.split('T')[0],
      payment_method: spend.payment_method || 'UPI',
      notes: spend.notes || '',
      receipt_image: spend.receipt_image || undefined,
      is_home_service: Boolean(spend.is_home_service),
      created_at: spend.created_at || now,
      updated_at: now
    };

    const existingIdx = this.data.shopping_spends.findIndex(s => s.id === newSpend.id);
    if (existingIdx !== -1) {
      if (this.data.shopping_spends[existingIdx].user_id !== userId) {
        throw new Error('Forbidden: You do not have permission to modify this spend entry.');
      }
      this.data.shopping_spends[existingIdx] = { ...this.data.shopping_spends[existingIdx], ...newSpend };
    } else {
      this.data.shopping_spends.unshift(newSpend);
    }

    this.saveToFile();
    firestoreRest.setDoc('shopping', newSpend.id, newSpend).catch((err) => {
      console.warn('Firestore setDoc notice for shopping spend:', err.message || err);
    });

    return newSpend;
  }

  public batchSaveShoppingSpends(userId: string, spends: any[]): any[] {
    if (!Array.isArray(spends)) return this.getShoppingSpends(userId);
    if (!this.data.shopping_spends) {
      this.data.shopping_spends = [];
    }

    for (const spend of spends) {
      if (!spend || !spend.title || spend.amount === undefined) continue;
      const id = spend.id || `sp_${Date.now()}_${Math.random().toString(36).substring(2, 7)}`;
      const existingIdx = this.data.shopping_spends.findIndex(s => s.id === id);
      const item = {
        ...spend,
        id,
        user_id: userId,
        updated_at: new Date().toISOString()
      };
      if (existingIdx !== -1) {
        if (this.data.shopping_spends[existingIdx].user_id !== userId) continue;
        this.data.shopping_spends[existingIdx] = { ...this.data.shopping_spends[existingIdx], ...item };
      } else {
        this.data.shopping_spends.push(item);
      }
      firestoreRest.setDoc('shopping', id, item).catch(() => {});
    }

    this.saveToFile();
    return this.getShoppingSpends(userId);
  }

  public deleteShoppingSpend(userId: string, spendId: string, userRole?: string): boolean {
    if (!this.data.shopping_spends) return false;
    const idx = this.data.shopping_spends.findIndex(s => s.id === spendId);
    if (idx === -1) return false;
    const target = this.data.shopping_spends[idx];
    if (userRole !== 'admin' && target.user_id !== userId) {
      throw new Error('Forbidden: You do not have permission to delete this spend entry.');
    }
    this.data.shopping_spends.splice(idx, 1);
    this.saveToFile();
    firestoreRest.deleteDoc('shopping', spendId).catch(() => {});
    return true;
  }

  // ================= PUBLIC SHARE LINK (SANITIZED & EXPIRING) =================
  private resolveShareBaseUrl(): string {
    const custom = (process.env.VITE_CUSTOM_APP_DOMAIN || process.env.APP_URL || '').trim().replace(/\/+$/, '');
    if (custom && custom.startsWith('http')) return custom;
    return 'https://financialsfree.vercel.app';
  }

  public createPublicShare(data: {
    userId?: string;
    userRole?: string;
    kind?: PublicShareKind;
    personId?: string;
    personName: string;
    recipientName?: string;
    upiId?: string;
    referenceCode?: string;
    totalGiven?: number;
    totalReturned?: number;
    netBalance?: number;
    currency?: string;
    note?: string;
    expiresInDays?: number;
    transactions?: any[];
  }): { shareId: string; shareUrl: string; data: PublicShareRecord } {
    if (!this.data.public_shares) {
      this.data.public_shares = [];
    }

    if (data.personId) {
      const person = this.data.people.find(p => p.id === data.personId);
      if (!person) throw new Error('Person not found.');
      if (!this.canAccessRecord(person.user_id, data.userId, data.userRole)) {
        throw new Error('Forbidden: You do not have permission to share this contact ledger.');
      }
    }

    const shareId = crypto.randomBytes(6).toString('hex');
    const net = Number(data.netBalance) || 0;
    const status: 'receivable' | 'payable' | 'settled' =
      net > 0 ? 'receivable' : net < 0 ? 'payable' : 'settled';

    const ttlDays = Math.min(Math.max(Number(data.expiresInDays) || 30, 1), 365);
    const expiresAt = new Date(Date.now() + ttlDays * 24 * 60 * 60 * 1000).toISOString();
    const kind: PublicShareKind = data.kind || 'ledger';

    const shareRecord: PublicShareRecord = {
      shareId,
      kind,
      userId: data.userId,
      personId: data.personId,
      personName: data.personName || 'FinancialFree Record',
      recipientName: data.recipientName || data.personName,
      upiId: data.upiId || undefined,
      referenceCode: data.referenceCode || undefined,
      totalGiven: Number(data.totalGiven) || 0,
      totalReturned: Number(data.totalReturned) || 0,
      netBalance: net,
      currency: data.currency || 'INR',
      status,
      note: (data.note || '').slice(0, 320),
      expiresAt,
      isExpired: false,
      transactions: Array.isArray(data.transactions)
        ? data.transactions.slice(0, 100).map((t: any) => ({
            id: t.id,
            date: t.date || new Date().toISOString().split('T')[0],
            type: t.type === 'given' || t.type === 'lent' ? 'given' : 'returned',
            amount: Number(t.amount) || 0,
            category: t.category,
            notes: t.notes || ''
          }))
        : [],
      createdAt: new Date().toISOString(),
      updatedAt: new Date().toISOString()
    };

    this.data.public_shares.unshift(shareRecord);
    if (this.data.public_shares.length > 500) {
      this.data.public_shares = this.data.public_shares.slice(0, 500);
    }

    this.saveToFile();
    firestoreRest.setDoc('public_shares', shareRecord.shareId, shareRecord).catch(() => {});

    const pathPrefix = kind === 'payment_request' && shareRecord.referenceCode
      ? `/pay/${encodeURIComponent(shareRecord.referenceCode)}`
      : `/share/${encodeURIComponent(shareId)}`;

    return {
      shareId,
      shareUrl: `${this.resolveShareBaseUrl()}${pathPrefix}`,
      data: shareRecord
    };
  }

  public getPublicShare(shareId: string): PublicShareRecord | null {
    if (!shareId) return null;
    const cleanId = shareId.trim().toLowerCase().replace(/^share_/, '');
    if (!/^[a-z0-9_-]{4,64}$/.test(cleanId)) return null;

    const found = (this.data.public_shares || []).find(
      s => s.shareId.toLowerCase() === cleanId || (s.referenceCode && s.referenceCode.toLowerCase() === cleanId)
    );
    if (!found) return null;

    const isExpired = Boolean(found.expiresAt && Date.now() > Date.parse(found.expiresAt));
    if (isExpired) {
      return {
        ...found,
        isExpired: true,
        transactions: []
      };
    }

    if (found.kind === 'ledger' && found.personId) {
      const livePerson = (this.data.people || []).find(p => p.id === found.personId);
      if (livePerson) {
        const liveTxs = (this.data.transactions || [])
          .filter(t => t.person_id === livePerson.id)
          .slice()
          .sort((a, b) => new Date(b.transaction_date).getTime() - new Date(a.transaction_date).getTime());

        let liveGiven = 0;
        let liveReturned = 0;
        const formattedTxs = liveTxs.map(t => {
          const amt = Number(t.amount) || 0;
          if (t.transaction_type === 'given') liveGiven += amt;
          else if (t.transaction_type === 'returned') liveReturned += amt;
          return {
            id: t.id,
            date: t.transaction_date || new Date().toISOString().split('T')[0],
            type: t.transaction_type,
            amount: amt,
            category: t.category,
            notes: t.notes || t.purpose || ''
          };
        });
        const liveNet = Math.round((liveGiven - liveReturned) * 100) / 100;
        return {
          ...found,
          personName: livePerson.full_name,
          totalGiven: Math.round(liveGiven * 100) / 100,
          totalReturned: Math.round(liveReturned * 100) / 100,
          netBalance: liveNet,
          status: liveNet > 0 ? 'receivable' : liveNet < 0 ? 'payable' : 'settled',
          transactions: formattedTxs,
          isExpired: false
        };
      }
    }

    return { ...found, isExpired: false };
  }

  // ================= TRACKED PAYMENT REQUESTS & UPI LIFECYCLE =================
  private expireStalePaymentRequests() {
    if (!this.data.payment_requests) {
      this.data.payment_requests = [];
      return;
    }
    const nowMs = Date.now();
    let changed = false;
    for (const pr of this.data.payment_requests) {
      if ((pr.status === 'Pending' || pr.status === 'Processing') && pr.expires_at && nowMs > Date.parse(pr.expires_at)) {
        pr.status = 'Expired';
        pr.status_note = 'Payment request validity window elapsed.';
        pr.updated_at = new Date().toISOString();
        changed = true;
        firestoreRest.setDoc('payment_requests', pr.id, pr).catch(() => {});
      }
    }
    if (changed) this.saveToFile();
  }

  public createPaymentRequest(user: User, payload: {
    personId?: string;
    recipientName: string;
    recipientPhone?: string;
    recipientUpiId?: string;
    payerName?: string;
    amount: number;
    currency?: string;
    description?: string;
    expiresInHours?: number;
    idempotencyKey?: string;
  }): PaymentRequest {
    this.expireStalePaymentRequests();
    if (!this.data.payment_requests) this.data.payment_requests = [];

    if (payload.personId) {
      const person = this.data.people.find(p => p.id === payload.personId);
      if (!person) throw new Error('Selected person does not exist.');
      if (!this.canAccessRecord(person.user_id, user.id, user.role)) {
        throw new Error('Forbidden: You do not have permission to create a payment request for this contact.');
      }
    }

    if (payload.idempotencyKey) {
      const existing = this.data.payment_requests.find(
        r => r.user_id === user.id && r.idempotency_key === payload.idempotencyKey
      );
      if (existing) return existing;
    }

    const amount = Number(payload.amount);
    if (!isFinite(amount) || amount <= 0 || amount > 10000000) {
      throw new Error('Payment request amount must be greater than zero.');
    }

    const recipientName = (payload.recipientName || user.name || 'FinancialFree Recipient').trim();
    const recipientUpi = (payload.recipientUpiId || user.upi_id || '').trim();
    if (recipientUpi && !/^[a-zA-Z0-9._-]{2,256}@[a-zA-Z0-9._-]{2,64}$/.test(recipientUpi)) {
      throw new Error('Invalid recipient UPI ID format (expected format: name@bank).');
    }

    const hours = Math.min(Math.max(Number(payload.expiresInHours) || 72, 1), 720);
    const nowIso = new Date().toISOString();
    const expiresAt = new Date(Date.now() + hours * 60 * 60 * 1000).toISOString();
    const id = `pr_${crypto.randomBytes(8).toString('hex')}`;
    const reference = `FFPR-${crypto.randomBytes(4).toString('hex').toUpperCase()}`;

    const shareCreated = this.createPublicShare({
      userId: user.id,
      userRole: user.role,
      kind: 'payment_request',
      personId: payload.personId,
      personName: recipientName,
      recipientName,
      upiId: recipientUpi || undefined,
      referenceCode: reference,
      totalGiven: amount,
      totalReturned: 0,
      netBalance: amount,
      currency: payload.currency || 'INR',
      note: payload.description || `Payment request ${reference}`,
      expiresInDays: Math.ceil(hours / 24),
      transactions: []
    });

    const record: PaymentRequest = {
      id,
      reference,
      user_id: user.id,
      creator_name: user.name || user.email,
      person_id: payload.personId,
      recipient_name: recipientName,
      recipient_phone: payload.recipientPhone?.trim() || '',
      recipient_upi_id: recipientUpi || undefined,
      payer_name: payload.payerName?.trim() || undefined,
      amount: Math.round(amount * 100) / 100,
      currency: payload.currency || 'INR',
      description: (payload.description || 'Payment request via FinancialFree').trim().slice(0, 240),
      status: 'Pending',
      share_id: shareCreated.shareId,
      share_url: `${this.resolveShareBaseUrl()}/pay/${reference}`,
      idempotency_key: payload.idempotencyKey,
      expires_at: expiresAt,
      created_at: nowIso,
      updated_at: nowIso
    };

    this.data.payment_requests.unshift(record);
    this.recordAuditLog(user.id, user.email, 'PAYMENT_REQUEST_CREATED', 'payment_request', record.id, `Created ${reference} for ₹${record.amount}`);
    this.saveToFile();
    firestoreRest.setDoc('payment_requests', record.id, record).catch(() => {});
    return record;
  }

  public getPaymentRequests(userId: string, role?: string): PaymentRequest[] {
    this.expireStalePaymentRequests();
    const list = this.data.payment_requests || [];
    if (role === 'admin') {
      return list.slice().sort((a, b) => Date.parse(b.created_at) - Date.parse(a.created_at));
    }
    return list
      .filter(r => r.user_id === userId)
      .sort((a, b) => Date.parse(b.created_at) - Date.parse(a.created_at));
  }

  public getPaymentRequestByRef(reference: string, requester?: User | null): PaymentRequest | null {
    this.expireStalePaymentRequests();
    const clean = (reference || '').trim().toUpperCase();
    const found = (this.data.payment_requests || []).find(
      r => r.reference.toUpperCase() === clean || r.id.toUpperCase() === clean
    );
    if (!found) return null;

    if (requester && (requester.role === 'admin' || requester.id === found.user_id)) {
      return found;
    }

    // Sanitized public payer view without exposing private phone/idempotency metadata
    return {
      ...found,
      recipient_phone: undefined,
      idempotency_key: undefined
    };
  }

  public updatePaymentRequestStatus(
    reference: string,
    actor: User | null,
    payload: {
      status: PaymentRequestStatus;
      upiAppPackage?: string;
      upiTxnRef?: string;
      upiResponseCode?: string;
      statusNote?: string;
    }
  ): PaymentRequest {
    this.expireStalePaymentRequests();
    const clean = (reference || '').trim().toUpperCase();
    const record = (this.data.payment_requests || []).find(
      r => r.reference.toUpperCase() === clean || r.id.toUpperCase() === clean
    );
    if (!record) throw new Error('Payment request not found.');
    if (record.status === 'Expired') throw new Error('This payment request has expired.');
    if (record.status === 'Cancelled') throw new Error('This payment request has been cancelled.');

    const nextStatus = payload.status;
    const isOwnerOrAdmin = Boolean(actor && (actor.role === 'admin' || actor.id === record.user_id));

    if (nextStatus === 'Completed' && !isOwnerOrAdmin) {
      throw new Error('Forbidden: Only the request creator or an administrator can confirm completion without external PSP webhook verification.');
    }
    if (nextStatus === 'Cancelled' && !isOwnerOrAdmin && payload.upiResponseCode !== 'USER_CANCELLED') {
      throw new Error('Forbidden: Only the request creator or an administrator can cancel this payment request.');
    }

    const nowIso = new Date().toISOString();
    record.status = nextStatus;
    if (payload.upiAppPackage) record.upi_app_package = payload.upiAppPackage;
    if (payload.upiTxnRef) record.upi_txn_ref = payload.upiTxnRef;
    if (payload.upiResponseCode) record.upi_response_code = payload.upiResponseCode;
    if (payload.statusNote) record.status_note = payload.statusNote.slice(0, 280);
    if (nextStatus === 'Completed') record.completed_at = nowIso;
    if (nextStatus === 'Cancelled') record.cancelled_at = nowIso;
    record.updated_at = nowIso;

    if (actor) {
      this.recordAuditLog(actor.id, actor.email, `PAYMENT_REQUEST_${nextStatus.toUpperCase()}`, 'payment_request', record.id, `${record.reference} -> ${nextStatus}`);
    }

    this.saveToFile();
    firestoreRest.setDoc('payment_requests', record.id, record).catch(() => {});
    return record;
  }

  // ================= ADMIN BROADCAST NOTIFICATIONS & AUDIT / SUPPORT / CRASH OPS =================
  public recordAuditLog(
    actorId: string,
    actorEmail: string,
    action: string,
    targetType: AdminAuditLog['target_type'],
    targetId?: string,
    summary?: string
  ): AdminAuditLog {
    if (!this.data.audit_logs) this.data.audit_logs = [];
    const entry: AdminAuditLog = {
      id: `audit_${Date.now()}_${crypto.randomBytes(3).toString('hex')}`,
      actor_id: actorId,
      actor_email: actorEmail,
      action,
      target_type: targetType,
      target_id: targetId,
      summary: summary || action,
      created_at: new Date().toISOString()
    };
    this.data.audit_logs.unshift(entry);
    if (this.data.audit_logs.length > 500) {
      this.data.audit_logs = this.data.audit_logs.slice(0, 500);
    }
    firestoreRest.setDoc('admin_audit_logs', entry.id, entry).catch(() => {});
    return entry;
  }

  public getAuditLogs(): AdminAuditLog[] {
    return (this.data.audit_logs || []).slice(0, 200);
  }

  public createCrashReport(payload: Partial<CrashReport>, userId?: string): CrashReport {
    if (!this.data.crash_reports) this.data.crash_reports = [];
    const entry: CrashReport = {
      id: `crash_${Date.now()}_${crypto.randomBytes(3).toString('hex')}`,
      user_id: userId,
      app_version: payload.app_version || '6.6.0',
      platform: payload.platform === 'android' ? 'android' : 'web',
      device_info: payload.device_info,
      route: payload.route,
      message: (payload.message || 'Unknown error').slice(0, 500),
      stack: payload.stack ? payload.stack.slice(0, 2000) : undefined,
      status: 'open',
      created_at: new Date().toISOString()
    };
    this.data.crash_reports.unshift(entry);
    if (this.data.crash_reports.length > 200) {
      this.data.crash_reports = this.data.crash_reports.slice(0, 200);
    }
    this.saveToFile();
    firestoreRest.setDoc('crash_reports', entry.id, entry).catch(() => {});
    return entry;
  }

  public getCrashReports(): CrashReport[] {
    return (this.data.crash_reports || []).slice(0, 100);
  }

  public updateCrashReportStatus(id: string, status: CrashReport['status'], actor: User): CrashReport {
    const item = (this.data.crash_reports || []).find(c => c.id === id);
    if (!item) throw new Error('Crash report not found');
    item.status = status;
    this.recordAuditLog(actor.id, actor.email, 'CRASH_REPORT_UPDATED', 'system', id, `Crash ${id} -> ${status}`);
    this.saveToFile();
    firestoreRest.setDoc('crash_reports', item.id, item).catch(() => {});
    return item;
  }

  public createSupportTicket(user: User, payload: { subject: string; category?: SupportTicket['category']; message: string }): SupportTicket {
    if (!this.data.support_tickets) this.data.support_tickets = [];
    const nowIso = new Date().toISOString();
    const ticket: SupportTicket = {
      id: `tkt_${Date.now()}_${crypto.randomBytes(3).toString('hex')}`,
      user_id: user.id,
      user_email: user.email,
      subject: payload.subject.trim().slice(0, 140),
      category: payload.category || 'other',
      message: payload.message.trim().slice(0, 1500),
      status: 'open',
      created_at: nowIso,
      updated_at: nowIso
    };
    this.data.support_tickets.unshift(ticket);
    this.saveToFile();
    firestoreRest.setDoc('support_tickets', ticket.id, ticket).catch(() => {});
    return ticket;
  }

  public getSupportTickets(user: User): SupportTicket[] {
    const all = this.data.support_tickets || [];
    if (user.role === 'admin') return all;
    return all.filter(t => t.user_id === user.id);
  }

  public updateSupportTicket(id: string, actor: User, updates: { status?: SupportTicket['status']; admin_note?: string }): SupportTicket {
    const ticket = (this.data.support_tickets || []).find(t => t.id === id);
    if (!ticket) throw new Error('Support ticket not found');
    if (updates.status) ticket.status = updates.status;
    if (updates.admin_note !== undefined) ticket.admin_note = updates.admin_note.trim().slice(0, 500);
    ticket.updated_at = new Date().toISOString();
    this.recordAuditLog(actor.id, actor.email, 'SUPPORT_TICKET_UPDATED', 'ticket', id, `Ticket ${id} -> ${ticket.status}`);
    this.saveToFile();
    firestoreRest.setDoc('support_tickets', ticket.id, ticket).catch(() => {});
    return ticket;
  }

  // ================= FCM TOKEN & APP SETTINGS =================
  public registerFcmToken(userId: string, token: string, platform: 'android' | 'web' = 'android', deviceLabel?: string): FcmTokenRecord {
    const cleanToken = (token || '').trim();
    if (!cleanToken || cleanToken.length < 16) {
      throw new Error('A valid FCM registration token is required.');
    }
    if (!this.data.fcm_tokens) {
      this.data.fcm_tokens = [];
    }
    const nowIso = new Date().toISOString();
    const existing = this.data.fcm_tokens.find(t => t.token === cleanToken);
    if (existing) {
      existing.user_id = userId;
      existing.platform = platform;
      existing.device_label = deviceLabel?.trim().slice(0, 80) || existing.device_label;
      existing.updated_at = nowIso;
      this.saveToFile();
      firestoreRest.setDoc('fcm_tokens', existing.id, existing).catch(() => {});
      return existing;
    }
    const record: FcmTokenRecord = {
      id: `fcm_${crypto.randomBytes(6).toString('hex')}`,
      user_id: userId,
      token: cleanToken,
      platform,
      device_label: deviceLabel?.trim().slice(0, 80),
      created_at: nowIso,
      updated_at: nowIso
    };
    this.data.fcm_tokens.push(record);
    this.saveToFile();
    firestoreRest.setDoc('fcm_tokens', record.id, record).catch(() => {});
    return record;
  }

  public removeFcmToken(userId: string, token: string): boolean {
    if (!this.data.fcm_tokens) return false;
    const cleanToken = (token || '').trim();
    const idx = this.data.fcm_tokens.findIndex(t => t.token === cleanToken && t.user_id === userId);
    if (idx === -1) return false;
    const [removed] = this.data.fcm_tokens.splice(idx, 1);
    this.saveToFile();
    firestoreRest.deleteDoc('fcm_tokens', removed.id).catch(() => {});
    return true;
  }

  public getAppSettings(): AppSettings {
    if (!this.data.app_settings) {
      return {
        supportEmail: 'startup.cheetaiaistudio.com@gmail.com',
        registrationMode: 'approval_required',
        maintenanceBanner: '',
        allowPublicShares: true,
        updatedAt: new Date().toISOString()
      };
    }
    return this.data.app_settings;
  }

  public updateAppSettings(updates: Partial<AppSettings>, actor: User): AppSettings {
    const current = this.getAppSettings();
    const nextEmail = typeof updates.supportEmail === 'string' && updates.supportEmail.trim()
      ? updates.supportEmail.trim().slice(0, 120)
      : current.supportEmail;
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(nextEmail)) {
      throw new Error('Please provide a valid support email address.');
    }
    const nextMode = updates.registrationMode === 'auto_approve' || updates.registrationMode === 'approval_required'
      ? updates.registrationMode
      : current.registrationMode;
    const nextSettings: AppSettings = {
      supportEmail: nextEmail,
      registrationMode: nextMode,
      maintenanceBanner: typeof updates.maintenanceBanner === 'string'
        ? updates.maintenanceBanner.trim().slice(0, 240)
        : current.maintenanceBanner,
      allowPublicShares: updates.allowPublicShares !== undefined
        ? Boolean(updates.allowPublicShares)
        : current.allowPublicShares,
      updatedAt: new Date().toISOString(),
      updatedBy: actor.email
    };
    this.data.app_settings = nextSettings;
    this.recordAuditLog(actor.id, actor.email, 'APP_SETTINGS_UPDATED', 'system', 'global', `Updated app settings (mode: ${nextSettings.registrationMode})`);
    this.saveToFile();
    firestoreRest.setDoc('app_settings', 'global', nextSettings).catch(() => {});
    return nextSettings;
  }

  public getAdminOverview(): AdminOverviewMetrics {
    this.expireStalePaymentRequests();
    const users = this.data.users || [];
    const prs = this.data.payment_requests || [];
    const txs = this.data.transactions || [];
    const shopping = this.data.shopping_spends || [];
    const thirtyDaysAgo = Date.now() - 30 * 24 * 60 * 60 * 1000;
    const activeUsers = users.filter(u => {
      const ts = Date.parse(u.last_active_at || u.updated_at || u.created_at || '');
      return Number.isFinite(ts) && ts >= thirtyDaysAgo;
    }).length;
    const totalGivenVolume = txs
      .filter(t => t.transaction_type === 'given')
      .reduce((sum, t) => sum + (Number(t.amount) || 0), 0);
    const totalReturnedVolume = txs
      .filter(t => t.transaction_type === 'returned')
      .reduce((sum, t) => sum + (Number(t.amount) || 0), 0);
    const totalShoppingVolume = shopping.reduce((sum, s) => sum + (Number(s.amount) || 0), 0);
    return {
      totalUsers: users.length,
      activeUsers,
      pendingUsers: users.filter(u => u.approval_status === 'pending').length,
      approvedUsers: users.filter(u => u.approval_status !== 'pending' && u.approval_status !== 'rejected').length,
      totalPeople: (this.data.people || []).length,
      totalTransactions: txs.length,
      totalGivenVolume,
      totalReturnedVolume,
      totalPendingVolume: Math.max(0, totalGivenVolume - totalReturnedVolume),
      totalShoppingVolume,
      totalPaymentRequests: prs.length,
      pendingPaymentRequests: prs.filter(r => r.status === 'Pending' || r.status === 'Processing').length,
      completedPaymentRequests: prs.filter(r => r.status === 'Completed').length,
      totalNotifications: (this.data.notifications || []).length,
      openTickets: (this.data.support_tickets || []).filter(t => t.status !== 'resolved').length,
      openCrashReports: (this.data.crash_reports || []).filter(c => c.status !== 'resolved').length,
      releaseVersion: '6.6.0',
      releaseVersionCode: 60600
    };
  }

  public createAdminNotification(payload: {
    title: string;
    body: string;
    category?: NotificationCategory;
    targetUserId?: string;
    soundType?: 'notification' | 'payment-given' | 'payment-returned' | 'none';
    priority?: 'normal' | 'high';
    includeApkUpdate?: boolean;
    apkDownloadUrl?: string;
    imageUrl?: string;
    destinationScreen?: string;
    scheduledAt?: string;
    expiresAt?: string;
    isDraft?: boolean;
    lockScreenSensitive?: boolean;
    senderName?: string;
    senderId?: string;
  }): AdminNotification {
    if (!this.data.notifications) {
      this.data.notifications = [];
    }
    const cleanTarget = payload.targetUserId && payload.targetUserId.trim() ? payload.targetUserId.trim() : 'all';
    const targetedCount = cleanTarget === 'all' ? this.data.users.length : 1;
    const notif: AdminNotification = {
      id: `notif_${Date.now()}_${Math.random().toString(36).substring(2, 7)}`,
      title: payload.title.trim().slice(0, 140),
      body: payload.body.trim().slice(0, 600),
      category: payload.category || (payload.includeApkUpdate ? 'app_update' : 'alert'),
      targetUserId: cleanTarget,
      soundType: payload.soundType || 'notification',
      priority: payload.priority === 'high' ? 'high' : 'normal',
      includeApkUpdate: Boolean(payload.includeApkUpdate),
      apkDownloadUrl: payload.includeApkUpdate ? (payload.apkDownloadUrl || '/api/download-apk') : undefined,
      imageUrl: payload.imageUrl?.trim() || undefined,
      destinationScreen: payload.destinationScreen?.trim() || undefined,
      scheduledAt: payload.scheduledAt || undefined,
      expiresAt: payload.expiresAt || undefined,
      isDraft: Boolean(payload.isDraft),
      lockScreenSensitive: Boolean(payload.lockScreenSensitive),
      deliveryStats: { targetedCount, readCount: 0 },
      senderName: payload.senderName || 'FinancialFree Admin',
      senderId: payload.senderId,
      readBy: [],
      createdAt: new Date().toISOString()
    };

    this.data.notifications.unshift(notif);
    if (this.data.notifications.length > 250) {
      this.data.notifications = this.data.notifications.slice(0, 250);
    }
    if (payload.senderId) {
      this.recordAuditLog(payload.senderId, payload.senderName || 'admin', 'NOTIFICATION_PUBLISHED', 'notification', notif.id, notif.title);
    }
    this.saveToFile();
    firestoreRest.setDoc('app_notifications', notif.id, notif).catch(() => {});
    return notif;
  }

  public async getNotificationsForUser(userId: string, isAdmin: boolean = false): Promise<AdminNotification[]> {
    if (!this.data.notifications) {
      this.data.notifications = [];
    }
    try {
      const cloudNotifs = (await firestoreRest.getCollection('app_notifications')) as AdminNotification[];
      if (Array.isArray(cloudNotifs) && cloudNotifs.length > 0) {
        const existingMap = new Map(this.data.notifications.map(n => [n.id, n]));
        for (const cn of cloudNotifs) {
          if (cn && cn.id && !existingMap.has(cn.id)) {
            this.data.notifications.push(cn);
          }
        }
      }
    } catch {
      // ignore offline firestore fallback
    }

    const nowMs = Date.now();
    return this.data.notifications
      .filter(n => {
        if (!isAdmin) {
          if (n.isDraft) return false;
          if (n.scheduledAt && Date.parse(n.scheduledAt) > nowMs) return false;
          if (n.expiresAt && Date.parse(n.expiresAt) < nowMs) return false;
        }
        return isAdmin || !n.targetUserId || n.targetUserId === 'all' || n.targetUserId === userId;
      })
      .sort((a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime())
      .map(n => {
        const readBy = Array.isArray(n.readBy) ? n.readBy : [];
        return {
          ...n,
          deliveryStats: {
            targetedCount: n.targetUserId === 'all' ? this.data.users.length : 1,
            readCount: readBy.length
          },
          is_read: readBy.includes(userId)
        };
      });
  }

  public markNotificationRead(notificationId: string, userId: string): boolean {
    if (!this.data.notifications) return false;
    const item = this.data.notifications.find(n => n.id === notificationId);
    if (!item) return false;
    if (!Array.isArray(item.readBy)) item.readBy = [];
    if (!item.readBy.includes(userId)) {
      item.readBy.push(userId);
      if (item.deliveryStats) {
        item.deliveryStats.readCount = item.readBy.length;
      }
      this.saveToFile();
      firestoreRest.setDoc('app_notifications', item.id, item).catch(() => {});
    }
    return true;
  }
}

export const db = new DatabaseService();
