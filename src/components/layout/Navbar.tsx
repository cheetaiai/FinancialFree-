import React, { useState } from 'react';
import { useAuth } from '../../context/AuthContext';
import { useSync } from '../../context/SyncContext';
import { useBiometricAuth } from '../../context/BiometricAuthContext';
import { LogOut, Key, ShieldCheck, Settings, Bell, RefreshCw, CheckCircle2, Lock, ArrowUpCircle, ShoppingBag, Smartphone } from 'lucide-react';
import { motion, AnimatePresence } from 'motion/react';
import { useAppUpdate } from '../../context/AppUpdateContext';
import { LiquidModal } from '../ui/LiquidModal';
import { LiquidButton } from '../ui/LiquidButton';
import { TabType } from './BottomNavigation';
import { AppLogo } from '../common/AppLogo';
import { LiquidThemeToggle } from '../ui/LiquidThemeToggle';
import { useRemindersBadge } from '../../lib/useRemindersBadge';

interface NavbarProps {
  onOpenAiDrawer: () => void;
  onNavigateTab?: (tab: TabType) => void;
  currentTab?: TabType;
  onOpenWalkthrough?: () => void;
  onLogoutRequest?: () => void;
  onOpenNotifications?: () => void;
  unreadAdminNotifCount?: number;
  onOpenAndroidInstall?: () => void;
  currentDeviceMode?: 'responsive' | 'iphone' | 'android' | 'tablet';
  onSelectDeviceMode?: (mode: 'responsive' | 'iphone' | 'android' | 'tablet') => void;
}

export const Navbar: React.FC<NavbarProps> = ({
  onNavigateTab,
  currentTab,
  onLogoutRequest,
  onOpenNotifications,
  unreadAdminNotifCount = 0,
  onOpenAndroidInstall
}) => {
  const { user, logout, changePassword } = useAuth();
  const { syncState } = useSync();
  const { lockApp, settings } = useBiometricAuth();
  const { totalBadgeCount, overdueCount } = useRemindersBadge();
  const { hasUpdateAvailable, isUpdateInstalled, latestVersion, currentVersion, totalSizeFormatted, openUpdateModal, isApkUpdatePending } = useAppUpdate();
  const [showPasswordModal, setShowPasswordModal] = useState(false);
  const [currentPass, setCurrentPass] = useState('');
  const [newPass, setNewPass] = useState('');
  const [confirmPass, setConfirmPass] = useState('');
  const [passError, setPassError] = useState('');
  const [isChangingPass, setIsChangingPass] = useState(false);

  const combinedBellCount = unreadAdminNotifCount + totalBadgeCount + (isApkUpdatePending ? 1 : 0);
  const activeVersionLabel = isUpdateInstalled ? latestVersion : currentVersion;

  const handlePasswordSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setPassError('');

    if (newPass.length < 6) {
      setPassError('New password must be at least 6 characters long.');
      return;
    }

    if (newPass !== confirmPass) {
      setPassError('New passwords do not match.');
      return;
    }

    setIsChangingPass(true);
    const success = await changePassword(currentPass, newPass);
    setIsChangingPass(false);
    if (success) {
      setShowPasswordModal(false);
      setCurrentPass('');
      setNewPass('');
      setConfirmPass('');
    }
  };

  return (
    <header className="sticky top-0 z-30 w-full px-2 sm:px-4 md:px-6 pt-[max(0.5rem,env(safe-area-inset-top))] sm:pt-3 pb-1.5 sm:pb-2">
      <div className="max-w-7xl mx-auto rounded-3xl os-liquid-nav liquid-glass-specular px-3 sm:px-5 py-2.5 sm:py-3 flex items-center justify-between gap-2">
        {/* Brand Logo */}
        <div
          onClick={() => onNavigateTab && onNavigateTab('dashboard')}
          className="flex items-center gap-2 sm:gap-3 cursor-pointer select-none min-w-0"
        >
          <AppLogo size="sm" animate={true} />
          <div className="min-w-0">
            <div className="flex items-center gap-1.5 sm:gap-2 flex-wrap">
              <h1 className="text-sm sm:text-base md:text-lg font-black tracking-tight bg-gradient-to-r from-slate-900 via-slate-800 to-slate-700 dark:from-white dark:via-slate-100 dark:to-slate-300 bg-clip-text text-transparent">
                FinancialFree
              </h1>

              <span className="hidden sm:inline-flex items-center px-2 py-0.5 rounded-full text-[10px] font-mono font-bold bg-emerald-500/10 text-emerald-700 dark:text-emerald-300 border border-emerald-500/25">
                v{activeVersionLabel.replace(/^v/i, '')}
              </span>

              {/* Dynamic Real-Time Sync & Save Status Indicator */}
              <AnimatePresence mode="wait">
                {syncState === 'syncing' ? (
                  <motion.div
                    key="syncing"
                    initial={{ opacity: 0, scale: 0.9 }}
                    animate={{ opacity: 1, scale: 1 }}
                    exit={{ opacity: 0, scale: 0.9 }}
                    className="inline-flex items-center gap-1.5 text-[10px] sm:text-[11px] font-semibold px-2 sm:px-2.5 py-0.5 rounded-full bg-blue-500/15 text-blue-700 dark:text-blue-300 border border-blue-500/30 shadow-xs"
                  >
                    <RefreshCw size={11} className="animate-spin text-blue-500 shrink-0" />
                    <span>Auto-Syncing</span>
                  </motion.div>
                ) : syncState === 'offline' ? (
                  <motion.div
                    key="offline"
                    initial={{ opacity: 0, scale: 0.9 }}
                    animate={{ opacity: 1, scale: 1 }}
                    exit={{ opacity: 0, scale: 0.9 }}
                    className="inline-flex items-center gap-1.5 text-[10px] sm:text-[11px] font-semibold px-2 sm:px-2.5 py-0.5 rounded-full bg-slate-500/10 text-slate-700 dark:text-slate-300 border border-slate-500/20 shadow-xs"
                  >
                    <ShieldCheck size={11} className="text-blue-500 shrink-0" />
                    <span>Phone Vault</span>
                  </motion.div>
                ) : (
                  <motion.div
                    key="saved"
                    initial={{ opacity: 0, scale: 0.9 }}
                    animate={{ opacity: 1, scale: 1 }}
                    exit={{ opacity: 0, scale: 0.9 }}
                    className="inline-flex items-center gap-1.5 text-[10px] sm:text-[11px] font-semibold px-2 sm:px-2.5 py-0.5 rounded-full bg-emerald-500/10 text-emerald-700 dark:text-emerald-400 border border-emerald-500/25 shadow-xs"
                  >
                    <CheckCircle2 size={11} className="text-emerald-500 shrink-0" />
                    <span>Protected</span>
                  </motion.div>
                )}
              </AnimatePresence>
            </div>
            <p className="text-[10px] text-slate-500 dark:text-slate-400 font-medium hidden md:block">
              Android & OS Liquid-Glass Ledger • Cloud Vault
            </p>
          </div>
        </div>

        {/* Right Actions */}
        <div className="flex items-center gap-1 sm:gap-1.5 md:gap-2 shrink-0">
          {/* Notification Center Bell (Admin Broadcasts + Reminders) */}
          <button
            type="button"
            onClick={() => {
              if (onOpenNotifications) {
                onOpenNotifications();
              } else if (onNavigateTab) {
                onNavigateTab('reminders');
              }
            }}
            className="relative p-2 rounded-2xl hover:bg-black/5 dark:hover:bg-white/10 transition-colors cursor-pointer flex items-center justify-center text-slate-900 dark:text-white min-w-[38px] min-h-[38px]"
            title="Notifications & Reminders"
            aria-label="Notifications and reminders"
          >
            <Bell size={18} className={combinedBellCount > 0 ? 'stroke-[2.2] text-blue-600 dark:text-blue-400' : 'stroke-[1.9]'} />
            {combinedBellCount > 0 && (
              <span
                className={`absolute -top-0.5 -right-0.5 px-1 min-w-[16px] h-[16px] rounded-full text-[9px] font-black text-white flex items-center justify-center border border-white dark:border-slate-900 shadow-sm ${
                  unreadAdminNotifCount > 0 || overdueCount > 0 || isApkUpdatePending ? 'bg-rose-600 animate-pulse' : 'bg-amber-500'
                }`}
              >
                {combinedBellCount > 99 ? '99+' : combinedBellCount}
              </span>
            )}
          </button>

          {/* Install Android App Shortcut */}
          {onOpenAndroidInstall && (
            <button
              type="button"
              onClick={onOpenAndroidInstall}
              className="px-2.5 py-1.5 rounded-2xl bg-emerald-500/15 hover:bg-emerald-500/25 text-emerald-700 dark:text-emerald-300 border border-emerald-500/30 transition-all cursor-pointer flex items-center gap-1.5 text-xs font-bold shrink-0"
              title="Install Android App / Download APK Project"
              aria-label="Install Android App"
            >
              <Smartphone size={15} className="shrink-0" />
              <span className="hidden lg:inline">Android App</span>
            </button>
          )}

          {/* Shopping Shortcut */}
          {onNavigateTab && (
            <button
              onClick={() => onNavigateTab('shopping')}
              className={`px-2.5 py-1.5 rounded-2xl transition-colors cursor-pointer hidden md:flex items-center gap-1.5 text-xs font-semibold ${
                currentTab === 'shopping'
                  ? 'os-liquid-pill text-amber-700 dark:text-amber-300 font-bold'
                  : 'hover:bg-black/5 dark:hover:bg-white/10 text-slate-900 dark:text-white'
              }`}
              title="Shopping & Groceries"
            >
              <ShoppingBag size={16} className={currentTab === 'shopping' ? 'text-amber-500 stroke-[2.5]' : 'text-amber-500/80 stroke-[1.8]'} />
              <span className="hidden lg:inline font-bold">Shopping</span>
            </button>
          )}

          {/* Quick Settings Shortcut */}
          {onNavigateTab && (
            <button
              onClick={() => onNavigateTab('settings')}
              className={`android-ripple p-2 rounded-2xl transition-colors cursor-pointer hidden sm:flex items-center justify-center ${
                currentTab === 'settings'
                  ? 'os-liquid-pill text-emerald-700 dark:text-emerald-300 font-bold'
                  : 'hover:bg-black/5 dark:hover:bg-white/10 text-slate-900 dark:text-white'
              }`}
              title="Settings & Permissions"
              aria-label="Settings"
            >
              <Settings size={17} className={currentTab === 'settings' ? 'stroke-[2.5]' : 'stroke-[1.9]'} />
            </button>
          )}

          {/* App Update Button — ONLY shown when update is available and NOT yet installed */}
          {hasUpdateAvailable && !isUpdateInstalled && (
            <motion.button
              initial={{ opacity: 0, scale: 0.85 }}
              animate={{ opacity: 1, scale: 1 }}
              exit={{ opacity: 0, scale: 0.85 }}
              whileHover={{ scale: 1.05 }}
              whileTap={{ scale: 0.95 }}
              onClick={openUpdateModal}
              className="relative flex items-center gap-1 sm:gap-1.5 px-2.5 py-1.5 rounded-2xl bg-gradient-to-r from-blue-600 to-indigo-600 hover:from-blue-500 hover:to-indigo-500 text-white text-xs font-bold cursor-pointer shadow-md shadow-blue-500/20 shrink-0 transition-all active:scale-95"
              title={`New Update ${latestVersion} Ready (${totalSizeFormatted})`}
              aria-label="Download and install software update"
            >
              <ArrowUpCircle size={14} className="animate-bounce shrink-0" />
              <span className="hidden sm:inline">Update</span>
              <span className="text-[10px] font-extrabold bg-white/20 px-1.5 py-0.5 rounded-md">
                {latestVersion}
              </span>
              <span className="absolute -top-1 -right-1 w-2.5 h-2.5 rounded-full bg-emerald-400 border border-white dark:border-slate-900 animate-ping" />
            </motion.button>
          )}

          <LiquidThemeToggle />

          <div className="flex items-center gap-1 shrink-0">
            {settings.enabled && (settings.pinHash || settings.credentialId) && (
              <button
                onClick={lockApp}
                className="p-2 rounded-2xl hover:bg-emerald-500/10 text-emerald-700 dark:text-emerald-400 cursor-pointer transition-colors shrink-0"
                title="Lock Vault Now"
                aria-label="Lock Vault"
              >
                <Lock size={16} />
              </button>
            )}

            <button
              onClick={() => setShowPasswordModal(true)}
              className="p-2 rounded-2xl hover:bg-black/5 dark:hover:bg-white/10 text-slate-800 dark:text-slate-200 cursor-pointer hidden md:flex items-center justify-center shrink-0"
              title="Change Password"
              aria-label="Change Password"
            >
              <Key size={16} />
            </button>

            <button
              type="button"
              onClick={() => {
                if (onLogoutRequest) {
                  onLogoutRequest();
                } else {
                  logout();
                }
              }}
              className="p-2 rounded-2xl bg-rose-500/15 hover:bg-rose-500/25 active:bg-rose-500/30 text-rose-700 dark:text-rose-400 border border-rose-500/35 cursor-pointer transition-all active:scale-95 shrink-0 min-w-[38px] min-h-[38px] flex items-center justify-center shadow-xs"
              title="Sign Out of FinancialFree"
              aria-label="Sign Out of FinancialFree"
            >
              <LogOut size={16} className="shrink-0" />
            </button>
          </div>
        </div>
      </div>

      {/* Change Password Modal */}
      <LiquidModal
        isOpen={showPasswordModal}
        onClose={() => setShowPasswordModal(false)}
        title="Change Account Password"
        subtitle={`Logged in as ${user?.email || 'financialfree@com'}`}
        maxWidth="sm"
      >
        <form onSubmit={handlePasswordSubmit} className="space-y-4">
          <div>
            <label className="block text-xs font-semibold uppercase tracking-wider text-slate-500 dark:text-slate-400 mb-1.5 ml-1">
              Current Password
            </label>
            <input
              type="password"
              required
              value={currentPass}
              onChange={e => setCurrentPass(e.target.value)}
              className="w-full px-4 py-2.5 rounded-2xl liquid-glass-secondary border border-slate-200/70 dark:border-white/10 text-slate-900 dark:text-white text-sm glass-input"
            />
          </div>

          <div>
            <label className="block text-xs font-semibold uppercase tracking-wider text-slate-500 dark:text-slate-400 mb-1.5 ml-1">
              New Password
            </label>
            <input
              type="password"
              required
              placeholder="Minimum 6 characters"
              value={newPass}
              onChange={e => setNewPass(e.target.value)}
              className="w-full px-4 py-2.5 rounded-2xl liquid-glass-secondary border border-slate-200/70 dark:border-white/10 text-slate-900 dark:text-white text-sm glass-input"
            />
          </div>

          <div>
            <label className="block text-xs font-semibold uppercase tracking-wider text-slate-500 dark:text-slate-400 mb-1.5 ml-1">
              Confirm New Password
            </label>
            <input
              type="password"
              required
              value={confirmPass}
              onChange={e => setConfirmPass(e.target.value)}
              className="w-full px-4 py-2.5 rounded-2xl liquid-glass-secondary border border-slate-200/70 dark:border-white/10 text-slate-900 dark:text-white text-sm glass-input"
            />
          </div>

          {passError && (
            <div className="p-3 rounded-xl bg-rose-500/10 border border-rose-500/20 text-rose-600 dark:text-rose-400 text-xs">
              {passError}
            </div>
          )}

          <div className="flex items-center justify-end gap-3 pt-3 border-t border-black/5 dark:border-white/10">
            <LiquidButton
              type="button"
              variant="secondary"
              size="sm"
              onClick={() => setShowPasswordModal(false)}
            >
              Cancel
            </LiquidButton>
            <LiquidButton
              type="submit"
              variant="primary"
              size="sm"
              isLoading={isChangingPass}
            >
              Update Password
            </LiquidButton>
          </div>
        </form>
      </LiquidModal>
    </header>
  );
};
