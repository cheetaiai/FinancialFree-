import React, { useState } from 'react';
import { motion } from 'motion/react';
import { Volume2, VolumeX, Coins, Bell, Play, Sparkles, CheckCircle2, Music } from 'lucide-react';
import { LiquidGlassCard } from '../ui/LiquidGlassCard';
import {
  soundEffects,
  SoundPackMode,
  playFaaahSound,
  playDuckToySound,
  playPaytmChime,
  playMixkitCoinChime,
  playNotificationSound,
  playNewPersonSound
} from '../../lib/soundEffects';
import { useToast } from '../../context/ToastContext';

export const AudioFxSettingsCard: React.FC = () => {
  const { showToast } = useToast();
  const [isEnabled, setIsEnabled] = useState<boolean>(() => soundEffects.isEnabled());
  const [volume, setVolume] = useState<number>(() => Math.round(soundEffects.getVolume() * 100));
  const [soundPack, setSoundPack] = useState<SoundPackMode>(() => soundEffects.getSoundPack());
  const [activePlaying, setActivePlaying] = useState<string | null>(null);

  const handleToggle = () => {
    const next = soundEffects.toggleSound();
    setIsEnabled(next);
    showToast(next ? 'Payment & notification audio enabled' : 'Payment & notification audio muted', 'info');
  };

  const handlePackChange = (pack: SoundPackMode) => {
    soundEffects.setSoundPack(pack);
    setSoundPack(pack);
    if (pack === 'custom-fx') {
      playDuckToySound();
      showToast('Active Sound Pack: Funny FX (Faaah on Taken Out + Duck Toy on Returned)', 'success');
    } else {
      playMixkitCoinChime();
      showToast('Active Sound Pack: Classic Paytm & Mixkit Coin Chimes', 'success');
    }
  };

  const handleVolumeChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const newVol = parseInt(e.target.value, 10);
    setVolume(newVol);
    soundEffects.setVolume(newVol / 100);
  };

  const handlePreview = (key: string, fn: () => void, durationMs = 1500) => {
    setActivePlaying(key);
    fn();
    setTimeout(() => setActivePlaying(null), durationMs);
  };

  return (
    <LiquidGlassCard
      variant="primary"
      glowColor="rgba(59, 130, 246, 0.2)"
      className="p-5 sm:p-6 space-y-5 border-blue-500/25 shadow-xl"
    >
      {/* Header */}
      <div className="flex items-center justify-between gap-3 border-b border-slate-200/50 dark:border-slate-800/80 pb-4">
        <div className="flex items-center gap-3">
          <div className="w-10 h-10 rounded-2xl bg-gradient-to-tr from-blue-600 via-indigo-600 to-teal-500 text-white flex items-center justify-center shadow-lg shadow-blue-500/25 shrink-0">
            {isEnabled ? <Volume2 size={20} className="animate-pulse" /> : <VolumeX size={20} />}
          </div>
          <div>
            <div className="flex items-center gap-2 flex-wrap">
              <h3 className="text-sm sm:text-base font-black text-slate-900 dark:text-white tracking-tight">
                Payment & Notification Audio Stage
              </h3>
              <span className="px-2 py-0.5 rounded-full text-[10px] font-black bg-emerald-500/15 text-emerald-700 dark:text-emerald-300 border border-emerald-500/30">
                Zero Tap Sound
              </span>
            </div>
            <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
              Silent UI touches — plays custom Faaah / Duck Toy or Paytm / Mixkit chimes strictly on money events & alerts
            </p>
          </div>
        </div>

        <button
          type="button"
          onClick={handleToggle}
          className={`relative inline-flex h-6 w-11 shrink-0 cursor-pointer rounded-full border-2 border-transparent transition-colors duration-200 ease-in-out focus:outline-hidden ${
            isEnabled ? 'bg-blue-600' : 'bg-slate-300 dark:bg-slate-700'
          }`}
          aria-label="Toggle payment and notification sound"
        >
          <span
            className={`pointer-events-none inline-block h-5 w-5 transform rounded-full bg-white shadow-md ring-0 transition duration-200 ease-in-out ${
              isEnabled ? 'translate-x-5' : 'translate-x-0'
            }`}
          />
        </button>
      </div>

      {/* Sound Pack Switcher */}
      <div className="p-3.5 rounded-2xl bg-slate-100/80 dark:bg-slate-900/50 border border-slate-200/70 dark:border-white/10 space-y-2.5">
        <div className="flex items-center justify-between text-xs font-bold text-slate-700 dark:text-slate-200">
          <span className="flex items-center gap-1.5">
            <Music size={14} className="text-indigo-500" />
            <span>Active Money Event Sound Pack</span>
          </span>
          <span className="text-[10px] font-mono px-2 py-0.5 rounded-full bg-indigo-500/15 text-indigo-700 dark:text-indigo-300">
            {soundPack === 'custom-fx' ? 'Funny FX Active' : 'Classic Active'}
          </span>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
          <button
            type="button"
            onClick={() => handlePackChange('custom-fx')}
            className={`p-3 rounded-xl border text-left transition-all cursor-pointer ${
              soundPack === 'custom-fx'
                ? 'bg-gradient-to-r from-indigo-600 to-blue-600 text-white border-transparent shadow-md'
                : 'bg-white dark:bg-slate-800/80 text-slate-800 dark:text-slate-200 border-slate-200 dark:border-white/10'
            }`}
          >
            <div className="text-xs font-black flex items-center justify-between">
              <span>Funny FX (Faaah & Duck Toy)</span>
              {soundPack === 'custom-fx' && <CheckCircle2 size={14} />}
            </div>
            <div className={`text-[10px] mt-0.5 ${soundPack === 'custom-fx' ? 'text-white/85' : 'text-slate-500 dark:text-slate-400'}`}>
              Given: Faaah • Taken Back: Duck Toy Squeak
            </div>
          </button>

          <button
            type="button"
            onClick={() => handlePackChange('classic')}
            className={`p-3 rounded-xl border text-left transition-all cursor-pointer ${
              soundPack === 'classic'
                ? 'bg-gradient-to-r from-emerald-600 to-teal-600 text-white border-transparent shadow-md'
                : 'bg-white dark:bg-slate-800/80 text-slate-800 dark:text-slate-200 border-slate-200 dark:border-white/10'
            }`}
          >
            <div className="text-xs font-black flex items-center justify-between">
              <span>Classic (Paytm & Mixkit Coin)</span>
              {soundPack === 'classic' && <CheckCircle2 size={14} />}
            </div>
            <div className={`text-[10px] mt-0.5 ${soundPack === 'classic' ? 'text-white/85' : 'text-slate-500 dark:text-slate-400'}`}>
              Given: Paytm Bell • Taken Back: Gold Coin
            </div>
          </button>
        </div>
      </div>

      {/* Volume Slider */}
      <div className="space-y-1.5 p-3 rounded-2xl bg-slate-50 dark:bg-slate-900/40 border border-slate-200/50 dark:border-slate-800/50">
        <div className="flex items-center justify-between text-xs font-bold text-slate-700 dark:text-slate-300">
          <span className="flex items-center gap-1.5">
            <Volume2 size={14} className="text-blue-500" />
            <span>Notification & Payment Volume</span>
          </span>
          <span className="font-mono text-blue-600 dark:text-blue-400">{volume}%</span>
        </div>
        <input
          type="range"
          min="0"
          max="100"
          value={volume}
          onChange={handleVolumeChange}
          disabled={!isEnabled}
          className="w-full accent-blue-600 cursor-pointer disabled:opacity-40"
        />
      </div>

      {/* Custom Uploaded Sound Previews (Faaah + Duck Toy) */}
      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
        <div className="p-3.5 rounded-2xl bg-rose-500/5 border border-rose-500/20 space-y-2 flex flex-col justify-between">
          <div>
            <div className="flex items-center justify-between gap-2">
              <span className="text-[10px] font-black uppercase tracking-wider text-rose-600 dark:text-rose-400 bg-rose-500/10 px-2 py-0.5 rounded-md border border-rose-500/20">
                Money Taken Out / Given
              </span>
              <span className="text-[10px] font-mono text-slate-400">MP3 FX</span>
            </div>
            <h4 className="text-xs font-black text-slate-900 dark:text-white mt-1.5">
              Faaah Sound Effect
            </h4>
            <p className="text-[11px] text-slate-500 dark:text-slate-400 mt-0.5 leading-relaxed">
              Plays whenever money is given out or deducted in Funny FX mode.
            </p>
          </div>

          <motion.button
            type="button"
            whileHover={{ scale: 1.02 }}
            whileTap={{ scale: 0.98 }}
            onClick={() => handlePreview('faaah', playFaaahSound, 1800)}
            className={`w-full py-2 px-3 rounded-xl text-xs font-bold flex items-center justify-center gap-1.5 cursor-pointer transition-all shadow-sm ${
              activePlaying === 'faaah'
                ? 'bg-rose-600 text-white ring-2 ring-rose-400'
                : 'bg-rose-500/15 text-rose-700 dark:text-rose-300 hover:bg-rose-500/25 border border-rose-500/30'
            }`}
          >
            <Play size={13} className={activePlaying === 'faaah' ? 'animate-spin' : ''} />
            <span>{activePlaying === 'faaah' ? 'Playing Faaah...' : 'Preview Faaah Sound'}</span>
          </motion.button>
        </div>

        <div className="p-3.5 rounded-2xl bg-amber-500/5 border border-amber-500/20 space-y-2 flex flex-col justify-between">
          <div>
            <div className="flex items-center justify-between gap-2">
              <span className="text-[10px] font-black uppercase tracking-wider text-amber-600 dark:text-amber-400 bg-amber-500/10 px-2 py-0.5 rounded-md border border-amber-500/20">
                Money Taken Back / Returned
              </span>
              <span className="text-[10px] font-mono text-slate-400">MP3 FX</span>
            </div>
            <h4 className="text-xs font-black text-slate-900 dark:text-white mt-1.5">
              Duck Toy Squeak Sound
            </h4>
            <p className="text-[11px] text-slate-500 dark:text-slate-400 mt-0.5 leading-relaxed">
              Plays whenever borrowed money is taken back or recovered.
            </p>
          </div>

          <motion.button
            type="button"
            whileHover={{ scale: 1.02 }}
            whileTap={{ scale: 0.98 }}
            onClick={() => handlePreview('duck', playDuckToySound, 1500)}
            className={`w-full py-2 px-3 rounded-xl text-xs font-bold flex items-center justify-center gap-1.5 cursor-pointer transition-all shadow-sm ${
              activePlaying === 'duck'
                ? 'bg-amber-500 text-white ring-2 ring-amber-300'
                : 'bg-amber-500/15 text-amber-700 dark:text-amber-300 hover:bg-amber-500/25 border border-amber-500/30'
            }`}
          >
            <Coins size={13} className={activePlaying === 'duck' ? 'animate-bounce' : ''} />
            <span>{activePlaying === 'duck' ? 'Playing Duck Toy...' : 'Preview Duck Toy Sound'}</span>
          </motion.button>
        </div>
      </div>

      {/* Classic & System Notification Previews */}
      <div className="pt-2 border-t border-slate-200/50 dark:border-slate-800/80 flex items-center justify-between gap-2 flex-wrap">
        <div className="flex items-center gap-2 flex-wrap">
          <button
            type="button"
            onClick={() => handlePreview('paytm', playPaytmChime, 2200)}
            className={`px-2.5 py-1.5 rounded-lg text-[11px] font-semibold border transition-colors cursor-pointer flex items-center gap-1.5 ${
              activePlaying === 'paytm'
                ? 'bg-blue-600 text-white border-blue-500'
                : 'bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 text-slate-700 dark:text-slate-300 border-slate-200/60 dark:border-slate-700/60'
            }`}
          >
            <Play size={11} />
            <span>Paytm Chime</span>
          </button>
          <button
            type="button"
            onClick={() => handlePreview('mixkit', playMixkitCoinChime, 1600)}
            className={`px-2.5 py-1.5 rounded-lg text-[11px] font-semibold border transition-colors cursor-pointer flex items-center gap-1.5 ${
              activePlaying === 'mixkit'
                ? 'bg-amber-600 text-white border-amber-500'
                : 'bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 text-slate-700 dark:text-slate-300 border-slate-200/60 dark:border-slate-700/60'
            }`}
          >
            <Coins size={11} />
            <span>Mixkit Coin</span>
          </button>
          <button
            type="button"
            onClick={() => handlePreview('notification', playNotificationSound, 700)}
            className={`px-2.5 py-1.5 rounded-lg text-[11px] font-semibold border transition-colors cursor-pointer flex items-center gap-1.5 ${
              activePlaying === 'notification'
                ? 'bg-emerald-600 text-white border-emerald-500'
                : 'bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 text-slate-700 dark:text-slate-300 border-slate-200/60 dark:border-slate-700/60'
            }`}
          >
            <Bell size={11} className={activePlaying === 'notification' ? 'text-white' : 'text-emerald-500'} />
            <span>Alert Chime</span>
          </button>
          <button
            type="button"
            onClick={() => handlePreview('person', playNewPersonSound, 1100)}
            className="px-2.5 py-1.5 rounded-lg bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 text-[11px] font-semibold text-slate-700 dark:text-slate-300 border border-slate-200/60 dark:border-slate-700/60 transition-colors cursor-pointer flex items-center gap-1"
          >
            <Sparkles size={11} className="text-purple-500" />
            <span>Contact Chime</span>
          </button>
        </div>

        <div className="text-[11px] text-slate-500 dark:text-slate-400 flex items-center gap-1">
          <CheckCircle2 size={12} className="text-emerald-500" />
          <span>Touch Sounds Off</span>
        </div>
      </div>
    </LiquidGlassCard>
  );
};
