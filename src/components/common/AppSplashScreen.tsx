import React, { useEffect, useState } from 'react';
import { motion, AnimatePresence } from 'motion/react';
import { AppLogo } from './AppLogo';
import { Sparkles } from 'lucide-react';

interface AppSplashScreenProps {
  onComplete: () => void;
}

const BRAND_WORDS = ['Financial', ' ', 'Free'];
const BRAND_LETTERS = 'Financial Free'.split('');

export const AppSplashScreen: React.FC<AppSplashScreenProps> = ({ onComplete }) => {
  // Stage 1: AppLogo Emblem Pop-in -> Stage 2: Smooth Shift + Animated "Financial Free" Name Reveal
  const [stage, setStage] = useState<1 | 2>(1);

  useEffect(() => {
    const hasNativeAndroid = typeof window !== 'undefined' && Boolean((window as any).FinancialFreeAndroid);
    const prefersReducedMotion =
      typeof window !== 'undefined' &&
      typeof window.matchMedia === 'function' &&
      window.matchMedia('(prefers-reduced-motion: reduce)').matches;

    const stageDelay = prefersReducedMotion ? 50 : hasNativeAndroid ? 120 : 200;
    const finishDelay = prefersReducedMotion ? 120 : hasNativeAndroid ? 260 : 550;

    const t1 = setTimeout(() => setStage(2), stageDelay);
    const t2 = setTimeout(() => onComplete(), finishDelay);

    return () => {
      clearTimeout(t1);
      clearTimeout(t2);
    };
  }, [onComplete]);

  return (
    <motion.div
      initial={{ opacity: 1 }}
      exit={{ opacity: 0, scale: 1.03 }}
      transition={{ duration: 0.42, ease: [0.16, 1, 0.3, 1] }}
      className="fixed inset-0 z-[9999] flex flex-col items-center justify-center bg-[#060a14] text-white overflow-hidden select-none px-6"
    >
      {/* Animated Radial Backdrop Orbs & Orbital Ring */}
      <div className="absolute inset-0 pointer-events-none overflow-hidden">
        <motion.div
          animate={{
            scale: stage === 1 ? [0.8, 1.15, 1] : [1, 1.25, 1.1],
            opacity: stage === 1 ? [0.25, 0.55, 0.45] : [0.45, 0.6, 0.4],
            rotate: stage === 1 ? 0 : 60
          }}
          transition={{ duration: 1.1, ease: 'easeOut' }}
          className="absolute top-1/2 left-1/2 -translate-x-1/2 -translate-y-1/2 w-[360px] h-[360px] rounded-full bg-gradient-to-tr from-emerald-500/35 via-teal-400/25 to-blue-600/35 blur-3xl"
        />
        <motion.div
          animate={{ rotate: 360 }}
          transition={{ duration: 18, repeat: Infinity, ease: 'linear' }}
          className="absolute top-1/2 left-1/2 -translate-x-1/2 -translate-y-1/2 w-[260px] h-[260px] rounded-full border border-dashed border-emerald-400/20"
        />
      </div>

      {/* Central Logo + Name Entrance (Clean AppLogo only — no "F" shield) */}
      <div className="relative z-10 flex flex-col items-center justify-center text-center min-h-[240px]">
        <div className="relative flex items-center justify-center">
          {/* Concentric Expanding Sonar Ring */}
          <motion.span
            key={`pulse-${stage}`}
            initial={{ scale: 0.72, opacity: 0.75 }}
            animate={{ scale: 2.1, opacity: 0 }}
            transition={{ duration: 1.15, ease: 'easeOut' }}
            className="absolute w-24 h-24 rounded-full border-2 border-emerald-400/50 pointer-events-none"
          />

          <motion.div
            initial={{ scale: 0.35, opacity: 0, rotate: -14 }}
            animate={{
              scale: stage === 1 ? 1.22 : 1.04,
              opacity: 1,
              rotate: 0,
              y: stage === 2 ? -6 : 0
            }}
            transition={{ type: 'spring', stiffness: 320, damping: 22 }}
            className="relative"
          >
            <div className="relative rounded-full p-1 bg-gradient-to-tr from-emerald-400/30 via-teal-300/15 to-blue-500/30 shadow-2xl shadow-emerald-500/30">
              <AppLogo size="xl" animate={false} />
            </div>
          </motion.div>
        </div>

        {/* Stage 2: Letter-by-Letter Animated "Financial Free" Name & Online/Cache Badge */}
        <AnimatePresence>
          {stage === 2 && (
            <motion.div
              key="stage2-brand"
              initial={{ opacity: 0, y: 16 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0 }}
              transition={{ duration: 0.35, ease: [0.16, 1, 0.3, 1] }}
              className="mt-5 flex flex-col items-center"
            >
              <h1 className="text-3xl sm:text-4xl font-black tracking-tight flex items-center justify-center">
                {BRAND_LETTERS.map((char, idx) => (
                  <motion.span
                    key={`${char}-${idx}`}
                    initial={{ opacity: 0, y: 14, filter: 'blur(6px)' }}
                    animate={{ opacity: 1, y: 0, filter: 'blur(0px)' }}
                    transition={{
                      delay: idx * 0.03,
                      duration: 0.32,
                      ease: [0.16, 1, 0.3, 1]
                    }}
                    className={
                      char === ' '
                        ? 'w-2.5 inline-block'
                        : idx >= BRAND_WORDS[0].length + 1
                        ? 'bg-gradient-to-r from-emerald-300 via-teal-200 to-cyan-300 bg-clip-text text-transparent'
                        : 'text-white'
                    }
                  >
                    {char === ' ' ? '\u00A0' : char}
                  </motion.span>
                ))}
              </h1>

              <motion.div
                initial={{ opacity: 0, scale: 0.92 }}
                animate={{ opacity: 1, scale: 1 }}
                transition={{ delay: 0.32, duration: 0.3 }}
                className="mt-2.5 flex items-center gap-1.5 text-emerald-300 text-xs font-semibold"
              >
                <Sparkles size={14} className="text-emerald-400" />
                <span>Personal Lending · Online Sync &amp; Cached Vault</span>
              </motion.div>

              <div className="mt-5 w-52 h-1.5 rounded-full bg-white/10 overflow-hidden">
                <motion.div
                  initial={{ x: '-100%' }}
                  animate={{ x: '100%' }}
                  transition={{ duration: 0.9, ease: 'easeInOut', repeat: Infinity }}
                  className="w-1/2 h-full rounded-full bg-gradient-to-r from-blue-500 via-emerald-400 to-teal-300"
                />
              </div>
            </motion.div>
          )}
        </AnimatePresence>
      </div>

      {/* Bottom Version & Skip */}
      <div className="absolute bottom-8 inset-x-0 flex items-center justify-center gap-4 px-6">
        <span className="text-[11px] font-semibold tracking-wider uppercase text-slate-400 font-mono">
          v6.5.0 · Local-First Vault
        </span>
        <button
          type="button"
          onClick={onComplete}
          className="text-[11px] font-bold text-blue-300 hover:text-white px-3.5 py-1.5 rounded-xl bg-white/5 border border-white/15 cursor-pointer transition-colors min-h-[36px]"
        >
          Skip
        </button>
      </div>
    </motion.div>
  );
};
