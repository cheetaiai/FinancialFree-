import React, { useState, useEffect, useCallback, useMemo } from 'react';
import {
  Bell,
  Check,
  CheckCircle2,
  Download,
  ExternalLink,
  RefreshCw,
  ShieldAlert,
  ShieldCheck,
  Smartphone,
  Sparkles,
  Tag
} from 'lucide-react';
import { LiquidModal } from '../ui/LiquidModal';
import { LiquidButton } from '../ui/LiquidButton';
import { ListRowSkeleton } from '../ui/LiquidSkeleton';
import { AdminNotification, NotificationCategory } from '../../types';
import { api } from '../../lib/api';
import { useAuth } from '../../context/AuthContext';
import { useToast } from '../../context/ToastContext';
import {
  getAppNotificationsFromFirestore,
  markAppNotificationReadInFirestore
} from '../../lib/firebaseDatabase';
import { sendAppNotification } from '../../lib/notifications';
import { playFaaahSound, playDuckToySound, playNotificationSound } from '../../lib/soundEffects';
import { useAppUpdate } from '../../context/AppUpdateContext';

const SEEN_ADMIN_NOTIFS_KEY = 'financialfree_seen_admin_notifs';
const APK_NOTIF_ANNOUNCED_KEY = 'financialfree_apk_notif_announced';

export function useAdminNotificationsSync() {
  const { user, isAuthenticated } = useAuth();
  const { showToast } = useToast();
  const { isApkUpdatePending, latestVersion, downloadLatestApk } = useAppUpdate();
  const [notifications, setNotifications] = useState<AdminNotification[]>([]);
  const [isLoading, setIsLoading] = useState(false);

  const fetchNotifications = useCallback(async (announceNew = true) => {
    if (!isAuthenticated || !user?.id) return;
    setIsLoading(true);
    try {
      const [apiRes, fsRes] = await Promise.allSettled([
        api.getNotifications(),
        getAppNotificationsFromFirestore(user.id)
      ]);

      const mergedMap = new Map<string, AdminNotification>();
      if (apiRes.status === 'fulfilled' && Array.isArray(apiRes.value?.notifications)) {
        for (const n of apiRes.value.notifications) {
          if (n?.id) mergedMap.set(n.id, n);
        }
      }
      if (fsRes.status === 'fulfilled' && Array.isArray(fsRes.value)) {
        for (const n of fsRes.value) {
          if (n?.id && !mergedMap.has(n.id)) mergedMap.set(n.id, n);
        }
      }

      const nowMs = Date.now();
      const list = Array.from(mergedMap.values())
        .filter(n => {
          if (n.isDraft) return false;
          if (n.expiresAt && new Date(n.expiresAt).getTime() <= nowMs) return false;
          return true;
        })
        .sort((a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime());

      setNotifications(list);

      if (announceNew && list.length > 0) {
        let seenIds: string[] = [];
        try {
          const raw = localStorage.getItem(SEEN_ADMIN_NOTIFS_KEY);
          if (raw) seenIds = JSON.parse(raw);
        } catch {}

        const freshUnread = list.filter(n => !n.is_read && !seenIds.includes(n.id));
        if (freshUnread.length > 0) {
          const latest = freshUnread[0];
          const nextSeen = Array.from(new Set([...seenIds, ...freshUnread.map(n => n.id)])).slice(-100);
          localStorage.setItem(SEEN_ADMIN_NOTIFS_KEY, JSON.stringify(nextSeen));

          if (latest.soundType === 'payment-given') {
            playFaaahSound();
          } else if (latest.soundType === 'payment-returned') {
            playDuckToySound();
          } else if (latest.soundType !== 'none') {
            playNotificationSound();
          }

          showToast(latest.body, latest.priority === 'high' ? 'warning' : 'info', {
            title: latest.title,
            durationMs: 6500
          });

          const displayBody = latest.lockScreenSensitive
            ? 'You have a new FinancialFree account update. Open the app to view details.'
            : latest.body;

          sendAppNotification({
            title: latest.title,
            body: displayBody,
            tag: `ff_admin_${latest.id}`,
            category: latest.category || 'alert',
            destinationScreen: latest.destinationScreen,
            soundType: 'none'
          }).catch(() => {});
        }
      }
    } catch {
      // ignore background poll errors
    } finally {
      setIsLoading(false);
    }
  }, [isAuthenticated, user?.id, showToast]);

  useEffect(() => {
    if (!isAuthenticated) return;
    fetchNotifications(true);
    const interval = setInterval(() => fetchNotifications(true), 25000);
    const handleManualRefresh = () => fetchNotifications(true);
    window.addEventListener('financialfree_refresh_notifications', handleManualRefresh);
    return () => {
      clearInterval(interval);
      window.removeEventListener('financialfree_refresh_notifications', handleManualRefresh);
    };
  }, [isAuthenticated, fetchNotifications]);

  // Announce pending Android APK update notification once per session until acknowledged/downloaded
  useEffect(() => {
    if (!isAuthenticated || !isApkUpdatePending) return;
    try {
      if (sessionStorage.getItem(APK_NOTIF_ANNOUNCED_KEY)) return;
      sessionStorage.setItem(APK_NOTIF_ANNOUNCED_KEY, 'true');
    } catch {}

    const cleanVer = String(latestVersion || '6.5.0').replace(/^v\.?/i, '');
    const timer = setTimeout(() => {
      playNotificationSound();
      showToast(
        `FinancialFree v${cleanVer} Android APK is available. Update once to clear this notice.`,
        'info',
        {
          title: `Android APK Update Ready (v${cleanVer})`,
          action: {
            label: 'Download APK',
            onClick: () => {
              void downloadLatestApk();
            }
          },
          durationMs: 7500
        }
      );

      sendAppNotification({
        title: `Android APK Update (v${cleanVer})`,
        body: `FinancialFree v${cleanVer} release APK is available.`,
        tag: `ff_apk_update_${cleanVer}`,
        category: 'app_update',
        destinationScreen: '/settings',
        soundType: 'none'
      }).catch(() => {});
    }, 900);

    return () => clearTimeout(timer);
  }, [isAuthenticated, isApkUpdatePending, latestVersion, downloadLatestApk, showToast]);

  const markAsRead = async (id: string) => {
    setNotifications(prev => prev.map(n => (n.id === id ? { ...n, is_read: true } : n)));
    await Promise.allSettled([
      api.markNotificationRead(id),
      user?.id ? markAppNotificationReadInFirestore(id, user.id) : Promise.resolve(false)
    ]);
  };

  const unreadCount = notifications.filter(n => !n.is_read).length;

  return {
    notifications,
    unreadCount,
    isLoading,
    refresh: () => fetchNotifications(false),
    markAsRead
  };
}

interface NotificationCenterDrawerProps {
  isOpen: boolean;
  onClose: () => void;
  notifications: AdminNotification[];
  isLoading: boolean;
  onRefresh: () => void;
  onMarkAsRead: (id: string) => void;
  onNavigateToReminders?: () => void;
  onNavigateScreen?: (destination: string) => void;
  overdueReminderCount?: number;
}

type CategoryFilter = 'all' | 'payments' | 'reminders' | 'updates' | 'security' | 'promotions';

function matchesCategoryFilter(cat: NotificationCategory | undefined, filter: CategoryFilter): boolean {
  if (filter === 'all') return true;
  if (filter === 'payments') return cat === 'transaction' || cat === 'transaction_alert' || cat === 'payment_request';
  if (filter === 'reminders') return cat === 'reminder';
  if (filter === 'updates') return cat === 'update' || cat === 'app_update';
  if (filter === 'security') return cat === 'security' || cat === 'alert';
  if (filter === 'promotions') return cat === 'promotion';
  return true;
}

export const NotificationCenterDrawer: React.FC<NotificationCenterDrawerProps> = ({
  isOpen,
  onClose,
  notifications,
  isLoading,
  onRefresh,
  onMarkAsRead,
  onNavigateToReminders,
  onNavigateScreen,
  overdueReminderCount = 0
}) => {
  const { isApkUpdatePending, latestVersion, totalSizeFormatted, downloadLatestApk, markApkDownloaded, triggerPlayInAppUpdate } = useAppUpdate();
  const [isDownloadingApk, setIsDownloadingApk] = useState(false);
  const [activeFilter, setActiveFilter] = useState<CategoryFilter>('all');

  const cleanVer = String(latestVersion || '6.5.0').replace(/^v\.?/i, '');

  const filteredNotifications = useMemo(
    () => notifications.filter(n => matchesCategoryFilter(n.category, activeFilter)),
    [notifications, activeFilter]
  );

  const handleDownloadApkFromNotif = async (url?: string, adminNotifId?: string) => {
    setIsDownloadingApk(true);
    try {
      await downloadLatestApk(url);
      if (adminNotifId) {
        onMarkAsRead(adminNotifId);
      }
    } finally {
      setIsDownloadingApk(false);
    }
  };

  return (
    <LiquidModal
      isOpen={isOpen}
      onClose={onClose}
      title="Notification Center"
      subtitle="Categorized alerts, deep-linked actions, and one-time release updates"
      maxWidth="md"
    >
      <div className="space-y-4">
        {/* Quick Header Actions */}
        <div className="flex items-center justify-between gap-2 flex-wrap">
          <div className="flex items-center gap-2">
            {onNavigateToReminders && (
              <button
                type="button"
                onClick={() => {
                  onClose();
                  onNavigateToReminders();
                }}
                className="px-3 py-1.5 rounded-xl bg-amber-500/15 text-amber-700 dark:text-amber-300 border border-amber-500/30 text-xs font-bold cursor-pointer hover:bg-amber-500/25 flex items-center gap-1.5"
              >
                <Bell size={13} />
                <span>Payment Reminders ({overdueReminderCount} Due)</span>
              </button>
            )}
          </div>

          <LiquidButton
            variant="secondary"
            size="sm"
            onClick={onRefresh}
            isLoading={isLoading}
            icon={<RefreshCw size={13} />}
          >
            Refresh
          </LiquidButton>
        </div>

        {/* Category Filter Tabs */}
        <div className="flex items-center gap-1.5 overflow-x-auto pb-1 no-scrollbar">
          {[
            { id: 'all', label: 'All' },
            { id: 'payments', label: 'Payments' },
            { id: 'reminders', label: 'Reminders' },
            { id: 'updates', label: 'Updates' },
            { id: 'security', label: 'Security' },
            { id: 'promotions', label: 'Notices' }
          ].map(tab => (
            <button
              key={tab.id}
              type="button"
              onClick={() => setActiveFilter(tab.id as CategoryFilter)}
              className={`px-2.5 py-1 rounded-xl text-[11px] font-bold transition-all cursor-pointer shrink-0 ${
                activeFilter === tab.id
                  ? 'bg-emerald-500 text-white shadow-sm'
                  : 'bg-slate-200/70 dark:bg-white/10 text-slate-700 dark:text-slate-300 hover:bg-slate-300/70'
              }`}
            >
              {tab.label}
            </button>
          ))}
        </div>

        {/* Notifications List */}
        {isLoading && filteredNotifications.length === 0 && !isApkUpdatePending ? (
          <ListRowSkeleton count={3} />
        ) : !isApkUpdatePending && filteredNotifications.length === 0 ? (
          <div className="p-8 rounded-2xl bg-slate-100/70 dark:bg-slate-900/50 border border-dashed border-slate-300 dark:border-white/10 text-center space-y-2">
            <Sparkles size={26} className="mx-auto text-emerald-500" />
            <div className="text-sm font-bold text-slate-900 dark:text-white">
              All Caught Up!
            </div>
            <p className="text-xs text-slate-500 dark:text-slate-400">
              Admin announcements, payment request updates, and security alerts will appear here.
            </p>
          </div>
        ) : (
          <div className="space-y-2.5 max-h-[58vh] overflow-y-auto pr-1">
            {/* One-Time Release Notification — Disappears permanently for v6.5.0 once updated or downloaded */}
            {isApkUpdatePending && (activeFilter === 'all' || activeFilter === 'updates') && (
              <div className="p-3.5 rounded-2xl border bg-gradient-to-br from-emerald-500/15 via-blue-500/10 to-teal-500/10 border-emerald-500/40 shadow-sm space-y-2.5">
                <div className="flex items-start justify-between gap-2">
                  <div className="flex items-center gap-2 min-w-0">
                    <div className="w-8 h-8 rounded-xl bg-emerald-600 text-white flex items-center justify-center shrink-0 shadow-sm">
                      <Smartphone size={16} />
                    </div>
                    <div className="min-w-0">
                      <div className="flex items-center gap-1.5 flex-wrap">
                        <h4 className="text-xs sm:text-sm font-black text-slate-900 dark:text-white">
                          FinancialFree v{cleanVer} Release Ready
                        </h4>
                        <span className="px-1.5 py-0.5 rounded-md bg-emerald-600 text-white text-[10px] font-mono font-bold">
                          v{cleanVer} • {totalSizeFormatted}
                        </span>
                      </div>
                      <div className="text-[10px] text-slate-600 dark:text-slate-300">
                        Play In-App Updates + Signed APK Fallback
                      </div>
                    </div>
                  </div>
                </div>

                <p className="text-xs text-slate-700 dark:text-slate-200 leading-relaxed">
                  Upgrade once to FinancialFree v{cleanVer} for verified App Links, tracked Payment Requests, and native UPI chooser. Clears automatically after update.
                </p>

                <div className="flex items-center gap-2 flex-wrap">
                  <button
                    type="button"
                    disabled={isDownloadingApk}
                    onClick={() => handleDownloadApkFromNotif('/api/download-apk')}
                    className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-gradient-to-r from-emerald-600 to-teal-600 hover:from-emerald-500 hover:to-teal-500 text-white text-xs font-bold shadow-md cursor-pointer transition-all active:scale-95 disabled:opacity-60"
                  >
                    <Smartphone size={13} />
                    <span>{isDownloadingApk ? 'Downloading APK...' : `Download Signed APK (v${cleanVer})`}</span>
                    <Download size={12} />
                  </button>

                  <button
                    type="button"
                    onClick={() => triggerPlayInAppUpdate()}
                    className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl bg-white/80 dark:bg-slate-800 border border-slate-300/70 dark:border-white/15 text-slate-800 dark:text-white text-xs font-bold cursor-pointer hover:bg-white"
                  >
                    <span>Play Store Check</span>
                  </button>
                </div>
              </div>
            )}

            {filteredNotifications.map(item => (
              <div
                key={item.id}
                className={`p-3.5 rounded-2xl border transition-all space-y-2 ${
                  item.is_read
                    ? 'bg-slate-50/80 dark:bg-slate-900/40 border-slate-200/70 dark:border-white/10 opacity-85'
                    : 'bg-blue-500/10 border-blue-500/35 shadow-sm'
                }`}
              >
                <div className="flex items-start justify-between gap-2">
                  <div className="flex items-center gap-2 min-w-0">
                    <div className={`w-8 h-8 rounded-xl flex items-center justify-center shrink-0 ${
                      item.priority === 'high'
                        ? 'bg-rose-500/20 text-rose-600 dark:text-rose-400'
                        : item.category === 'security'
                        ? 'bg-amber-500/20 text-amber-600 dark:text-amber-400'
                        : 'bg-emerald-500/20 text-emerald-600 dark:text-emerald-400'
                    }`}>
                      {item.priority === 'high' ? <ShieldAlert size={16} /> : <ShieldCheck size={16} />}
                    </div>
                    <div className="min-w-0">
                      <div className="flex items-center gap-1.5 flex-wrap">
                        <h4 className="text-xs sm:text-sm font-black text-slate-900 dark:text-white truncate">
                          {item.title}
                        </h4>
                        {item.category && (
                          <span className="inline-flex items-center gap-0.5 px-1.5 py-0.5 rounded-md bg-slate-200/70 dark:bg-white/10 text-[9px] font-bold uppercase text-slate-600 dark:text-slate-300">
                            <Tag size={9} />
                            {item.category.replace('_', ' ')}
                          </span>
                        )}
                      </div>
                      <div className="text-[10px] text-slate-500 dark:text-slate-400">
                        {item.senderName || 'FinancialFree Admin'} •{' '}
                        {new Date(item.createdAt).toLocaleString(undefined, {
                          month: 'short',
                          day: 'numeric',
                          hour: '2-digit',
                          minute: '2-digit'
                        })}
                      </div>
                    </div>
                  </div>

                  {!item.is_read ? (
                    <button
                      type="button"
                      onClick={() => onMarkAsRead(item.id)}
                      className="px-2 py-1 rounded-lg bg-blue-600 hover:bg-blue-500 text-white text-[10px] font-bold flex items-center gap-1 cursor-pointer shrink-0"
                    >
                      <Check size={11} />
                      <span>Mark Read</span>
                    </button>
                  ) : (
                    <span className="text-[10px] font-semibold text-emerald-600 dark:text-emerald-400 flex items-center gap-0.5 shrink-0">
                      <CheckCircle2 size={11} /> Read
                    </span>
                  )}
                </div>

                <p className="text-xs text-slate-700 dark:text-slate-200 leading-relaxed">
                  {item.body}
                </p>

                {item.imageUrl && (
                  <img
                    src={item.imageUrl}
                    alt={item.title}
                    className="w-full max-h-40 object-cover rounded-xl border border-slate-200/60 dark:border-white/10"
                  />
                )}

                <div className="flex items-center gap-2 flex-wrap">
                  {item.destinationScreen && onNavigateScreen && (
                    <button
                      type="button"
                      onClick={() => {
                        onMarkAsRead(item.id);
                        onClose();
                        onNavigateScreen(item.destinationScreen!);
                      }}
                      className="inline-flex items-center gap-1 px-3 py-1.5 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white text-[11px] font-bold cursor-pointer shadow-xs"
                    >
                      <span>Open Screen</span>
                      <ExternalLink size={11} />
                    </button>
                  )}

                  {item.includeApkUpdate && isApkUpdatePending && (
                    <button
                      type="button"
                      onClick={() => {
                        markApkDownloaded(cleanVer);
                        void handleDownloadApkFromNotif(item.apkDownloadUrl || '/api/download-apk', item.id);
                      }}
                      className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-gradient-to-r from-indigo-600 to-blue-600 text-white text-[11px] font-bold shadow-sm hover:opacity-95 cursor-pointer"
                    >
                      <Smartphone size={13} />
                      <span>Download Android APK (v{cleanVer})</span>
                      <Download size={12} />
                    </button>
                  )}
                </div>
              </div>
            ))}
          </div>
        )}
      </div>
    </LiquidModal>
  );
};
