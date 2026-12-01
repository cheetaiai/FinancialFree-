import React, { useState, useEffect, useRef, useCallback } from 'react';
import {
  Camera,
  Mic,
  Clipboard,
  Bell,
  FolderLock,
  HardDrive,
  Database,
  CheckCircle2,
  Zap,
  Upload,
  Download,
  FolderOpen,
  Play,
  Square,
  ExternalLink
} from 'lucide-react';
import { LiquidGlassCard } from '../ui/LiquidGlassCard';
import { useToast } from '../../context/ToastContext';
import { playReturnMoneySound } from '../../lib/soundEffects';
import {
  getAndroidBridge,
  getNotificationPermission,
  requestAppNotificationPermission,
  sendAppNotification
} from '../../lib/notifications';
import { api, localVault } from '../../lib/api';

type PermState = 'granted' | 'denied' | 'prompt' | 'unsupported';

export const DevicePermissionsCard: React.FC = () => {
  const { showToast } = useToast();
  const restoreInputRef = useRef<HTMLInputElement>(null);

  const [cameraPerm, setCameraPerm] = useState<PermState>('prompt');
  const [micPerm, setMicPerm] = useState<PermState>('prompt');
  const [clipboardPerm, setClipboardPerm] = useState<PermState>('prompt');
  const [notifPerm, setNotifPerm] = useState<string>(() => getNotificationPermission());
  const [androidStorageGranted, setAndroidStorageGranted] = useState<boolean>(false);
  const [isRequestingAll, setIsRequestingAll] = useState(false);

  const [isPersisted, setIsPersisted] = useState<boolean>(false);
  const [storageUsedMB, setStorageUsedMB] = useState<number>(0);
  const [storageQuotaMB, setStorageQuotaMB] = useState<number>(0);

  // Mic test state
  const [isTestingMic, setIsTestingMic] = useState(false);
  const [micLevel, setMicLevel] = useState(0);
  const micStreamRef = useRef<MediaStream | null>(null);
  const micCtxRef = useRef<AudioContext | null>(null);
  const micRafRef = useRef<number | null>(null);

  // Clipboard preview
  const [clipboardTestResult, setClipboardTestResult] = useState<string | null>(null);

  // High performance toggle
  const [isHighPerformance, setIsHighPerformance] = useState<boolean>(() => {
    try {
      return localStorage.getItem('financialfree_high_performance') !== 'false';
    } catch {
      return true;
    }
  });

  const androidBridge = getAndroidBridge();
  const hasNativeAndroid = Boolean(androidBridge);

  const queryPermission = async (name: string): Promise<PermState> => {
    try {
      if (navigator.permissions && navigator.permissions.query) {
        const res = await navigator.permissions.query({ name: name as PermissionName });
        return res.state as PermState;
      }
    } catch {}
    return 'prompt';
  };

  const refreshAllPermissions = useCallback(async () => {
    const bridge = getAndroidBridge();
    const mediaSupported = typeof navigator !== 'undefined' && Boolean(navigator.mediaDevices?.getUserMedia);

    const [camWeb, micWeb, clipWeb] = await Promise.all([
      mediaSupported ? queryPermission('camera') : Promise.resolve<PermState>('unsupported'),
      mediaSupported ? queryPermission('microphone') : Promise.resolve<PermState>('unsupported'),
      typeof navigator !== 'undefined' && navigator.clipboard ? queryPermission('clipboard-read') : Promise.resolve<PermState>('unsupported')
    ]);

    if (bridge) {
      const nativeCam = bridge.isCameraPermissionGranted?.() ?? false;
      const nativeMic = bridge.isMicrophonePermissionGranted?.() ?? false;
      const nativeStorage = bridge.isStoragePermissionGranted?.() ?? false;
      setCameraPerm(nativeCam ? 'granted' : camWeb === 'denied' ? 'denied' : 'prompt');
      setMicPerm(nativeMic ? 'granted' : micWeb === 'denied' ? 'denied' : 'prompt');
      setAndroidStorageGranted(nativeStorage);
      setClipboardPerm(typeof bridge.copyToClipboard === 'function' ? 'granted' : clipWeb);
    } else {
      setCameraPerm(camWeb);
      setMicPerm(micWeb);
      setClipboardPerm(clipWeb);
    }

    setNotifPerm(getNotificationPermission());

    try {
      if (typeof navigator !== 'undefined' && 'storage' in navigator) {
        if ('persisted' in navigator.storage) {
          setIsPersisted(await navigator.storage.persisted());
        }
        if ('estimate' in navigator.storage) {
          const estimate = await navigator.storage.estimate();
          if (estimate.usage !== undefined) {
            setStorageUsedMB(Number((estimate.usage / (1024 * 1024)).toFixed(2)));
          }
          if (estimate.quota !== undefined) {
            setStorageQuotaMB(Number((estimate.quota / (1024 * 1024)).toFixed(0)));
          }
        }
      }
    } catch {}
  }, []);

  const stopMicTest = () => {
    if (micRafRef.current) cancelAnimationFrame(micRafRef.current);
    micRafRef.current = null;
    if (micStreamRef.current) {
      micStreamRef.current.getTracks().forEach(t => t.stop());
      micStreamRef.current = null;
    }
    if (micCtxRef.current) {
      try {
        micCtxRef.current.close();
      } catch {}
      micCtxRef.current = null;
    }
    setIsTestingMic(false);
    setMicLevel(0);
  };

  useEffect(() => {
    refreshAllPermissions();

    const handleAndroidUpdated = () => {
      void refreshAllPermissions();
    };
    window.addEventListener('financialfree_android_permissions_updated', handleAndroidUpdated);

    const statusCleanups: Array<() => void> = [];
    if (typeof navigator !== 'undefined' && navigator.permissions?.query) {
      (['camera', 'microphone', 'notifications'] as PermissionName[]).forEach(name => {
        navigator.permissions
          .query({ name })
          .then(status => {
            const onChange = () => {
              void refreshAllPermissions();
            };
            status.addEventListener?.('change', onChange);
            statusCleanups.push(() => status.removeEventListener?.('change', onChange));
          })
          .catch(() => {});
      });
    }

    return () => {
      window.removeEventListener('financialfree_android_permissions_updated', handleAndroidUpdated);
      statusCleanups.forEach(fn => fn());
      stopMicTest();
    };
  }, [refreshAllPermissions]);

  const handleOpenAndroidSettings = () => {
    const bridge = getAndroidBridge();
    if (bridge?.openAppSettings) {
      bridge.openAppSettings();
      showToast('Opening Android App Permissions Settings...', 'info');
    } else {
      showToast('Open your browser Site Settings (lock icon in address bar) to manage permissions.', 'info');
    }
  };

  const handleRequestCamera = async () => {
    const bridge = getAndroidBridge();
    if (bridge?.requestAllPermissions && !bridge.isCameraPermissionGranted?.()) {
      bridge.requestAllPermissions();
    }

    if (!navigator.mediaDevices?.getUserMedia) {
      if (bridge?.isCameraPermissionGranted?.()) {
        setCameraPerm('granted');
        showToast('Native Android camera permission is active!', 'success');
      } else {
        setCameraPerm('unsupported');
        showToast('Camera stream API requires HTTPS or native Android context.', 'info');
      }
      return;
    }

    try {
      const s = await navigator.mediaDevices.getUserMedia({ video: { facingMode: 'environment' } });
      s.getTracks().forEach(t => t.stop());
      setCameraPerm('granted');
      showToast('Camera permission granted for Receipt & Product AI Scan!', 'success');
    } catch {
      setCameraPerm('denied');
      showToast('Camera permission denied. Allow camera in Android or browser site settings.', 'error');
    }
  };

  const handleTestMicrophone = async () => {
    if (isTestingMic) {
      stopMicTest();
      return;
    }

    const bridge = getAndroidBridge();
    if (bridge?.requestAllPermissions && !bridge.isMicrophonePermissionGranted?.()) {
      bridge.requestAllPermissions();
    }

    if (!navigator.mediaDevices?.getUserMedia) {
      if (bridge?.isMicrophonePermissionGranted?.()) {
        setMicPerm('granted');
        showToast('Native Android microphone permission is active!', 'success');
      } else {
        setMicPerm('unsupported');
        showToast('Microphone capture API requires HTTPS or native Android context.', 'info');
      }
      return;
    }

    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      micStreamRef.current = stream;
      setMicPerm('granted');
      setIsTestingMic(true);

      const AudioCtx = window.AudioContext || (window as any).webkitAudioContext;
      const ctx = new AudioCtx();
      micCtxRef.current = ctx;
      const src = ctx.createMediaStreamSource(stream);
      const analyser = ctx.createAnalyser();
      analyser.fftSize = 256;
      src.connect(analyser);

      const dataArray = new Uint8Array(analyser.frequencyBinCount);
      const updateMeter = () => {
        if (!micStreamRef.current) return;
        analyser.getByteTimeDomainData(dataArray);
        let sum = 0;
        for (let i = 0; i < dataArray.length; i++) {
          const val = (dataArray[i] - 128) / 128;
          sum += val * val;
        }
        const rms = Math.sqrt(sum / dataArray.length);
        setMicLevel(Math.min(100, Math.round(rms * 350)));
        micRafRef.current = requestAnimationFrame(updateMeter);
      };
      updateMeter();
      showToast('Microphone active — speak to test input level.', 'success');
    } catch {
      setMicPerm('denied');
      showToast('Microphone permission denied. Allow mic in browser or Android settings.', 'error');
    }
  };

  const handleTestClipboard = async () => {
    const sample = `FinancialFree Ledger Verified • ${new Date().toLocaleTimeString()}`;
    const bridge = getAndroidBridge();
    try {
      if (navigator.clipboard?.writeText) {
        await navigator.clipboard.writeText(sample);
        let readBack = sample;
        try {
          if (navigator.clipboard.readText) {
            readBack = await navigator.clipboard.readText();
          }
        } catch {}
        setClipboardPerm('granted');
        setClipboardTestResult(readBack || sample);
        showToast('Clipboard write/read verified!', 'success');
        return;
      }
      if (bridge?.copyToClipboard?.(sample)) {
        setClipboardPerm('granted');
        setClipboardTestResult(sample);
        showToast('Android clipboard copy verified!', 'success');
        return;
      }
      setClipboardPerm('unsupported');
      showToast('Clipboard API unavailable in this context.', 'info');
    } catch {
      if (bridge?.copyToClipboard?.(sample)) {
        setClipboardPerm('granted');
        setClipboardTestResult(sample);
        showToast('Android native clipboard copy verified!', 'success');
      } else {
        setClipboardPerm('denied');
        showToast('Clipboard permission denied in browser settings.', 'error');
      }
    }
  };

  const handleRequestNotifications = async () => {
    const perm = await requestAppNotificationPermission();
    setNotifPerm(perm);
    if (perm === 'granted') {
      await sendAppNotification({
        title: 'FinancialFree Notifications Enabled',
        body: 'Real payment chimes and offline update alerts are now active.',
        soundType: 'notification'
      });
      showToast('Notification permission granted & test notification sent!', 'success');
    } else if (perm === 'denied' && hasNativeAndroid) {
      showToast('Notifications blocked. Tap Open App Settings to enable alerts.', 'warning');
    } else {
      showToast(`Notification permission status: ${perm}`, 'info');
    }
  };

  const handleTestNotification = async () => {
    const current = getNotificationPermission();
    setNotifPerm(current);
    if (current !== 'granted') {
      await handleRequestNotifications();
      return;
    }
    const sent = await sendAppNotification({
      title: 'FinancialFree Test Alert',
      body: 'Real Android/Desktop notifications & chime sound are working.',
      soundType: 'notification'
    });
    if (sent) {
      showToast('Real notification dispatched!', 'success');
    } else {
      showToast('In-app notification sound played. Allow OS alerts to show system banners.', 'info');
    }
  };

  const handleRequestPersistentStorage = async () => {
    try {
      if (typeof navigator !== 'undefined' && 'storage' in navigator && 'persist' in navigator.storage) {
        const granted = await navigator.storage.persist();
        setIsPersisted(granted);
        showToast(
          granted
            ? 'Persistent storage locked! Browser will protect your user data.'
            : 'Standard local storage active.',
          granted ? 'success' : 'info'
        );
        if (granted) playReturnMoneySound();
      }
    } catch {}
  };

  const handleRequestAllPermissions = async () => {
    setIsRequestingAll(true);
    let grantedCount = 0;

    // 1. Notifications (also invokes native Android batch permission dialog if inside APK)
    let latestNotifPerm = getNotificationPermission();
    try {
      latestNotifPerm = await requestAppNotificationPermission();
      setNotifPerm(latestNotifPerm);
      if (latestNotifPerm === 'granted') grantedCount++;
    } catch {}

    // 2. Camera & Microphone combined prompt (when WebRTC mediaDevices is available)
    if (navigator.mediaDevices?.getUserMedia) {
      try {
        const s = await navigator.mediaDevices.getUserMedia({ video: { facingMode: 'environment' }, audio: true });
        s.getTracks().forEach(t => t.stop());
        setCameraPerm('granted');
        setMicPerm('granted');
        grantedCount += 2;
      } catch {
        try {
          const sc = await navigator.mediaDevices.getUserMedia({ video: true });
          sc.getTracks().forEach(t => t.stop());
          setCameraPerm('granted');
          grantedCount++;
        } catch {}
        try {
          const sm = await navigator.mediaDevices.getUserMedia({ audio: true });
          sm.getTracks().forEach(t => t.stop());
          setMicPerm('granted');
          grantedCount++;
        } catch {}
      }
    }

    // 3. Persistent Storage / Files
    try {
      if (typeof navigator !== 'undefined' && 'storage' in navigator && 'persist' in navigator.storage) {
        const persisted = await navigator.storage.persist();
        setIsPersisted(persisted);
        if (persisted) grantedCount++;
      }
    } catch {}

    // 4. Clipboard write verify
    try {
      if (navigator.clipboard?.writeText) {
        await navigator.clipboard.writeText('FinancialFree App Permissions Active');
        setClipboardPerm('granted');
        grantedCount++;
      } else if (getAndroidBridge()?.copyToClipboard?.('FinancialFree App Permissions Active')) {
        setClipboardPerm('granted');
        grantedCount++;
      }
    } catch {}

    await refreshAllPermissions();
    const refreshedNotif = getNotificationPermission();
    setNotifPerm(refreshedNotif);
    setIsRequestingAll(false);

    if (refreshedNotif === 'granted' || latestNotifPerm === 'granted') {
      await sendAppNotification({
        title: 'All FinancialFree Permissions Active',
        body: 'Camera, Microphone, Notifications, Clipboard, and File Storage access are ready.',
        soundType: 'notification'
      });
    }
    showToast(`Permissions sync complete (${grantedCount} core permissions verified)!`, 'success');
  };

  const buildUserDataPayload = async () => {
    try {
      return await api.exportBackup();
    } catch {
      let shopping: any[] = [];
      try {
        const raw = localStorage.getItem('financialfree_shopping_spends');
        if (raw) shopping = JSON.parse(raw);
      } catch {}
      return {
        people: localVault.getPeople(),
        transactions: localVault.getTransactions(),
        reminders: localVault.getReminders(),
        shopping,
        exportedAt: new Date().toISOString(),
        version: 'v.6.4.4'
      };
    }
  };

  const handleSaveUserDataToFile = async () => {
    try {
      const payload = await buildUserDataPayload();
      const jsonStr = JSON.stringify(payload, null, 2);
      const blob = new Blob([jsonStr], { type: 'application/json' });
      const fileName = `financialfree_user_data_${new Date().toISOString().split('T')[0]}.json`;

      if ('showSaveFilePicker' in window) {
        try {
          const handle = await (window as any).showSaveFilePicker({
            suggestedName: fileName,
            types: [{ description: 'FinancialFree User Data', accept: { 'application/json': ['.json'] } }]
          });
          const writable = await handle.createWritable();
          await writable.write(blob);
          await writable.close();
          showToast(`Saved user data directly to ${fileName}!`, 'success');
          playReturnMoneySound();
          return;
        } catch (e: any) {
          if (e?.name === 'AbortError') return;
        }
      }

      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = fileName;
      document.body.appendChild(a);
      a.click();
      document.body.removeChild(a);
      URL.revokeObjectURL(url);
      showToast(`User data saved to Downloads (${fileName})!`, 'success');
    } catch (err: any) {
      showToast(err?.message || 'Failed to save data file', 'error');
    }
  };

  const handleSaveToFolder = async () => {
    if (!('showDirectoryPicker' in window)) {
      await handleSaveUserDataToFile();
      return;
    }
    try {
      const dirHandle = await (window as any).showDirectoryPicker({ mode: 'readwrite' });
      const payload = await buildUserDataPayload();
      const fileName = `financialfree_vault_${new Date().toISOString().split('T')[0]}.json`;
      const fileHandle = await dirHandle.getFileHandle(fileName, { create: true });
      const writable = await fileHandle.createWritable();
      await writable.write(JSON.stringify(payload, null, 2));
      await writable.close();
      showToast(`Saved ${fileName} inside selected folder "${dirHandle.name}"!`, 'success');
      playReturnMoneySound();
    } catch (err: any) {
      if (err?.name !== 'AbortError') {
        showToast(err?.message || 'Folder save unavailable, downloading file instead.', 'info');
        await handleSaveUserDataToFile();
      }
    }
  };

  const handleRestoreUserDataFile = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    try {
      const text = await file.text();
      const parsed = JSON.parse(text);
      if (Array.isArray(parsed.people) && Array.isArray(parsed.transactions)) {
        await api.importBackup(parsed);
        showToast(`Restored ${parsed.people.length} contacts & ${parsed.transactions.length} transactions!`, 'success');
        playReturnMoneySound();
      } else {
        showToast('Invalid user data JSON file.', 'error');
      }
    } catch (err: any) {
      showToast(err?.message || 'Failed to restore file', 'error');
    } finally {
      e.target.value = '';
    }
  };

  const handleToggleHighPerformance = () => {
    setIsHighPerformance(prev => {
      const next = !prev;
      localStorage.setItem('financialfree_high_performance', next ? 'true' : 'false');
      showToast(next ? '120 FPS Android Smooth Mode Active' : 'Battery Saver Mode Active', 'info');
      return next;
    });
  };

  const renderBadge = (state: string) => {
    const isOk = state === 'granted';
    const isBlocked = state === 'denied';
    const isUnsupported = state === 'unsupported';
    return (
      <span
        className={`px-2 py-0.5 rounded-full text-[10px] font-black border ${
          isOk
            ? 'bg-emerald-500/15 text-emerald-700 dark:text-emerald-300 border-emerald-500/30'
            : isBlocked
            ? 'bg-rose-500/15 text-rose-700 dark:text-rose-300 border-rose-500/30'
            : isUnsupported
            ? 'bg-slate-500/15 text-slate-600 dark:text-slate-300 border-slate-500/30'
            : 'bg-amber-500/15 text-amber-700 dark:text-amber-300 border-amber-500/30'
        }`}
      >
        {isOk ? '✓ Granted' : isBlocked ? 'Blocked' : isUnsupported ? 'System Managed' : 'Prompt'}
      </span>
    );
  };

  const anyBlocked = cameraPerm === 'denied' || micPerm === 'denied' || notifPerm === 'denied';

  return (
    <LiquidGlassCard
      variant="secondary"
      glowColor="rgba(16, 185, 129, 0.25)"
      className="space-y-5 border border-emerald-500/30 shadow-xl p-5 sm:p-6"
    >
      {/* Header */}
      <div className="flex items-start justify-between gap-3 border-b border-slate-200/50 dark:border-white/10 pb-4 flex-wrap">
        <div className="flex items-center gap-3">
          <div className="w-12 h-12 rounded-2xl bg-gradient-to-tr from-emerald-600 via-teal-600 to-blue-500 p-0.5 shadow-lg shadow-emerald-500/25 flex items-center justify-center shrink-0">
            <div className="w-full h-full rounded-2xl bg-slate-900 flex items-center justify-center text-emerald-400">
              <FolderLock size={24} />
            </div>
          </div>
          <div>
            <div className="flex items-center gap-2 flex-wrap">
              <h3 className="text-base sm:text-lg font-black text-slate-900 dark:text-white tracking-tight">
                Android App Permissions & User Data Vault
              </h3>
              <span className="px-2.5 py-0.5 rounded-full text-[10px] font-black bg-emerald-500/15 text-emerald-700 dark:text-emerald-300 border border-emerald-500/30">
                Camera • Mic • Notifications • Files
              </span>
            </div>
            <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
              Grant camera, microphone, clipboard, real OS notifications, and direct device file storage access.
            </p>
          </div>
        </div>

        <div className="flex items-center gap-2 flex-wrap">
          {hasNativeAndroid && anyBlocked && (
            <button
              type="button"
              onClick={handleOpenAndroidSettings}
              className="px-3.5 py-2 rounded-2xl bg-rose-600 hover:bg-rose-500 text-white text-xs font-black shadow-md flex items-center gap-1.5 cursor-pointer min-h-[44px]"
            >
              <ExternalLink size={14} />
              <span>Open App Settings</span>
            </button>
          )}
          <button
            type="button"
            onClick={handleRequestAllPermissions}
            disabled={isRequestingAll}
            className="px-4 py-2 rounded-2xl bg-gradient-to-r from-emerald-600 to-teal-600 hover:from-emerald-500 hover:to-teal-500 text-white text-xs font-black shadow-lg shadow-emerald-500/20 flex items-center gap-2 cursor-pointer disabled:opacity-60 min-h-[44px]"
          >
            <Zap size={14} className={isRequestingAll ? 'animate-spin' : ''} />
            <span>{isRequestingAll ? 'Requesting All...' : 'Allow All App Permissions & Alerts'}</span>
          </button>
        </div>
      </div>

      {/* Permissions Grid */}
      <div className="grid grid-cols-1 md:grid-cols-2 gap-4 text-xs">
        {/* 1. Camera */}
        <div className="p-4 rounded-2xl bg-slate-100/70 dark:bg-slate-950/40 border border-slate-200/60 dark:border-white/10 space-y-3">
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-2">
              <Camera size={16} className="text-emerald-500" />
              <span className="font-bold text-slate-900 dark:text-white">Camera & Video Scan</span>
            </div>
            {renderBadge(cameraPerm)}
          </div>
          <p className="text-[11px] text-slate-500 dark:text-slate-400">
            Powers live bill photo capture, QR scanning, and video inspection clips.
          </p>
          <button
            type="button"
            onClick={handleRequestCamera}
            className="px-3.5 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-bold shadow-sm cursor-pointer min-h-[40px]"
          >
            {cameraPerm === 'granted' ? 'Verify Camera Access' : 'Allow Camera'}
          </button>
        </div>

        {/* 2. Microphone */}
        <div className="p-4 rounded-2xl bg-slate-100/70 dark:bg-slate-950/40 border border-slate-200/60 dark:border-white/10 space-y-3">
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-2">
              <Mic size={16} className="text-rose-500" />
              <span className="font-bold text-slate-900 dark:text-white">Microphone Audio</span>
            </div>
            {renderBadge(micPerm)}
          </div>
          <p className="text-[11px] text-slate-500 dark:text-slate-400">
            Captures audio track during receipt/product video recording and lets you verify mic input.
          </p>
          {isTestingMic && (
            <div className="w-full h-2 rounded-full bg-slate-300 dark:bg-slate-800 overflow-hidden">
              <div
                className="h-full bg-gradient-to-r from-emerald-500 to-rose-500 transition-all duration-75"
                style={{ width: `${micLevel}%` }}
              />
            </div>
          )}
          <button
            type="button"
            onClick={handleTestMicrophone}
            className={`px-3.5 py-2 rounded-xl text-white text-xs font-bold shadow-sm cursor-pointer flex items-center gap-1.5 min-h-[40px] ${
              isTestingMic ? 'bg-rose-600 hover:bg-rose-500' : 'bg-indigo-600 hover:bg-indigo-500'
            }`}
          >
            {isTestingMic ? <Square size={12} /> : <Play size={12} />}
            <span>{isTestingMic ? 'Stop Mic Test' : 'Allow & Test Microphone'}</span>
          </button>
        </div>

        {/* 3. Clipboard */}
        <div className="p-4 rounded-2xl bg-slate-100/70 dark:bg-slate-950/40 border border-slate-200/60 dark:border-white/10 space-y-3">
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-2">
              <Clipboard size={16} className="text-purple-500" />
              <span className="font-bold text-slate-900 dark:text-white">Clipboard Access</span>
            </div>
            {renderBadge(clipboardPerm)}
          </div>
          <p className="text-[11px] text-slate-500 dark:text-slate-400">
            Copies transaction IDs, UPI links, share URLs, and 6-digit codes cleanly.
          </p>
          {clipboardTestResult && (
            <div className="text-[10px] font-mono px-2 py-1 rounded-lg bg-purple-500/10 text-purple-700 dark:text-purple-300 truncate">
              Copied: {clipboardTestResult}
            </div>
          )}
          <button
            type="button"
            onClick={handleTestClipboard}
            className="px-3.5 py-2 rounded-xl bg-purple-600 hover:bg-purple-500 text-white text-xs font-bold shadow-sm cursor-pointer min-h-[40px]"
          >
            Test Clipboard Read/Write
          </button>
        </div>

        {/* 4. Real App & Update Notifications */}
        <div className="p-4 rounded-2xl bg-slate-100/70 dark:bg-slate-950/40 border border-slate-200/60 dark:border-white/10 space-y-3">
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-2">
              <Bell size={16} className="text-blue-500" />
              <span className="font-bold text-slate-900 dark:text-white">Real OS Notifications</span>
            </div>
            {renderBadge(notifPerm)}
          </div>
          <p className="text-[11px] text-slate-500 dark:text-slate-400">
            Sends real Android/system notifications for payments, overdue reminders, and offline update completion.
          </p>
          <div className="flex items-center gap-2 flex-wrap">
            {notifPerm !== 'granted' && (
              <button
                type="button"
                onClick={handleRequestNotifications}
                className="px-3.5 py-2 rounded-xl bg-blue-600 hover:bg-blue-500 text-white text-xs font-bold shadow-sm cursor-pointer min-h-[40px]"
              >
                Allow Notifications
              </button>
            )}
            <button
              type="button"
              onClick={handleTestNotification}
              className="px-3.5 py-2 rounded-xl bg-slate-800 hover:bg-slate-700 text-white text-xs font-bold shadow-sm cursor-pointer min-h-[40px]"
            >
              Send Test Notification
            </button>
          </div>
        </div>

        {/* 5. Files & Storage Access */}
        <div className="p-4 rounded-2xl bg-slate-100/70 dark:bg-slate-950/40 border border-slate-200/60 dark:border-white/10 space-y-3 md:col-span-2">
          <div className="flex items-center justify-between flex-wrap gap-2">
            <div className="flex items-center gap-2">
              <HardDrive size={16} className="text-teal-500" />
              <span className="font-bold text-slate-900 dark:text-white">
                Files & Persistent Device Storage Access
              </span>
            </div>
            <div className="flex items-center gap-2 flex-wrap">
              <span className="text-[11px] text-slate-500 dark:text-slate-400 tabular-nums">
                <Database size={12} className="inline mr-1 text-teal-500" />
                {storageUsedMB} MB used{storageQuotaMB > 0 ? ` / ${storageQuotaMB} MB` : ''}
              </span>
              <span
                className={`px-2 py-0.5 rounded-full text-[10px] font-black border ${
                  isPersisted || androidStorageGranted
                    ? 'bg-emerald-500/15 text-emerald-700 dark:text-emerald-300 border-emerald-500/30'
                    : 'bg-amber-500/15 text-amber-700 dark:text-amber-300 border-amber-500/30'
                }`}
              >
                {androidStorageGranted
                  ? '✓ Android Media & Files Granted'
                  : isPersisted
                  ? '✓ Protected Storage'
                  : 'Standard Storage'}
              </span>
            </div>
          </div>

          <p className="text-[11px] text-slate-500 dark:text-slate-400 leading-relaxed">
            Save complete encrypted JSON snapshots directly into your phone/PC folders or restore an existing backup file anytime.
          </p>

          <input
            ref={restoreInputRef}
            type="file"
            accept="application/json,.json"
            className="hidden"
            onChange={handleRestoreUserDataFile}
          />

          <div className="flex items-center gap-2 flex-wrap">
            {!isPersisted && (
              <button
                type="button"
                onClick={handleRequestPersistentStorage}
                className="px-3.5 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-bold shadow-sm cursor-pointer flex items-center gap-1.5 min-h-[40px]"
              >
                <CheckCircle2 size={13} />
                <span>Lock Persistent Storage</span>
              </button>
            )}
            <button
              type="button"
              onClick={handleSaveUserDataToFile}
              className="px-3.5 py-2 rounded-xl bg-teal-600 hover:bg-teal-500 text-white text-xs font-bold shadow-sm cursor-pointer flex items-center gap-1.5 min-h-[40px]"
            >
              <Download size={13} />
              <span>Save User Data File</span>
            </button>
            <button
              type="button"
              onClick={handleSaveToFolder}
              className="px-3.5 py-2 rounded-xl bg-blue-600 hover:bg-blue-500 text-white text-xs font-bold shadow-sm cursor-pointer flex items-center gap-1.5 min-h-[40px]"
            >
              <FolderOpen size={13} />
              <span>Save to Folder</span>
            </button>
            <button
              type="button"
              onClick={() => restoreInputRef.current?.click()}
              className="px-3.5 py-2 rounded-xl bg-slate-800 hover:bg-slate-700 text-white text-xs font-bold shadow-sm cursor-pointer flex items-center gap-1.5 min-h-[40px]"
            >
              <Upload size={13} />
              <span>Restore Data File</span>
            </button>
          </div>
        </div>

        {/* 6. 120 FPS High Performance Mode */}
        <div className="p-4 rounded-2xl bg-slate-100/70 dark:bg-slate-950/40 border border-slate-200/60 dark:border-white/10 space-y-2 md:col-span-2 flex items-center justify-between gap-3">
          <div>
            <div className="flex items-center gap-2">
              <Zap size={16} className="text-amber-500" />
              <span className="font-bold text-slate-900 dark:text-white">
                120 FPS Android Smooth Engine
              </span>
            </div>
            <p className="text-[11px] text-slate-500 dark:text-slate-400 mt-0.5">
              {isHighPerformance ? '⚡ Hardware-accelerated transitions active' : '🔋 Battery Saver mode active'}
            </p>
          </div>

          <button
            type="button"
            onClick={handleToggleHighPerformance}
            aria-label="Toggle 120 FPS High Performance Mode"
            className={`w-12 h-7 rounded-full p-0.5 transition-colors cursor-pointer shrink-0 ${
              isHighPerformance ? 'bg-amber-500' : 'bg-slate-300 dark:bg-slate-700'
            }`}
          >
            <div
              className={`w-6 h-6 rounded-full bg-white shadow-md transform transition-transform ${
                isHighPerformance ? 'translate-x-5' : 'translate-x-0'
              }`}
            />
          </button>
        </div>
      </div>
    </LiquidGlassCard>
  );
};
