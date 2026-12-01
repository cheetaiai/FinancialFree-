import React from 'react';
import { motion, HTMLMotionProps } from 'motion/react';
import { usePerformance } from '../../context/PerformanceContext';

interface LiquidGlassCardProps extends HTMLMotionProps<'div'> {
  variant?: 'primary' | 'secondary' | 'floating';
  hoverEffect?: boolean;
  glowColor?: string;
  className?: string;
  children: React.ReactNode;
}

export const LiquidGlassCard: React.FC<LiquidGlassCardProps> = ({
  variant = 'primary',
  hoverEffect = false,
  glowColor,
  className = '',
  children,
  style,
  ...props
}) => {
  const { isBatterySaverActive } = usePerformance();

  const variantClass = {
    primary: 'liquid-glass-primary',
    secondary: 'liquid-glass-secondary',
    floating: 'liquid-glass-floating'
  }[variant];

  const glowStyle = glowColor ? { boxShadow: `0 8px 32px 0 ${glowColor}` } : {};

  return (
    <motion.div
      initial={isBatterySaverActive ? false : { opacity: 0, y: 8 }}
      animate={isBatterySaverActive ? undefined : { opacity: 1, y: 0 }}
      transition={{ duration: 0.25, ease: [0.16, 1, 0.3, 1] }}
      whileHover={
        hoverEffect && !isBatterySaverActive
          ? { y: -3, scale: 1.005, transition: { type: 'spring', stiffness: 420, damping: 26 } }
          : hoverEffect
          ? { y: -1, transition: { duration: 0.15 } }
          : undefined
      }
      style={{ ...glowStyle, ...(typeof style === 'object' ? style : {}) }}
      className={`relative rounded-3xl p-4 sm:p-5 md:p-6 transition-all duration-300 liquid-glass-specular ${variantClass} ${className}`}
      {...props}
    >
      {/* Subtle top inner glass reflection line */}
      <div className="absolute inset-x-4 top-0 h-[1px] bg-gradient-to-r from-transparent via-white/50 dark:via-white/20 to-transparent pointer-events-none" />
      {children}
    </motion.div>
  );
};
