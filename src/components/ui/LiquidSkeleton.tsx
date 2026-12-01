import React from 'react';

interface LiquidSkeletonProps {
  className?: string;
}

export const LiquidSkeleton: React.FC<LiquidSkeletonProps> = ({ className = 'h-4 w-full rounded-xl' }) => {
  return <div aria-hidden="true" className={`skeleton-shimmer ${className}`} />;
};

export const MetricCardSkeleton: React.FC = () => (
  <div className="p-4 sm:p-5 rounded-3xl liquid-glass-primary border border-slate-200/70 dark:border-white/10 space-y-3">
    <div className="flex items-center justify-between gap-2">
      <LiquidSkeleton className="h-3 w-24 rounded-md" />
      <LiquidSkeleton className="h-8 w-8 rounded-2xl" />
    </div>
    <LiquidSkeleton className="h-7 w-32 rounded-xl" />
    <LiquidSkeleton className="h-3 w-28 rounded-md" />
  </div>
);

export const ListRowSkeleton: React.FC<{ count?: number }> = ({ count = 4 }) => (
  <div className="space-y-3">
    {Array.from({ length: count }).map((_, idx) => (
      <div
        key={idx}
        className="p-4 rounded-2xl liquid-glass-secondary border border-slate-200/60 dark:border-white/10 flex items-center justify-between gap-3"
      >
        <div className="flex items-center gap-3 flex-1 min-w-0">
          <LiquidSkeleton className="w-10 h-10 rounded-2xl shrink-0" />
          <div className="space-y-2 flex-1 min-w-0">
            <LiquidSkeleton className="h-4 w-36 max-w-full rounded-lg" />
            <LiquidSkeleton className="h-3 w-48 max-w-full rounded-md" />
          </div>
        </div>
        <div className="flex items-center gap-2 shrink-0">
          <LiquidSkeleton className="h-6 w-20 rounded-xl" />
        </div>
      </div>
    ))}
  </div>
);

export const UpdateBundleSkeleton: React.FC = () => (
  <div className="p-4 rounded-2xl bg-slate-100/80 dark:bg-slate-900/50 border border-blue-500/20 space-y-3">
    <div className="flex items-center justify-between gap-2">
      <LiquidSkeleton className="h-4 w-44 rounded-lg" />
      <LiquidSkeleton className="h-5 w-20 rounded-full" />
    </div>
    <LiquidSkeleton className="h-3 w-full rounded-full" />
    <div className="grid grid-cols-2 gap-2.5 pt-1">
      <LiquidSkeleton className="h-14 rounded-xl" />
      <LiquidSkeleton className="h-14 rounded-xl" />
    </div>
  </div>
);
