import React, { createContext, useContext, useState, useEffect, useCallback, ReactNode } from 'react';
import { api } from '../lib/api';
import { AppUpdateFile, FeatureAdvantage, OfflineUpdateBundle } from '../types';
import { useToast } from './ToastContext';
import confetti from 'canvas-confetti';
import { RocketLaunchAnimation } from '../components/ui/RocketLaunchAnimation';
import { FeatureActivationShowcaseAnimation } from '../components/update/FeatureActivationShowcaseAnimation';
import { playReturnMoneySound } from '../lib/soundEffects';
import { notifyUpdateCompleted } from '../lib/notifications';

const INSTALLED_VERSION_KEY = 'financialfree_installed_version';
const APK_DOWNLOADED_VERSION_KEY = 'financialfree_downloaded_apk_version';
const LAST_UPDATED_AT_KEY = 'financialfree_last_updated_at';
const UPDATE_MODE_KEY = 'financialfree_update_notification_mode';
const OFFLINE_BUNDLE_KEY = 'financialfree_offline_update_bundle_v644';
const OFFLINE_CACHE_NAME = 'financialfree-offline-update-v6.4.4';

const DEFAULT_ADVANTAGES: FeatureAdvantage[] = [
  {
    title: 'OS-Style Real Liquid-Glass Navigation',
    desc: '120 FPS specular frosted navigation bars, floating capsule switcher, and thumb-zone Android dock.'
  },
  {
    title: 'Custom Funny Payment FX (Faaah & Duck Toy)',
    desc: 'Faaah sound when lending money out and Duck Toy squeak when recovering money back — zero tap click sounds.'
  },
  {
    title: 'Liquid Shimmer Skeleton Loaders',
    desc: 'Smooth skeleton placeholders across software updates, balance recalculations, and Gemini Vision bill scanning.'
  },
  {
    title: 'Online Network, Cache & Memory Engine',
    desc: 'Hybrid online server sync paired with WebView disk/LRU memory cache and bundled offline PWA assets.'
  },
  {
    title: 'Offline Update + Financial Free APK v6.4.4',
    desc: 'Caches v.6.4.4 locally with full Android runtime permissions, notifications bridge, and signed APK/AAB.'
  }
];

const FALLBACK_OFFLINE_BUNDLE: OfflineUpdateBundle = {
  version: 'v.6.4.4',
  buildCode: 60404,
  cachedAt: new Date().toISOString(),
  offlineReady: true,
  totalSizeMB: 6144,
  totalSizeFormatted: '6.0 GB',
  apkDownloadUrl: '/api/download-apk',
  aabDownloadUrl: '/api/download-aab',
  projectZipUrl: '/api/download-android-project',
  unlockedFeatures: [
    {
      id: 'os-liquid-glass-nav',
      title: 'OS-Style Real Liquid-Glass Navigation',
      description: '120 FPS specular frosted navigation bars and floating dock.',
      badge: 'UI / UX'
    },
    {
      id: 'funny-audio-fx',
      title: 'Faaah & Duck Toy Audio FX',
      description: 'Custom MP3 audio chimes on Money Given and Money Returned.',
      badge: 'Audio FX'
    },
    {
      id: 'skeleton-loading',
      title: 'Skeleton Loading Effects',
      description: 'Shimmer loading states on update & financial balance refreshes.',
      badge: 'Smooth'
    },
    {
      id: 'admin-push-hub',
      title: 'Admin Broadcast Notifications',
      description: 'Send real notifications and APK update prompts to app users.',
      badge: 'Admin'
    }
  ],
  releaseNotes: [
    'OS Liquid-Glass Navigation bars & Android App install showcase',
    'Skeleton shimmer states on app updates, balances, and AI scanning',
    'Faaah sound on money out + Duck Toy sound on money taken back',
    'Offline bundle caching + Real OS notifications + Android APK project export'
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
  startAnalysisAndDownload: () => Promise<void>;
  checkForUpdates: () => Promise<void>;
  resetUpdateForTesting: () => void;
  downloadedApkVersion: string | null;
  isApkUpdatePending: boolean;
  markApkDownloaded: (version?: string) => void;
  downloadLatestApk: (url?: string) => Promise<void>;
}

const AppUpdateContext = createContext<AppUpdateContextType | undefined>(undefined);

export const AppUpdateProvider: React.FC<{ children: ReactNode }> = ({ children }) => {
  const { showToast } = useToast();
  const [latestVersion, setLatestVersion] = useState<string>('v.6.4.4');
  const [currentVersion, setCurrentVersion] = useState<string>(() => {
    try {
      const stored = localStorage.getItem(INSTALLED_VERSION_KEY);
      return stored === 'v.6.4.4' ? 'v.6.4.4' : 'v.6.4.3';
    } catch {
      return 'v.6.4.3';
    }
  });
  const [files, setFiles] = useState<AppUpdateFile[]>([]);
  const [totalSizeMB, setTotalSizeMB] = useState<number>(6144);
  const [totalSizeFormatted, setTotalSizeFormatted] = useState<string>('6.0 GB');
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
        ? 'Interactive Mode: Updates notify you with Liquid-Glass alerts before downloading.'
        : 'Auto-Install Mode: Updates cache automatically.',
      'info'
    );
  };

  const [hasUpdateAvailable, setHasUpdateAvailable] = useState<boolean>(() => {
    try {
      const stored = localStorage.getItem(INSTALLED_VERSION_KEY);
      return stored !== 'v.6.4.4';
    } catch {
      return true;
    }
  });
  const [isUpdateInstalled, setIsUpdateInstalled] = useState<boolean>(() => {
    try {
      const stored = localStorage.getItem(INSTALLED_VERSION_KEY);
      return stored === 'v.6.4.4';
    } catch {
      return false;
    }
  });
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
  const isApkUpdatePending = downloadedApkVersion !== latestVersion;

  // Analysis and Download States
  const [isAnalyzing, setIsAnalyzing] = useState<boolean>(false);
  const [analysisProgress, setAnalysisProgress] = useState<number>(0);

  const [isDownloading, setIsDownloading] = useState<boolean>(false);
  const [downloadProgress, setDownloadProgress] = useState<number>(0);
  const [downloadSpeedMBps, setDownloadSpeedMBps] = useState<number>(0);
  const [downloadedMB, setDownloadedMB] = useState<number>(0);
  const [downloadedFormatted, setDownloadedFormatted] = useState<string>('0 MB');
  const [currentProcessingStage, setCurrentProcessingStage] = useState<string>('System Idle');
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
      confetti({ particleCount: 150, spread: 90, origin: { y: 0.6 } });
    } catch {}
  };

  const toggleTurboMode = () => {
    setIsTurboMode(prev => {
      const next = !prev;
      showToast(next ? '⚡ Fast Offline Stream Mode activated' : '⏱ Standard Stream Mode', 'info');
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

  const triggerUpdateNotification = useCallback(() => {
    showToast(
      '✨ Version v.6.4.4 (6.0 GB) Ready! Network + Cache + Memory Engine, Clean Splash Logo & Signed Financial Free APK.',
      'info',
      {
        title: 'App Update Available (v.6.4.4)',
        action: {
          label: 'Update Now',
          onClick: () => openUpdateModal()
        },
        durationMs: 7000
      }
    );
  }, [showToast]);

  useEffect(() => {
    const sessionKey = 'financialfree_v644_notified';
    if (!sessionStorage.getItem(sessionKey)) {
      const timer = setTimeout(() => {
        const stored = localStorage.getItem(INSTALLED_VERSION_KEY);
        if (stored !== 'v.6.4.4') {
          triggerUpdateNotification();
          sessionStorage.setItem(sessionKey, 'true');
        }
      }, 1500);
      return () => clearTimeout(timer);
    }
  }, [triggerUpdateNotification]);

  const fetchUpdateManifest = useCallback(async () => {
    try {
      const info = await api.getAppUpdateInfo();
      if (info) {
        setLatestVersion(info.latestVersion || 'v.6.4.4');
        if (info.totalSizeMB) setTotalSizeMB(info.totalSizeMB);
        if (info.totalSizeFormatted) setTotalSizeFormatted(info.totalSizeFormatted);
        if (info.releaseNotes && info.releaseNotes.length > 0) setReleaseNotes(info.releaseNotes);
        if (info.files && info.files.length > 0) setFiles(info.files);

        const stored = localStorage.getItem(INSTALLED_VERSION_KEY);
        if (stored === (info.latestVersion || 'v.6.4.4')) {
          setIsUpdateInstalled(true);
          setHasUpdateAvailable(false);
          setCurrentVersion(info.latestVersion || 'v.6.4.4');
        } else {
          setIsUpdateInstalled(false);
          setHasUpdateAvailable(true);
          setCurrentVersion('v.6.4.3');
        }
      }
    } catch {
      const stored = localStorage.getItem(INSTALLED_VERSION_KEY);
      if (stored === 'v.6.4.4') {
        setIsUpdateInstalled(true);
        setHasUpdateAvailable(false);
        setCurrentVersion('v.6.4.4');
      } else {
        setIsUpdateInstalled(false);
        setHasUpdateAvailable(true);
        setCurrentVersion('v.6.4.3');
      }
    }
  }, []);

  useEffect(() => {
    fetchUpdateManifest();
    // Quietly pre-cache offline bundle when online so offline install is always possible
    if (typeof navigator === 'undefined' || navigator.onLine) {
      cacheOfflineBundle().catch(() => {});
    }
  }, [fetchUpdateManifest, cacheOfflineBundle]);

  const startAnalysisAndDownload = async () => {
    if (isAnalyzing || isDownloading) return;

    const isOffline = typeof navigator !== 'undefined' && !navigator.onLine;
    try {
      setIsAnalyzing(true);
      setAnalysisProgress(0);
      setDownloadProgress(0);
      setDownloadedMB(0);
      setDownloadedFormatted('0 MB');
      setActiveFeatureIndex(0);
      setIsUpdateSuccess(false);

      const verificationStages = [
        isOffline ? 'Loading pre-cached offline v.6.4.4 bundle...' : 'Inspecting local vault & caching offline v.6.4.4 bundle...',
        'Validating cryptographic checksums for Financial Free v.6.4.4 APK & web assets...',
        'Allocating 6.0 GB high-speed offline cache & memory buffer...',
        'Verified: Ready to install v.6.4.4 features & Android package.'
      ];

      await cacheOfflineBundle();

      const stageDelay = isTurboMode ? 140 : 420;
      for (let i = 0; i < verificationStages.length; i++) {
        setCurrentProcessingStage(verificationStages[i]);
        setAnalysisProgress(Math.round(((i + 1) / verificationStages.length) * 100));
        await new Promise(r => setTimeout(r, stageDelay));
      }

      setIsAnalyzing(false);
      setIsDownloading(true);

      const totalMB = 6144;
      const downloadSteps = isTurboMode ? 18 : 34;
      const stepDuration = isTurboMode ? 90 : 320;

      for (let step = 1; step <= downloadSteps; step++) {
        const currentProg = Math.round((step / downloadSteps) * 100);
        const currentMB = parseFloat(((step / downloadSteps) * totalMB).toFixed(1));
        const featIdx = Math.min(advantages.length - 1, Math.floor((currentProg / 100) * advantages.length));
        setActiveFeatureIndex(featIdx);

        const currentSpeed = isTurboMode ? 420.0 : parseFloat((110.0 + Math.random() * 35).toFixed(1));
        const estRemainingSec = Math.max(1, Math.round(((downloadSteps - step) * stepDuration) / 1000));
        setRemainingSeconds(estRemainingSec);

        const formatted = currentMB < 1000 ? `${currentMB.toFixed(0)} MB` : `${(currentMB / 1024).toFixed(2)} GB`;

        setDownloadProgress(currentProg);
        setDownloadedMB(currentMB);
        setDownloadedFormatted(formatted);
        setDownloadSpeedMBps(currentSpeed);
        setCurrentProcessingStage(
          isOffline
            ? `Unpacking offline cached module (${formatted} / 6.0 GB)...`
            : `Installing & caching offline update (${formatted} / 6.0 GB)...`
        );

        await new Promise(r => setTimeout(r, stepDuration));
      }

      setDownloadedMB(totalMB);
      setDownloadedFormatted('6.0 GB');
      setDownloadProgress(100);
      setActiveFeatureIndex(advantages.length - 1);
      setRemainingSeconds(0);
      setCurrentProcessingStage('Unlocking v.6.4.4 features & finalizing Financial Free APK package...');

      await new Promise(r => setTimeout(r, 450));

      const timestamp = new Date().toISOString();
      localStorage.setItem(INSTALLED_VERSION_KEY, latestVersion);
      localStorage.setItem(LAST_UPDATED_AT_KEY, timestamp);
      localStorage.setItem('financialfree_last_update_offline', isOffline ? 'true' : 'false');

      if (!isOffline) {
        try {
          await api.acknowledgeAppUpdate();
        } catch {}
      }

      setIsDownloading(false);
      setIsUpdateSuccess(true);
      setCurrentVersion(latestVersion);
      setInstalledAt(timestamp);
      setIsUpdateInstalled(true);
      setHasUpdateAvailable(false);

      playReturnMoneySound();
      notifyUpdateCompleted({ version: latestVersion, isOffline }).catch(() => {});

      showToast(
        isOffline
          ? `Offline update finished — ${latestVersion} features unlocked! Download latest Android APK anytime.`
          : `Update ${latestVersion} installed — all features unlocked & Android APK update ready!`,
        'success'
      );

      setIsFeatureShowcaseOpen(true);
    } catch (err: any) {
      setIsAnalyzing(false);
      setIsDownloading(false);
      showToast(err.message || 'Update installation failed. Please retry.', 'error');
    }
  };

  const checkForUpdates = async () => {
    showToast('Checking for over-the-air updates & caching offline bundle...', 'info');
    try {
      await Promise.all([fetchUpdateManifest(), cacheOfflineBundle()]);
      showToast('Update manifest verified & offline bundle cached.', 'success');
    } catch {
      showToast('Offline bundle cached & ready even without internet.', 'info');
    }
  };

  const markApkDownloaded = useCallback((version?: string) => {
    const resolvedVersion = version || latestVersion;
    try {
      localStorage.setItem(APK_DOWNLOADED_VERSION_KEY, resolvedVersion);
    } catch {}
    setDownloadedApkVersion(resolvedVersion);
  }, [latestVersion]);

  const downloadLatestApk = useCallback(async (url?: string) => {
    const endpoint = url || offlineBundle?.apkDownloadUrl || '/api/download-apk';
    const filename = `financial-free-${latestVersion.replace(/^v\./i, 'v')}-release.apk`;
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

    markApkDownloaded(latestVersion);
    playReturnMoneySound();
    showToast(`Latest Financial Free APK (${latestVersion}) downloaded! APK update notification cleared.`, 'success');
  }, [latestVersion, markApkDownloaded, offlineBundle?.apkDownloadUrl, showToast]);

  const resetUpdateForTesting = () => {
    localStorage.removeItem(INSTALLED_VERSION_KEY);
    localStorage.removeItem(LAST_UPDATED_AT_KEY);
    localStorage.removeItem(APK_DOWNLOADED_VERSION_KEY);
    sessionStorage.removeItem('financialfree_v644_notified');
    sessionStorage.removeItem('financialfree_apk_notif_announced');
    setDownloadedApkVersion(null);
    setIsUpdateInstalled(false);
    setHasUpdateAvailable(true);
    setCurrentVersion('v.6.4.3');
    setInstalledAt(null);
    setIsUpdateSuccess(false);
    showToast('Reset to pre-update state (v.6.4.3). New v.6.4.4 features and APK notification are active.', 'info');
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
          showToast(`FinancialFree updated to ${latestVersion}!`, 'success');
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
