import React from 'react';
import {
  ArrowUpCircle,
  Download,
  CheckCircle2,
  RefreshCw,
  Sparkles,
  ShieldCheck,
  WifiOff,
  Lock
} from 'lucide-react';
import { useAppUpdate } from '../../context/AppUpdateContext';
import { LiquidGlassCard } from '../ui/LiquidGlassCard';
import { LiquidButton } from '../ui/LiquidButton';
import { UpdateBundleSkeleton } from '../ui/LiquidSkeleton';

export const AppUpdateSettingsCard: React.FC = () => {
  const {
    currentVersion,
    latestVersion,
    hasUpdateAvailable,
    isUpdateInstalled,
    totalSizeFormatted,
    offlineBundle,
    isOfflineBundleCached,
    openUpdateModal,
    checkForUpdates,
    triggerPlayInAppUpdate,
    resetUpdateForTesting,
    isDownloading,
    isAnalyzing
  } = useAppUpdate();

  return (
    <LiquidGlassCard variant="primary" glowColor="rgba(59, 130, 246, 0.15)" className="space-y-4">
      <div className="flex items-center justify-between flex-wrap gap-3">
        <div className="flex items-center gap-3">
          <div className="w-10 h-10 rounded-2xl bg-gradient-to-tr from-blue-600 to-teal-500 p-0.5 shadow-md flex items-center justify-center shrink-0">
            <ArrowUpCircle className="text-white w-5 h-5" />
          </div>
          <div>
            <div className="flex items-center gap-2 flex-wrap">
              <h3 className="text-base font-bold text-slate-900 dark:text-white">
                Software Updates & Version
              </h3>
              {isUpdateInstalled || !hasUpdateAvailable ? (
                <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-bold bg-emerald-500/10 text-emerald-600 dark:text-emerald-400 border border-emerald-500/20">
                  <CheckCircle2 size={11} />
                  <span>Up to Date ({latestVersion})</span>
                </span>
              ) : (
                <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-bold bg-blue-500/10 text-blue-600 dark:text-blue-400 border border-blue-500/20 animate-pulse">
                  <Sparkles size={11} />
                  <span>Offline Update Ready ({latestVersion})</span>
                </span>
              )}
            </div>
            <p className="text-xs text-slate-500 dark:text-slate-400">
              Offline-ready OTA update bundle, skeleton stream verification, and Android APK distribution.
            </p>
          </div>
        </div>

        <div className="flex items-center gap-2 flex-wrap">
          {hasUpdateAvailable && !isUpdateInstalled ? (
            <LiquidButton
              variant="primary"
              size="sm"
              onClick={openUpdateModal}
              icon={<Download size={14} />}
              className="font-bold shadow-md shadow-blue-500/20"
            >
              Update to {latestVersion} ({totalSizeFormatted})
            </LiquidButton>
          ) : (
            <LiquidButton
              variant="secondary"
              size="sm"
              onClick={() => {
                const invoked = triggerPlayInAppUpdate();
                if (!invoked) void checkForUpdates();
              }}
              icon={<RefreshCw size={13} />}
            >
              Play Update Check
            </LiquidButton>
          )}
        </div>
      </div>

      {/* Live Skeleton Loader when Analyzing or Downloading Update */}
      {(isAnalyzing || isDownloading) && <UpdateBundleSkeleton />}

      {/* Version Status Box */}
      <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5 p-3 rounded-2xl bg-slate-50 dark:bg-slate-900/40 border border-slate-200/50 dark:border-slate-800/50">
        <div>
          <div className="text-[10px] font-bold uppercase tracking-wider text-slate-400">Installed Version</div>
          <div className="text-xs font-bold font-mono text-slate-800 dark:text-slate-200 mt-0.5">
            {isUpdateInstalled ? latestVersion : currentVersion}
          </div>
        </div>

        <div>
          <div className="text-[10px] font-bold uppercase tracking-wider text-slate-400">Latest Release</div>
          <div className="text-xs font-bold font-mono text-blue-600 dark:text-blue-400 mt-0.5">
            {latestVersion}
          </div>
        </div>

        <div>
          <div className="text-[10px] font-bold uppercase tracking-wider text-slate-400">Offline Bundle</div>
          <div className="text-xs font-bold text-slate-800 dark:text-slate-200 mt-0.5 flex items-center gap-1">
            {isOfflineBundleCached ? (
              <>
                <WifiOff size={11} className="text-emerald-500" />
                <span>Cached Ready</span>
              </>
            ) : (
              <span>{totalSizeFormatted}</span>
            )}
          </div>
        </div>

        <div>
          <div className="text-[10px] font-bold uppercase tracking-wider text-slate-400">Status</div>
          <div className={`text-xs font-bold mt-0.5 flex items-center gap-1 ${
            isUpdateInstalled || !hasUpdateAvailable
              ? 'text-emerald-600 dark:text-emerald-400'
              : 'text-blue-600 dark:text-blue-400'
          }`}>
            {isUpdateInstalled || !hasUpdateAvailable ? (
              <>
                <CheckCircle2 size={12} />
                <span>Features Unlocked</span>
              </>
            ) : (
              <>
                <Lock size={12} />
                <span>Pending Update</span>
              </>
            )}
          </div>
        </div>
      </div>

      {/* Pre-Update Locked vs Post-Update Unlocked Feature Preview */}
      <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
        {(offlineBundle?.unlockedFeatures || []).map(feat => (
          <div
            key={feat.id}
            className={`p-2.5 rounded-xl border text-xs flex items-center justify-between gap-2 ${
              isUpdateInstalled
                ? 'bg-emerald-500/10 border-emerald-500/25 text-slate-900 dark:text-white'
                : 'bg-slate-100/70 dark:bg-slate-950/40 border-slate-200/70 dark:border-white/10 text-slate-600 dark:text-slate-300'
            }`}
          >
            <div className="min-w-0">
              <div className="font-bold truncate">{feat.title}</div>
              <div className="text-[10px] text-slate-500 dark:text-slate-400 truncate">{feat.description}</div>
            </div>
            <span
              className={`px-2 py-0.5 rounded-full text-[9px] font-black shrink-0 ${
                isUpdateInstalled
                  ? 'bg-emerald-500/20 text-emerald-700 dark:text-emerald-300'
                  : 'bg-amber-500/15 text-amber-700 dark:text-amber-300'
              }`}
            >
              {isUpdateInstalled ? 'Active' : 'Locked'}
            </span>
          </div>
        ))}
      </div>

      <div className="flex items-center justify-between flex-wrap gap-2 text-xs">
        <div className="text-slate-500 dark:text-slate-400 flex items-center gap-1.5">
          <ShieldCheck size={14} className="text-emerald-500 shrink-0" />
          <span>
            {isUpdateInstalled || !hasUpdateAvailable
              ? `Running ${latestVersion}. New features active & offline update complete.`
              : `Tap Update to install offline bundle & unlock ${latestVersion} features.`}
          </span>
        </div>

        <div className="flex items-center gap-2">
          <button
            onClick={openUpdateModal}
            className="text-xs font-bold text-blue-600 dark:text-blue-400 hover:underline cursor-pointer flex items-center gap-1"
          >
            <Sparkles size={13} className="text-amber-500" />
            <span>View Update Details</span>
          </button>

          <button
            onClick={resetUpdateForTesting}
            className="text-[11px] text-slate-400 hover:text-slate-600 dark:hover:text-slate-300 transition-colors cursor-pointer"
            title="Reset update state to test pre-update vs post-update feature reveal"
          >
            (Reset to test)
          </button>
        </div>
      </div>
    </LiquidGlassCard>
  );
};

