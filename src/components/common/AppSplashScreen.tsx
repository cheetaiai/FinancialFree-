import React, { useEffect, useRef, useState } from 'react';
import { motion, AnimatePresence } from 'motion/react';
import { AppLogo } from './AppLogo';

interface AppSplashScreenProps {
  onComplete: () => void;
}

export const AppSplashScreen: React.FC<AppSplashScreenProps> = ({ onComplete }) => {
  // Stage 1: Centered Logo #1 entrance
  // Stage 2: Centered Logo #2 pulse highlight
  // Stage 3: Logo moves left & "FinancialFree" app name reveals smoothly on the right
  const [stage, setStage] = useState<1 | 2 | 3>(1);
  const [isExiting, setIsExiting] = useState(false);

  const onCompleteRef = useRef(onComplete);
  onCompleteRef.current = onComplete;
  const completedRef = useRef(false);

  const finishSplash = () => {
    if (completedRef.current) return;
    completedRef.current = true;
    setIsExiting(true);
    onCompleteRef.current();
  };

  useEffect(() => {
    const hasNativeAndroid = typeof window !== 'undefined' && Boolean((window as any).FinancialFreeAndroid);
    const prefersReducedMotion =
      typeof window !== 'undefined' &&
      typeof window.matchMedia === 'function' &&
      window.matchMedia('(prefers-reduced-motion: reduce)').matches;

    if (prefersReducedMotion) {
      setStage(3);
      const tReduced = setTimeout(finishSplash, 160);
      return () => clearTimeout(tReduced);
    }

    const stage2Delay = hasNativeAndroid ? 160 : 220;
    const stage3Delay = hasNativeAndroid ? 360 : 480;
    const finishDelay = hasNativeAndroid ? 1020 : 1320;

    const t1 = setTimeout(() => setStage(2), stage2Delay);
    const t2 = setTimeout(() => setStage(3), stage3Delay);
    const t3 = setTimeout(finishSplash, finishDelay);

    return () => {
      clearTimeout(t1);
      clearTimeout(t2);
      clearTimeout(t3);
    };
  }, []);

  return (
    <motion.div
      initial={{ opacity: 1 }}
      exit={{ opacity: 0, scale: 1.015 }}
      transition={{ duration: 0.34, ease: [0.16, 1, 0.3, 1] }}
      className={`fixed inset-0 z-[9999] flex flex-col items-center justify-center bg-[#070b14] text-white overflow-hidden select-none px-6 ${
        isExiting ? 'pointer-events-none' : ''
      }`}
      aria-label="Opening FinancialFree"
    >
      {/* Subtle Ambient Radial Glow */}
      <div className="absolute inset-0 pointer-events-none overflow-hidden">
        <motion.div
          animate={{
            scale: stage === 1 ? 0.9 : stage === 2 ? 1.08 : 1.02,
            opacity: stage === 1 ? 0.28 : stage === 2 ? 0.45 : 0.35
          }}
          transition={{ duration: 0.45, ease: 'easeOut' }}
          className="absolute top-1/2 left-1/2 -translate-x-1/2 -translate-y-1/2 w-[320px] h-[320px] rounded-full bg-gradient-to-tr from-emerald-500/30 via-teal-400/20 to-blue-600/30 blur-3xl"
        />
      </div>

      {/* Opening Choreography: 1 Logo -> 2 Logo Pulse -> Slide Logo Left & Reveal App Name on Right */}
      <div className="relative z-10 flex items-center justify-center min-h-[120px] w-full max-w-md">
        <motion.div
          layout
          transition={{ type: 'spring', stiffness: 280, damping: 26 }}
          className="flex items-center justify-center gap-3.5 sm:gap-4"
        >
          {/* Logo Mark */}
          <motion.div
            layout
            initial={{ scale: 0.6, opacity: 0 }}
            animate={{
              scale: stage === 1 ? 1.0 : stage === 2 ? 1.14 : 0.96,
              opacity: 1
            }}
            transition={{ type: 'spring', stiffness: 360, damping: 24 }}
            className="relative shrink-0"
          >
            {stage === 2 && (
              <motion.span
                initial={{ scale: 0.85, opacity: 0.7 }}
                animate={{ scale: 1.75, opacity: 0 }}
                transition={{ duration: 0.45, ease: 'easeOut' }}
                className="absolute inset-0 rounded-full border-2 border-emerald-400/60 pointer-events-none"
              />
            )}
            <div className="relative rounded-full p-1 bg-gradient-to-tr from-emerald-400/30 via-teal-300/15 to-blue-500/30 shadow-2xl shadow-emerald-500/25">
              <AppLogo size="xl" animate={false} />
            </div>
          </motion.div>

          {/* App Name Sliding Out to the Right of the Logo */}
          <AnimatePresence>
            {stage === 3 && (
              <motion.div
                key="splash-brand-right"
                layout
                initial={{ opacity: 0, x: 24, width: 0 }}
                animate={{ opacity: 1, x: 0, width: 'auto' }}
                exit={{ opacity: 0 }}
                transition={{ duration: 0.38, ease: [0.16, 1, 0.3, 1] }}
                className="overflow-hidden whitespace-nowrap text-left"
              >
                <div className="flex flex-col">
                  <h1 className="text-2xl sm:text-3xl font-black tracking-tight leading-none text-white">
                    Financial
                    <span className="bg-gradient-to-r from-emerald-300 via-teal-200 to-cyan-300 bg-clip-text text-transparent">
                      Free
                    </span>
                  </h1>
                  <motion.p
                    initial={{ opacity: 0, y: 4 }}
                    animate={{ opacity: 1, y: 0 }}
                    transition={{ delay: 0.12, duration: 0.28 }}
                    className="mt-1.5 text-[11px] sm:text-xs font-semibold tracking-wide text-emerald-300/90"
                  >
                    Personal Lending &amp; Ledger
                  </motion.p>
                </div>
              </motion.div>
            )}
          </AnimatePresence>
        </motion.div>
      </div>

      {/* Bottom Version & Skip */}
      <div className="absolute bottom-8 inset-x-0 flex items-center justify-center gap-4 px-6">
        <span className="text-[11px] font-semibold tracking-wider uppercase text-slate-400 font-mono">
          v6.5.0
        </span>
        <button
          type="button"
          onClick={finishSplash}
          className="text-[11px] font-bold text-slate-300 hover:text-white px-3.5 py-1.5 rounded-xl bg-white/5 border border-white/15 cursor-pointer transition-colors min-h-[36px]"
        >
          Skip
        </button>
      </div>
    </motion.div>
  );
};
