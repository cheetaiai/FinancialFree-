import { afterAll, beforeAll, describe, expect, it } from 'bun:test';
import fs from 'fs';
import os from 'os';
import path from 'path';
import http from 'http';

const testDataDir = fs.mkdtempSync(path.join(os.tmpdir(), 'ff-test-vault-'));
process.env.NODE_ENV = 'test';
process.env.FINANCIALFREE_DATA_DIR = testDataDir;
delete process.env.ADMIN_SETUP_KEY;

const { createApp } = await import('../server/app');

let server: http.Server;
let baseUrl = '';

let adminToken = '';
let userAToken = '';
let userBToken = '';
let userAPersonId = '';
let userATxId = '';
let userAReminderId = '';
let userASpendId = '';
let shareIdA = '';
let paymentReqRefA = '';

async function api(
  pathname: string,
  options: {
    method?: string;
    token?: string;
    body?: unknown;
    headers?: Record<string, string>;
  } = {}
) {
  const headers: Record<string, string> = {
    Accept: 'application/json',
    ...(options.body !== undefined ? { 'Content-Type': 'application/json' } : {}),
    ...(options.token ? { Authorization: `Bearer ${options.token}` } : {}),
    ...(options.headers || {})
  };

  const res = await fetch(`${baseUrl}${pathname}`, {
    method: options.method || 'GET',
    headers,
    body: options.body !== undefined ? JSON.stringify(options.body) : undefined
  });

  const text = await res.text();
  let json: any = null;
  try {
    json = text ? JSON.parse(text) : null;
  } catch {
    json = text;
  }

  return { status: res.status, headers: res.headers, json };
}

beforeAll(async () => {
  const app = createApp();
  server = http.createServer(app);
  await new Promise<void>((resolve) => {
    server.listen(0, '127.0.0.1', () => resolve());
  });
  const addr = server.address();
  if (!addr || typeof addr === 'string') {
    throw new Error('Failed to bind ephemeral test server');
  }
  baseUrl = `http://127.0.0.1:${addr.port}`;
});

afterAll(async () => {
  await new Promise<void>((resolve) => server.close(() => resolve()));
  fs.rmSync(testDataDir, { recursive: true, force: true });
});

describe('FinancialFree v6.6.0 API & Security Suite', () => {
  it('returns healthy v6.6.0 metadata from /api/health and digital asset links', async () => {
    const res = await api('/api/health');
    expect(res.status).toBe(200);
    expect(res.json.status).toBe('ok');
    expect(res.json.version).toBe('6.6.0');
    expect(res.json.versionCode).toBe(60600);

    const dal = await api('/.well-known/assetlinks.json');
    expect(dal.status).toBe(200);
    expect(Array.isArray(dal.json)).toBe(true);
    expect(dal.json[0]?.target?.package_name).toBe('com.financialfree.app');
  });

  it('enforces strict CORS allowlist on preflight requests', async () => {
    const allowed = await api('/api/health', {
      method: 'OPTIONS',
      headers: { Origin: 'https://financialsfree.vercel.app' }
    });
    expect(allowed.status).toBe(204);
    expect(allowed.headers.get('access-control-allow-origin')).toBe('https://financialsfree.vercel.app');
    expect(allowed.headers.get('vary')).toContain('Origin');

    const denied = await api('/api/health', {
      method: 'OPTIONS',
      headers: { Origin: 'https://evil.example' }
    });
    expect(denied.status).toBe(403);
  });

  it('supports atomic one-time admin bootstrap claim and blocks duplicate claims', async () => {
    const before = await api('/api/auth/admin-setup-status');
    expect(before.status).toBe(200);
    expect(before.json.requiresAdminClaim).toBe(true);
    expect(before.json.unclaimedAdminEmails.length).toBeGreaterThan(0);

    const targetEmail = before.json.unclaimedAdminEmails[0];
    const claimRes = await api('/api/auth/claim-admin', {
      method: 'POST',
      body: { email: targetEmail, password: 'TestAdminVault#650' }
    });
    expect(claimRes.status).toBe(201);
    expect(typeof claimRes.json.token).toBe('string');
    expect(claimRes.json.user.role).toBe('admin');
    adminToken = claimRes.json.token;

    const after = await api('/api/auth/admin-setup-status');
    expect(after.status).toBe(200);
    expect(after.json.requiresAdminClaim).toBe(false);

    const secondClaim = await api('/api/auth/claim-admin', {
      method: 'POST',
      body: { email: targetEmail, password: 'AnotherPassword#999' }
    });
    expect(secondClaim.status).toBe(409);
  });

  it('rejects unauthenticated requests on all protected endpoints', async () => {
    const endpoints = [
      '/api/people',
      '/api/transactions',
      '/api/reminders',
      '/api/shopping-spends',
      '/api/payment-requests',
      '/api/backup/cloud-status',
      '/api/analytics/dashboard'
    ];
    for (const ep of endpoints) {
      const res = await api(ep);
      expect(res.status).toBe(401);
    }

    const shareCreate = await api('/api/share/create', {
      method: 'POST',
      body: { personName: 'Unauth' }
    });
    expect(shareCreate.status).toBe(401);
  });

  it('enforces approval workflow, OTP verification fail-closed checks, and multi-tenant user setup', async () => {
    // Register User A via public registration (should enter pending_approval)
    const regA = await api('/api/auth/register', {
      method: 'POST',
      body: { email: 'usera@financialfree.test', password: 'UserAPass#650', name: 'User Alpha' }
    });
    expect(regA.status).toBe(201);
    expect(regA.json.requires_approval).toBe(true);

    // Login while pending must fail with 403
    const pendingLogin = await api('/api/auth/login', {
      method: 'POST',
      body: { email: 'usera@financialfree.test', password: 'UserAPass#650' }
    });
    expect(pendingLogin.status).toBe(403);

    // Admin approves User A
    const fastApprove = await api('/api/auth/fast-track-approval', {
      method: 'POST',
      token: adminToken,
      body: { email: 'usera@financialfree.test' }
    });
    expect(fastApprove.status).toBe(200);
    userAToken = fastApprove.json.token;

    // OTP fail-closed check: fake hardcoded OTP codes must be rejected
    const badOtp = await api('/api/auth/verify-email', {
      method: 'POST',
      token: userAToken,
      body: { code: '123456' }
    });
    expect(badOtp.status).toBe(400);

    // Request real verification code and verify with it
    const sendOtp = await api('/api/auth/send-verification-code', {
      method: 'POST',
      token: userAToken
    });
    expect(sendOtp.status).toBe(200);
    expect(typeof sendOtp.json.code).toBe('string');

    const goodOtp = await api('/api/auth/verify-email', {
      method: 'POST',
      token: userAToken,
      body: { code: sendOtp.json.code }
    });
    expect(goodOtp.status).toBe(200);
    expect(goodOtp.json.success).toBe(true);

    // Admin creates User B directly and logs User B in
    const createB = await api('/api/admin/users', {
      method: 'POST',
      token: adminToken,
      body: { email: 'userb@financialfree.test', password: 'UserBPass#650', name: 'User Beta', role: 'user' }
    });
    expect(createB.status).toBe(201);

    const loginB = await api('/api/auth/login', {
      method: 'POST',
      body: { email: 'userb@financialfree.test', password: 'UserBPass#650' }
    });
    expect(loginB.status).toBe(200);
    userBToken = loginB.json.token;
  });

  it('prevents cross-tenant access (IDOR) across people, transactions, reminders, spends, shares, and payment requests', async () => {
    // User A creates a person, transaction, reminder, and shopping spend
    const pRes = await api('/api/people', {
      method: 'POST',
      token: userAToken,
      body: { full_name: 'Vikram Private Contact', phone_number: '9998887776', category: 'friends' }
    });
    expect(pRes.status).toBe(201);
    userAPersonId = pRes.json.id;

    const txRes = await api('/api/transactions', {
      method: 'POST',
      token: userAToken,
      body: {
        person_id: userAPersonId,
        amount: 4500,
        transaction_type: 'given',
        transaction_date: '2026-12-05',
        payment_method: 'UPI',
        purpose: 'Travel advance'
      }
    });
    expect(txRes.status).toBe(201);
    userATxId = txRes.json.id;

    const remRes = await api('/api/reminders', {
      method: 'POST',
      token: userAToken,
      body: { person_id: userAPersonId, reminder_date: '2026-12-20', note: 'Follow up', amount: 4500 }
    });
    expect(remRes.status).toBe(201);
    userAReminderId = remRes.json.id;

    const spendRes = await api('/api/shopping-spends', {
      method: 'POST',
      token: userAToken,
      body: { id: 'spend_test_a_1', date: '2026-12-05', shop_name: 'Fresh Mart', item_name: 'Groceries', amount: 640, payment_method: 'upi' }
    });
    expect(spendRes.status).toBe(201);
    userASpendId = spendRes.json.id;

    // User B list endpoints must NOT return User A's records
    const listBPeople = await api('/api/people', { token: userBToken });
    expect(listBPeople.status).toBe(200);
    expect(listBPeople.json.some((p: any) => p.id === userAPersonId)).toBe(false);

    const listBSpends = await api('/api/shopping-spends', { token: userBToken });
    expect(listBSpends.status).toBe(200);
    expect(listBSpends.json.some((s: any) => s.id === userASpendId)).toBe(false);

    // User B direct access/mutations against User A's IDs must fail with 403/404
    const getPersonB = await api(`/api/people/${userAPersonId}`, { token: userBToken });
    expect([403, 404]).toContain(getPersonB.status);

    const delPersonB = await api(`/api/people/${userAPersonId}`, { method: 'DELETE', token: userBToken });
    expect([403, 404]).toContain(delPersonB.status);

    const txAsB = await api('/api/transactions', {
      method: 'POST',
      token: userBToken,
      body: { person_id: userAPersonId, amount: 100, transaction_type: 'given', transaction_date: '2026-12-05' }
    });
    expect([403, 404]).toContain(txAsB.status);

    const updTxB = await api(`/api/transactions/${userATxId}`, {
      method: 'PUT',
      token: userBToken,
      body: { amount: 1 }
    });
    expect([403, 404]).toContain(updTxB.status);

    const delRemB = await api(`/api/reminders/${userAReminderId}`, { method: 'DELETE', token: userBToken });
    expect([403, 404]).toContain(delRemB.status);

    const delSpendB = await api(`/api/shopping-spends/${userASpendId}`, { method: 'DELETE', token: userBToken });
    expect([403, 404]).toContain(delSpendB.status);

    const shareAFromB = await api('/api/share/create', {
      method: 'POST',
      token: userBToken,
      body: { personId: userAPersonId, personName: 'Tamper' }
    });
    expect([403, 404]).toContain(shareAFromB.status);

    const prAFromB = await api('/api/payment-requests', {
      method: 'POST',
      token: userBToken,
      body: { personId: userAPersonId, recipientName: 'Tamper', amount: 500 }
    });
    expect([403, 404]).toContain(prAFromB.status);
  });

  it('enforces RBAC on all admin-only routes', async () => {
    const checks: Array<{ method: string; path: string }> = [
      { method: 'GET', path: '/api/admin/users' },
      { method: 'POST', path: '/api/admin/clean-orphaned' },
      { method: 'POST', path: '/api/backup/reset' },
      { method: 'POST', path: '/api/database/sync' },
      { method: 'GET', path: '/api/git/status' },
      { method: 'POST', path: '/api/admin/notifications' },
      { method: 'GET', path: '/api/admin/settings' },
      { method: 'PUT', path: '/api/admin/settings' }
    ];

    for (const c of checks) {
      const res = await api(c.path, { method: c.method, token: userAToken });
      expect(res.status).toBe(403);
    }

    const adminUsersRes = await api('/api/admin/users', { token: adminToken });
    expect(adminUsersRes.status).toBe(200);
    expect(Array.isArray(adminUsersRes.json.users)).toBe(true);
  });

  it('returns canonical snake_case dashboard analytics scoped to the signed-in user', async () => {
    const dashA = await api('/api/analytics/dashboard', { token: userAToken });
    expect(dashA.status).toBe(200);
    expect(dashA.json.total_given).toBe(4500);
    expect(dashA.json.total_returned).toBe(0);
    expect(dashA.json.total_pending).toBe(4500);
    expect(dashA.json.people_count).toBe(1);

    const dashB = await api('/api/analytics/dashboard', { token: userBToken });
    expect(dashB.status).toBe(200);
    expect(dashB.json.total_given).toBe(0);
    expect(dashB.json.people_count).toBe(0);
  });

  it('handles expiring public share links and tracked payment requests without auto-completing on open', async () => {
    const shareRes = await api('/api/share/create', {
      method: 'POST',
      token: userAToken,
      body: {
        personId: userAPersonId,
        personName: 'Vikram Private Contact',
        totalGiven: 4500,
        totalReturned: 0,
        netBalance: 4500
      }
    });
    expect(shareRes.status).toBe(201);
    shareIdA = shareRes.json.shareId;

    const getShare = await api(`/api/share/${shareIdA}`);
    expect(getShare.status).toBe(200);
    expect(getShare.json.isExpired).toBe(false);
    expect(getShare.json.netBalance).toBe(4500);

    // Create payment request
    const prCreate = await api('/api/payment-requests', {
      method: 'POST',
      token: userAToken,
      body: {
        personId: userAPersonId,
        recipientName: 'User Alpha',
        recipientUpiId: 'useralpha@okaxis',
        amount: 4500,
        description: 'Travel advance repayment',
        idempotencyKey: 'idem_pr_alpha_1'
      }
    });
    expect(prCreate.status).toBe(201);
    paymentReqRefA = prCreate.json.paymentRequest.reference;
    expect(prCreate.json.paymentRequest.status).toBe('Pending');

    // Duplicate idempotency key returns same reference without duplicate record
    const prDup = await api('/api/payment-requests', {
      method: 'POST',
      token: userAToken,
      body: {
        personId: userAPersonId,
        recipientName: 'User Alpha',
        recipientUpiId: 'useralpha@okaxis',
        amount: 4500,
        idempotencyKey: 'idem_pr_alpha_1'
      }
    });
    expect(prDup.json.paymentRequest.reference).toBe(paymentReqRefA);

    // Opening public payment request link stays Pending & masks private phone
    const publicPr = await api(`/api/payment-requests/${paymentReqRefA}`);
    expect(publicPr.status).toBe(200);
    expect(publicPr.json.paymentRequest.status).toBe('Pending');
    expect(publicPr.json.paymentRequest.recipient_phone).toBeUndefined();

    // Unauthenticated payer cannot force Completed
    const unauthComplete = await api(`/api/payment-requests/${paymentReqRefA}/status`, {
      method: 'PATCH',
      body: { status: 'Completed' }
    });
    expect(unauthComplete.status).toBe(403);

    // Payer handoff transitions Pending -> Processing -> Unverified
    const procRes = await api(`/api/payment-requests/${paymentReqRefA}/status`, {
      method: 'PATCH',
      body: { status: 'Processing', statusNote: 'Launched external UPI app' }
    });
    expect(procRes.status).toBe(200);
    expect(procRes.json.paymentRequest.status).toBe('Processing');

    const unverifiedRes = await api(`/api/payment-requests/${paymentReqRefA}/status`, {
      method: 'PATCH',
      body: { status: 'Unverified', upiResponseCode: 'SUBMITTED_UNVERIFIED' }
    });
    expect(unverifiedRes.status).toBe(200);
    expect(unverifiedRes.json.paymentRequest.status).toBe('Unverified');

    // Owner cancels request cleanly
    const cancelRes = await api(`/api/payment-requests/${paymentReqRefA}/cancel`, {
      method: 'POST',
      token: userAToken,
      body: { reason: 'Settled in cash instead' }
    });
    expect(cancelRes.status).toBe(200);
    expect(cancelRes.json.paymentRequest.status).toBe('Cancelled');
  });

  it('enforces sliding-window auth rate limiting with 429 and Retry-After', async () => {
    let saw429 = false;
    let retryAfterHeader = '';
    for (let i = 0; i < 25; i++) {
      const res = await api('/api/auth/login', {
        method: 'POST',
        headers: { 'x-test-ratelimit': '1', 'x-forwarded-for': '203.0.113.77' },
        body: { email: 'nonexistent@financialfree.test', password: 'WrongPassword1' }
      });
      if (res.status === 429) {
        saw429 = true;
        retryAfterHeader = res.headers.get('retry-after') || '';
        break;
      }
    }
    expect(saw429).toBe(true);
    expect(Number(retryAfterHeader)).toBeGreaterThanOrEqual(1);
  });

  it('supports person edits, repayments, transaction edits/deletion, reminder status, and search filters', async () => {
    const updPerson = await api(`/api/people/${userAPersonId}`, {
      method: 'PUT',
      token: userAToken,
      body: { full_name: 'Vikram Verified Contact', notes: 'Primary travel partner' }
    });
    expect(updPerson.status).toBe(200);
    expect(updPerson.json.full_name).toBe('Vikram Verified Contact');

    // Over-repayment guard (> 4500 balance) must reject with 400
    const overReturn = await api('/api/transactions', {
      method: 'POST',
      token: userAToken,
      body: { person_id: userAPersonId, amount: 9000, transaction_type: 'returned', transaction_date: '2026-12-05', payment_method: 'UPI' }
    });
    expect(overReturn.status).toBe(400);

    // Partial repayment (1500) succeeds and updates balance to 3000
    const partReturn = await api('/api/transactions', {
      method: 'POST',
      token: userAToken,
      body: { person_id: userAPersonId, amount: 1500, transaction_type: 'returned', transaction_date: '2026-12-05', payment_method: 'UPI' }
    });
    expect(partReturn.status).toBe(201);

    const txSearch = await api('/api/transactions?search=Vikram', { token: userAToken });
    expect(txSearch.status).toBe(200);
    expect(txSearch.json.length).toBeGreaterThanOrEqual(2);

    const updTx = await api(`/api/transactions/${partReturn.json.id}`, {
      method: 'PUT',
      token: userAToken,
      body: { amount: 2000, notes: 'Updated repayment note' }
    });
    expect(updTx.status).toBe(200);
    expect(updTx.json.amount).toBe(2000);

    const dashAfter = await api('/api/analytics/dashboard', { token: userAToken });
    expect(dashAfter.status).toBe(200);
    expect(dashAfter.json.total_pending).toBe(2500);

    const remStatus = await api(`/api/reminders/${userAReminderId}/status`, {
      method: 'PATCH',
      token: userAToken,
      body: { status: 'completed' }
    });
    expect(remStatus.status).toBe(200);

    const delTx = await api(`/api/transactions/${partReturn.json.id}`, {
      method: 'DELETE',
      token: userAToken
    });
    expect(delTx.status).toBe(200);
  });

  it('supports periods, monthly/yearly/FY analytics, weekly report, database integrity, and backup export/import', async () => {
    const periods = await api('/api/analytics/periods', { token: userAToken });
    expect(periods.status).toBe(200);

    const monthly = await api('/api/analytics/monthly?year=2026&month=12', { token: userAToken });
    expect(monthly.status).toBe(200);

    const yearly = await api('/api/analytics/yearly?year=2026', { token: userAToken });
    expect(yearly.status).toBe(200);

    const fy = await api('/api/analytics/financial-year?fy=2026-2027', { token: userAToken });
    expect(fy.status).toBe(200);

    const weekly = await api('/api/reports/weekly-summary', { token: userAToken });
    expect(weekly.status).toBe(200);

    const weeklyEmail = await api('/api/reports/send-weekly-email', {
      method: 'POST',
      token: userAToken,
      body: { recipientEmail: 'usera@financialfree.test' }
    });
    expect(weeklyEmail.status).toBe(200);
    expect(weeklyEmail.json.success).toBe(true);
    expect(weeklyEmail.json.emailPreview.subject).toContain('FinancialFree');

    const dbStatus = await api('/api/database/status', { token: userAToken });
    expect(dbStatus.status).toBe(200);
    expect(dbStatus.json.status).toBe('online');

    const integrity = await api('/api/database/integrity-check', { token: userAToken });
    expect(integrity.status).toBe(200);

    const exported = await api('/api/backup/export', { token: userAToken });
    expect(exported.status).toBe(200);
    expect(Array.isArray(exported.json.people)).toBe(true);
    expect(exported.json.people.some((p: any) => p.id === userAPersonId)).toBe(true);

    const imported = await api('/api/backup/import', {
      method: 'POST',
      token: userAToken,
      body: exported.json
    });
    expect(imported.status).toBe(200);
    expect(imported.json.success).toBe(true);
  });

  it('supports admin notifications, read state, crash reports, support tickets, audit logs, and app update endpoints', async () => {
    const notifCreate = await api('/api/admin/notifications', {
      method: 'POST',
      token: adminToken,
      body: {
        title: 'Scheduled Maintenance Notice',
        body: 'FinancialFree v6.6.0 sync service verified cleanly.',
        category: 'announcements',
        targetUserId: 'all',
        priority: 'normal'
      }
    });
    expect(notifCreate.status).toBe(201);
    const notifId = notifCreate.json.notification.id;

    const userNotifs = await api('/api/notifications', { token: userAToken });
    expect(userNotifs.status).toBe(200);
    expect(userNotifs.json.notifications.some((n: any) => n.id === notifId)).toBe(true);

    const markRead = await api(`/api/notifications/${notifId}/read`, {
      method: 'POST',
      token: userAToken
    });
    expect(markRead.status).toBe(200);
    expect(markRead.json.success).toBe(true);

    const crashRes = await api('/api/crash-reports', {
      method: 'POST',
      token: userAToken,
      body: { message: 'Handled network timeout test', appVersion: '6.6.0', platform: 'web' }
    });
    expect(crashRes.status).toBe(201);

    const adminCrashes = await api('/api/admin/crash-reports', { token: adminToken });
    expect(adminCrashes.status).toBe(200);
    expect(adminCrashes.json.reports.length).toBeGreaterThanOrEqual(1);

    const ticketRes = await api('/api/support/tickets', {
      method: 'POST',
      token: userAToken,
      body: { subject: 'UPI chooser verification', message: 'Testing support ticket flow' }
    });
    expect(ticketRes.status).toBe(201);

    const adminOverview = await api('/api/admin/overview', { token: adminToken });
    expect(adminOverview.status).toBe(200);
    expect(typeof adminOverview.json.activeUsers).toBe('number');
    expect(typeof adminOverview.json.totalGivenVolume).toBe('number');
    expect(typeof adminOverview.json.totalPendingVolume).toBe('number');
    expect(typeof adminOverview.json.totalShoppingVolume).toBe('number');

    const getSettings = await api('/api/admin/settings', { token: adminToken });
    expect(getSettings.status).toBe(200);
    expect(getSettings.json.settings.registrationMode).toBe('approval_required');

    const updSettings = await api('/api/admin/settings', {
      method: 'PUT',
      token: adminToken,
      body: { maintenanceBanner: 'Planned check', supportEmail: 'support@financialsfree.test', allowPublicShares: true }
    });
    expect(updSettings.status).toBe(200);
    expect(updSettings.json.settings.maintenanceBanner).toBe('Planned check');

    const fcmSave = await api('/api/notifications/fcm-token', {
      method: 'POST',
      token: userAToken,
      body: { token: 'fcm_test_token_1234567890abcdef', platform: 'android', deviceLabel: 'Pixel Test' }
    });
    expect(fcmSave.status).toBe(201);

    const fcmDel = await api('/api/notifications/fcm-token', {
      method: 'DELETE',
      token: userAToken,
      body: { token: 'fcm_test_token_1234567890abcdef' }
    });
    expect(fcmDel.status).toBe(200);
    expect(fcmDel.json.success).toBe(true);

    const prefsRes = await api('/api/auth/notification-preferences', {
      method: 'PUT',
      token: userAToken,
      body: { payments: true, reminders: false, security: true, announcements: true }
    });
    expect(prefsRes.status).toBe(200);
    expect(prefsRes.json.user.notification_preferences.reminders).toBe(false);

    const auditLogs = await api('/api/admin/audit-logs', { token: adminToken });
    expect(auditLogs.status).toBe(200);
    expect(Array.isArray(auditLogs.json.logs)).toBe(true);

    const updateInfo = await api('/api/app-update/info');
    expect(updateInfo.status).toBe(200);
    expect(updateInfo.json.latestVersion).toBe('6.6.0');

    const updateAck = await api('/api/app-update/acknowledge', { method: 'POST' });
    expect(updateAck.status).toBe(200);
    expect(updateAck.json.success).toBe(true);
  });

  it('supports profile update, forgot/reset password, change password, and own-account deletion', async () => {
    const profRes = await api('/api/auth/profile', {
      method: 'PUT',
      token: userBToken,
      body: { name: 'User Beta Updated', upi_id: 'userbeta@okicici' }
    });
    expect(profRes.status).toBe(200);
    expect(profRes.json.user.name).toBe('User Beta Updated');

    const forgotRes = await api('/api/auth/forgot-password', {
      method: 'POST',
      body: { email: 'userb@financialfree.test' }
    });
    expect(forgotRes.status).toBe(200);
    expect(typeof forgotRes.json.code).toBe('string');

    const resetRes = await api('/api/auth/reset-password', {
      method: 'POST',
      body: { email: 'userb@financialfree.test', code: forgotRes.json.code, newPassword: 'UserBReset#650' }
    });
    expect(resetRes.status).toBe(200);
    expect(resetRes.json.success).toBe(true);

    const reloginB = await api('/api/auth/login', {
      method: 'POST',
      body: { email: 'userb@financialfree.test', password: 'UserBReset#650' }
    });
    expect(reloginB.status).toBe(200);
    const freshTokenB = reloginB.json.token;

    const changePwd = await api('/api/auth/change-password', {
      method: 'POST',
      token: freshTokenB,
      body: { currentPassword: 'UserBReset#650', newPassword: 'UserBChanged#650' }
    });
    expect(changePwd.status).toBe(200);
    expect(changePwd.json.success).toBe(true);

    const delAcc = await api('/api/auth/account', {
      method: 'DELETE',
      token: freshTokenB
    });
    expect(delAcc.status).toBe(200);
    expect(delAcc.json.success).toBe(true);

    const deadLogin = await api('/api/auth/login', {
      method: 'POST',
      body: { email: 'userb@financialfree.test', password: 'UserBChanged#650' }
    });
    expect(deadLogin.status).toBe(401);
  });

  it('validates usernames, prevents duplicate usernames, and records terms acceptance on registration', async () => {
    const badUsername = await api('/api/auth/register', {
      method: 'POST',
      body: { email: 'baduser@financialfree.test', password: 'ValidPass#123', name: 'Bad', username: 'x!' }
    });
    expect(badUsername.status).toBe(400);

    const okReg = await api('/api/auth/register', {
      method: 'POST',
      body: { email: 'unique1@financialfree.test', password: 'ValidPass#123', name: 'Unique One', username: 'unique_ledger_1', termsAccepted: true }
    });
    expect(okReg.status).toBe(201);
    expect(okReg.json.user.username).toBe('unique_ledger_1');
    expect(typeof okReg.json.user.terms_accepted_at).toBe('string');

    const dupUsername = await api('/api/auth/register', {
      method: 'POST',
      body: { email: 'unique2@financialfree.test', password: 'ValidPass#123', name: 'Unique Two', username: 'UNIQUE_LEDGER_1', termsAccepted: true }
    });
    expect(dupUsername.status).toBe(400);
  });

  it('supports full CRUD lifecycle across people, reminders, and shopping tracker plus 404 checks', async () => {
    // People: Create -> Read -> Update -> Delete
    const createdPerson = await api('/api/people', {
      method: 'POST',
      token: userAToken,
      body: { full_name: 'CRUD Contact 660', mobile_number: '9999900660', notes: 'Initial note' }
    });
    expect(createdPerson.status).toBe(201);
    const pid = createdPerson.json.id;

    const readPerson = await api(`/api/people/${pid}`, { token: userAToken });
    expect(readPerson.status).toBe(200);
    expect(readPerson.json.person.full_name).toBe('CRUD Contact 660');

    const updPerson = await api(`/api/people/${pid}`, {
      method: 'PUT',
      token: userAToken,
      body: { full_name: 'CRUD Contact Updated', notes: 'Updated v6.6.0' }
    });
    expect(updPerson.status).toBe(200);
    expect(updPerson.json.full_name).toBe('CRUD Contact Updated');

    // Transaction: Create -> verify pending balance allows reminder
    const createdTx = await api('/api/transactions', {
      method: 'POST',
      token: userAToken,
      body: {
        person_id: pid,
        amount: 1000,
        transaction_type: 'given',
        transaction_date: '2026-12-20',
        payment_method: 'UPI',
        purpose: 'CRUD Loan'
      }
    });
    expect(createdTx.status).toBe(201);

    // Reminders: Create -> Read -> Update -> Delete
    const createdRem = await api('/api/reminders', {
      method: 'POST',
      token: userAToken,
      body: { person_id: pid, reminder_date: '2026-12-31', amount: 450, note: 'Original' }
    });
    expect(createdRem.status).toBe(201);
    const rid = createdRem.json.id;

    const updRem = await api(`/api/reminders/${rid}`, {
      method: 'PUT',
      token: userAToken,
      body: { amount: 500, note: 'Updated v6.6.0' }
    });
    expect(updRem.status).toBe(200);
    expect(updRem.json.note).toBe('Updated v6.6.0');

    const delRem = await api(`/api/reminders/${rid}`, { method: 'DELETE', token: userAToken });
    expect(delRem.status).toBe(200);

    // Shopping Tracker: Create -> Read -> Delete
    const createdSpend = await api('/api/shopping-spends', {
      method: 'POST',
      token: userAToken,
      body: { id: 'spend_crud_660', date: '2026-12-20', shop_name: 'Corner Store', item_name: 'CRUD Grocery Test', amount: 249.5, payment_method: 'upi' }
    });
    expect(createdSpend.status).toBe(201);
    const sid = createdSpend.json.id;

    const spendsList = await api('/api/shopping-spends', { token: userAToken });
    expect(spendsList.status).toBe(200);
    expect(spendsList.json.some((s: any) => s.id === sid)).toBe(true);

    const delSpend = await api(`/api/shopping-spends/${sid}`, { method: 'DELETE', token: userAToken });
    expect(delSpend.status).toBe(200);

    // Delete test person & verify 404 on missing record
    const delPerson = await api(`/api/people/${pid}`, { method: 'DELETE', token: userAToken });
    expect(delPerson.status).toBe(200);
    const missingPerson = await api(`/api/people/${pid}`, { token: userAToken });
    expect(missingPerson.status).toBe(404);
  }, 15000);
});
