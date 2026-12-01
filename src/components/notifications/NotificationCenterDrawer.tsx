import React, { useState, useEffect, useCallback } from 'react';
import { Bell, Check, CheckCircle2, Download, RefreshCw, ShieldCheck, Smartphone, Sparkles } from 'lucide-react';
import { LiquidModal } from '../ui/LiquidModal';
import { LiquidButton } from '../ui/LiquidButton';
import { ListRowSkeleton } from '../ui/LiquidSkeleton';
import { AdminNotification } from '../../types';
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

      const list = Array.from(mergedMap.values()).sort(
        (a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime()
      );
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

          // Play custom selected chime + trigger OS notification
          if (latest.soundType === 'payment-given') {
            playFaaahSound();
          } else if (latest.soundType === 'payment-returned') {
            playDuckToySound();
          } else if (latest.soundType !== 'none') {
            playNotificationSound();
          }

          showToast(latest.body, latest.priority === 'high' ? 'warning' : 'info', {
            title: `📢 ${latest.title}`,
            durationMs: 6500
          });

          sendAppNotification({
            title: latest.title,
            body: latest.body,
            tag: `ff_admin_${latest.id}`,
            soundType: 'none' // sound already triggered above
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

  // Announce pending Android APK update notification once per session until user downloads latest APK
  useEffect(() => {
    if (!isAuthenticated || !isApkUpdatePending) return;
    try {
      if (sessionStorage.getItem(APK_NOTIF_ANNOUNCED_KEY)) return;
      sessionStorage.setItem(APK_NOTIF_ANNOUNCED_KEY, 'true');
    } catch {}

    const timer = setTimeout(() => {
      playNotificationSound();
      showToast(
        `New Android APK (${latestVersion}) is available. Download the latest APK to update and clear this notification.`,
        'info',
        {
          title: `📱 Android APK Update Available (${latestVersion})`,
          action: {
            label: 'Download APK',
            onClick: () => {
              void downloadLatestApk();
            }
          },
          durationMs: 8000
        }
      );

      sendAppNotification({
        title: `Android APK Update (${latestVersion})`,
        body: `Download the latest FinancialFree ${latestVersion} Android APK to stay up to date.`,
        tag: `ff_apk_update_${latestVersion}`,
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
  overdueReminderCount?: number;
}

export const NotificationCenterDrawer: React.FC<NotificationCenterDrawerProps> = ({
  isOpen,
  onClose,
  notifications,
  isLoading,
  onRefresh,
  onMarkAsRead,
  onNavigateToReminders,
  overdueReminderCount = 0
}) => {
  const { isApkUpdatePending, latestVersion, downloadLatestApk, markApkDownloaded } = useAppUpdate();
  const [isDownloadingApk, setIsDownloadingApk] = useState(false);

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
      subtitle="Real-time admin announcements, APK update notices & payment reminders"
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

        {/* Notifications List */}
        {isLoading && notifications.length === 0 && !isApkUpdatePending ? (
          <ListRowSkeleton count={3} />
        ) : !isApkUpdatePending && notifications.length === 0 ? (
          <div className="p-8 rounded-2xl bg-slate-100/70 dark:bg-slate-900/50 border border-dashed border-slate-300 dark:border-white/10 text-center space-y-2">
            <Sparkles size={26} className="mx-auto text-blue-500" />
            <div className="text-sm font-bold text-slate-900 dark:text-white">
              All Caught Up!
            </div>
            <p className="text-xs text-slate-500 dark:text-slate-400">
              Admin announcements, app update alerts, and system notifications will appear here automatically.
            </p>
          </div>
        ) : (
          <div className="space-y-2.5 max-h-[60vh] overflow-y-auto pr-1">
            {/* Persistent APK Update Notification — Shown before update download, disappears once downloaded */}
            {isApkUpdatePending && (
              <div className="p-3.5 rounded-2xl border bg-gradient-to-br from-indigo-500/15 via-blue-500/10 to-emerald-500/10 border-indigo-500/40 shadow-sm space-y-2.5">
                <div className="flex items-start justify-between gap-2">
                  <div className="flex items-center gap-2 min-w-0">
                    <div className="w-8 h-8 rounded-xl bg-indigo-600 text-white flex items-center justify-center shrink-0 shadow-sm">
                      <Smartphone size={16} />
                    </div>
                    <div className="min-w-0">
                      <div className="flex items-center gap-1.5 flex-wrap">
                        <h4 className="text-xs sm:text-sm font-black text-slate-900 dark:text-white">
                          Latest Android APK Update Ready
                        </h4>
                        <span className="px-1.5 py-0.5 rounded-md bg-indigo-600 text-white text-[10px] font-mono font-bold">
                          {latestVersion}
                        </span>
                      </div>
                      <div className="text-[10px] text-slate-600 dark:text-slate-300">
                        System Release Channel • Signed APK Package
                      </div>
                    </div>
                  </div>
                </div>

                <p className="text-xs text-slate-700 dark:text-slate-200 leading-relaxed">
                  A newer Android APK ({latestVersion}) is available. Download and install the latest APK package—this notification will automatically clear after download.
                </p>

                <button
                  type="button"
                  disabled={isDownloadingApk}
                  onClick={() => handleDownloadApkFromNotif('/api/download-apk')}
                  className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-gradient-to-r from-indigo-600 to-blue-600 hover:from-indigo-500 hover:to-blue-500 text-white text-xs font-bold shadow-md cursor-pointer transition-all active:scale-95 disabled:opacity-60"
                >
                  <Smartphone size={13} />
                  <span>{isDownloadingApk ? 'Downloading APK...' : `Download Latest APK (${latestVersion})`}</span>
                  <Download size={12} />
                </button>
              </div>
            )}

            {notifications.map(item => (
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
                        : 'bg-blue-500/20 text-blue-600 dark:text-blue-400'
                    }`}>
                      <ShieldCheck size={16} />
                    </div>
                    <div className="min-w-0">
                      <h4 className="text-xs sm:text-sm font-black text-slate-900 dark:text-white truncate">
                        {item.title}
                      </h4>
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

                {item.includeApkUpdate && isApkUpdatePending && (
                  <button
                    type="button"
                    onClick={() => {
                      markApkDownloaded(latestVersion);
                      void handleDownloadApkFromNotif(item.apkDownloadUrl || '/api/download-apk', item.id);
                    }}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-gradient-to-r from-indigo-600 to-blue-600 text-white text-[11px] font-bold shadow-sm hover:opacity-95 cursor-pointer"
                  >
                    <Smartphone size={13} />
                    <span>Download Android APK ({latestVersion})</span>
                    <Download size={12} />
                  </button>
                )}
              </div>
            ))}
          </div>
        )}
      </div>
    </LiquidModal>
  );
};
