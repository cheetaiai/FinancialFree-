import React, { useState, useEffect, useMemo } from 'react';
import { motion } from 'motion/react';
import {
  TrendingUp,
  TrendingDown,
  Clock,
  CheckCircle2,
  AlertCircle,
  Sparkles,
  ArrowUpRight,
  ArrowDownLeft,
  Users,
  ChevronRight,
  RefreshCw,
  Bell,
  Plus,
  BarChart3,
  Layers,
  Download,
  QrCode
} from 'lucide-react';
import {
  ResponsiveContainer,
  BarChart,
  Bar,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip,
  Legend,
  Line,
  ComposedChart
} from 'recharts';
import { LiquidGlassCard } from '../components/ui/LiquidGlassCard';
import { LiquidButton } from '../components/ui/LiquidButton';
import { MetricCardSkeleton, ListRowSkeleton } from '../components/ui/LiquidSkeleton';
import { AiGraphAnalysisCard } from '../components/AiGraphAnalysisCard';
import { DashboardSummary, Person, Transaction } from '../types';
import { api } from '../lib/api';
import { useCurrency } from '../context/CurrencyContext';
import { useBudget } from '../context/BudgetContext';
import { formatINR, formatIndianDate, getTimeOfDayGreeting, getStatusBadgeConfig, MONTH_SHORT_NAMES } from '../lib/formatters';

interface DashboardPageProps {
  onNavigateToPeople: () => void;
  onNavigateToTransactions: () => void;
  onNavigateToShopping?: () => void;
  onOpenGiveModal: (personId?: string) => void;
  onOpenReturnModal: (personId?: string) => void;
  onOpenAddPersonModal: () => void;
  onOpenReminderModal: (personId?: string) => void;
  onOpenAiDrawer: () => void;
}

export const DashboardPage: React.FC<DashboardPageProps> = ({
  onNavigateToPeople,
  onNavigateToTransactions,
  onNavigateToShopping,
  onOpenGiveModal,
  onOpenReturnModal,
  onOpenAddPersonModal,
  onOpenReminderModal,
  onOpenAiDrawer
}) => {
  const { formatAmount, currencySymbol } = useCurrency();
  const {
    monthlyBudgetLimit,
    currentMonthOutflow,
    budgetPercentage,
    isBudgetExceeded,
    isBudgetApproaching,
    remainingBudget,
    overspendAmount
  } = useBudget();
  const [summary, setSummary] = useState<DashboardSummary | null>(null);
  const [allTransactions, setAllTransactions] = useState<Transaction[]>([]);
  const [isLoading, setIsLoading] = useState(true);

  const loadData = async () => {
    setIsLoading(true);
    try {
      const [summaryData, txData] = await Promise.all([
        api.getDashboardSummary(),
        api.getTransactions()
      ]);
      setSummary(summaryData);
      setAllTransactions(txData);
    } catch (err) {
      console.error('Failed to load dashboard:', err);
    } finally {
      setIsLoading(false);
    }
  };

  useEffect(() => {
    loadData();
  }, []);

  const totalGiven = summary?.total_given || 0;
  const totalReturned = summary?.total_returned || 0;
  const totalPending = summary?.total_pending || 0;
  const recoveryRate = totalGiven > 0 ? (totalReturned / totalGiven) * 100 : 0;

  // Build 6-Month Chronological Graph Data (Money Given vs Taken)
  const dashboardGraphData = useMemo(() => {
    const monthsData: {
      monthKey: string;
      label: string;
      given: number;
      returned: number;
      net: number;
    }[] = [];

    const now = new Date();
    for (let i = 5; i >= 0; i--) {
      const d = new Date(now.getFullYear(), now.getMonth() - i, 1);
      const m = d.getMonth() + 1;
      const y = d.getFullYear();
      const monthKey = `${y}-${m < 10 ? '0' + m : m}`;
      const label = `${MONTH_SHORT_NAMES[d.getMonth()]} ${y.toString().slice(-2)}`;

      monthsData.push({
        monthKey,
        label,
        given: 0,
        returned: 0,
        net: 0
      });
    }

    allTransactions.forEach(tx => {
      const txDate = new Date(tx.transaction_date);
      const txM = txDate.getMonth() + 1;
      const txY = txDate.getFullYear();
      const key = `${txY}-${txM < 10 ? '0' + txM : txM}`;

      const target = monthsData.find(d => d.monthKey === key);
      if (target) {
        if (tx.transaction_type === 'given') {
          target.given += tx.amount;
        } else if (tx.transaction_type === 'returned') {
          target.returned += tx.amount;
        }
      }
    });

    monthsData.forEach(d => {
      d.net = d.given - d.returned;
    });

    return monthsData;
  }, [allTransactions]);

  // Custom Chart Tooltip
  const CustomChartTooltip = ({ active, payload, label }: any) => {
    if (active && payload && payload.length) {
      return (
        <div className="p-3 rounded-xl liquid-glass-secondary border border-slate-200/80 dark:border-white/10 shadow-lg text-xs space-y-1.5 backdrop-blur-md">
          <div className="font-bold text-slate-900 dark:text-white border-b border-black/5 dark:border-white/10 pb-1">
            {label}
          </div>
          {payload.map((entry: any, index: number) => (
            <div key={`tooltip-${index}`} className="flex items-center justify-between gap-4">
              <span className="flex items-center gap-1.5" style={{ color: entry.color }}>
                <span className="w-2 h-2 rounded-full" style={{ backgroundColor: entry.color }} />
                <span>{entry.name}:</span>
              </span>
              <span className="font-mono font-black text-slate-900 dark:text-white">
                {formatAmount(entry.value)}
              </span>
            </div>
          ))}
        </div>
      );
    }
    return null;
  };

  return (
    <div className="space-y-4 sm:space-y-6 pb-28 md:pb-24">
      {/* Header Greeting & Quick Actions */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <div className="text-xs uppercase font-bold tracking-wider text-slate-500 dark:text-slate-400">
            Overview
          </div>
          <h2 className="text-2xl sm:text-3xl font-black text-slate-900 dark:text-white tracking-tight">
            {getTimeOfDayGreeting()}
          </h2>
          <p className="text-xs sm:text-sm text-slate-500 dark:text-slate-400 mt-0.5">
            Here is your live money lending balance, recovery graphs, and AI analysis.
          </p>
        </div>

        <div className="flex items-center gap-2 flex-wrap w-full sm:w-auto">
          <LiquidButton
            variant="secondary"
            size="md"
            onClick={loadData}
            className="min-h-[44px] flex-1 sm:flex-initial touch-target justify-center"
            icon={<RefreshCw size={15} className={isLoading ? 'animate-spin' : ''} />}
          >
            Refresh
          </LiquidButton>
          <LiquidButton
            variant="emerald"
            size="md"
            onClick={() => onOpenReturnModal()}
            className="min-h-[44px] flex-1 sm:flex-initial touch-target justify-center"
            icon={<ArrowDownLeft size={16} />}
          >
            Money Returned
          </LiquidButton>
          <LiquidButton
            variant="primary"
            size="md"
            onClick={() => onOpenGiveModal()}
            className="min-h-[44px] w-full sm:w-auto touch-target justify-center"
            icon={<ArrowUpRight size={16} />}
          >
            Give Money
          </LiquidButton>
        </div>
      </div>

      {/* 4 Primary Liquid Glass Metric Cards (Balanced 2x2 Grid on Mobile, 4-Col on Desktop) */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-2.5 sm:gap-4 lg:gap-5">
        {isLoading && !summary ? (
          <>
            <MetricCardSkeleton />
            <MetricCardSkeleton />
            <MetricCardSkeleton />
            <MetricCardSkeleton />
          </>
        ) : (
          <>
            {/* Card 1: Total Given */}
            <LiquidGlassCard variant="primary" hoverEffect className="relative overflow-hidden p-3.5 sm:p-5">
          <div className="flex items-center justify-between mb-2 sm:mb-3">
            <span className="text-[11px] sm:text-xs font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400 truncate">
              Total Given
            </span>
            <div className="w-8 h-8 sm:w-9 sm:h-9 rounded-2xl bg-blue-500/10 text-blue-600 dark:text-blue-400 flex items-center justify-center flex-shrink-0">
              <ArrowUpRight size={16} className="sm:w-[18px] sm:h-[18px]" />
            </div>
          </div>
          <div className="text-lg sm:text-2xl lg:text-3xl font-black text-slate-900 dark:text-white tracking-tight truncate tabular-nums">
            {formatAmount(totalGiven)}
          </div>
          <div className="mt-1.5 sm:mt-2 text-[11px] sm:text-xs text-slate-500 truncate">
            <span>Cumulative principal lent</span>
          </div>
        </LiquidGlassCard>

        {/* Card 2: Total Returned */}
        <LiquidGlassCard variant="primary" hoverEffect className="relative overflow-hidden p-3.5 sm:p-5">
          <div className="flex items-center justify-between mb-2 sm:mb-3">
            <span className="text-[11px] sm:text-xs font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400 truncate">
              Money Returned
            </span>
            <div className="w-8 h-8 sm:w-9 sm:h-9 rounded-2xl bg-emerald-500/10 text-emerald-600 dark:text-emerald-400 flex items-center justify-center flex-shrink-0">
              <ArrowDownLeft size={16} className="sm:w-[18px] sm:h-[18px]" />
            </div>
          </div>
          <div className="text-lg sm:text-2xl lg:text-3xl font-black text-emerald-600 dark:text-emerald-400 tracking-tight truncate tabular-nums">
            {formatAmount(totalReturned)}
          </div>
          <div className="mt-1.5 sm:mt-2 text-[11px] sm:text-xs text-emerald-600/80 dark:text-emerald-400/80 flex items-center gap-1 truncate">
            <CheckCircle2 size={12} className="flex-shrink-0" />
            <span className="truncate">Successfully recovered</span>
          </div>
        </LiquidGlassCard>

        {/* Card 3: Total Pending */}
        <LiquidGlassCard variant="primary" hoverEffect className="relative overflow-hidden p-3.5 sm:p-5">
          <div className="flex items-center justify-between mb-2 sm:mb-3">
            <span className="text-[11px] sm:text-xs font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400 truncate">
              Pending Due
            </span>
            <div className="w-8 h-8 sm:w-9 sm:h-9 rounded-2xl bg-rose-500/10 text-rose-600 dark:text-rose-400 flex items-center justify-center flex-shrink-0">
              <Clock size={16} className="sm:w-[18px] sm:h-[18px]" />
            </div>
          </div>
          <div className="text-lg sm:text-2xl lg:text-3xl font-black text-rose-600 dark:text-rose-400 tracking-tight truncate tabular-nums">
            {formatAmount(totalPending)}
          </div>
          <div className="mt-1.5 sm:mt-2 text-[11px] sm:text-xs text-rose-600/80 dark:text-rose-400/80 flex items-center gap-1 truncate">
            <AlertCircle size={12} className="flex-shrink-0" />
            <span className="truncate">Due to be returned</span>
          </div>
        </LiquidGlassCard>

        {/* Card 4: Recovery Rate */}
        <LiquidGlassCard variant="primary" hoverEffect className="relative overflow-hidden p-3.5 sm:p-5">
          <div className="flex items-center justify-between mb-2 sm:mb-3">
            <span className="text-[11px] sm:text-xs font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400 truncate">
              Recovery Rate
            </span>
            <div className="w-8 h-8 sm:w-9 sm:h-9 rounded-2xl bg-purple-500/10 text-purple-600 dark:text-purple-400 flex items-center justify-center flex-shrink-0">
              <TrendingUp size={16} className="sm:w-[18px] sm:h-[18px]" />
            </div>
          </div>
          <div className="text-lg sm:text-2xl lg:text-3xl font-black text-purple-600 dark:text-purple-400 tracking-tight truncate tabular-nums">
            {recoveryRate.toFixed(1)}%
          </div>
          {/* Liquid Progress Bar */}
          <div className="w-full bg-black/5 dark:bg-white/10 h-2 rounded-full mt-2 overflow-hidden">
            <motion.div
              initial={{ width: 0 }}
              animate={{ width: `${Math.min(100, Math.max(0, recoveryRate))}%` }}
              transition={{ duration: 0.8, ease: 'easeOut' }}
              className="bg-gradient-to-r from-blue-500 via-indigo-500 to-emerald-500 h-full rounded-full"
            />
          </div>
        </LiquidGlassCard>
          </>
        )}
      </div>

      {/* Monthly Budget Guard Quick Snapshot */}
      <div className="p-3 sm:p-4 rounded-2xl liquid-glass-secondary border border-slate-200/60 dark:border-white/10 flex flex-col sm:flex-row sm:items-center justify-between gap-3 shadow-xs">
        <div className="flex items-center gap-3">
          <div className={`w-8 h-8 rounded-xl flex items-center justify-center flex-shrink-0 ${
            isBudgetExceeded
              ? 'bg-rose-500/15 text-rose-600 dark:text-rose-400'
              : isBudgetApproaching
              ? 'bg-amber-500/15 text-amber-600 dark:text-amber-400'
              : 'bg-emerald-500/15 text-emerald-600 dark:text-emerald-400'
          }`}>
            <Bell size={15} />
          </div>
          <div>
            <div className="flex items-center gap-2">
              <span className="text-xs font-bold text-slate-900 dark:text-white">
                Monthly Spending Budget
              </span>
              <span className={`text-[10px] font-bold px-2 py-0.2 rounded-full ${
                monthlyBudgetLimit === 0
                  ? 'bg-blue-500/20 text-blue-600 dark:text-blue-400'
                  : isBudgetExceeded
                  ? 'bg-rose-500 text-white'
                  : isBudgetApproaching
                  ? 'bg-amber-500 text-white'
                  : 'bg-emerald-500/20 text-emerald-600 dark:text-emerald-400'
              }`}>
                {monthlyBudgetLimit === 0 ? 'Unlimited' : `${budgetPercentage}% consumed`}
              </span>
            </div>
            <p className="text-[11px] text-slate-500 dark:text-slate-400 mt-0.5">
              {monthlyBudgetLimit === 0
                ? `${formatAmount(currentMonthOutflow)} given this month (No spending limit active)`
                : isBudgetExceeded
                ? `Exceeded limit of ${formatAmount(monthlyBudgetLimit)} by ${formatAmount(overspendAmount)}`
                : `${formatAmount(currentMonthOutflow)} spent of ${formatAmount(monthlyBudgetLimit)} limit (${formatAmount(remainingBudget)} remaining)`}
            </p>
          </div>
        </div>

        <div className="w-full sm:w-48 flex flex-col gap-1">
          <div className="w-full bg-slate-200 dark:bg-slate-700 h-2 rounded-full overflow-hidden">
            <div
              className={`h-full rounded-full transition-all duration-500 ${
                monthlyBudgetLimit === 0
                  ? 'bg-blue-500'
                  : isBudgetExceeded
                  ? 'bg-rose-500'
                  : isBudgetApproaching
                  ? 'bg-amber-500'
                  : 'bg-emerald-500'
              }`}
              style={{ width: `${monthlyBudgetLimit === 0 ? 100 : Math.min(budgetPercentage, 100)}%` }}
            />
          </div>
          <span className="text-[10px] text-right font-medium text-slate-400">
            {monthlyBudgetLimit === 0 ? 'No Limit Active' : `${formatAmount(monthlyBudgetLimit)} Limit`}
          </span>
        </div>
      </div>

      {/* 🛍️ SHOPPING & GROCERIES (HOME SERVICES & LIVING SPENDS) QUICK ACCESS */}
      {onNavigateToShopping && (
        <div 
          onClick={onNavigateToShopping}
          className="p-3 sm:p-4 rounded-3xl liquid-glass-secondary border border-amber-500/25 hover:border-amber-500/50 flex flex-col sm:flex-row sm:items-center justify-between gap-3 shadow-md hover:shadow-lg transition-all cursor-pointer group bg-gradient-to-r from-amber-500/10 via-orange-500/5 to-rose-500/10"
        >
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 rounded-2xl bg-gradient-to-tr from-emerald-500 to-teal-500 text-white flex items-center justify-center text-lg shrink-0 shadow-md group-hover:scale-105 transition-transform">
              🛍️
            </div>
            <div>
              <div className="flex items-center gap-2 flex-wrap">
                <span className="text-sm font-bold text-slate-900 dark:text-white">
                  Shopping & Groceries Hub
                </span>
                <span className="px-2 py-0.5 rounded-full text-[10px] font-extrabold bg-emerald-500/20 text-emerald-700 dark:text-emerald-300 border border-emerald-500/30">
                  Daily Spends
                </span>
                <span className="px-2 py-0.5 rounded-full text-[10px] font-extrabold bg-blue-500/15 text-blue-700 dark:text-blue-300 border border-blue-500/20">
                  Groceries & Home Services
                </span>
              </div>
              <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                Track daily groceries, supermarket restocks, home repairs, utilities, and daily spending separately.
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2 self-end sm:self-auto shrink-0">
            <span className="text-xs font-bold text-amber-600 dark:text-amber-400 group-hover:underline">
              Open Shopping Hub
            </span>
            <div className="w-7 h-7 rounded-xl bg-amber-500/15 text-amber-600 dark:text-amber-400 flex items-center justify-center group-hover:translate-x-0.5 transition-transform">
              <ArrowUpRight size={14} />
            </div>
          </div>
        </div>
      )}

      {/* 📊 INTERACTIVE GRAPH: MONEY GIVEN VS TAKEN (LAST 6 MONTHS) */}
      <LiquidGlassCard variant="primary" className="p-4 sm:p-6 space-y-4">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="flex items-center gap-2.5">
            <div className="w-9 h-9 rounded-xl bg-blue-500/10 border border-blue-500/20 flex items-center justify-center text-blue-500 flex-shrink-0">
              <BarChart3 size={20} />
            </div>
            <div>
              <h3 className="text-base font-bold text-slate-900 dark:text-white flex items-center gap-2">
                <span>Money Given & Taken Graph 📊</span>
                <span className="text-[10px] font-bold px-2 py-0.5 rounded-full bg-emerald-500/15 text-emerald-600 dark:text-emerald-400">
                  Last 6 Months Flow
                </span>
              </h3>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                Visual side-by-side comparison of monthly lending disbursements vs incoming repayments.
              </p>
            </div>
          </div>

          <div className="flex items-center gap-3 text-xs font-semibold">
            <div className="flex items-center gap-1.5">
              <div className="w-3 h-3 rounded-md bg-blue-500 shadow-xs" />
              <span className="text-slate-600 dark:text-slate-300">Money Given (Lent)</span>
            </div>
            <div className="flex items-center gap-1.5">
              <div className="w-3 h-3 rounded-md bg-emerald-500 shadow-xs" />
              <span className="text-slate-600 dark:text-slate-300">Money Taken (Returned)</span>
            </div>
          </div>
        </div>

        {/* Recharts Bar Chart */}
        <div className="w-full h-64 sm:h-72 pt-3">
          <ResponsiveContainer width="100%" height="100%">
            <BarChart
              data={dashboardGraphData}
              margin={{ top: 10, right: 10, left: -20, bottom: 0 }}
              barGap={4}
            >
              <CartesianGrid strokeDasharray="3 3" stroke="rgba(148, 163, 184, 0.15)" vertical={false} />
              <XAxis
                dataKey="label"
                tickLine={false}
                axisLine={false}
                tick={{ fill: '#94a3b8', fontSize: 11, fontWeight: 500 }}
              />
              <YAxis
                tickLine={false}
                axisLine={false}
                tick={{ fill: '#94a3b8', fontSize: 11 }}
                tickFormatter={val => formatINR(val, false)}
              />
              <Tooltip content={<CustomChartTooltip />} />
              <Bar
                dataKey="given"
                name="Money Given"
                fill="#3B82F6"
                radius={[6, 6, 0, 0]}
                maxBarSize={28}
              />
              <Bar
                dataKey="returned"
                name="Money Returned"
                fill="#10B981"
                radius={[6, 6, 0, 0]}
                maxBarSize={28}
              />
            </BarChart>
          </ResponsiveContainer>
        </div>
      </LiquidGlassCard>

      {/* 📊 AI GRAPH ANALYSIS COMPONENT */}
      <AiGraphAnalysisCard
        title="📊 AI Graph & Money Flow Analysis"
        type="dashboard"
        graphData={{
          summary: {
            total_given: totalGiven,
            total_returned: totalReturned,
            total_pending: totalPending,
            recovery_rate: recoveryRate
          },
          six_month_trajectory: dashboardGraphData,
          active_people_count: summary?.people_count || 0
        }}
      />

      {/* Two Column Grid: Top Pending Borrowers & Recent Transactions */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        {/* Left: Top Pending Borrowers */}
        <LiquidGlassCard variant="primary" className="space-y-4">
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-2">
              <Users size={18} className="text-blue-500" />
              <h3 className="text-base font-bold text-slate-900 dark:text-white">
                Pending Borrowers
              </h3>
            </div>
            <button
              onClick={onNavigateToPeople}
              className="text-xs font-semibold text-blue-600 dark:text-blue-400 hover:underline flex items-center gap-1 cursor-pointer"
            >
              <span>View All ({summary?.people_count || 0})</span>
              <ChevronRight size={14} />
            </button>
          </div>

          {isLoading && !summary ? (
            <ListRowSkeleton count={3} />
          ) : summary?.top_debtors && summary.top_debtors.length > 0 ? (
            <div className="space-y-2.5">
              {summary.top_debtors.map(person => {
                const badge = getStatusBadgeConfig(person.status);

                return (
                  <div
                    key={person.id}
                    className="p-3.5 rounded-2xl liquid-glass-secondary border border-slate-200/60 dark:border-white/10 flex items-center justify-between gap-3 hover:bg-white/80 dark:hover:bg-white/10 transition-colors"
                  >
                    <div className="flex items-center gap-3 truncate">
                      <div
                        className="w-10 h-10 rounded-2xl flex items-center justify-center text-white font-bold text-sm flex-shrink-0 shadow-sm"
                        style={{ backgroundColor: person.avatar_color || '#3B82F6' }}
                      >
                        {person.full_name.charAt(0).toUpperCase()}
                      </div>
                      <div className="truncate">
                        <div className="text-sm font-bold text-slate-900 dark:text-white truncate">
                          {person.full_name}
                        </div>
                        <div className="text-xs text-slate-500 truncate">
                          {person.category || 'General'} • Given {formatAmount(person.total_given || 0)}
                        </div>
                      </div>
                    </div>

                    <div className="flex items-center gap-2 flex-shrink-0">
                      <div className="text-right">
                        <div className="text-sm font-black text-rose-600 dark:text-rose-400">
                          {formatAmount(person.remaining_balance || 0)}
                        </div>
                        <div className="text-[10px] text-slate-400">Remaining</div>
                      </div>

                      <button
                        onClick={() => onOpenReturnModal(person.id)}
                        className="w-11 h-11 min-w-[44px] min-h-[44px] rounded-2xl bg-emerald-500/10 text-emerald-600 hover:bg-emerald-500/20 active:scale-95 flex items-center justify-center transition-all cursor-pointer"
                        title="Record Return Payment"
                        aria-label={`Record return payment for ${person.full_name}`}
                      >
                        <ArrowDownLeft size={18} />
                      </button>

                      <button
                        onClick={() => onOpenReminderModal(person.id)}
                        className="w-11 h-11 min-w-[44px] min-h-[44px] rounded-2xl bg-blue-500/10 text-blue-600 hover:bg-blue-500/20 active:scale-95 flex items-center justify-center transition-all cursor-pointer"
                        title="Schedule Reminder"
                        aria-label={`Schedule reminder for ${person.full_name}`}
                      >
                        <Bell size={18} />
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>
          ) : (
            <div className="p-8 text-center rounded-2xl bg-black/[0.02] dark:bg-white/[0.02] border border-dashed border-slate-200 dark:border-white/10">
              <CheckCircle2 size={32} className="mx-auto text-emerald-500 mb-2" />
              <div className="text-sm font-semibold text-slate-800 dark:text-slate-200">
                All Cleared!
              </div>
              <div className="text-xs text-slate-500 mt-1">
                No outstanding pending amounts at the moment.
              </div>
            </div>
          )}
        </LiquidGlassCard>

        {/* Right: Recent Transactions */}
        <LiquidGlassCard variant="primary" className="space-y-4">
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-2">
              <TrendingUp size={18} className="text-emerald-500" />
              <h3 className="text-base font-bold text-slate-900 dark:text-white">
                Recent Transactions
              </h3>
            </div>
            <button
              onClick={onNavigateToTransactions}
              className="text-xs font-semibold text-blue-600 dark:text-blue-400 hover:underline flex items-center gap-1 cursor-pointer"
            >
              <span>View All ({allTransactions.length})</span>
              <ChevronRight size={14} />
            </button>
          </div>

          {isLoading && !summary ? (
            <ListRowSkeleton count={3} />
          ) : summary?.recent_transactions && summary.recent_transactions.length > 0 ? (
            <div className="space-y-2.5">
              {summary.recent_transactions.map(tx => {
                const isGiven = tx.transaction_type === 'given';

                return (
                  <div
                    key={tx.id}
                    className="p-3.5 rounded-2xl liquid-glass-secondary border border-slate-200/60 dark:border-white/10 flex items-center justify-between gap-3"
                  >
                    <div className="flex items-center gap-3 truncate">
                      <div
                        className={`w-9 h-9 rounded-2xl flex items-center justify-center flex-shrink-0 ${
                          isGiven
                            ? 'bg-blue-500/10 text-blue-600 dark:text-blue-400'
                            : 'bg-emerald-500/10 text-emerald-600 dark:text-emerald-400'
                        }`}
                      >
                        {isGiven ? <ArrowUpRight size={17} /> : <ArrowDownLeft size={17} />}
                      </div>
                      <div className="truncate">
                        <div className="text-sm font-bold text-slate-900 dark:text-white truncate">
                          {tx.person_name}
                        </div>
                        <div className="text-xs text-slate-500 truncate">
                          {formatIndianDate(tx.transaction_date)} • {tx.payment_method}
                          {tx.purpose ? ` • ${tx.purpose}` : ''}
                        </div>
                      </div>
                    </div>

                    <div className="text-right flex-shrink-0">
                      <div
                        className={`text-sm font-black ${
                          isGiven ? 'text-slate-900 dark:text-white' : 'text-emerald-600 dark:text-emerald-400'
                        }`}
                      >
                        {isGiven ? '-' : '+'}{formatAmount(tx.amount)}
                      </div>
                      <div className="text-[10px] text-slate-400 capitalize">
                        {isGiven ? 'Money Given' : 'Returned'}
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>
          ) : (
            <div className="p-8 text-center rounded-2xl bg-black/[0.02] dark:bg-white/[0.02] border border-dashed border-slate-200 dark:border-white/10">
              <Plus size={32} className="mx-auto text-slate-400 mb-2" />
              <div className="text-sm font-semibold text-slate-800 dark:text-slate-200">
                No Transactions Yet
              </div>
              <div className="text-xs text-slate-500 mt-1">
                Record your first lending or return transaction.
              </div>
            </div>
          )}
        </LiquidGlassCard>
      </div>
    </div>
  );
};
