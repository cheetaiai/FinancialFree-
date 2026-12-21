import {
  Person,
  Transaction,
  PaymentMethod,
  Reminder,
  DashboardSummary,
  MonthlyAnalytics,
  YearlyAnalytics,
  FinancialYearAnalytics,
  WeeklySummary,
  BackupData,
  User,
  AiTransactionSuggestion,
  SyncStatus,
  IntegrityServerReport,
  DiscrepancyDetails,
  AppUpdateInfo,
  GitRepoStatus,
  ShoppingSpend,
  VerifiedShoppingBill,
  PublicShareData,
  PublicShareKind,
  PaymentRequest,
  PaymentRequestStatus,
  AdminNotification,
  AdminNotificationSoundType,
  NotificationCategory,
  AdminAuditLog,
  CrashReport,
  SupportTicket,
  NotificationPreferences,
  AppSettings,
  AdminOverviewMetrics,
  OfflineUpdateBundle
} from '../types';
import {
  storePersonInFirestore,
  deletePersonFromFirestore,
  storeTransactionInFirestore,
  deleteTransactionFromFirestore,
  storeReminderInFirestore,
  deleteReminderFromFirestore
} from './firebaseDatabase';

const TOKEN_KEY = 'financialfree_auth_token';
const CACHE_PEOPLE_KEY = 'financialfree_cached_people';
const CACHE_TXS_KEY = 'financialfree_cached_txs';
const VAULT_PEOPLE_KEY = 'financialfree_vault_people';
const VAULT_TXS_KEY = 'financialfree_vault_txs';
const VAULT_REMINDERS_KEY = 'financialfree_vault_reminders';
const LAST_SYNC_KEY = 'financialfree_last_sync_timestamp';
export const FF_PEOPLE_DIRECTORY_KEY = 'ff_people_directory';
export const PHONE_SNAPSHOT_KEY = 'financialfree_phone_vault_permanent_snapshot';
export const PENDING_OFFLINE_TXS_KEY = 'financialfree_pending_offline_txs';
export const PENDING_OFFLINE_PEOPLE_KEY = 'financialfree_pending_offline_people';

function getLocalCache<T>(key: string): T | null {
  try {
    const raw = localStorage.getItem(key);
    return raw ? JSON.parse(raw) : null;
  } catch {
    return null;
  }
}

function setLocalCache<T>(key: string, data: T) {
  try {
    localStorage.setItem(key, JSON.stringify(data));
  } catch {
    // ignore
  }
}

// Immediate Self-Healing: Purge legacy fake transaction (t1, 5000, unknown person) from browser storage
try {
  [VAULT_TXS_KEY, CACHE_TXS_KEY].forEach(key => {
    const raw = localStorage.getItem(key);
    if (raw && (raw.includes('"t1"') || raw.includes('"amount":5000') || raw.includes('"amount": 5000'))) {
      try {
        const parsed = JSON.parse(raw);
        if (Array.isArray(parsed)) {
          const filtered = parsed.filter(t => t && t.id !== 't1' && t.person_id !== 'p1' && t.person_id !== '1');
          localStorage.setItem(key, JSON.stringify(filtered));
        }
      } catch {}
    }
  });
} catch {}

// ================= PERMANENT INDELIBLE LOCAL PHONE VAULT =================
// Multi-layer local storage ensures zero data loss even across phone reloads, app restarts, or server offline states
export const localVault = {
  createPhoneSnapshot() {
    try {
      const snap = {
        timestamp: new Date().toISOString(),
        people: getLocalCache<Person[]>(VAULT_PEOPLE_KEY) || getLocalCache<Person[]>(CACHE_PEOPLE_KEY) || [],
        transactions: getLocalCache<Transaction[]>(VAULT_TXS_KEY) || getLocalCache<Transaction[]>(CACHE_TXS_KEY) || [],
        reminders: getLocalCache<Reminder[]>(VAULT_REMINDERS_KEY) || []
      };
      setLocalCache(PHONE_SNAPSHOT_KEY, snap);
    } catch {}
  },

  getPeople(): Person[] {
    const vault = getLocalCache<Person[]>(VAULT_PEOPLE_KEY);
    const cached = getLocalCache<Person[]>(CACHE_PEOPLE_KEY);
    let list: Person[] = vault || cached || [];

    // Fallback: recover from permanent phone snapshot if empty
    if (list.length === 0) {
      const snap = getLocalCache<{ people?: Person[] }>(PHONE_SNAPSHOT_KEY);
      if (snap && Array.isArray(snap.people) && snap.people.length > 0) {
        list = snap.people;
        setLocalCache(VAULT_PEOPLE_KEY, list);
        setLocalCache(CACHE_PEOPLE_KEY, list);
      }
    }

    // Only filter out legacy mock seed ID '1'
    list = list.filter(p => p && p.id && p.id !== '1');

    // Also ingest from legacy or standalone ff_people_directory if present
    const directory = getLocalCache<any[]>(FF_PEOPLE_DIRECTORY_KEY);
    if (Array.isArray(directory) && directory.length > 0) {
      let changed = false;
      const activeUserId = getActiveUserId();
      for (const item of directory) {
        const name = item.name || item.full_name;
        if (!name || item.id === '1') continue;
        const lower = name.toLowerCase();
        const exists = list.some(p => p.id === item.id || p.full_name.toLowerCase() === lower);
        if (!exists) {
          const amt = Number(item.amount || item.total_given || 0);
          list.push({
            id: item.id || `p_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
            user_id: item.user_id || activeUserId,
            full_name: name,
            phone: item.phone || '',
            address: item.city || item.address || '',
            category: item.category || 'General',
            status: item.status || 'Pending',
            total_given: amt,
            total_returned: item.total_returned || 0,
            remaining_balance: item.remaining_balance !== undefined ? item.remaining_balance : amt,
            transaction_count: item.transaction_count || (amt > 0 ? 1 : 0),
            created_at: item.created_at || new Date().toISOString(),
            updated_at: item.updated_at || new Date().toISOString(),
          });
          changed = true;
        }
      }
      if (changed && list.length > 0) {
        setLocalCache(VAULT_PEOPLE_KEY, list);
        setLocalCache(CACHE_PEOPLE_KEY, list);
      }
    }

    return list;
  },

  savePeople(people: Person[]) {
    const clean = (people || []).filter(p => p && p.id && p.id !== '1');
    setLocalCache(VAULT_PEOPLE_KEY, clean);
    setLocalCache(CACHE_PEOPLE_KEY, clean);

    // Keep ff_people_directory in sync
    try {
      const dirFormat = clean.map(p => ({
        id: p.id,
        name: p.full_name,
        category: p.category || 'General',
        status: p.status || 'Pending',
        amount: p.total_given || p.remaining_balance || 0,
        phone: p.phone || '',
        city: p.address || ''
      }));
      localStorage.setItem(FF_PEOPLE_DIRECTORY_KEY, JSON.stringify(dirFormat));
    } catch {
      // ignore
    }
    this.createPhoneSnapshot();
  },

  savePerson(person: Person) {
    if (!person || person.id === '1') return;
    const list = this.getPeople();
    const idx = list.findIndex(p => p.id === person.id);
    if (idx !== -1) {
      list[idx] = person;
    } else {
      list.unshift(person);
    }
    this.savePeople(list);
  },

  removePerson(id: string) {
    const list = this.getPeople().filter(p => p.id !== id);
    this.savePeople(list);
    const txs = this.getTransactions().filter(t => t.person_id !== id);
    this.saveTransactions(txs);
  },

  getTransactions(): Transaction[] {
    const raw = getLocalCache<Transaction[]>(VAULT_TXS_KEY) || getLocalCache<Transaction[]>(CACHE_TXS_KEY) || [];
    let list = Array.isArray(raw) ? raw : [];

    // Fallback: recover from permanent phone snapshot if empty
    if (list.length === 0) {
      const snap = getLocalCache<{ transactions?: Transaction[] }>(PHONE_SNAPSHOT_KEY);
      if (snap && Array.isArray(snap.transactions) && snap.transactions.length > 0) {
        list = snap.transactions;
        setLocalCache(VAULT_TXS_KEY, list);
        setLocalCache(CACHE_TXS_KEY, list);
      }
    }

    // Preserve all real user transactions! Only reject legacy placeholder t1
    const clean = list.filter(t => t && typeof t === 'object' && t.id && t.id !== 't1');
    return clean;
  },

  saveTransactions(txs: Transaction[]) {
    // Preserve all real user transactions!
    const clean = (txs || []).filter(t => t && typeof t === 'object' && t.id && t.id !== 't1');
    setLocalCache(VAULT_TXS_KEY, clean);
    setLocalCache(CACHE_TXS_KEY, clean);
    this.createPhoneSnapshot();
  },

  saveTransaction(tx: Transaction) {
    if (!tx || tx.id === 't1') return;
    const list = this.getTransactions();
    const idx = list.findIndex(t => t.id === tx.id);
    if (idx !== -1) {
      list[idx] = tx;
    } else {
      list.unshift(tx);
    }
    this.saveTransactions(list);

    // Immediately recalculate person in localVault so balance and status update without refresh
    if (tx.person_id) {
      const personList = this.getPeople();
      const pIdx = personList.findIndex(p => p.id === tx.person_id);
      if (pIdx !== -1) {
        const personTxs = list.filter(t => t.person_id === tx.person_id);
        const given = personTxs.filter(t => t.transaction_type === 'given').reduce((s, t) => s + Number(t.amount || 0), 0);
        const ret = personTxs.filter(t => t.transaction_type === 'returned').reduce((s, t) => s + Number(t.amount || 0), 0);
        const bal = Math.max(0, given - ret);
        personList[pIdx] = {
          ...personList[pIdx],
          total_given: given,
          total_returned: ret,
          remaining_balance: bal,
          transaction_count: personTxs.length,
          status: bal === 0 ? 'Settled' : 'Pending',
          updated_at: new Date().toISOString()
        };
        this.savePeople(personList);
      }
    }
  },

  removeTransaction(id: string) {
    const list = this.getTransactions().filter(t => t.id !== id);
    this.saveTransactions(list);
  },
  getReminders(): Reminder[] {
    return getLocalCache<Reminder[]>(VAULT_REMINDERS_KEY) || [];
  },
  saveReminders(reminders: Reminder[]) {
    setLocalCache(VAULT_REMINDERS_KEY, reminders);
  },
  saveReminder(reminder: Reminder) {
    const list = this.getReminders();
    const idx = list.findIndex(r => r.id === reminder.id);
    if (idx !== -1) {
      list[idx] = reminder;
    } else {
      list.unshift(reminder);
    }
    this.saveReminders(list);
  },
  removeReminder(id: string) {
    const list = this.getReminders().filter(r => r.id !== id);
    this.saveReminders(list);
  },
  getLastSync(): string | null {
    return localStorage.getItem(LAST_SYNC_KEY);
  },
  setLastSync(timestamp: string) {
    localStorage.setItem(LAST_SYNC_KEY, timestamp);
  },
  clearAll() {
    localStorage.removeItem(VAULT_PEOPLE_KEY);
    localStorage.removeItem(CACHE_PEOPLE_KEY);
    localStorage.removeItem(VAULT_TXS_KEY);
    localStorage.removeItem(CACHE_TXS_KEY);
    localStorage.removeItem(VAULT_REMINDERS_KEY);
  }
};

// ================= REAL-TIME SYNC EVENT SYSTEM =================
export type SyncEvent =
  | { type: 'start'; operation: string }
  | { type: 'success'; operation: string; timestamp: Date; countInfo?: { peopleCount: number; txCount: number } }
  | { type: 'error'; operation: string; error: string }
  | { type: 'discrepancy'; details: DiscrepancyDetails };

type SyncListener = (event: SyncEvent) => void;
const syncListeners = new Set<SyncListener>();

export function subscribeSyncEvents(listener: SyncListener): () => void {
  syncListeners.add(listener);
  return () => syncListeners.delete(listener);
}

export function notifySync(event: SyncEvent) {
  syncListeners.forEach(fn => {
    try {
      fn(event);
    } catch (e) {
      console.error('Sync listener error:', e);
    }
  });
}

export function getStoredToken(): string | null {
  try {
    return localStorage.getItem(TOKEN_KEY) || sessionStorage.getItem(TOKEN_KEY);
  } catch {
    return null;
  }
}

export function setStoredToken(token: string, remember: boolean = true) {
  try {
    if (remember) {
      localStorage.setItem(TOKEN_KEY, token);
      sessionStorage.removeItem(TOKEN_KEY);
    } else {
      sessionStorage.setItem(TOKEN_KEY, token);
      localStorage.removeItem(TOKEN_KEY);
    }
  } catch {
    // ignore storage quota errors
  }
}

export function removeStoredToken() {
  try {
    localStorage.removeItem(TOKEN_KEY);
    sessionStorage.removeItem(TOKEN_KEY);
  } catch {
    // ignore
  }
}

export function getActiveUserId(): string {
  try {
    const raw = localStorage.getItem('financialfree_auth_user_cache');
    if (raw) {
      const parsed = JSON.parse(raw);
      if (parsed && typeof parsed.id === 'string' && parsed.id.trim()) {
        return parsed.id;
      }
    }
  } catch {
    // ignore storage errors
  }
  return 'local_active_user';
}

function normalizeApiBaseUrl(raw: string): string {
  return raw.trim().replace(/\/+$/, '').replace(/\/api$/i, '');
}

export function getShareOrigin(): string {
  if (typeof window === 'undefined') {
    return 'https://financialsfree.vercel.app';
  }
  const customDomain = (import.meta as any)?.env?.VITE_CUSTOM_APP_DOMAIN;
  if (typeof customDomain === 'string' && customDomain.startsWith('http')) {
    return normalizeApiBaseUrl(customDomain);
  }
  if (
    window.location.hostname === 'appassets.androidplatform.net' ||
    window.location.protocol === 'file:'
  ) {
    const apiBase = (import.meta as any)?.env?.VITE_API_BASE_URL;
    if (typeof apiBase === 'string' && apiBase.startsWith('http')) {
      return normalizeApiBaseUrl(apiBase);
    }
    return 'https://financialsfree.vercel.app';
  }
  return window.location.origin;
}

export function resolveApiEndpoint(endpoint: string): string {
  if (/^https?:\/\//i.test(endpoint)) {
    return endpoint;
  }
  if (typeof window !== 'undefined' && (
    window.location.hostname === 'appassets.androidplatform.net' ||
    window.location.protocol === 'file:'
  )) {
    const rawBase = (import.meta as any)?.env?.VITE_API_BASE_URL || 'https://financialsfree.vercel.app';
    const base = normalizeApiBaseUrl(rawBase);
    return `${base}${endpoint.startsWith('/') ? endpoint : `/${endpoint}`}`;
  }
  return endpoint;
}

async function request<T>(endpoint: string, options: RequestInit = {}, attempt = 0): Promise<T> {
  const token = getStoredToken();
  const headers: Record<string, string> = {
    'Content-Type': 'application/json',
    ...(options.headers as Record<string, string> || {})
  };

  if (token) {
    headers['Authorization'] = `Bearer ${token}`;
  }

  const controller = new AbortController();
  const timeoutId = setTimeout(() => controller.abort(), 15000);
  if (options.signal) {
    options.signal.addEventListener('abort', () => controller.abort(), { once: true });
  }

  let response: Response;
  try {
    response = await fetch(resolveApiEndpoint(endpoint), {
      ...options,
      headers,
      signal: controller.signal
    });
  } catch (fetchErr: any) {
    clearTimeout(timeoutId);
    if (fetchErr?.name === 'AbortError') {
      throw new Error('Request timed out after 15 seconds. Please check your connection and retry.');
    }
    throw fetchErr;
  } finally {
    clearTimeout(timeoutId);
  }

  if (response.status === 429 && attempt < 1) {
    const retryAfterSec = Number(response.headers.get('Retry-After') || '2');
    const waitMs = Math.min(Math.max(retryAfterSec, 1), 10) * 1000;
    await new Promise(resolve => setTimeout(resolve, waitMs));
    return request<T>(endpoint, options, attempt + 1);
  }

  const data = await response.json().catch(() => ({}));

  if (!response.ok) {
    if (response.status === 401 && token && !endpoint.startsWith('/api/auth/login') && typeof window !== 'undefined') {
      window.dispatchEvent(new CustomEvent('financialfree_auth_expired', { detail: { endpoint, expired: Boolean(data.expired) } }));
    }
    let fallbackError = `HTTP error ${response.status}`;
    if (!data.error) {
      if (response.status === 402) {
        fallbackError = 'The remote backend server is temporarily paused (HTTP 402). Please check hosting billing or use the active app URL.';
      } else if (response.status === 502 || response.status === 503 || response.status === 504) {
        fallbackError = 'Authentication server is temporarily unavailable. Please try again in a moment.';
      }
    }
    const err = new Error(data.error || fallbackError) as Error & { status?: number; expired?: boolean };
    err.status = response.status;
    err.expired = Boolean(data.expired);
    throw err;
  }

  return data as T;
}

export const api = {
  // Auth
  login: (email: string, password: string) =>
    request<{ token: string; user: User }>('/api/auth/login', {
      method: 'POST',
      body: JSON.stringify({ email, password })
    }),

  register: (data: { email: string; password: string; name?: string; username?: string; termsAccepted?: boolean; role?: 'admin' | 'user'; adminKey?: string; autoApprove?: boolean }) =>
    request<{ token: string; user: User; requires_approval?: boolean; status?: string; message?: string }>('/api/auth/register', {
      method: 'POST',
      body: JSON.stringify(data)
    }),

  updateNotificationPreferences: (prefs: Partial<NotificationPreferences>) =>
    request<{ success: boolean; user: User }>('/api/auth/notification-preferences', {
      method: 'PUT',
      body: JSON.stringify(prefs)
    }),

  saveFcmToken: (token: string, platform: 'android' | 'web' = 'android', deviceLabel?: string) =>
    request<{ success: boolean; id: string }>('/api/notifications/fcm-token', {
      method: 'POST',
      body: JSON.stringify({ token, platform, deviceLabel })
    }),

  deleteFcmToken: (token: string) =>
    request<{ success: boolean }>('/api/notifications/fcm-token', {
      method: 'DELETE',
      body: JSON.stringify({ token })
    }),

  checkApprovalStatus: (email: string) =>
    request<{ status: 'pending' | 'approved' | 'rejected' | 'not_found'; name?: string }>(`/api/auth/approval-status?email=${encodeURIComponent(email)}`),

  getAdminSetupStatus: () =>
    request<{ hasEnvAdminKey: boolean; hasConfiguredAdmin: boolean; requiresAdminClaim: boolean; unclaimedAdminEmails: string[] }>('/api/auth/admin-setup-status'),

  claimInitialAdmin: (email: string, password: string) =>
    request<{ token: string; user: User }>('/api/auth/claim-admin', {
      method: 'POST',
      body: JSON.stringify({ email, password })
    }),

  fastTrackApproval: (email: string) =>
    request<{ success: boolean; token: string; user: User; message: string }>('/api/auth/fast-track-approval', {
      method: 'POST',
      body: JSON.stringify({ email })
    }),

  forgotPassword: (email: string) =>
    request<{ success: boolean; message: string; code?: string; resetPath?: string }>('/api/auth/forgot-password', {
      method: 'POST',
      body: JSON.stringify({ email })
    }),

  resetPassword: (email: string, code: string, newPassword: string, resetToken?: string) =>
    request<{ success: boolean; message: string }>('/api/auth/reset-password', {
      method: 'POST',
      body: JSON.stringify({ email, code, newPassword, resetToken })
    }),

  // Admin User Management & Registration Approvals
  adminGetUsers: () =>
    request<{ users: User[] }>('/api/admin/users'),

  adminGetPendingUsers: () =>
    request<{ pendingUsers: User[] }>('/api/admin/pending-users'),

  adminApproveUser: (id: string) =>
    request<{ success: boolean; message: string; user: User }>(`/api/admin/approve-user/${id}`, {
      method: 'POST'
    }),

  adminRejectUser: (id: string) =>
    request<{ success: boolean; message: string; user: User }>(`/api/admin/reject-user/${id}`, {
      method: 'POST'
    }),

  adminCreateUser: (data: { name: string; email: string; password: string; role: 'admin' | 'user' }) =>
    request<{ success: boolean; user: User }>('/api/admin/users', {
      method: 'POST',
      body: JSON.stringify(data)
    }),

  adminDeleteUser: (id: string) =>
    request<{ success: boolean; message: string }>(`/api/admin/users/${id}`, {
      method: 'DELETE'
    }),

  adminUpdateUserRole: (id: string, role: 'admin' | 'user') =>
    request<{ success: boolean; user: User }>(`/api/admin/users/${id}/role`, {
      method: 'PATCH',
      body: JSON.stringify({ role })
    }),

  adminTestApprovalPipeline: () =>
    request<{
      success: boolean;
      summary: string;
      timestamp: string;
      phases: { phase: string; status: 'passed' | 'failed'; detail: string }[];
    }>('/api/admin/test-approval-pipeline', {
      method: 'POST'
    }),

  adminGetOverview: () =>
    request<AdminOverviewMetrics>('/api/admin/overview'),

  adminGetAuditLogs: () =>
    request<{ logs: AdminAuditLog[] }>('/api/admin/audit-logs'),

  adminGetSettings: () =>
    request<{ settings: AppSettings }>('/api/admin/settings'),

  adminUpdateSettings: (updates: Partial<AppSettings>) =>
    request<{ success: boolean; settings: AppSettings }>('/api/admin/settings', {
      method: 'PUT',
      body: JSON.stringify(updates)
    }),

  submitCrashReport: (payload: {
    app_version?: string;
    platform?: 'android' | 'web';
    device_info?: string;
    route?: string;
    message: string;
    stack?: string;
  }) =>
    request<{ success: boolean; report: CrashReport }>('/api/crash-reports', {
      method: 'POST',
      body: JSON.stringify(payload)
    }),

  adminGetCrashReports: () =>
    request<{ reports: CrashReport[] }>('/api/admin/crash-reports'),

  adminUpdateCrashReport: (id: string, status: 'open' | 'investigating' | 'resolved') =>
    request<{ success: boolean; report: CrashReport }>(`/api/admin/crash-reports/${id}`, {
      method: 'PATCH',
      body: JSON.stringify({ status })
    }),

  getSupportTickets: () =>
    request<{ tickets: SupportTicket[] }>('/api/support/tickets'),

  createSupportTicket: (payload: {
    subject: string;
    category?: SupportTicket['category'];
    message: string;
  }) =>
    request<{ success: boolean; ticket: SupportTicket }>('/api/support/tickets', {
      method: 'POST',
      body: JSON.stringify(payload)
    }),

  adminUpdateTicket: (id: string, payload: { status?: SupportTicket['status']; admin_note?: string }) =>
    request<{ success: boolean; ticket: SupportTicket }>(`/api/admin/tickets/${id}`, {
      method: 'PATCH',
      body: JSON.stringify(payload)
    }),

  updateProfile: (data: { name?: string; phone?: string; avatar_url?: string; upi_id?: string; mfa_enabled?: boolean }) =>
    request<{ success: boolean; user: User }>('/api/auth/profile', {
      method: 'PUT',
      body: JSON.stringify(data)
    }),

  sendVerificationCode: () =>
    request<{ success: boolean; message: string; code?: string; verificationPath?: string }>('/api/auth/send-verification-code', {
      method: 'POST'
    }),

  verifyEmail: (code: string) =>
    request<{ success: boolean; message: string; user?: User }>('/api/auth/verify-email', {
      method: 'POST',
      body: JSON.stringify({ code })
    }),

  verifyEmailByLink: (token: string, email?: string) =>
    request<{ success: boolean; message: string; user?: User }>('/api/auth/verify-email-link', {
      method: 'POST',
      body: JSON.stringify({ token, email })
    }),

  firebaseLogin: (data: { uid: string; email?: string | null; displayName?: string | null; photoURL?: string | null; idToken?: string }) =>
    request<{ token: string; user: User }>('/api/auth/firebase-login', {
      method: 'POST',
      body: JSON.stringify(data)
    }),

  getCurrentUser: () =>
    request<{ user: User }>('/api/auth/me'),

  deleteOwnAccount: () =>
    request<{ success: boolean; message: string }>('/api/auth/account', {
      method: 'DELETE'
    }),

  logout: () =>
    request<{ success: boolean }>('/api/auth/logout', { method: 'POST' }),

  changePassword: (currentPassword: string, newPassword: string) =>
    request<{ success: boolean; message: string }>('/api/auth/change-password', {
      method: 'POST',
      body: JSON.stringify({ currentPassword, newPassword })
    }),

  // People
  getPeople: async (params?: { search?: string; category?: string; status?: string }) => {
    const q = new URLSearchParams();
    if (params?.search) q.set('search', params.search);
    if (params?.category) q.set('category', params.category);
    if (params?.status) q.set('status', params.status);

    try {
      const data = await request<Person[]>(`/api/people?${q.toString()}`);
      if (!params || (!params.search && !params.category && !params.status)) {
        const vaultPeople = localVault.getPeople();
        if (data.length === 0 && vaultPeople.length > 0) {
          console.warn('Server returned 0 people while local vault has', vaultPeople.length, 'people. Retaining local vault records.');
          return vaultPeople;
        }
        // Safe-merge: preserve any local records not yet reflected on server
        const serverIds = new Set(data.map(p => p.id));
        const mergedPeople = [...data];
        for (const vp of vaultPeople) {
          if (!serverIds.has(vp.id)) {
            mergedPeople.push(vp);
          }
        }
        localVault.savePeople(mergedPeople);
        return mergedPeople;
      }
      return data;
    } catch (err) {
      if (!params || (!params.search && !params.category && !params.status)) {
        const cached = localVault.getPeople();
        if (cached && cached.length > 0) return cached;
      }
      throw err;
    }
  },

  getPersonById: async (id: string) => {
    try {
      const data = await request<{ person: Person; transactions: Transaction[]; reminders: Reminder[] }>(`/api/people/${id}`);
      return data;
    } catch (err) {
      // Local vault fallback
      const person = localVault.getPeople().find(p => p.id === id);
      if (person) {
        const txs = localVault.getTransactions().filter(t => t.person_id === id);
        const reminders = localVault.getReminders().filter(r => r.person_id === id);
        return { person, transactions: txs, reminders };
      }
      throw err;
    }
  },

  createPerson: async (data: Partial<Person>) => {
    notifySync({ type: 'start', operation: `Saving ${data.full_name || 'person'}...` });
    const localPersonId = `p_phone_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`;
    const localPerson: Person = {
      id: localPersonId,
      user_id: getActiveUserId(),
      full_name: (data.full_name || 'New Contact').trim(),
      phone: data.phone || '',
      email: data.email || '',
      address: data.address || '',
      category: data.category || 'General',
      status: 'Pending',
      total_given: 0,
      total_returned: 0,
      remaining_balance: 0,
      transaction_count: 0,
      notes: data.notes || '',
      created_at: new Date().toISOString(),
      updated_at: new Date().toISOString()
    };

    try {
      const person = await request<Person>('/api/people', {
        method: 'POST',
        body: JSON.stringify(data)
      });
      localVault.savePerson(person);
      localVault.setLastSync(new Date().toISOString());
      storePersonInFirestore(person).catch(() => {});
      notifySync({
        type: 'success',
        operation: `Added ${person.full_name}`,
        timestamp: new Date()
      });
      return person;
    } catch (err: any) {
      console.warn('Backend person save offline/failed. Preserving safely in phone local vault:', err);
      localVault.savePerson(localPerson);
      storePersonInFirestore(localPerson).catch(() => {});
      try {
        const pending = getLocalCache<any[]>(PENDING_OFFLINE_PEOPLE_KEY) || [];
        pending.push(data);
        setLocalCache(PENDING_OFFLINE_PEOPLE_KEY, pending);
      } catch {}
      notifySync({
        type: 'success',
        operation: `Secured ${localPerson.full_name} in phone storage`,
        timestamp: new Date()
      });
      return localPerson;
    }
  },

  updatePerson: async (id: string, data: Partial<Person>) => {
    notifySync({ type: 'start', operation: `Updating ${data.full_name || 'person'}...` });
    try {
      const updated = await request<Person>(`/api/people/${id}`, {
        method: 'PUT',
        body: JSON.stringify(data)
      });
      localVault.savePerson(updated);
      localVault.setLastSync(new Date().toISOString());
      storePersonInFirestore(updated).catch(() => {});
      notifySync({
        type: 'success',
        operation: `Updated ${updated.full_name}`,
        timestamp: new Date()
      });
      return updated;
    } catch (err: any) {
      notifySync({ type: 'error', operation: 'Update person', error: err.message });
      throw err;
    }
  },

  deletePerson: async (id: string) => {
    notifySync({ type: 'start', operation: 'Deleting person & records...' });
    try {
      const result = await request<{ success: boolean; deletedTransactions: number }>(`/api/people/${id}`, {
        method: 'DELETE'
      });
      localVault.removePerson(id);
      localVault.setLastSync(new Date().toISOString());
      deletePersonFromFirestore(id).catch(() => {});
      notifySync({
        type: 'success',
        operation: 'Person removed',
        timestamp: new Date()
      });
      return result;
    } catch (err: any) {
      notifySync({ type: 'error', operation: 'Delete person', error: err.message });
      throw err;
    }
  },

  clearAllPeople: async () => {
    notifySync({ type: 'start', operation: 'Clearing all database records...' });
    try {
      const result = await request<{ success: boolean; deletedPeople: number; deletedTransactions: number }>('/api/people/clear-all', {
        method: 'POST'
      });
      localVault.clearAll();
      localVault.setLastSync(new Date().toISOString());
      notifySync({
        type: 'success',
        operation: 'All records cleared',
        timestamp: new Date()
      });
      return result;
    } catch (err: any) {
      notifySync({ type: 'error', operation: 'Clear database', error: err.message });
      throw err;
    }
  },

  // Transactions
  getTransactions: async (filters?: {
    person_id?: string;
    type?: string;
    month?: number;
    year?: number;
    financial_year?: string;
    payment_method?: string;
    search?: string;
  }) => {
    const q = new URLSearchParams();
    if (filters?.person_id) q.set('person_id', filters.person_id);
    if (filters?.type) q.set('type', filters.type);
    if (filters?.month) q.set('month', filters.month.toString());
    if (filters?.year) q.set('year', filters.year.toString());
    if (filters?.financial_year) q.set('financial_year', filters.financial_year);
    if (filters?.payment_method) q.set('payment_method', filters.payment_method);
    if (filters?.search) q.set('search', filters.search);

    try {
      const data = await request<Transaction[]>(`/api/transactions?${q.toString()}`);
      if (!filters || Object.keys(filters).length === 0) {
        const vaultTxs = localVault.getTransactions();
        if (data.length === 0 && vaultTxs.length > 0) {
          console.warn('Server returned 0 transactions while local vault has', vaultTxs.length, 'transactions. Retaining local vault records.');
          return vaultTxs;
        }
        // Safe-merge: preserve any local transaction records not yet reflected on server
        const serverTxIds = new Set(data.map(t => t.id));
        const mergedTxs = [...data];
        for (const vt of vaultTxs) {
          if (!serverTxIds.has(vt.id)) {
            mergedTxs.push(vt);
          }
        }
        localVault.saveTransactions(mergedTxs);
        return mergedTxs;
      }
      return data;
    } catch (err) {
      if (!filters || Object.keys(filters).length === 0) {
        const cached = localVault.getTransactions();
        if (cached && cached.length > 0) return cached;
      }
      throw err;
    }
  },

  createTransaction: async (data: {
    person_id: string;
    transaction_type: 'given' | 'returned';
    amount: number;
    transaction_date: string;
    payment_method: string;
    category?: string;
    purpose?: string;
    notes?: string;
    receipt_image?: string;
  }) => {
    notifySync({
      type: 'start',
      operation: data.transaction_type === 'given' ? 'Recording money given...' : 'Recording return payment...'
    });

    const localId = `tx_phone_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`;
    const dateObj = new Date(data.transaction_date || Date.now());
    const validMonth = !isNaN(dateObj.getTime()) ? dateObj.getMonth() + 1 : new Date().getMonth() + 1;
    const validYear = !isNaN(dateObj.getTime()) ? dateObj.getFullYear() : new Date().getFullYear();

    const pendingTx: Transaction = {
      id: localId,
      user_id: getActiveUserId(),
      person_id: data.person_id,
      transaction_type: data.transaction_type,
      amount: Number(data.amount) || 0,
      transaction_date: data.transaction_date || new Date().toISOString().split('T')[0],
      month: validMonth,
      year: validYear,
      payment_method: (data.payment_method as PaymentMethod) || 'Cash',
      category: data.category || 'General',
      purpose: data.purpose || '',
      notes: data.notes || '',
      receipt_image: data.receipt_image,
      created_at: new Date().toISOString(),
      updated_at: new Date().toISOString()
    };

    try {
      const tx = await request<Transaction>('/api/transactions', {
        method: 'POST',
        body: JSON.stringify(data)
      });
      localVault.saveTransaction(tx);
      localVault.setLastSync(new Date().toISOString());
      storeTransactionInFirestore(tx).catch(() => {});
      notifySync({
        type: 'success',
        operation: data.transaction_type === 'given' ? 'Money given committed' : 'Payment return committed',
        timestamp: new Date()
      });
      return tx;
    } catch (err: any) {
      console.warn('Network/server transaction save offline or failed. Securing safely in phone local storage:', err);
      // NEVER LOSE DATA: Store immediately in phone vault and Firestore!
      localVault.saveTransaction(pendingTx);
      storeTransactionInFirestore(pendingTx).catch(() => {});
      try {
        const pending = getLocalCache<any[]>(PENDING_OFFLINE_TXS_KEY) || [];
        pending.push(data);
        setLocalCache(PENDING_OFFLINE_TXS_KEY, pending);
      } catch {}

      notifySync({
        type: 'success',
        operation: `Secured in phone vault (${data.transaction_type === 'given' ? 'Money given' : 'Payment return'})`,
        timestamp: new Date()
      });
      return pendingTx;
    }
  },

  updateTransaction: async (id: string, data: Partial<Transaction>) => {
    notifySync({ type: 'start', operation: 'Updating transaction record...' });
    try {
      const updated = await request<Transaction>(`/api/transactions/${id}`, {
        method: 'PUT',
        body: JSON.stringify(data)
      });
      localVault.saveTransaction(updated);
      localVault.setLastSync(new Date().toISOString());
      storeTransactionInFirestore(updated).catch(() => {});
      notifySync({
        type: 'success',
        operation: 'Transaction updated',
        timestamp: new Date()
      });
      return updated;
    } catch (err: any) {
      notifySync({ type: 'error', operation: 'Update transaction', error: err.message });
      throw err;
    }
  },

  deleteTransaction: async (id: string) => {
    notifySync({ type: 'start', operation: 'Deleting transaction...' });
    try {
      const result = await request<{ success: boolean; message: string }>(`/api/transactions/${id}`, {
        method: 'DELETE'
      });
      localVault.removeTransaction(id);
      localVault.setLastSync(new Date().toISOString());
      deleteTransactionFromFirestore(id).catch(() => {});
      notifySync({
        type: 'success',
        operation: 'Transaction deleted',
        timestamp: new Date()
      });
      return result;
    } catch (err: any) {
      notifySync({ type: 'error', operation: 'Delete transaction', error: err.message });
      throw err;
    }
  },

  clearAllTransactions: async () => {
    const res = await request<{ success: boolean; deletedTransactions: number }>('/api/transactions/clear-all', {
      method: 'POST'
    });
    localVault.saveTransactions([]);
    return res;
  },

  cleanOrphanedRecords: async () => {
    const res = await request<{ success: boolean; purgedTransactions: number; purgedReminders: number }>('/api/admin/clean-orphaned', {
      method: 'POST'
    });
    // Force re-clean of local cache
    localVault.getTransactions();
    return res;
  },

  // Analytics
  getDashboardSummary: () =>
    request<DashboardSummary>('/api/analytics/dashboard'),

  getMonthlyAnalytics: (year?: number, month?: number) => {
    const q = new URLSearchParams();
    if (year) q.set('year', year.toString());
    if (month) q.set('month', month.toString());
    return request<MonthlyAnalytics>(`/api/analytics/monthly?${q.toString()}`);
  },

  getYearlyAnalytics: (year?: number) => {
    const q = new URLSearchParams();
    if (year) q.set('year', year.toString());
    return request<YearlyAnalytics>(`/api/analytics/yearly?${q.toString()}`);
  },

  getFinancialYearAnalytics: (fy?: string) => {
    const q = new URLSearchParams();
    if (fy) q.set('fy', fy);
    return request<FinancialYearAnalytics>(`/api/analytics/financial-year?${q.toString()}`);
  },

  getPeriods: () =>
    request<{ years: number[]; financial_years: string[] }>('/api/analytics/periods'),

  getWeeklySummary: (offset: number = 0) =>
    request<WeeklySummary>(`/api/reports/weekly-summary?offset=${offset}`),

  sendWeeklyEmailReport: (options?: { recipientEmail?: string; offset?: number }) =>
    request<{
      success: boolean;
      message: string;
      recipientEmail: string;
      summary: WeeklySummary;
      emailPreview: { subject: string; html: string };
    }>('/api/reports/send-weekly-email', {
      method: 'POST',
      body: JSON.stringify(options || {})
    }),

  // Reminders
  getReminders: () =>
    request<Reminder[]>('/api/reminders'),

  createReminder: async (data: { person_id: string; reminder_date: string; note?: string }) => {
    notifySync({ type: 'start', operation: 'Scheduling reminder...' });
    try {
      const reminder = await request<Reminder>('/api/reminders', {
        method: 'POST',
        body: JSON.stringify(data)
      });
      localVault.saveReminder(reminder);
      notifySync({ type: 'success', operation: 'Reminder saved', timestamp: new Date() });
      return reminder;
    } catch (err: any) {
      notifySync({ type: 'error', operation: 'Create reminder', error: err.message });
      throw err;
    }
  },

  updateReminderStatus: async (id: string, status: 'completed' | 'dismissed' | 'pending') => {
    notifySync({ type: 'start', operation: 'Updating reminder...' });
    try {
      const updated = await request<Reminder>(`/api/reminders/${id}/status`, {
        method: 'PATCH',
        body: JSON.stringify({ status })
      });
      localVault.saveReminder(updated);
      notifySync({ type: 'success', operation: 'Reminder updated', timestamp: new Date() });
      return updated;
    } catch (err: any) {
      notifySync({ type: 'error', operation: 'Update reminder', error: err.message });
      throw err;
    }
  },

  deleteReminder: async (id: string) => {
    notifySync({ type: 'start', operation: 'Removing reminder...' });
    try {
      const res = await request<{ success: boolean }>(`/api/reminders/${id}`, {
        method: 'DELETE'
      });
      localVault.removeReminder(id);
      notifySync({ type: 'success', operation: 'Reminder removed', timestamp: new Date() });
      return res;
    } catch (err: any) {
      notifySync({ type: 'error', operation: 'Delete reminder', error: err.message });
      throw err;
    }
  },

  // Backup & Export
  exportBackup: () =>
    request<BackupData>('/api/backup/export'),

  getCloudBackupStatus: () =>
    request<{
      hasBackup: boolean;
      timestamp?: string;
      peopleCount: number;
      txCount: number;
      reminderCount: number;
      totalGiven?: number;
      totalReturned?: number;
      provider: string;
    }>('/api/backup/cloud-status'),

  pushCloudBackup: async () => {
    notifySync({ type: 'start', operation: 'Creating automated cloud backup in Firestore...' });
    try {
      const res = await request<{
        success: boolean;
        timestamp: string;
        peopleCount: number;
        txCount: number;
        reminderCount: number;
        totalGiven: number;
        totalReturned: number;
      }>('/api/backup/cloud-push', { method: 'POST' });
      localVault.setLastSync(res.timestamp);
      notifySync({
        type: 'success',
        operation: `Cloud backup created (${res.peopleCount} members, ${res.txCount} transactions)`,
        timestamp: new Date(res.timestamp)
      });
      return res;
    } catch (err: any) {
      notifySync({ type: 'error', operation: 'Cloud backup', error: err.message });
      throw err;
    }
  },

  restoreFromCloudBackup: async () => {
    notifySync({ type: 'start', operation: 'Restoring records from Firestore cloud backup...' });
    try {
      const res = await request<{
        success: boolean;
        restoredPeopleCount: number;
        restoredTxCount: number;
        restoredReminderCount: number;
        timestamp: string;
        message: string;
        people: Person[];
        transactions: Transaction[];
        reminders: Reminder[];
      }>('/api/backup/cloud-restore', { method: 'POST' });

      if (res.people) localVault.savePeople(res.people);
      if (res.transactions) localVault.saveTransactions(res.transactions);
      if (res.reminders) localVault.saveReminders(res.reminders);
      localVault.setLastSync(new Date().toISOString());

      notifySync({
        type: 'success',
        operation: `Restored ${res.restoredPeopleCount} members & ${res.restoredTxCount} transactions from cloud`,
        timestamp: new Date()
      });
      return res;
    } catch (err: any) {
      notifySync({ type: 'error', operation: 'Restore from cloud', error: err.message });
      throw err;
    }
  },

  importBackup: async (backup: BackupData) => {
    notifySync({ type: 'start', operation: 'Importing backup & synchronizing cloud...' });
    try {
      const res = await request<{ success: boolean; peopleCount: number; txCount: number }>('/api/backup/import', {
        method: 'POST',
        body: JSON.stringify(backup)
      });
      if (backup.people) localVault.savePeople(backup.people);
      if (backup.transactions) localVault.saveTransactions(backup.transactions);
      if (backup.reminders) localVault.saveReminders(backup.reminders);
      localVault.setLastSync(new Date().toISOString());
      notifySync({
        type: 'success',
        operation: `Imported ${res.peopleCount} people and ${res.txCount} transactions`,
        timestamp: new Date()
      });
      return res;
    } catch (err: any) {
      notifySync({ type: 'error', operation: 'Import backup', error: err.message });
      throw err;
    }
  },

  // Database & Cloud Sync
  getDatabaseStatus: () =>
    request<{ status: string; provider: string; projectId: string; databaseId: string; isCloudSynced: boolean; peopleCount: number; txCount: number }>('/api/database/status'),

  syncDatabase: async () => {
    notifySync({ type: 'start', operation: 'Pushing database to Cloud Firestore...' });
    try {
      const res = await request<{ success: boolean; message: string; isCloudSynced: boolean; peopleCount: number; txCount: number }>('/api/database/sync', {
        method: 'POST'
      });
      localVault.setLastSync(new Date().toISOString());
      notifySync({
        type: 'success',
        operation: 'Cloud Firestore synchronized',
        timestamp: new Date()
      });
      return res;
    } catch (err: any) {
      notifySync({ type: 'error', operation: 'Sync database', error: err.message });
      throw err;
    }
  },

  // Automated Data Integrity & Cloud Reconciliation
  getIntegrityCheck: () =>
    request<IntegrityServerReport>('/api/database/integrity-check'),

  reconcileDatabase: async (payload: {
    action: 'merge' | 'push_local' | 'pull_remote';
    localPeople?: Person[];
    localTransactions?: Transaction[];
    localReminders?: Reminder[];
  }) => {
    notifySync({ type: 'start', operation: 'Reconciling local vault with Cloud database...' });
    try {
      const res = await request<{
        success: boolean;
        actionTaken: string;
        peopleCount: number;
        txCount: number;
        people: Person[];
        transactions: Transaction[];
        reminders: Reminder[];
      }>('/api/database/reconcile', {
        method: 'POST',
        body: JSON.stringify(payload)
      });
      if (res.people) localVault.savePeople(res.people);
      if (res.transactions) localVault.saveTransactions(res.transactions);
      if (res.reminders) localVault.saveReminders(res.reminders);
      localVault.setLastSync(new Date().toISOString());
      notifySync({
        type: 'success',
        operation: `Reconciled: ${res.peopleCount} members, ${res.txCount} transactions secured`,
        timestamp: new Date()
      });
      return res;
    } catch (err: any) {
      notifySync({ type: 'error', operation: 'Reconcile database', error: err.message });
      throw err;
    }
  },

  // AI Assistant & Document Vision
  getAiInsights: () =>
    request<{ insights: string }>('/api/ai/insights'),

  draftReminder: (personId: string, tone: 'polite' | 'friendly' | 'formal') =>
    request<{ message: string; suggestedDate: string }>('/api/ai/draft-reminder', {
      method: 'POST',
      body: JSON.stringify({ person_id: personId, tone })
    }),

  scanReceiptOrImage: (image: string, mimeType?: string) =>
    request<{
      amount?: number;
      transaction_type?: 'given' | 'returned';
      person_name?: string;
      transaction_date?: string;
      payment_method?: 'UPI' | 'Bank Transfer' | 'Cash' | 'Other';
      purpose?: string;
      notes?: string;
      confidence_summary?: string;
    }>('/api/ai/scan-image', {
      method: 'POST',
      body: JSON.stringify({ image, mimeType })
    }),

  sendAiChat: (
    message: string,
    history?: Array<{ role: 'user' | 'model'; text: string }>,
    image?: string,
    mimeType?: string
  ) =>
    request<{ reply: string; action_taken?: string }>('/api/ai/chat', {
      method: 'POST',
      body: JSON.stringify({ message, history, image, mimeType })
    }),

  analyzeGraph: (type: 'monthly' | 'yearly' | 'dashboard' | 'trends', graphData: any, currencySymbol?: string) =>
    request<{ analysis: string; provider: string }>('/api/ai/analyze-graph', {
      method: 'POST',
      body: JSON.stringify({ type, graphData, currencySymbol })
    }),

  suggestTransactionMeta: (data: {
    type: 'given' | 'returned';
    amount?: number;
    description?: string;
    notes?: string;
    personName?: string;
    personCategory?: string;
  }) =>
    request<AiTransactionSuggestion>('/api/ai/suggest-transaction-meta', {
      method: 'POST',
      body: JSON.stringify(data)
    }),

  // App Update & File Analysis
  getAppUpdateInfo: () =>
    request<AppUpdateInfo>('/api/app-update/info'),

  analyzeUpdateFiles: () =>
    request<AppUpdateInfo & { analyzedAt: string }>('/api/app-update/analyze'),

  acknowledgeAppUpdate: () =>
    request<{ success: boolean; message: string }>('/api/app-update/acknowledge', {
      method: 'POST'
    }),

  getOfflineUpdateBundle: () =>
    request<OfflineUpdateBundle>('/api/app-update/offline-bundle'),

  // Admin & User Notifications
  sendAdminNotification: (payload: {
    title: string;
    body: string;
    category?: NotificationCategory;
    targetUserId?: string;
    soundType?: AdminNotificationSoundType;
    priority?: 'normal' | 'high';
    includeApkUpdate?: boolean;
    imageUrl?: string;
    destinationScreen?: string;
    scheduledAt?: string;
    expiresAt?: string;
    isDraft?: boolean;
    lockScreenSensitive?: boolean;
  }) =>
    request<{ success: boolean; notification: AdminNotification }>('/api/admin/notifications', {
      method: 'POST',
      body: JSON.stringify(payload)
    }),

  getNotifications: () =>
    request<{ notifications: AdminNotification[] }>('/api/notifications'),

  markNotificationRead: (id: string) =>
    request<{ success: boolean }>(`/api/notifications/${id}/read`, {
      method: 'POST'
    }),

  // Git Repository Status
  getGitStatus: () =>
    request<GitRepoStatus>('/api/git/status'),

  pushToGitHub: (token?: string, repoUrl?: string) =>
    request<{ success: boolean; message: string; output?: string; requiresToken?: boolean; error?: string }>('/api/git/push', {
      method: 'POST',
      body: JSON.stringify({ token, repoUrl })
    }),

  // Shopping & Groceries (Persistent Spends)
  getShoppingSpends: () =>
    request<ShoppingSpend[]>('/api/shopping-spends'),

  saveShoppingSpend: (spend: Partial<ShoppingSpend>) =>
    request<ShoppingSpend>('/api/shopping-spends', {
      method: 'POST',
      body: JSON.stringify(spend)
    }),

  batchSaveShoppingSpends: (spends: ShoppingSpend[]) =>
    request<ShoppingSpend[]>('/api/shopping-spends/batch', {
      method: 'POST',
      body: JSON.stringify({ spends })
    }),

  deleteShoppingSpend: (id: string) =>
    request<{ success: boolean }>(`/api/shopping-spends/${id}`, {
      method: 'DELETE'
    }),

  verifyShoppingBill: (image: string, mimeType?: string) =>
    request<VerifiedShoppingBill>('/api/shopping/verify-bill', {
      method: 'POST',
      body: JSON.stringify({ image, mimeType })
    }),

  // Public Share Link (Sanitized, Expiring)
  createPublicShare: (data: {
    kind?: PublicShareKind;
    personId?: string;
    personName: string;
    recipientName?: string;
    upiId?: string;
    referenceCode?: string;
    totalGiven: number;
    totalReturned: number;
    netBalance: number;
    currency?: string;
    note?: string;
    expiresInDays?: number;
    transactions?: any[];
  }) =>
    request<{ success: boolean; shareId: string; shareUrl: string; data: PublicShareData }>('/api/share/create', {
      method: 'POST',
      body: JSON.stringify(data)
    }),

  getPublicShare: (shareId: string) =>
    request<PublicShareData>(`/api/share/${shareId}`),

  // Payment Requests & Tracked UPI Handoffs
  getPaymentRequests: () =>
    request<{ paymentRequests: PaymentRequest[] }>('/api/payment-requests'),

  createPaymentRequest: (data: {
    personId?: string;
    recipientName: string;
    recipientPhone?: string;
    recipientUpiId?: string;
    payerName?: string;
    amount: number;
    currency?: string;
    description: string;
    expiresInDays?: number;
    idempotencyKey?: string;
  }) =>
    request<{ success: boolean; paymentRequest: PaymentRequest; shareUrl: string }>('/api/payment-requests', {
      method: 'POST',
      body: JSON.stringify(data)
    }),

  getPaymentRequestByRef: (ref: string) =>
    request<{ paymentRequest: PaymentRequest }>(`/api/payment-requests/${encodeURIComponent(ref)}`),

  updatePaymentRequestStatus: (ref: string, payload: {
    status: PaymentRequestStatus;
    upiAppPackage?: string;
    upiTxnRef?: string;
    upiResponseCode?: string;
    statusNote?: string;
  }) =>
    request<{ success: boolean; paymentRequest: PaymentRequest }>(`/api/payment-requests/${encodeURIComponent(ref)}/status`, {
      method: 'PATCH',
      body: JSON.stringify(payload)
    }),

  cancelPaymentRequest: (ref: string, reason?: string) =>
    request<{ success: boolean; paymentRequest: PaymentRequest }>(`/api/payment-requests/${encodeURIComponent(ref)}/cancel`, {
      method: 'POST',
      body: JSON.stringify({ reason })
    })
};

// ================= BACKGROUND OFFLINE PHONE SYNC WORKER =================
export async function syncOfflinePendingQueue() {
  if (!getStoredToken()) return;
  try {
    const rawPeople = localStorage.getItem(PENDING_OFFLINE_PEOPLE_KEY);
    if (rawPeople) {
      const pendingPeople: any[] = JSON.parse(rawPeople);
      if (Array.isArray(pendingPeople) && pendingPeople.length > 0) {
        const remaining: any[] = [];
        for (const p of pendingPeople) {
          try {
            await request('/api/people', { method: 'POST', body: JSON.stringify(p) });
          } catch {
            remaining.push(p);
          }
        }
        localStorage.setItem(PENDING_OFFLINE_PEOPLE_KEY, JSON.stringify(remaining));
      }
    }

    const rawTxs = localStorage.getItem(PENDING_OFFLINE_TXS_KEY);
    if (rawTxs) {
      const pendingTxs: any[] = JSON.parse(rawTxs);
      if (Array.isArray(pendingTxs) && pendingTxs.length > 0) {
        const remaining: any[] = [];
        for (const t of pendingTxs) {
          try {
            await request('/api/transactions', { method: 'POST', body: JSON.stringify(t) });
          } catch {
            remaining.push(t);
          }
        }
        localStorage.setItem(PENDING_OFFLINE_TXS_KEY, JSON.stringify(remaining));
      }
    }
  } catch {}
}

if (typeof window !== 'undefined') {
  window.addEventListener('online', () => {
    syncOfflinePendingQueue();
  });
  setTimeout(() => syncOfflinePendingQueue(), 3000);
}

