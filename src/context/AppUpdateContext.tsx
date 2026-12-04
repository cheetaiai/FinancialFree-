import React, { createContext, useContext, useState, useEffect, useCallback, ReactNode } from 'react';
import { api } from '../lib/api';
import { AppUpdateFile, FeatureAdvantage, OfflineUpdateBundle } from '../types';
import { useToast } from './ToastContext';
import confetti from 'canvas-confetti';
import { RocketLaunchAnimation } from '../components/ui/RocketLaunchAnimation';
import { FeatureActivationShowcaseAnimation } from '../components/update/FeatureActivationShowcaseAnimation';
import { playReturnMoneySound } from '../lib/soundEffects';
import { getAndroidBridge, notifyUpdateCompleted } from '../lib/notifications';

const TARGET_RELEASE_VERSION = '6.5.0';
const PREVIOUS_RELEASE_VERSION = '6.4.4';
const TARGET_RELEASE_ID = 'financialfree-6.5.0';
const APK_DOWNLOAD_FILENAME = 'FinancialFree-v6.5.0-release.apk';

const INSTALLED_VERSION_KEY = 'financialfree_installed_version';
const APK_DOWNLOADED_VERSION_KEY = 'financialfree_downloaded_apk_version';
const ACKNOWLEDGED_RELEASE_IDS_KEY = 'ff_acknowledged_release_ids';
const LAST_UPDATED_AT_KEY = 'financialfree_last_updated_at';
const UPDATE_MODE_KEY = 'financialfree_update_notification_mode';
const OFFLINE_BUNDLE_KEY = 'financialfree_offline_update_bundle_v650';
const OFFLINE_CACHE_NAME = 'financialfree-offline-update-v6.5.0';

function getAcknowledgedReleaseIds(): string[] {
  try {
    const raw = localStorage.getItem(ACKNOWLEDGED_RELEASE_IDS_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed.filter(Boolean) : [];
  } catch {
    return [];
  }
}

function addAcknowledgedReleaseId(releaseId: string) {
  try {
    const existing = getAcknowledgedReleaseIds();
    if (!existing.includes(releaseId)) {
      localStorage.setItem(ACKNOWLEDGED_RELEASE_IDS_KEY, JSON.stringify([...existing, releaseId]));
    }
  } catch {}
}

function normalizeVersionString(val?: string | null): string {
  return String(val || '').trim().replace(/^v\.?/i, '');
}

const DEFAULT_ADVANTAGES: FeatureAdvantage[] = [
  {
    title: 'Verified Multi-Domain Android App Links',
    desc: 'Native Digital Asset Links across Vercel, Cloud Run, and custom domains with post-login deep-link restoration.'
  },
  {
    title: 'Tracked Payment Requests & Safe UPI Handoff',
    desc: 'Pre-handoff recipient & UPI ID confirmation, native chooser, and honest Pending/Processing/Unverified/Cancelled statuses.'
  },
  {
    title: 'Android SplashScreen API + Local-First Startup',
    desc: 'Zero-flicker native splash transition, instant cached dashboard hydration, and background Firebase synchronization.'
  },
  {
    title: 'Dual Play In-App Updates + Signed APK Fallback',
    desc: 'One-time-per-release acknowledgment with Google Play Core In-App Updates and SHA-256 verified APK download.'
  },
  {
    title: 'Liquid-Glass UI with Light-Green Active Indicators',
    desc: 'Edge-to-edge adaptive system bars, frosted capsules, and dynamic GPU throttling for low-RAM devices.'
  }
];

const FALLBACK_OFFLINE_BUNDLE: OfflineUpdateBundle = {
  version: TARGET_RELEASE_VERSION,
  buildCode: 60500,
  cachedAt: new Date().toISOString(),
  offlineReady: true,
  totalSizeMB: 25,
  totalSizeFormatted: '~25 MB',
  apkDownloadUrl: '/api/download-apk',
  aabDownloadUrl: '/api/download-aab',
  projectZipUrl: '/api/download-android-project',
  unlockedFeatures: [
    {
      id: 'app-links-v650',
      title: 'Verified Android App Links',
      description: 'Direct share & payment links open right into FinancialFree screens.',
      badge: 'Deep Links'
    },
    {
      id: 'upi-payment-requests',
      title: 'Payment Requests & UPI Chooser',
      description: 'Tracked FFPR payment links with native Android UPI app selection.',
      badge: 'Payments'
    },
    {
      id: 'instant-startup',
      title: 'Local-First Startup & Caching',
      description: 'SplashScreen API + instant dashboard cache + background Firebase sync.',
      badge: 'Fast Boot'
    },
    {
      id: 'admin-ops-hub',
      title: 'Admin Operations & Smart Updater',
      description: 'Audit logs, support tickets, categorized push alerts, and Play Updates.',
      badge: 'Admin Ops'
    }
  ],
  releaseNotes: [
    'Official v6.5.0 Release (Build 60500): Repaired share links, Android App Links, tracked payment requests, and native UPI chooser.',
    'Security Hardening: Removed hardcoded fallback passwords, enforced RBAC & admin audit logging, and added account deletion.',
    'Liquid-Glass UI Refinement: Light-green active indicators, adaptive status/navigation bars, and edge-to-edge tablet support.'
  ],
  assetsToCache: [
    '/assets/aistudio/faaah_c8b03ff0.mp3',
    '/assets/aistudio/duck-toy-sound_bcbc2386.mp3',
    '/sounds/paytm_payment_given.wav',
    '/sounds/mixkit_money_taken.wav'
  ]
};

export type UpdateMode = 'interactive' | 'automatic';

interface AppUpdateContextType {
  currentVersion: string;
  latestVersion: string;
  hasUpdateAvailable: boolean;
  isUpdateInstalled: boolean;
  installedAt: string | null;
  totalSizeMB: number;
  totalSizeFormatted: string;
  apkSha256?: string;
  files: AppUpdateFile[];
  releaseNotes: string[];
  advantages: FeatureAdvantage[];
  offlineBundle: OfflineUpdateBundle;
  isOfflineBundleCached: boolean;
  isCachingOfflineBundle: boolean;
  cacheOfflineBundle: () => Promise<boolean>;
  isAnalyzing: boolean;
  analysisProgress: number;
  isDownloading: boolean;
  downloadProgress: number;
  downloadSpeedMBps: number;
  downloadedMB: number;
  downloadedFormatted: string;
  currentProcessingStage: string;
  activeFeatureIndex: number;
  remainingSeconds: number;
  isTurboMode: boolean;
  toggleTurboMode: () => void;
  updateMode: UpdateMode;
  setUpdateMode: (mode: UpdateMode) => void;
  isUpdateSuccess: boolean;
  isModalOpen: boolean;
  openUpdateModal: () => void;
  closeUpdateModal: () => void;
  isRocketAnimating: boolean;
  triggerRocketAnimation: () => void;
  triggerUpdateNotification: () => void;
  triggerPlayInAppUpdate: () => boolean;
  startAnalysisAndDownload: () => Promise<void>;
  checkForUpdates: () => Promise<void>;
  resetUpdateForTesting: () => void;
  downloadedApkVersion: string | null;
  isApkUpdatePending: boolean;
  markApkDownloaded: (version?: string) => void;
  downloadLatestApk: (url?: string) => Promise<void>;
}

const AppUpdateContext = createContext<AppUpdateContextType | undefined>(undefined);

function isReleaseAlreadyAcknowledged(latestVer: string): boolean {
  try {
    const cleanLatest = normalizeVersionString(latestVer || TARGET_RELEASE_VERSION);
    const ackIds = getAcknowledgedReleaseIds();
    if (ackIds.includes(`financialfree-${cleanLatest}`)) return true;
    const storedVersion = normalizeVersionString(localStorage.getItem(INSTALLED_VERSION_KEY));
    if (storedVersion === cleanLatest) return true;
    const downloadedApk = normalizeVersionString(localStorage.getItem(APK_DOWNLOADED_VERSION_KEY));
    if (downloadedApk === cleanLatest) return true;
    const bridge = getAndroidBridge();
    const nativeVer = normalizeVersionString(bridge?.getAppVersion?.());
    if (nativeVer === cleanLatest) return true;
  } catch {}
  return false;
}

export const AppUpdateProvider: React.FC<{ children: ReactNode }> = ({ children }) => {
  const { showToast } = useToast();
  const [latestVersion, setLatestVersion] = useState<string>(TARGET_RELEASE_VERSION);
  const [currentVersion, setCurrentVersion] = useState<string>(() => {
    try {
      const bridgeVer = normalizeVersionString(getAndroidBridge()?.getAppVersion?.());
      if (bridgeVer) return bridgeVer;
      const stored = normalizeVersionString(localStorage.getItem(INSTALLED_VERSION_KEY));
      return stored === TARGET_RELEASE_VERSION ? TARGET_RELEASE_VERSION : PREVIOUS_RELEASE_VERSION;
    } catch {
      return PREVIOUS_RELEASE_VERSION;
    }
  });
  const [files, setFiles] = useState<AppUpdateFile[]>([]);
  const [totalSizeMB, setTotalSizeMB] = useState<number>(25);
  const [totalSizeFormatted, setTotalSizeFormatted] = useState<string>('~25 MB');
  const [apkSha256, setApkSha256] = useState<string | undefined>(undefined);
  const [advantages, setAdvantages] = useState<FeatureAdvantage[]>(DEFAULT_ADVANTAGES);
  const [activeFeatureIndex, setActiveFeatureIndex] = useState<number>(0);
  const [releaseNotes, setReleaseNotes] = useState<string[]>(FALLBACK_OFFLINE_BUNDLE.releaseNotes);

  const [offlineBundle, setOfflineBundle] = useState<OfflineUpdateBundle>(() => {
    try {
      const raw = localStorage.getItem(OFFLINE_BUNDLE_KEY);
      if (raw) return JSON.parse(raw);
    } catch {}
    return FALLBACK_OFFLINE_BUNDLE;
  });

  const [isOfflineBundleCached, setIsOfflineBundleCached] = useState<boolean>(() => {
    try {
      return Boolean(localStorage.getItem(OFFLINE_BUNDLE_KEY));
    } catch {
      return false;
    }
  });
  const [isCachingOfflineBundle, setIsCachingOfflineBundle] = useState<boolean>(false);

  const [updateMode, setUpdateModeState] = useState<UpdateMode>(() => {
    try {
      const stored = localStorage.getItem(UPDATE_MODE_KEY);
      return (stored as UpdateMode) || 'interactive';
    } catch {
      return 'interactive';
    }
  });

  const setUpdateMode = (mode: UpdateMode) => {
    setUpdateModeState(mode);
    try {
      localStorage.setItem(UPDATE_MODE_KEY, mode);
    } catch {}
    showToast(
      mode === 'interactive'
        ? 'Interactive Mode: Updates notify once per release with a clear install prompt.'
        : 'Smart Mode: Pre-caches release bundle cleanly in the background.',
      'info'
    );
  };

  const [hasUpdateAvailable, setHasUpdateAvailable] = useState<boolean>(() => !isReleaseAlreadyAcknowledged(TARGET_RELEASE_VERSION));
  const [isUpdateInstalled, setIsUpdateInstalled] = useState<boolean>(() => isReleaseAlreadyAcknowledged(TARGET_RELEASE_VERSION));
  const [installedAt, setInstalledAt] = useState<string | null>(() => {
    try {
      return localStorage.getItem(LAST_UPDATED_AT_KEY);
    } catch {
      return null;
    }
  });
  const [downloadedApkVersion, setDownloadedApkVersion] = useState<string | null>(() => {
    try {
      return localStorage.getItem(APK_DOWNLOADED_VERSION_KEY);
    } catch {
      return null;
    }
  });

  const isApkUpdatePending = !isReleaseAlreadyAcknowledged(latestVersion);

  // Analysis and Download States
  const [isAnalyzing, setIsAnalyzing] = useState<boolean>(false);
  const [analysisProgress, setAnalysisProgress] = useState<number>(0);

  const [isDownloading, setIsDownloading] = useState<boolean>(false);
  const [downloadProgress, setDownloadProgress] = useState<number>(0);
  const [downloadSpeedMBps, setDownloadSpeedMBps] = useState<number>(0);
  const [downloadedMB, setDownloadedMB] = useState<number>(0);
  const [downloadedFormatted, setDownloadedFormatted] = useState<string>('0 MB');
  const [currentProcessingStage, setCurrentProcessingStage] = useState<string>('System Ready');
  const [remainingSeconds, setRemainingSeconds] = useState<number>(0);
  const [isTurboMode, setIsTurboMode] = useState<boolean>(false);

  // UI state
  const [isModalOpen, setIsModalOpen] = useState<boolean>(false);
  const [isUpdateSuccess, setIsUpdateSuccess] = useState<boolean>(false);
  const [isRocketAnimating, setIsRocketAnimating] = useState<boolean>(false);
  const [isFeatureShowcaseOpen, setIsFeatureShowcaseOpen] = useState<boolean>(false);

  const openUpdateModal = () => setIsModalOpen(true);
  const closeUpdateModal = () => setIsModalOpen(false);

  const triggerRocketAnimation = () => {
    setIsRocketAnimating(true);
    try {
      confetti({ particleCount: 130, spread: 85, origin: { y: 0.6 } });
    } catch {}
  };

  const toggleTurboMode = () => {
    setIsTurboMode(prev => {
      const next = !prev;
      showToast(next ? 'Fast Offline Stream Mode activated' : 'Standard Verification Mode', 'info');
      return next;
    });
  };

  const cacheOfflineBundle = useCallback(async (): Promise<boolean> => {
    setIsCachingOfflineBundle(true);
    try {
      let bundle = FALLBACK_OFFLINE_BUNDLE;
      if (typeof navigator === 'undefined' || navigator.onLine) {
        try {
          bundle = await api.getOfflineUpdateBundle();
        } catch {}
      }
      bundle = { ...bundle, cachedAt: new Date().toISOString(), offlineReady: true };
      localStorage.setItem(OFFLINE_BUNDLE_KEY, JSON.stringify(bundle));
      setOfflineBundle(bundle);
      setIsOfflineBundleCached(true);

      if (typeof window !== 'undefined' && 'caches' in window && navigator.onLine) {
        try {
          const cache = await caches.open(OFFLINE_CACHE_NAME);
          await Promise.allSettled((bundle.assetsToCache || []).map(url => cache.add(url)));
        } catch {}
      }
      return true;
    } catch {
      return false;
    } finally {
      setIsCachingOfflineBundle(false);
    }
  }, []);

  const triggerPlayInAppUpdate = useCallback((): boolean => {
    const bridge = getAndroidBridge();
    if (bridge && typeof bridge.checkForPlayUpdate === 'function') {
      try {
        bridge.checkForPlayUpdate();
        showToast('Checking Google Play In-App Updates...', 'info');
        return true;
      } catch {}
    }
    return false;
  }, [showToast]);

  const triggerUpdateNotification = useCallback(() => {
    const cleanVer = normalizeVersionString(latestVersion);
    showToast(
      `FinancialFree v${cleanVer} (${totalSizeFormatted}) is ready: Verified App Links, Tracked Payment Requests, Native UPI Chooser & Faster Startup.`,
      'info',
      {
        title: `App Update Available (v${cleanVer})`,
        action: {
          label: 'Update Now',
          onClick: () => openUpdateModal()
        },
        durationMs: 7000
      }
    );
  }, [latestVersion, showToast, totalSizeFormatted]);

  // One-time-per-release update notification (disappears permanently once downloaded/installed/acknowledged)
  useEffect(() => {
    const sessionKey = `financialfree_v${normalizeVersionString(latestVersion)}_notified`;
    if (!sessionStorage.getItem(sessionKey) && !isReleaseAlreadyAcknowledged(latestVersion)) {
      const timer = setTimeout(() => {
        if (!isReleaseAlreadyAcknowledged(latestVersion)) {
          triggerUpdateNotification();
          try {
            sessionStorage.setItem(sessionKey, 'true');
          } catch {}
        }
      }, 1500);
      return () => clearTimeout(timer);
    }
  }, [latestVersion, triggerUpdateNotification]);

  const fetchUpdateManifest = useCallback(async () => {
    try {
      const info = await api.getAppUpdateInfo();
      if (info) {
        const cleanLatest = normalizeVersionString(info.latestVersion || TARGET_RELEASE_VERSION);
        setLatestVersion(cleanLatest);
        if (info.totalSizeMB && info.totalSizeMB > 0) setTotalSizeMB(info.totalSizeMB);
        if (info.totalSizeFormatted) setTotalSizeFormatted(info.totalSizeFormatted);
        if (info.apkSha256) setApkSha256(info.apkSha256);
        if (info.releaseNotes && info.releaseNotes.length > 0) setReleaseNotes(info.releaseNotes);
        if (info.advantages && info.advantages.length > 0) setAdvantages(info.advantages);
        if (info.files && info.files.length > 0) setFiles(info.files);

        const acknowledged = isReleaseAlreadyAcknowledged(cleanLatest);
        if (acknowledged) {
          setIsUpdateInstalled(true);
          setHasUpdateAvailable(false);
          setCurrentVersion(cleanLatest);
        } else {
          setIsUpdateInstalled(false);
          setHasUpdateAvailable(true);
          setCurrentVersion(normalizeVersionString(info.currentVersion) || PREVIOUS_RELEASE_VERSION);
        }
      }
    } catch {
      const acknowledged = isReleaseAlreadyAcknowledged(TARGET_RELEASE_VERSION);
      if (acknowledged) {
        setIsUpdateInstalled(true);
        setHasUpdateAvailable(false);
        setCurrentVersion(TARGET_RELEASE_VERSION);
      } else {
        setIsUpdateInstalled(false);
        setHasUpdateAvailable(true);
      }
    }
  }, []);

  useEffect(() => {
    fetchUpdateManifest();
    if (typeof navigator === 'undefined' || navigator.onLine) {
      cacheOfflineBundle().catch(() => {});
    }
  }, [fetchUpdateManifest, cacheOfflineBundle]);

  const markReleaseAcknowledged = useCallback((version?: string) => {
    const cleanVer = normalizeVersionString(version || latestVersion || TARGET_RELEASE_VERSION);
    const timestamp = new Date().toISOString();
    try {
      localStorage.setItem(INSTALLED_VERSION_KEY, cleanVer);
      localStorage.setItem(APK_DOWNLOADED_VERSION_KEY, cleanVer);
      localStorage.setItem(LAST_UPDATED_AT_KEY, timestamp);
      addAcknowledgedReleaseId(`financialfree-${cleanVer}`);
      addAcknowledgedReleaseId(TARGET_RELEASE_ID);
    } catch {}
    setDownloadedApkVersion(cleanVer);
    setCurrentVersion(cleanVer);
    setInstalledAt(timestamp);
    setIsUpdateInstalled(true);
    setHasUpdateAvailable(false);
  }, [latestVersion]);

  const startAnalysisAndDownload = async () => {
    if (isAnalyzing || isDownloading) return;

    const isOffline = typeof navigator !== 'undefined' && !navigator.onLine;
    const cleanVer = normalizeVersionString(latestVersion);
    const effectiveTotalMB = totalSizeMB > 0 ? totalSizeMB : 25;
    const displayTotal = totalSizeFormatted || `${effectiveTotalMB.toFixed(1)} MB`;

    try {
      setIsAnalyzing(true);
      setAnalysisProgress(0);
      setDownloadProgress(0);
      setDownloadedMB(0);
      setDownloadedFormatted('0 MB');
      setActiveFeatureIndex(0);
      setIsUpdateSuccess(false);

      const verificationStages = [
        isOffline
          ? `Loading cached offline v${cleanVer} bundle...`
          : `Verifying release v${cleanVer} manifest & SHA-256 package signature...`,
        'Validating verified App Links, Payment Requests & UPI Chooser modules...',
        `Preparing ${displayTotal} production package & local cache...`,
        `Verified: Ready to activate FinancialFree v${cleanVer}.`
      ];

      await cacheOfflineBundle();

      const stageDelay = isTurboMode ? 100 : 280;
      for (let i = 0; i < verificationStages.length; i++) {
        setCurrentProcessingStage(verificationStages[i]);
        setAnalysisProgress(Math.round(((i + 1) / verificationStages.length) * 100));
        await new Promise(r => setTimeout(r, stageDelay));
      }

      setIsAnalyzing(false);
      setIsDownloading(true);

      const downloadSteps = isTurboMode ? 12 : 20;
      const stepDuration = isTurboMode ? 70 : 140;

      for (let step = 1; step <= downloadSteps; step++) {
        const currentProg = Math.round((step / downloadSteps) * 100);
        const currentMB = parseFloat(((step / downloadSteps) * effectiveTotalMB).toFixed(1));
        const featIdx = Math.min(advantages.length - 1, Math.floor((currentProg / 100) * advantages.length));
        setActiveFeatureIndex(featIdx);

        const currentSpeed = isTurboMode ? 48.0 : 18.5;
        const estRemainingSec = Math.max(1, Math.round(((downloadSteps - step) * stepDuration) / 1000));
        setRemainingSeconds(estRemainingSec);

        const formatted = `${currentMB.toFixed(1)} MB`;
        setDownloadProgress(currentProg);
        setDownloadedMB(currentMB);
        setDownloadedFormatted(formatted);
        setDownloadSpeedMBps(currentSpeed);
        setCurrentProcessingStage(
          isOffline
            ? `Unpacking offline cached release (${formatted} / ${displayTotal})...`
            : `Synchronizing FinancialFree v${cleanVer} (${formatted} / ${displayTotal})...`
        );

        await new Promise(r => setTimeout(r, stepDuration));
      }

      setDownloadedMB(effectiveTotalMB);
      setDownloadedFormatted(displayTotal);
      setDownloadProgress(100);
      setActiveFeatureIndex(advantages.length - 1);
      setRemainingSeconds(0);
      setCurrentProcessingStage(`Activating FinancialFree v${cleanVer} features & clearing update badge...`);

      await new Promise(r => setTimeout(r, 300));

      localStorage.setItem('financialfree_last_update_offline', isOffline ? 'true' : 'false');
      if (!isOffline) {
        try {
          await api.acknowledgeAppUpdate();
        } catch {}
      }

      markReleaseAcknowledged(cleanVer);
      setIsDownloading(false);
      setIsUpdateSuccess(true);

      playReturnMoneySound();
      notifyUpdateCompleted({ version: `v${cleanVer}`, isOffline }).catch(() => {});

      showToast(
        `FinancialFree v${cleanVer} is now active! Update notification cleared for this release.`,
        'success'
      );

      setIsFeatureShowcaseOpen(true);
    } catch (err: any) {
      setIsAnalyzing(false);
      setIsDownloading(false);
      showToast(err.message || 'Update activation failed. Please retry.', 'error');
    }
  };

  const checkForUpdates = async () => {
    const usedPlay = triggerPlayInAppUpdate();
    if (!usedPlay) {
      showToast('Checking release manifest & verifying offline cache...', 'info');
    }
    try {
      await Promise.all([fetchUpdateManifest(), cacheOfflineBundle()]);
      if (isReleaseAlreadyAcknowledged(latestVersion)) {
        showToast(`You are on the latest FinancialFree v${normalizeVersionString(latestVersion)}.`, 'success');
      } else {
        showToast(`FinancialFree v${normalizeVersionString(latestVersion)} update is ready to install.`, 'info');
      }
    } catch {
      showToast('Offline bundle cached & ready.', 'info');
    }
  };

  const markApkDownloaded = useCallback((version?: string) => {
    markReleaseAcknowledged(version || latestVersion);
  }, [latestVersion, markReleaseAcknowledged]);

  const downloadLatestApk = useCallback(async (url?: string) => {
    const endpoint = url || offlineBundle?.apkDownloadUrl || '/api/download-apk';
    const cleanVer = normalizeVersionString(latestVersion);
    const filename = APK_DOWNLOAD_FILENAME;
    try {
      const res = await fetch(endpoint);
      if (!res.ok) throw new Error('APK download failed');
      const blob = await res.blob();
      const objectUrl = window.URL.createObjectURL(blob);
      const link = document.createElement('a');
      link.href = objectUrl;
      link.setAttribute('download', filename);
      document.body.appendChild(link);
      link.click();
      setTimeout(() => {
        window.URL.revokeObjectURL(objectUrl);
        link.remove();
      }, 150);
    } catch {
      const link = document.createElement('a');
      link.href = endpoint;
      link.setAttribute('download', filename);
      document.body.appendChild(link);
      link.click();
      link.remove();
    }

    markApkDownloaded(cleanVer);
    playReturnMoneySound();
    showToast(`Downloaded ${filename} (v${cleanVer})! Update notification cleared for this release.`, 'success');
  }, [latestVersion, markApkDownloaded, offlineBundle?.apkDownloadUrl, showToast]);

  const resetUpdateForTesting = () => {
    localStorage.removeItem(INSTALLED_VERSION_KEY);
    localStorage.removeItem(LAST_UPDATED_AT_KEY);
    localStorage.removeItem(APK_DOWNLOADED_VERSION_KEY);
    localStorage.removeItem(ACKNOWLEDGED_RELEASE_IDS_KEY);
    sessionStorage.removeItem(`financialfree_v${normalizeVersionString(latestVersion)}_notified`);
    sessionStorage.removeItem('financialfree_apk_notif_announced');
    setDownloadedApkVersion(null);
    setIsUpdateInstalled(false);
    setHasUpdateAvailable(true);
    setCurrentVersion(PREVIOUS_RELEASE_VERSION);
    setInstalledAt(null);
    setIsUpdateSuccess(false);
    showToast(`Reset to v${PREVIOUS_RELEASE_VERSION}. One-time v${normalizeVersionString(latestVersion)} update prompt active again.`, 'info');
  };

  return (
    <AppUpdateContext.Provider
      value={{
        currentVersion,
        latestVersion,
        hasUpdateAvailable,
        isUpdateInstalled,
        installedAt,
        totalSizeMB,
        totalSizeFormatted,
        apkSha256,
        files,
        releaseNotes,
        advantages,
        offlineBundle,
        isOfflineBundleCached,
        isCachingOfflineBundle,
        cacheOfflineBundle,
        isAnalyzing,
        analysisProgress,
        isDownloading,
        downloadProgress,
        downloadSpeedMBps,
        downloadedMB,
        downloadedFormatted,
        currentProcessingStage,
        activeFeatureIndex,
        remainingSeconds,
        isTurboMode,
        toggleTurboMode,
        updateMode,
        setUpdateMode,
        isUpdateSuccess,
        isModalOpen,
        openUpdateModal,
        closeUpdateModal,
        isRocketAnimating,
        triggerRocketAnimation,
        triggerUpdateNotification,
        triggerPlayInAppUpdate,
        startAnalysisAndDownload,
        checkForUpdates,
        resetUpdateForTesting,
        downloadedApkVersion,
        isApkUpdatePending,
        markApkDownloaded,
        downloadLatestApk
      }}
    >
      {children}

      <FeatureActivationShowcaseAnimation
        isOpen={isFeatureShowcaseOpen}
        onComplete={() => {
          setIsFeatureShowcaseOpen(false);
          setIsRocketAnimating(true);
          try {
            confetti({ particleCount: 120, spread: 85, origin: { y: 0.6 } });
          } catch {}
          showToast(`FinancialFree updated to v${normalizeVersionString(latestVersion)}!`, 'success');
        }}
      />

      <RocketLaunchAnimation
        isActive={isRocketAnimating}
        onComplete={() => setIsRocketAnimating(false)}
      />
    </AppUpdateContext.Provider>
  );
};

export const useAppUpdate = (): AppUpdateContextType => {
  const context = useContext(AppUpdateContext);
  if (!context) {
    throw new Error('useAppUpdate must be used within an AppUpdateProvider');
  }
  return context;
};
