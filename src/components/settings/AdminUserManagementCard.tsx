import React, { useState, useEffect } from 'react';
import { useAuth } from '../../context/AuthContext';
import { useToast } from '../../context/ToastContext';
import { api } from '../../lib/api';
import {
  User,
  AdminNotificationSoundType,
  NotificationCategory,
  AdminAuditLog,
  AdminOverviewMetrics,
  CrashReport,
  SupportTicket,
  AppSettings
} from '../../types';
import {
  adminApproveUserInFirestore,
  adminRejectUserInFirestore,
  saveAppNotificationToFirestore
} from '../../lib/firebaseDatabase';
import {
  Users,
  UserPlus,
  ShieldCheck,
  User as UserIcon,
  Trash2,
  RefreshCw,
  Mail,
  Lock,
  Calendar,
  AlertTriangle,
  X,
  CheckCircle2,
  Shield,
  Eye,
  EyeOff,
  UserCheck,
  UserX,
  Clock,
  Activity,
  Sparkles,
  Terminal,
  Check,
  Send,
  Bell,
  Smartphone,
  BarChart3,
  FileSearch,
  Bug,
  LifeBuoy,
  Settings as SettingsIcon
} from 'lucide-react';
import { LiquidGlassCard } from '../ui/LiquidGlassCard';
import { LiquidButton } from '../ui/LiquidButton';
import { motion, AnimatePresence } from 'motion/react';
import { playTickSound, playReturnMoneySound } from '../../lib/soundEffects';
import { sendAppNotification } from '../../lib/notifications';

export const AdminUserManagementCard: React.FC = () => {
  const { user: currentUser } = useAuth();
  const { showToast } = useToast();

  const [users, setUsers] = useState<User[]>([]);
  const [pendingUsers, setPendingUsers] = useState<User[]>([]);
  const [isApprovingId, setIsApprovingId] = useState<string | null>(null);
  const [isLoading, setIsLoading] = useState(false);
  const [isModalOpen, setIsModalOpen] = useState(false);
  const [deleteConfirmUser, setDeleteConfirmUser] = useState<User | null>(null);

  // Diagnostic approval self-test states
  const [isRunningDiagnostic, setIsRunningDiagnostic] = useState(false);
  const [isDiagnosticOpen, setIsDiagnosticOpen] = useState(false);
  const [diagnosticResult, setDiagnosticResult] = useState<{
    success: boolean;
    summary: string;
    timestamp: string;
    phases: { phase: string; status: 'passed' | 'failed'; detail: string }[];
  } | null>(null);

  // Form states for new user creation
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [role, setRole] = useState<'admin' | 'user'>('user');
  const [showPassword, setShowPassword] = useState(false);
  const [isSubmitting, setIsSubmitting] = useState(false);

  const [adminOpTab, setAdminOpTab] = useState<'users' | 'overview' | 'push' | 'audit' | 'tickets' | 'settings'>('users');
  const [overview, setOverview] = useState<AdminOverviewMetrics | null>(null);
  const [auditLogs, setAuditLogs] = useState<AdminAuditLog[]>([]);
  const [tickets, setTickets] = useState<SupportTicket[]>([]);
  const [crashReports, setCrashReports] = useState<CrashReport[]>([]);
  const [ticketNotes, setTicketNotes] = useState<Record<string, string>>({});
  const [appSettings, setAppSettings] = useState<AppSettings | null>(null);
  const [isSavingSettings, setIsSavingSettings] = useState(false);

  // Admin Broadcast Notification Composer state
  const [notifTitle, setNotifTitle] = useState('');
  const [notifBody, setNotifBody] = useState('');
  const [notifCategory, setNotifCategory] = useState<NotificationCategory>('update');
  const [notifDestinationScreen, setNotifDestinationScreen] = useState('/dashboard');
  const [notifTargetUserId, setNotifTargetUserId] = useState('all');
  const [notifSound, setNotifSound] = useState<AdminNotificationSoundType>('notification');
  const [notifPriority, setNotifPriority] = useState<'normal' | 'high'>('normal');
  const [notifIncludeApk, setNotifIncludeApk] = useState(false);
  const [notifImageUrl, setNotifImageUrl] = useState('');
  const [notifScheduledAt, setNotifScheduledAt] = useState('');
  const [notifExpiresAt, setNotifExpiresAt] = useState('');
  const [notifIsDraft, setNotifIsDraft] = useState(false);
  const [notifLockSensitive, setNotifLockSensitive] = useState(false);
  const [isSendingNotif, setIsSendingNotif] = useState(false);

  const fetchUsers = async () => {
    try {
      setIsLoading(true);
      const [usersRes, pendingRes, overviewRes, logsRes, ticketsRes, crashRes, settingsRes] = await Promise.all([
        api.adminGetUsers(),
        api.adminGetPendingUsers().catch(() => ({ pendingUsers: [] })),
        api.adminGetOverview().catch(() => null),
        api.adminGetAuditLogs().catch(() => ({ logs: [] })),
        api.getSupportTickets().catch(() => ({ tickets: [] })),
        api.adminGetCrashReports().catch(() => ({ reports: [] })),
        api.adminGetSettings().catch(() => null)
      ]);
      if (usersRes && usersRes.users) {
        setUsers(usersRes.users);
      }
      if (pendingRes && pendingRes.pendingUsers) {
        setPendingUsers(pendingRes.pendingUsers);
      }
      if (overviewRes) setOverview(overviewRes);
      if (logsRes?.logs) setAuditLogs(logsRes.logs);
      if (ticketsRes?.tickets) setTickets(ticketsRes.tickets);
      if (crashRes?.reports) setCrashReports(crashRes.reports);
      if (settingsRes?.settings) setAppSettings(settingsRes.settings);
    } catch (err: any) {
      console.warn('Failed to load admin user list:', err);
    } finally {
      setIsLoading(false);
    }
  };

  const handleSaveSettings = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!appSettings) return;
    try {
      setIsSavingSettings(true);
      const res = await api.adminUpdateSettings(appSettings);
      if (res?.settings) setAppSettings(res.settings);
      showToast('Application settings saved.', 'success');
    } catch (err: any) {
      showToast(err.message || 'Failed to save application settings.', 'error');
    } finally {
      setIsSavingSettings(false);
    }
  };

  const handleApproveUser = async (targetUser: User) => {
    try {
      setIsApprovingId(targetUser.id);
      const fsPromise = adminApproveUserInFirestore(targetUser.id, currentUser?.id);
      const fsTimeout = new Promise(resolve => setTimeout(() => resolve(false), 1200));

      await Promise.allSettled([
        api.adminApproveUser(targetUser.id),
        Promise.race([fsPromise, fsTimeout])
      ]);
      showToast(`Approved registration for ${targetUser.name || targetUser.email}! Access granted instantly.`, 'success');
      await fetchUsers();
    } catch (err: any) {
      showToast(err.message || 'Failed to approve user account', 'error');
    } finally {
      setIsApprovingId(null);
    }
  };

  const handleRejectUser = async (targetUser: User) => {
    try {
      setIsApprovingId(targetUser.id);
      const fsPromise = adminRejectUserInFirestore(targetUser.id, currentUser?.id);
      const fsTimeout = new Promise(resolve => setTimeout(() => resolve(false), 1200));

      await Promise.allSettled([
        api.adminRejectUser(targetUser.id),
        Promise.race([fsPromise, fsTimeout])
      ]);
      showToast(`Rejected registration for ${targetUser.name || targetUser.email}.`, 'info');
      await fetchUsers();
    } catch (err: any) {
      showToast(err.message || 'Failed to reject user registration', 'error');
    } finally {
      setIsApprovingId(null);
    }
  };

  const handleRunDiagnosticTest = async () => {
    try {
      playTickSound();
      setIsRunningDiagnostic(true);
      setIsDiagnosticOpen(true);
      setDiagnosticResult(null);
      showToast('Running Admin Approval Pipeline Diagnostic...', 'info');

      const res = await api.adminTestApprovalPipeline();
      setDiagnosticResult(res);

      if (res.success) {
        showToast('🎉 Admin Approval Pipeline 100% Passed! All 6 phases verified.', 'success');
        playReturnMoneySound();
      } else {
        showToast(res.summary || 'Diagnostic test encountered an issue.', 'error');
      }
      await fetchUsers();
    } catch (err: any) {
      showToast(err.message || 'Diagnostic test failed to execute', 'error');
    } finally {
      setIsRunningDiagnostic(false);
    }
  };

  useEffect(() => {
    if (currentUser?.role === 'admin') {
      fetchUsers();
    }
  }, [currentUser?.role]);

  const handleCreateUser = async (e: React.FormEvent) => {
    e.preventDefault();
    if (isSubmitting) return;

    if (!name.trim()) {
      showToast('Please enter the user full name.', 'error');
      return;
    }
    if (!email.trim()) {
      showToast('Please enter a valid email address.', 'error');
      return;
    }
    if (!password || password.length < 6) {
      showToast('Password must be at least 6 characters.', 'error');
      return;
    }

    try {
      setIsSubmitting(true);
      const res = await api.adminCreateUser({
        name: name.trim(),
        email: email.trim(),
        password,
        role
      });
      showToast(`Account for ${res.user.name || res.user.email} created successfully as ${role === 'admin' ? 'Administrator' : 'Standard User'}!`, 'success');
      setIsModalOpen(false);
      setName('');
      setEmail('');
      setPassword('');
      setRole('user');
      await fetchUsers();
    } catch (err: any) {
      showToast(err.message || 'Failed to create user account', 'error');
    } finally {
      setIsSubmitting(false);
    }
  };

  const handleDeleteUser = async (targetUser: User) => {
    try {
      await api.adminDeleteUser(targetUser.id);
      showToast(`Account ${targetUser.email} was removed.`, 'success');
      setDeleteConfirmUser(null);
      await fetchUsers();
    } catch (err: any) {
      showToast(err.message || 'Failed to delete account', 'error');
    }
  };

  const handleToggleRole = async (targetUser: User) => {
    const newRole = targetUser.role === 'admin' ? 'user' : 'admin';
    try {
      await api.adminUpdateUserRole(targetUser.id, newRole);
      showToast(`Updated ${targetUser.name || targetUser.email} role to ${newRole.toUpperCase()}.`, 'success');
      await fetchUsers();
    } catch (err: any) {
      showToast(err.message || 'Failed to update user role', 'error');
    }
  };

  const handleSendAdminNotification = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!notifTitle.trim() || !notifBody.trim()) {
      showToast('Enter both a notification title and message.', 'error');
      return;
    }
    setIsSendingNotif(true);
    try {
      const res = await api.sendAdminNotification({
        title: notifTitle.trim(),
        body: notifBody.trim(),
        category: notifCategory,
        targetUserId: notifTargetUserId,
        soundType: notifSound,
        priority: notifPriority,
        includeApkUpdate: notifIncludeApk,
        destinationScreen: notifDestinationScreen || undefined,
        imageUrl: notifImageUrl.trim() || undefined,
        scheduledAt: notifScheduledAt ? new Date(notifScheduledAt).toISOString() : undefined,
        expiresAt: notifExpiresAt ? new Date(notifExpiresAt).toISOString() : undefined,
        isDraft: notifIsDraft,
        lockScreenSensitive: notifLockSensitive
      });
      if (res?.notification && !notifIsDraft) {
        await saveAppNotificationToFirestore(res.notification).catch(() => false);
      }
      if (!notifIsDraft) {
        await sendAppNotification({
          title: `Sent: ${notifTitle.trim()}`,
          body: notifBody.trim(),
          category: notifCategory,
          destinationScreen: notifDestinationScreen,
          soundType: notifSound
        }).catch(() => false);
      }

      window.dispatchEvent(new CustomEvent('financialfree_refresh_notifications'));
      showToast(
        notifIsDraft
          ? 'Notification saved as Admin Draft.'
          : `Notification broadcasted to ${notifTargetUserId === 'all' ? 'all app users' : 'selected user'}!`,
        'success'
      );
      setNotifTitle('');
      setNotifBody('');
      setNotifImageUrl('');
      setNotifScheduledAt('');
      setNotifExpiresAt('');
      setNotifIsDraft(false);
      setNotifIncludeApk(false);
      await fetchUsers();
    } catch (err: any) {
      showToast(err?.message || 'Failed to send notification', 'error');
    } finally {
      setIsSendingNotif(false);
    }
  };

  const handleUpdateTicketStatus = async (ticket: SupportTicket, status: SupportTicket['status']) => {
    try {
      await api.adminUpdateTicket(ticket.id, {
        status,
        admin_note: ticketNotes[ticket.id]?.trim() || ticket.admin_note
      });
      showToast(`Ticket "${ticket.subject}" marked ${status}.`, 'success');
      await fetchUsers();
    } catch (err: any) {
      showToast(err?.message || 'Failed to update ticket', 'error');
    }
  };

  const handleUpdateCrashStatus = async (report: CrashReport, status: CrashReport['status']) => {
    try {
      await api.adminUpdateCrashReport(report.id, status);
      showToast(`Crash report marked ${status}.`, 'success');
      await fetchUsers();
    } catch (err: any) {
      showToast(err?.message || 'Failed to update crash report', 'error');
    }
  };

  if (currentUser?.role !== 'admin') {
    return null;
  }

  return (
    <LiquidGlassCard variant="primary" className="space-y-4 border border-blue-500/20 shadow-md">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div className="flex items-center gap-3">
          <div className="w-10 h-10 rounded-2xl bg-gradient-to-tr from-blue-600 via-indigo-600 to-cyan-500 p-0.5 shadow-md flex items-center justify-center shrink-0">
            <div className="w-full h-full rounded-[14px] bg-white dark:bg-slate-900 flex items-center justify-center text-blue-600 dark:text-blue-400">
              <Users size={20} />
            </div>
          </div>
          <div>
            <div className="flex items-center gap-2">
              <h3 className="text-base font-bold text-slate-900 dark:text-white">
                Admin & Account Management
              </h3>
              <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-[10px] font-bold bg-blue-500/15 text-blue-700 dark:text-blue-300 border border-blue-500/30">
                <ShieldCheck size={11} />
                Admin Only
              </span>
            </div>
            <p className="text-xs text-slate-500 dark:text-slate-400">
              Provision authorized administrator and user accounts directly from your dashboard.
            </p>
          </div>
        </div>

        <div className="flex items-center gap-2 flex-wrap sm:flex-nowrap">
          <LiquidButton
            type="button"
            variant="secondary"
            size="sm"
            onClick={handleRunDiagnosticTest}
            isLoading={isRunningDiagnostic}
            icon={<Activity size={13} className={isRunningDiagnostic ? 'animate-spin text-teal-400' : 'text-teal-500'} />}
            className="border-teal-500/30 text-teal-700 dark:text-teal-300 hover:bg-teal-500/10"
          >
            {isRunningDiagnostic ? 'Testing Pipeline...' : 'Test Approval Pipeline'}
          </LiquidButton>
          <LiquidButton
            type="button"
            variant="secondary"
            size="sm"
            onClick={fetchUsers}
            isLoading={isLoading}
            icon={<RefreshCw size={13} className={isLoading ? 'animate-spin' : ''} />}
          >
            Refresh
          </LiquidButton>
          <LiquidButton
            type="button"
            variant="primary"
            size="sm"
            onClick={() => setIsModalOpen(true)}
            className="bg-gradient-to-r from-blue-600 to-indigo-600"
            icon={<UserPlus size={14} />}
          >
            Create Account
          </LiquidButton>
        </div>
      </div>

      {/* Admin Operations Switcher Tabs */}
      <div className="flex items-center gap-1.5 overflow-x-auto no-scrollbar pb-1">
        {[
          { id: 'users', label: `Users & Approvals (${users.length})`, icon: Users },
          { id: 'overview', label: 'System Overview', icon: BarChart3 },
          { id: 'push', label: 'Push Composer', icon: Bell },
          { id: 'audit', label: `Audit Logs (${auditLogs.length})`, icon: FileSearch },
          { id: 'tickets', label: `Tickets & Crashes (${tickets.length + crashReports.length})`, icon: LifeBuoy },
          { id: 'settings', label: 'App Settings', icon: SettingsIcon }
        ].map(t => {
          const Icon = t.icon;
          const active = adminOpTab === t.id;
          return (
            <button
              key={t.id}
              type="button"
              onClick={() => setAdminOpTab(t.id as typeof adminOpTab)}
              className={`px-3 py-1.5 rounded-xl text-xs font-bold flex items-center gap-1.5 whitespace-nowrap cursor-pointer transition-all border ${
                active
                  ? 'bg-emerald-500/15 text-emerald-700 dark:text-emerald-300 border-emerald-500/35 shadow-xs'
                  : 'bg-white/50 dark:bg-white/5 text-slate-600 dark:text-slate-300 border-slate-200/70 dark:border-white/10 hover:bg-black/5 dark:hover:bg-white/10'
              }`}
            >
              <Icon size={13} />
              <span>{t.label}</span>
            </button>
          );
        })}
      </div>

      {/* OVERVIEW & FINANCIAL ACTIVITY TAB */}
      {adminOpTab === 'overview' && (
        <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 gap-2.5">
          {[
            { label: 'Total Users', value: overview?.totalUsers ?? users.length },
            { label: 'Active Users (30d)', value: overview?.activeUsers ?? 0 },
            { label: 'Pending Approvals', value: overview?.pendingUsers ?? pendingUsers.length },
            { label: 'Approved Users', value: overview?.approvedUsers ?? users.length },
            { label: 'Active Contacts', value: overview?.totalPeople ?? 0 },
            { label: 'Transactions', value: overview?.totalTransactions ?? 0 },
            { label: 'Total Given', value: `₹${(overview?.totalGivenVolume ?? 0).toLocaleString('en-IN')}` },
            { label: 'Total Returned', value: `₹${(overview?.totalReturnedVolume ?? 0).toLocaleString('en-IN')}` },
            { label: 'Pending Balance', value: `₹${(overview?.totalPendingVolume ?? 0).toLocaleString('en-IN')}` },
            { label: 'Shopping Volume', value: `₹${(overview?.totalShoppingVolume ?? 0).toLocaleString('en-IN')}` },
            { label: 'Payment Requests', value: overview?.totalPaymentRequests ?? 0 },
            { label: 'Open Tickets / Errors', value: (overview?.openTickets ?? 0) + (overview?.openCrashReports ?? 0) }
          ].map(card => (
            <div
              key={card.label}
              className="p-3 rounded-2xl liquid-glass-secondary border border-slate-200/60 dark:border-white/10"
            >
              <div className="text-[10px] font-bold uppercase tracking-wider text-slate-400">{card.label}</div>
              <div className="text-base font-black text-slate-900 dark:text-white mt-0.5 tabular-nums">
                {card.value}
              </div>
            </div>
          ))}
        </div>
      )}

      {/* APPLICATION SETTINGS TAB */}
      {adminOpTab === 'settings' && appSettings && (
        <form onSubmit={handleSaveSettings} className="p-4 sm:p-5 rounded-2xl liquid-glass-secondary border border-slate-200/60 dark:border-white/10 space-y-4">
          <div>
            <h4 className="text-sm font-black text-slate-900 dark:text-white">Application Settings</h4>
            <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
              Control registration approval mode, support contact, and public ledger sharing globally.
            </p>
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="block text-[11px] font-bold uppercase tracking-wider text-slate-600 dark:text-slate-300 mb-1">
                Support Email
              </label>
              <input
                type="email"
                required
                value={appSettings.supportEmail}
                onChange={e => setAppSettings({ ...appSettings, supportEmail: e.target.value })}
                className="w-full px-3.5 py-2 rounded-xl text-xs font-medium glass-input"
              />
            </div>
            <div>
              <label className="block text-[11px] font-bold uppercase tracking-wider text-slate-600 dark:text-slate-300 mb-1">
                New Account Mode
              </label>
              <select
                value={appSettings.registrationMode}
                onChange={e => setAppSettings({ ...appSettings, registrationMode: e.target.value as AppSettings['registrationMode'] })}
                className="w-full px-3.5 py-2 rounded-xl text-xs font-medium glass-input"
              >
                <option value="approval_required">Require Admin Approval</option>
                <option value="auto_approve">Auto-Approve Registrations</option>
              </select>
            </div>
          </div>
          <div>
            <label className="block text-[11px] font-bold uppercase tracking-wider text-slate-600 dark:text-slate-300 mb-1">
              Maintenance / Notice Banner (optional)
            </label>
            <input
              type="text"
              maxLength={240}
              value={appSettings.maintenanceBanner}
              onChange={e => setAppSettings({ ...appSettings, maintenanceBanner: e.target.value })}
              placeholder="Leave blank for normal operation"
              className="w-full px-3.5 py-2 rounded-xl text-xs font-medium glass-input"
            />
          </div>
          <label className="flex items-center gap-2.5 text-xs font-semibold text-slate-700 dark:text-slate-200 cursor-pointer">
            <input
              type="checkbox"
              checked={appSettings.allowPublicShares}
              onChange={e => setAppSettings({ ...appSettings, allowPublicShares: e.target.checked })}
              className="w-4 h-4 rounded accent-emerald-600"
            />
            <span>Allow public shared ledger &amp; payment request links</span>
          </label>
          <div className="flex items-center justify-between pt-2 border-t border-slate-200/60 dark:border-white/10">
            <span className="text-[11px] text-slate-400">
              {appSettings.updatedBy ? `Last saved by ${appSettings.updatedBy}` : 'Server-enforced configuration'}
            </span>
            <LiquidButton type="submit" variant="primary" size="sm" isLoading={isSavingSettings}>
              Save Settings
            </LiquidButton>
          </div>
        </form>
      )}

      {/* ADMIN PUSH NOTIFICATION COMPOSER (Send Real Notifications to App Users) */}
      {(adminOpTab === 'push' || adminOpTab === 'users') && (
      <form
        onSubmit={handleSendAdminNotification}
        className="p-4 sm:p-5 rounded-2xl bg-gradient-to-br from-blue-500/10 via-indigo-500/5 to-emerald-500/10 border border-blue-500/30 space-y-3.5"
      >
        <div className="flex items-center justify-between gap-2 flex-wrap">
          <div className="flex items-center gap-2.5">
            <div className="w-9 h-9 rounded-xl bg-gradient-to-tr from-blue-600 to-indigo-600 text-white flex items-center justify-center shadow-md shrink-0">
              <Bell size={18} />
            </div>
            <div>
              <h4 className="text-sm font-black text-slate-900 dark:text-white flex items-center gap-2">
                <span>Send Notification to App Users</span>
                <span className="px-2 py-0.5 rounded-full text-[9px] font-black bg-emerald-500/20 text-emerald-700 dark:text-emerald-300 border border-emerald-500/30">
                  Categorized Push + Deep Link
                </span>
              </h4>
              <p className="text-[11px] text-slate-600 dark:text-slate-400">
                Broadcast categorized alerts, payment notices, or deep-linked announcements to users.
              </p>
            </div>
          </div>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          <div>
            <label className="block text-[11px] font-bold uppercase tracking-wider text-slate-600 dark:text-slate-300 mb-1">
              Notification Title
            </label>
            <input
              type="text"
              required
              value={notifTitle}
              onChange={e => setNotifTitle(e.target.value)}
              placeholder="e.g., Scheduled Maintenance Notice"
              className="w-full px-3.5 py-2 rounded-xl text-xs font-medium glass-input"
            />
          </div>

          <div className="grid grid-cols-2 gap-2">
            <div>
              <label className="block text-[11px] font-bold uppercase tracking-wider text-slate-600 dark:text-slate-300 mb-1">
                Recipient
              </label>
              <select
                value={notifTargetUserId}
                onChange={e => setNotifTargetUserId(e.target.value)}
                className="w-full px-3 py-2 rounded-xl text-xs font-medium glass-input"
              >
                <option value="all">All Users ({users.length})</option>
                {users.map(u => (
                  <option key={u.id} value={u.id}>
                    {u.name || u.email}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label className="block text-[11px] font-bold uppercase tracking-wider text-slate-600 dark:text-slate-300 mb-1">
                Alert Sound
              </label>
              <select
                value={notifSound}
                onChange={e => setNotifSound(e.target.value as AdminNotificationSoundType)}
                className="w-full px-3 py-2 rounded-xl text-xs font-medium glass-input"
              >
                <option value="notification">Notification Chime</option>
                <option value="payment-given">Payment Out FX</option>
                <option value="payment-returned">Return Chime FX</option>
                <option value="none">Silent</option>
              </select>
            </div>
          </div>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
          <div>
            <label className="block text-[11px] font-bold uppercase tracking-wider text-slate-600 dark:text-slate-300 mb-1">
              Category
            </label>
            <select
              value={notifCategory}
              onChange={e => setNotifCategory(e.target.value as NotificationCategory)}
              className="w-full px-3 py-2 rounded-xl text-xs font-medium glass-input"
            >
              <option value="update">App Update</option>
              <option value="app_update">APK / Play Release</option>
              <option value="payment_request">Payment Request</option>
              <option value="reminder">Due Reminder</option>
              <option value="security">Security Alert</option>
              <option value="alert">General Alert</option>
              <option value="promotion">Notice / Highlight</option>
            </select>
          </div>

          <div>
            <label className="block text-[11px] font-bold uppercase tracking-wider text-slate-600 dark:text-slate-300 mb-1">
              Destination Screen
            </label>
            <select
              value={notifDestinationScreen}
              onChange={e => setNotifDestinationScreen(e.target.value)}
              className="w-full px-3 py-2 rounded-xl text-xs font-medium glass-input"
            >
              <option value="/dashboard">/dashboard (Overview)</option>
              <option value="/people">/people (Contacts &amp; UPI)</option>
              <option value="/transactions">/transactions (Ledger)</option>
              <option value="/reminders">/reminders (Alerts)</option>
              <option value="/shopping">/shopping (Daily Spends)</option>
              <option value="/settings">/settings (Preferences)</option>
            </select>
          </div>

          <div>
            <label className="block text-[11px] font-bold uppercase tracking-wider text-slate-600 dark:text-slate-300 mb-1">
              Banner Image URL (Optional)
            </label>
            <input
              type="url"
              value={notifImageUrl}
              onChange={e => setNotifImageUrl(e.target.value)}
              placeholder="https://..."
              className="w-full px-3 py-2 rounded-xl text-xs font-medium glass-input"
            />
          </div>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
          <div>
            <label className="block text-[11px] font-bold uppercase tracking-wider text-slate-600 dark:text-slate-300 mb-1">
              Schedule At (Optional)
            </label>
            <input
              type="datetime-local"
              value={notifScheduledAt}
              onChange={e => setNotifScheduledAt(e.target.value)}
              className="w-full px-3 py-2 rounded-xl text-xs font-medium glass-input"
            />
          </div>
          <div>
            <label className="block text-[11px] font-bold uppercase tracking-wider text-slate-600 dark:text-slate-300 mb-1">
              Expires At (Optional)
            </label>
            <input
              type="datetime-local"
              value={notifExpiresAt}
              onChange={e => setNotifExpiresAt(e.target.value)}
              className="w-full px-3 py-2 rounded-xl text-xs font-medium glass-input"
            />
          </div>
        </div>

        <div>
          <label className="block text-[11px] font-bold uppercase tracking-wider text-slate-600 dark:text-slate-300 mb-1">
            Message Body
          </label>
          <textarea
            rows={2}
            required
            value={notifBody}
            onChange={e => setNotifBody(e.target.value)}
            placeholder="Write an announcement, reminder, or v6.6.0 update notice to deliver to users..."
            className="w-full px-3.5 py-2 rounded-xl text-xs font-medium glass-input resize-none"
          />
        </div>

        <div className="flex items-center justify-between gap-3 flex-wrap">
          <div className="flex items-center gap-3.5 flex-wrap text-xs">
            <label className="flex items-center gap-1.5 cursor-pointer font-semibold text-slate-700 dark:text-slate-200">
              <input
                type="checkbox"
                checked={notifIncludeApk}
                onChange={e => setNotifIncludeApk(e.target.checked)}
                className="rounded border-slate-300 text-blue-600"
              />
              <Smartphone size={14} className="text-indigo-500" />
              <span>Attach APK Link</span>
            </label>

            <label className="flex items-center gap-1.5 cursor-pointer font-semibold text-slate-700 dark:text-slate-200">
              <input
                type="checkbox"
                checked={notifPriority === 'high'}
                onChange={e => setNotifPriority(e.target.checked ? 'high' : 'normal')}
                className="rounded border-slate-300 text-rose-600"
              />
              <span>High Priority</span>
            </label>

            <label className="flex items-center gap-1.5 cursor-pointer font-semibold text-slate-700 dark:text-slate-200">
              <input
                type="checkbox"
                checked={notifLockSensitive}
                onChange={e => setNotifLockSensitive(e.target.checked)}
                className="rounded border-slate-300 text-amber-600"
              />
              <span>Mask Sensitive</span>
            </label>

            <label className="flex items-center gap-1.5 cursor-pointer font-semibold text-slate-700 dark:text-slate-200">
              <input
                type="checkbox"
                checked={notifIsDraft}
                onChange={e => setNotifIsDraft(e.target.checked)}
                className="rounded border-slate-300 text-slate-600"
              />
              <span>Save Draft</span>
            </label>
          </div>

          <LiquidButton
            type="submit"
            variant="primary"
            size="sm"
            isLoading={isSendingNotif}
            icon={<Send size={13} />}
            className="bg-gradient-to-r from-blue-600 to-indigo-600 font-bold"
          >
            {notifIsDraft ? 'Save Draft' : 'Send Notification Now'}
          </LiquidButton>
        </div>
      </form>
      )}

      {/* ADMIN AUDIT LOGS TAB */}
      {adminOpTab === 'audit' && (
        <div className="space-y-2 max-h-72 overflow-y-auto pr-1">
          {auditLogs.length === 0 ? (
            <div className="p-4 rounded-2xl liquid-glass-secondary text-xs text-slate-400 text-center">
              No administrative audit entries recorded yet.
            </div>
          ) : (
            auditLogs.map(log => (
              <div
                key={log.id}
                className="p-3 rounded-xl liquid-glass-secondary border border-slate-200/60 dark:border-white/10 flex items-start justify-between gap-3 text-xs"
              >
                <div className="min-w-0">
                  <div className="font-bold text-slate-900 dark:text-white flex items-center gap-1.5 flex-wrap">
                    <span className="px-1.5 py-0.5 rounded bg-blue-500/15 text-blue-600 dark:text-blue-300 font-mono text-[10px]">
                      {log.action}
                    </span>
                    <span className="text-[11px] text-slate-500 font-mono">{log.actor_email}</span>
                  </div>
                  <div className="text-[11px] text-slate-600 dark:text-slate-300 mt-0.5">{log.summary}</div>
                </div>
                <span className="text-[10px] font-mono text-slate-400 shrink-0">
                  {new Date(log.created_at).toLocaleString()}
                </span>
              </div>
            ))
          )}
        </div>
      )}

      {/* SUPPORT TICKETS & CRASH REPORTS TAB */}
      {adminOpTab === 'tickets' && (
        <div className="space-y-4">
          <div className="space-y-2">
            <h4 className="text-xs font-black uppercase tracking-wider text-slate-500 dark:text-slate-400 flex items-center gap-1.5">
              <LifeBuoy size={13} className="text-blue-500" />
              <span>User Support Tickets ({tickets.length})</span>
            </h4>
            {tickets.length === 0 ? (
              <div className="p-3 rounded-xl liquid-glass-secondary text-xs text-slate-400">
                No support tickets pending review.
              </div>
            ) : (
              tickets.map(ticket => (
                <div
                  key={ticket.id}
                  className="p-3 rounded-xl liquid-glass-secondary border border-slate-200/60 dark:border-white/10 space-y-2 text-xs"
                >
                  <div className="flex items-start justify-between gap-2">
                    <div>
                      <div className="font-bold text-slate-900 dark:text-white">{ticket.subject}</div>
                      <div className="text-[11px] text-slate-500">
                        {ticket.user_email} • {ticket.category}
                      </div>
                      <p className="text-[11px] text-slate-700 dark:text-slate-300 mt-1">{ticket.message}</p>
                    </div>
                    <span className="px-2 py-0.5 rounded-full text-[10px] font-bold uppercase bg-amber-500/15 text-amber-700 dark:text-amber-300 shrink-0">
                      {ticket.status}
                    </span>
                  </div>
                  <div className="flex items-center gap-2 flex-wrap">
                    <input
                      type="text"
                      value={ticketNotes[ticket.id] ?? ticket.admin_note ?? ''}
                      onChange={e => setTicketNotes(prev => ({ ...prev, [ticket.id]: e.target.value }))}
                      placeholder="Add admin response note..."
                      className="flex-1 min-w-[160px] px-2.5 py-1.5 rounded-lg text-[11px] glass-input"
                    />
                    <button
                      type="button"
                      onClick={() => handleUpdateTicketStatus(ticket, 'in_review')}
                      className="px-2.5 py-1.5 rounded-lg bg-blue-500/15 text-blue-700 dark:text-blue-300 font-bold text-[11px] cursor-pointer"
                    >
                      In Review
                    </button>
                    <button
                      type="button"
                      onClick={() => handleUpdateTicketStatus(ticket, 'resolved')}
                      className="px-2.5 py-1.5 rounded-lg bg-emerald-600 text-white font-bold text-[11px] cursor-pointer"
                    >
                      Resolve
                    </button>
                  </div>
                </div>
              ))
            )}
          </div>

          <div className="space-y-2">
            <h4 className="text-xs font-black uppercase tracking-wider text-slate-500 dark:text-slate-400 flex items-center gap-1.5">
              <Bug size={13} className="text-rose-500" />
              <span>App &amp; Android Crash Reports ({crashReports.length})</span>
            </h4>
            {crashReports.length === 0 ? (
              <div className="p-3 rounded-xl liquid-glass-secondary text-xs text-slate-400">
                No crash reports recorded.
              </div>
            ) : (
              crashReports.map(rep => (
                <div
                  key={rep.id}
                  className="p-3 rounded-xl liquid-glass-secondary border border-slate-200/60 dark:border-white/10 flex items-start justify-between gap-2 text-xs"
                >
                  <div className="min-w-0">
                    <div className="font-bold text-slate-900 dark:text-white truncate">{rep.message}</div>
                    <div className="text-[11px] text-slate-500 font-mono">
                      v{rep.app_version} • {rep.platform} {rep.route ? `• ${rep.route}` : ''}
                    </div>
                  </div>
                  <div className="flex items-center gap-1.5 shrink-0">
                    <span className="px-2 py-0.5 rounded-full text-[10px] font-bold uppercase bg-rose-500/15 text-rose-700 dark:text-rose-300">
                      {rep.status}
                    </span>
                    {rep.status !== 'resolved' && (
                      <button
                        type="button"
                        onClick={() => handleUpdateCrashStatus(rep, 'resolved')}
                        className="px-2 py-1 rounded-lg bg-emerald-600 text-white text-[10px] font-bold cursor-pointer"
                      >
                        Resolve
                      </button>
                    )}
                  </div>
                </div>
              ))
            )}
          </div>
        </div>
      )}

      {/* ADMIN APPROVAL PIPELINE DIAGNOSTIC SUITE */}
      {(isDiagnosticOpen || diagnosticResult) && (
        <div className="p-4 rounded-2xl liquid-glass-secondary border border-teal-500/30 space-y-3.5 relative overflow-hidden">
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-2">
              <div className="w-7 h-7 rounded-lg bg-teal-500/15 text-teal-500 flex items-center justify-center">
                <Terminal size={15} />
              </div>
              <div>
                <h4 className="text-xs sm:text-sm font-black text-slate-900 dark:text-white flex items-center gap-1.5">
                  <span>Admin Approval Live Diagnostic Test</span>
                  <span className="px-2 py-0.2 rounded-full text-[9px] font-black bg-teal-500/20 text-teal-700 dark:text-teal-300 border border-teal-500/30">
                    Self-Test Active
                  </span>
                </h4>
              </div>
            </div>

            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={handleRunDiagnosticTest}
                disabled={isRunningDiagnostic}
                className="px-2.5 py-1 rounded-lg bg-teal-500/15 hover:bg-teal-500/25 text-teal-700 dark:text-teal-300 text-[11px] font-bold transition-all flex items-center gap-1 cursor-pointer disabled:opacity-50"
              >
                <RefreshCw size={11} className={isRunningDiagnostic ? 'animate-spin' : ''} />
                <span>Rerun Test</span>
              </button>
              <button
                type="button"
                onClick={() => setIsDiagnosticOpen(false)}
                className="p-1 rounded-lg hover:bg-black/5 dark:hover:bg-white/5 text-slate-400 text-xs cursor-pointer"
              >
                <X size={14} />
              </button>
            </div>
          </div>

          {isRunningDiagnostic && (
            <div className="p-4 rounded-xl bg-black/5 dark:bg-white/5 flex items-center justify-center gap-2 text-xs font-medium text-slate-600 dark:text-slate-300">
              <RefreshCw size={14} className="animate-spin text-teal-500" />
              <span>Simulating test applicant, pending queue validation, administrative approval & token session grant...</span>
            </div>
          )}

          {diagnosticResult && (
            <div className="space-y-2.5">
              <div className={`p-3 rounded-xl border flex items-center justify-between ${
                diagnosticResult.success
                  ? 'bg-emerald-500/10 border-emerald-500/30 text-emerald-800 dark:text-emerald-200'
                  : 'bg-rose-500/10 border-rose-500/30 text-rose-800 dark:text-rose-200'
              }`}>
                <div className="flex items-center gap-2">
                  <CheckCircle2 size={16} className="text-emerald-500 shrink-0" />
                  <span className="text-xs font-bold">{diagnosticResult.summary}</span>
                </div>
                <span className="text-[10px] font-mono text-slate-400">
                  {new Date(diagnosticResult.timestamp).toLocaleTimeString()}
                </span>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                {diagnosticResult.phases.map((phase, idx) => (
                  <div
                    key={idx}
                    className="p-2.5 rounded-xl bg-white/70 dark:bg-slate-900/70 border border-slate-200/60 dark:border-white/10 flex items-start gap-2.5 shadow-2xs"
                  >
                    <div className="w-5 h-5 rounded-md bg-emerald-500/15 text-emerald-600 dark:text-emerald-400 flex items-center justify-center font-bold text-[10px] shrink-0 mt-0.5">
                      ✓
                    </div>
                    <div className="space-y-0.5 min-w-0">
                      <div className="text-[11px] font-bold text-slate-900 dark:text-white flex items-center gap-1.5">
                        <span>Phase {idx + 1}: {phase.phase}</span>
                        <span className="text-[9px] px-1.5 py-0.2 rounded-md bg-emerald-500/15 text-emerald-700 dark:text-emerald-300 font-extrabold uppercase">
                          {phase.status}
                        </span>
                      </div>
                      <p className="text-[10px] text-slate-500 dark:text-slate-400 leading-tight">
                        {phase.detail}
                      </p>
                    </div>
                  </div>
                ))}
              </div>
            </div>
          )}
        </div>
      )}

      {/* PENDING REGISTRATION APPROVALS QUEUE */}

      {pendingUsers.length > 0 && (
        <div className="p-4 rounded-2xl bg-amber-500/10 border border-amber-500/30 space-y-3">
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-2">
              <span className="w-2.5 h-2.5 rounded-full bg-amber-500 animate-ping" />
              <h4 className="text-xs sm:text-sm font-bold text-amber-900 dark:text-amber-200 flex items-center gap-1.5">
                <Clock size={15} className="text-amber-500" />
                <span>Pending Registration Requests ({pendingUsers.length})</span>
              </h4>
            </div>
            <span className="text-[10px] font-extrabold px-2.5 py-0.5 rounded-full bg-amber-500/20 text-amber-700 dark:text-amber-300 border border-amber-500/30">
              Action Required
            </span>
          </div>
          <p className="text-xs text-slate-600 dark:text-slate-300">
            The following users signed up and are waiting for administrator approval before logging in:
          </p>

          <div className="space-y-2">
            {pendingUsers.map(pUser => (
              <div
                key={pUser.id}
                className="p-3 rounded-xl bg-white/80 dark:bg-slate-900/80 border border-amber-500/20 flex flex-col sm:flex-row sm:items-center justify-between gap-3 shadow-xs"
              >
                <div className="flex items-center gap-3">
                  <div className="w-9 h-9 rounded-xl bg-amber-500/15 text-amber-600 dark:text-amber-400 flex items-center justify-center font-bold text-sm shrink-0">
                    {pUser.name ? pUser.name.charAt(0).toUpperCase() : 'U'}
                  </div>
                  <div>
                    <div className="text-xs font-bold text-slate-900 dark:text-white flex items-center gap-1.5 flex-wrap">
                      <span>{pUser.name || 'Unnamed User'}</span>
                      <span className="text-[10px] px-2 py-0.2 rounded-md bg-slate-100 dark:bg-slate-800 text-slate-500 font-normal">
                        {pUser.role === 'admin' ? 'Admin Request' : 'Standard User'}
                      </span>
                      {pUser.account_number && (
                        <span className="text-[10px] px-2 py-0.2 rounded-md bg-blue-500/10 text-blue-600 dark:text-blue-400 font-mono">
                          {pUser.account_number}
                        </span>
                      )}
                    </div>
                    <div className="text-[11px] text-slate-500 dark:text-slate-400 font-mono">
                      {pUser.email}
                      <span className="mx-1 text-slate-300 dark:text-slate-700">•</span>
                      <span>Requested {new Date(pUser.created_at).toLocaleDateString()}</span>
                    </div>
                  </div>
                </div>

                <div className="flex items-center gap-2 self-end sm:self-center shrink-0">
                  <button
                    type="button"
                    disabled={isApprovingId === pUser.id}
                    onClick={() => handleRejectUser(pUser)}
                    className="px-3 py-1.5 rounded-xl border border-rose-500/30 bg-rose-500/10 hover:bg-rose-500/20 text-rose-600 dark:text-rose-400 text-xs font-bold transition-colors cursor-pointer flex items-center gap-1 disabled:opacity-40"
                  >
                    <UserX size={13} />
                    <span>Reject</span>
                  </button>
                  <button
                    type="button"
                    disabled={isApprovingId === pUser.id}
                    onClick={() => handleApproveUser(pUser)}
                    className="px-3 py-1.5 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold transition-colors cursor-pointer flex items-center gap-1 shadow-sm shadow-emerald-600/25 disabled:opacity-40"
                  >
                    <UserCheck size={13} />
                    <span>{isApprovingId === pUser.id ? 'Approving...' : 'Approve & Allow Login'}</span>
                  </button>
                </div>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* Users Count Summary */}
      <div className="grid grid-cols-2 sm:grid-cols-3 gap-2.5 pt-1">
        <div className="p-3 rounded-xl liquid-glass-secondary border border-slate-200/60 dark:border-white/10">
          <div className="text-[11px] text-slate-400 font-medium">Total Accounts</div>
          <div className="text-sm font-bold text-slate-900 dark:text-white mt-0.5">
            {users.length} Registered
          </div>
        </div>
        <div className="p-3 rounded-xl liquid-glass-secondary border border-slate-200/60 dark:border-white/10">
          <div className="text-[11px] text-slate-400 font-medium">Administrators</div>
          <div className="text-sm font-bold text-blue-600 dark:text-blue-400 mt-0.5">
            {users.filter(u => u.role === 'admin').length} Active Admins
          </div>
        </div>
        <div className="p-3 rounded-xl liquid-glass-secondary border border-slate-200/60 dark:border-white/10 col-span-2 sm:col-span-1">
          <div className="text-[11px] text-slate-400 font-medium">Standard Accounts</div>
          <div className="text-sm font-bold text-indigo-600 dark:text-indigo-400 mt-0.5">
            {users.filter(u => u.role !== 'admin').length} Users
          </div>
        </div>
      </div>

      {/* Accounts List */}
      <div className="space-y-2 pt-1">
        {users.length === 0 && !isLoading && (
          <div className="text-center py-6 text-xs text-slate-400">
            No accounts found. Click "Create Account" above to provision the first user.
          </div>
        )}

        {users.map(u => {
          const isCurrent = currentUser?.id === u.id;
          const isAdmin = u.role === 'admin';

          return (
            <div
              key={u.id}
              className={`p-3 sm:p-3.5 rounded-2xl liquid-glass-secondary border transition-all flex flex-col sm:flex-row sm:items-center justify-between gap-3 ${
                isCurrent
                  ? 'border-blue-500/40 bg-blue-500/5'
                  : 'border-slate-200/60 dark:border-white/10'
              }`}
            >
              <div className="flex items-center gap-3 min-w-0">
                <div className={`w-9 h-9 rounded-xl flex items-center justify-center shrink-0 font-bold text-xs ${
                  isAdmin
                    ? 'bg-gradient-to-tr from-blue-600 to-indigo-600 text-white shadow-xs'
                    : 'bg-slate-200 dark:bg-slate-800 text-slate-700 dark:text-slate-300'
                }`}>
                  {u.name ? u.name.charAt(0).toUpperCase() : u.email.charAt(0).toUpperCase()}
                </div>

                <div className="min-w-0">
                  <div className="flex items-center gap-2 flex-wrap">
                    <span className="text-xs sm:text-sm font-bold text-slate-900 dark:text-white truncate">
                      {u.name || 'Unnamed Account'}
                    </span>
                    {isCurrent && (
                      <span className="text-[10px] font-bold px-2 py-0.5 rounded-full bg-emerald-500/15 text-emerald-600 dark:text-emerald-400 border border-emerald-500/30">
                        You (Active)
                      </span>
                    )}
                    <span className={`text-[10px] font-bold px-2 py-0.5 rounded-full flex items-center gap-1 ${
                      isAdmin
                        ? 'bg-blue-500/15 text-blue-600 dark:text-blue-400 border border-blue-500/30'
                        : 'bg-slate-500/15 text-slate-600 dark:text-slate-400 border border-slate-500/30'
                    }`}>
                      {isAdmin ? <ShieldCheck size={10} /> : <UserIcon size={10} />}
                      {isAdmin ? 'Admin' : 'User'}
                    </span>
                  </div>

                  <div className="flex items-center gap-2 text-[11px] text-slate-500 dark:text-slate-400 truncate mt-0.5 flex-wrap">
                    <span className="truncate">{u.email}</span>
                    {u.account_number && (
                      <>
                        <span>•</span>
                        <span className="font-mono text-blue-600 dark:text-blue-400 font-semibold">
                          {u.account_number}
                        </span>
                      </>
                    )}
                    <span>•</span>
                    <span className="shrink-0 flex items-center gap-1">
                      <Calendar size={10} />
                      {new Date(u.created_at).toLocaleDateString()}
                    </span>
                  </div>
                </div>
              </div>

              {/* Actions */}
              <div className="flex items-center gap-1.5 self-end sm:self-center shrink-0">
                {!isCurrent && (
                  <>
                    <button
                      type="button"
                      onClick={() => handleToggleRole(u)}
                      title={`Switch to ${isAdmin ? 'Standard User' : 'Administrator'}`}
                      className="px-2.5 py-1.5 rounded-xl text-[11px] font-bold liquid-glass-secondary border border-slate-200/60 dark:border-white/10 text-slate-700 dark:text-slate-300 hover:text-blue-600 dark:hover:text-blue-400 cursor-pointer transition-colors"
                    >
                      Make {isAdmin ? 'User' : 'Admin'}
                    </button>
                    <button
                      type="button"
                      onClick={() => setDeleteConfirmUser(u)}
                      title="Delete Account"
                      className="p-1.5 rounded-xl text-rose-500 hover:bg-rose-500/10 cursor-pointer transition-colors"
                    >
                      <Trash2 size={14} />
                    </button>
                  </>
                )}
              </div>
            </div>
          );
        })}
      </div>

      {/* CREATE USER MODAL */}
      <AnimatePresence>
        {isModalOpen && (
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/60 backdrop-blur-md"
          >
            <motion.div
              initial={{ scale: 0.92, opacity: 0, y: 15 }}
              animate={{ scale: 1, opacity: 1, y: 0 }}
              exit={{ scale: 0.92, opacity: 0, y: 15 }}
              className="p-6 rounded-3xl liquid-glass-card max-w-md w-full shadow-2xl border border-white/20 relative"
            >
              <button
                type="button"
                onClick={() => setIsModalOpen(false)}
                className="absolute right-4 top-4 p-1 rounded-full text-slate-400 hover:text-white hover:bg-white/10 transition-colors"
              >
                <X size={18} />
              </button>

              <div className="flex items-center gap-2.5 mb-4">
                <div className="p-2 rounded-xl bg-blue-500/20 text-blue-400">
                  <UserPlus size={20} />
                </div>
                <div>
                  <h3 className="text-base font-bold text-slate-900 dark:text-white">
                    Create New Account
                  </h3>
                  <p className="text-xs text-slate-600 dark:text-slate-400">
                    Administrator provisioning for FinancialFree
                  </p>
                </div>
              </div>

              <form onSubmit={handleCreateUser} className="space-y-3.5">
                <div>
                  <label className="block text-xs font-semibold uppercase tracking-wider text-slate-700 dark:text-slate-400 mb-1">
                    Full Name
                  </label>
                  <div className="relative">
                    <UserIcon size={16} className="absolute left-3.5 top-1/2 -translate-y-1/2 text-slate-400" />
                    <input
                      type="text"
                      required
                      value={name}
                      onChange={e => setName(e.target.value)}
                      placeholder="Account Holder Name"
                      className="w-full pl-10 pr-4 py-2.5 rounded-2xl liquid-glass-secondary border border-slate-300 dark:border-white/10 text-slate-900 dark:text-white text-sm font-medium glass-input"
                    />
                  </div>
                </div>

                <div>
                  <label className="block text-xs font-semibold uppercase tracking-wider text-slate-700 dark:text-slate-400 mb-1">
                    Email Address
                  </label>
                  <div className="relative">
                    <Mail size={16} className="absolute left-3.5 top-1/2 -translate-y-1/2 text-slate-400" />
                    <input
                      type="email"
                      required
                      value={email}
                      onChange={e => setEmail(e.target.value)}
                      placeholder="account@financialfree.com"
                      className="w-full pl-10 pr-4 py-2.5 rounded-2xl liquid-glass-secondary border border-slate-300 dark:border-white/10 text-slate-900 dark:text-white text-sm font-medium glass-input"
                    />
                  </div>
                </div>

                <div>
                  <label className="block text-xs font-semibold uppercase tracking-wider text-slate-700 dark:text-slate-400 mb-1">
                    Role
                  </label>
                  <div className="grid grid-cols-2 gap-2">
                    <button
                      type="button"
                      onClick={() => setRole('admin')}
                      className={`py-2 px-3 rounded-xl border text-xs font-bold flex items-center justify-center gap-1.5 cursor-pointer transition-all ${
                        role === 'admin'
                          ? 'bg-blue-600 text-white border-blue-500 shadow-sm'
                          : 'liquid-glass-secondary border-slate-300 dark:border-white/10 text-slate-700 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white'
                      }`}
                    >
                      <ShieldCheck size={14} />
                      <span>Administrator</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => setRole('user')}
                      className={`py-2 px-3 rounded-xl border text-xs font-bold flex items-center justify-center gap-1.5 cursor-pointer transition-all ${
                        role === 'user'
                          ? 'bg-indigo-600 text-white border-indigo-500 shadow-sm'
                          : 'liquid-glass-secondary border-slate-300 dark:border-white/10 text-slate-700 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white'
                      }`}
                    >
                      <UserIcon size={14} />
                      <span>Standard User</span>
                    </button>
                  </div>
                </div>

                <div>
                  <label className="block text-xs font-semibold uppercase tracking-wider text-slate-700 dark:text-slate-400 mb-1">
                    Password
                  </label>
                  <div className="relative">
                    <Lock size={16} className="absolute left-3.5 top-1/2 -translate-y-1/2 text-slate-400" />
                    <input
                      type={showPassword ? 'text' : 'password'}
                      required
                      value={password}
                      onChange={e => setPassword(e.target.value)}
                      placeholder="•••••••••••• (min 6 chars)"
                      className="w-full pl-10 pr-12 py-2.5 rounded-2xl liquid-glass-secondary border border-slate-300 dark:border-white/10 text-slate-900 dark:text-white text-sm font-medium glass-input"
                    />
                    <button
                      type="button"
                      onClick={() => setShowPassword(!showPassword)}
                      className="absolute right-3.5 top-1/2 -translate-y-1/2 text-slate-500 dark:text-slate-400 hover:text-slate-800 dark:hover:text-white cursor-pointer"
                    >
                      {showPassword ? <EyeOff size={15} /> : <Eye size={15} />}
                    </button>
                  </div>
                </div>

                <div className="flex gap-2 pt-2">
                  <LiquidButton
                    type="button"
                    variant="secondary"
                    size="md"
                    onClick={() => setIsModalOpen(false)}
                    className="flex-1"
                  >
                    Cancel
                  </LiquidButton>
                  <LiquidButton
                    type="submit"
                    variant="primary"
                    size="md"
                    isLoading={isSubmitting}
                    className="flex-1 bg-gradient-to-r from-blue-600 to-indigo-600"
                  >
                    Create Account
                  </LiquidButton>
                </div>
              </form>
            </motion.div>
          </motion.div>
        )}
      </AnimatePresence>

      {/* DELETE CONFIRMATION MODAL */}
      <AnimatePresence>
        {deleteConfirmUser && (
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/60 backdrop-blur-md"
          >
            <motion.div
              initial={{ scale: 0.92, opacity: 0 }}
              animate={{ scale: 1, opacity: 1 }}
              exit={{ scale: 0.92, opacity: 0 }}
              className="p-6 rounded-3xl liquid-glass-card max-w-sm w-full shadow-2xl border border-rose-500/30 text-center space-y-4"
            >
              <div className="w-12 h-12 rounded-2xl bg-rose-500/20 text-rose-400 mx-auto flex items-center justify-center">
                <AlertTriangle size={24} />
              </div>
              <div>
                <h3 className="text-base font-bold text-slate-900 dark:text-white">
                  Delete Account?
                </h3>
                <p className="text-xs text-slate-700 dark:text-slate-400 mt-1">
                  Are you sure you want to remove <strong className="text-slate-900 dark:text-white">{deleteConfirmUser.name || deleteConfirmUser.email}</strong>? This action cannot be undone.
                </p>
              </div>
              <div className="flex gap-2">
                <LiquidButton
                  type="button"
                  variant="secondary"
                  size="md"
                  onClick={() => setDeleteConfirmUser(null)}
                  className="flex-1"
                >
                  Cancel
                </LiquidButton>
                <LiquidButton
                  type="button"
                  variant="destructive"
                  size="md"
                  onClick={() => handleDeleteUser(deleteConfirmUser)}
                  className="flex-1"
                >
                  Confirm Delete
                </LiquidButton>
              </div>
            </motion.div>
          </motion.div>
        )}
      </AnimatePresence>
    </LiquidGlassCard>
  );
};
