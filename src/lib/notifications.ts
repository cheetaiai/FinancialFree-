// Real Android/Browser Notification Dispatcher with Service Worker, Native APK Bridge & Payment Sound Integration
import {
  playGivenMoneySound,
  playReturnMoneySound,
  playNotificationSound
} from './soundEffects';

export type NotificationSoundType = 'payment-given' | 'payment-returned' | 'notification' | 'none';

export interface AppNotificationPayload {
  title: string;
  body: string;
  tag?: string;
  soundType?: NotificationSoundType;
  vibrate?: boolean;
}

export interface FinancialFreeAndroidBridge {
  showNotification?: (title: string, body: string) => boolean | void;
  isNotificationPermissionGranted?: () => boolean;
  isCameraPermissionGranted?: () => boolean;
  isMicrophonePermissionGranted?: () => boolean;
  isStoragePermissionGranted?: () => boolean;
  requestAllPermissions?: () => void;
  openAppSettings?: () => void;
  copyToClipboard?: (text: string) => boolean;
  getAppVersion?: () => string;
}

export function getAndroidBridge(): FinancialFreeAndroidBridge | null {
  if (typeof window === 'undefined') return null;
  const bridge = (window as any)?.FinancialFreeAndroid;
  return bridge && typeof bridge === 'object' ? (bridge as FinancialFreeAndroidBridge) : null;
}

export function getNotificationPermission(): NotificationPermission | 'unsupported' {
  if (typeof window === 'undefined') return 'unsupported';

  const androidBridge = getAndroidBridge();
  if (androidBridge && typeof androidBridge.isNotificationPermissionGranted === 'function') {
    try {
      return androidBridge.isNotificationPermissionGranted() ? 'granted' : 'default';
    } catch {}
  }

  if (typeof Notification === 'undefined') {
    return androidBridge ? 'default' : 'unsupported';
  }
  return Notification.permission;
}

export async function requestAppNotificationPermission(): Promise<NotificationPermission | 'unsupported'> {
  if (typeof window === 'undefined') return 'unsupported';

  const androidBridge = getAndroidBridge();
  if (androidBridge) {
    try {
      if (typeof androidBridge.isNotificationPermissionGranted === 'function' && androidBridge.isNotificationPermissionGranted()) {
        return 'granted';
      }
      if (typeof androidBridge.requestAllPermissions === 'function') {
        androidBridge.requestAllPermissions();
        await new Promise<void>(resolve => {
          let settled = false;
          const onUpdated = () => {
            if (!settled) {
              settled = true;
              window.removeEventListener('financialfree_android_permissions_updated', onUpdated);
              resolve();
            }
          };
          window.addEventListener('financialfree_android_permissions_updated', onUpdated);
          setTimeout(() => {
            if (!settled) {
              settled = true;
              window.removeEventListener('financialfree_android_permissions_updated', onUpdated);
              resolve();
            }
          }, 1200);
        });
        if (typeof androidBridge.isNotificationPermissionGranted === 'function') {
          return androidBridge.isNotificationPermissionGranted() ? 'granted' : 'default';
        }
      }
    } catch {}
  }

  if (typeof Notification === 'undefined') {
    return 'unsupported';
  }
  try {
    const result = await Notification.requestPermission();
    return result;
  } catch {
    return Notification.permission || 'default';
  }
}

export async function sendAppNotification(payload: AppNotificationPayload): Promise<boolean> {
  const {
    title,
    body,
    tag = `ff_${Date.now()}`,
    soundType = 'notification',
    vibrate = true
  } = payload;

  // 1. Trigger appropriate real audio chime
  try {
    if (soundType === 'payment-given') {
      playGivenMoneySound();
    } else if (soundType === 'payment-returned') {
      playReturnMoneySound();
    } else if (soundType === 'notification') {
      playNotificationSound();
    }
  } catch {}

  // 2. Subtle Android haptic pulse when supported
  if (vibrate && typeof navigator !== 'undefined' && 'vibrate' in navigator) {
    try {
      navigator.vibrate([40, 30, 60]);
    } catch {}
  }

  // 3. Native Android WebView APK Bridge Notification (if running inside FinancialFree Android APK)
  let nativeDelivered = false;
  try {
    const androidBridge = getAndroidBridge();
    if (androidBridge && typeof androidBridge.showNotification === 'function') {
      const result = androidBridge.showNotification(title, body);
      if (result === true || (result === undefined && (!androidBridge.isNotificationPermissionGranted || androidBridge.isNotificationPermissionGranted()))) {
        nativeDelivered = true;
      }
    }
  } catch {}

  if (nativeDelivered) {
    return true;
  }

  // 4. Dispatch real OS/Browser Notification (preferring Service Worker on Android Chrome PWA/WebView)
  if (typeof Notification === 'undefined' || Notification.permission !== 'granted') {
    return false;
  }

  const options: NotificationOptions & { vibrate?: number[]; renotify?: boolean } = {
    body,
    icon: '/pwa-192x192.png',
    badge: '/pwa-192x192.png',
    tag,
    renotify: true,
    vibrate: [60, 40, 60]
  };

  try {
    if (typeof navigator !== 'undefined' && 'serviceWorker' in navigator) {
      const reg = await Promise.race([
        navigator.serviceWorker.ready,
        new Promise<null>(resolve => setTimeout(() => resolve(null), 1200))
      ]);
      if (reg && 'showNotification' in reg) {
        await reg.showNotification(title, options);
        return true;
      }
    }
  } catch {}

  try {
    new Notification(title, options);
    return true;
  } catch {
    return false;
  }
}

export async function notifyPaymentEvent(params: {
  type: 'given' | 'returned';
  amount: number;
  personName: string;
  currencySymbol?: string;
  silentAudio?: boolean;
}): Promise<boolean> {
  const sym = params.currencySymbol || '₹';
  const formattedAmt = `${sym}${Number(params.amount || 0).toLocaleString('en-IN')}`;
  const isGiven = params.type === 'given';

  return sendAppNotification({
    title: isGiven ? `Payment Given • ${formattedAmt}` : `Payment Returned • ${formattedAmt}`,
    body: isGiven
      ? `Recorded ${formattedAmt} given to ${params.personName}. Vault & Cloud synced.`
      : `Received ${formattedAmt} back from ${params.personName}. Balance updated.`,
    tag: `ff_tx_${params.type}`,
    soundType: params.silentAudio ? 'none' : isGiven ? 'payment-given' : 'payment-returned'
  });
}

export async function notifyUpdateCompleted(params: {
  version: string;
  isOffline?: boolean;
}): Promise<boolean> {
  const modeLabel = params.isOffline ? 'Offline Update Finished' : 'Software Update Installed';
  return sendAppNotification({
    title: `${modeLabel} • FinancialFree ${params.version}`,
    body: params.isOffline
      ? `Cached offline update ${params.version} completed! New features unlocked & Android APK update package ready.`
      : `FinancialFree ${params.version} is active! New features unlocked & latest Android APK package ready to download.`,
    tag: 'ff_app_update_complete',
    soundType: 'notification'
  });
}
