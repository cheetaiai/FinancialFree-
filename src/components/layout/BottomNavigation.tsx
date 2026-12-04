import React, { useState, useRef, useEffect } from 'react';
import { motion, AnimatePresence } from 'motion/react';
import {
  LayoutDashboard,
  Users,
  ReceiptText,
  CalendarDays,
  FileBarChart2,
  Bell,
  Settings,
  MoreHorizontal,
  CalendarRange,
  Sparkles,
  ChevronUp,
  Lock,
  Fingerprint,
  LogOut,
  QrCode,
  ShoppingBag,
  Smartphone
} from 'lucide-react';
import { QuickAddRadialMenu } from '../ui/QuickAddRadialMenu';
import { useBiometricAuth } from '../../context/BiometricAuthContext';
import { useRemindersBadge } from '../../lib/useRemindersBadge';

export type TabType =
  | 'dashboard'
  | 'people'
  | 'transactions'
  | 'monthly'
  | 'yearly'
  | 'reports'
  | 'reminders'
  | 'settings'
  | 'shopping';

interface BottomNavigationProps {
  currentTab: TabType;
  onSelectTab: (tab: TabType) => void;
  onOpenGiveModal: () => void;
  onOpenReturnModal: () => void;
  onOpenAddPersonModal: () => void;
  onOpenScanQrModal?: () => void;
  onOpenAiDrawer?: () => void;
  onOpenAndroidInstall?: () => void;
  onLogoutRequest?: () => void;
}

export const BottomNavigation: React.FC<BottomNavigationProps> = ({
  currentTab,
  onSelectTab,
  onOpenGiveModal,
  onOpenReturnModal,
  onOpenAddPersonModal,
  onOpenScanQrModal,
  onOpenAiDrawer,
  onOpenAndroidInstall,
  onLogoutRequest
}) => {
  const { lockApp, settings } = useBiometricAuth();
  const { totalBadgeCount, overdueCount } = useRemindersBadge();
  const [isMoreMenuOpen, setIsMoreMenuOpen] = useState(false);
  const [isDesktopMoreOpen, setIsDesktopMoreOpen] = useState(false);
  const moreMenuRef = useRef<HTMLDivElement>(null);
  const desktopMoreRef = useRef<HTMLDivElement>(null);

  // Close more menus when clicking/tapping outside or pressing Escape
  useEffect(() => {
    const handleClickOutside = (event: PointerEvent) => {
      const target = event.target as Node;
      if (moreMenuRef.current && !moreMenuRef.current.contains(target)) {
        setIsMoreMenuOpen(false);
      }
      if (desktopMoreRef.current && !desktopMoreRef.current.contains(target)) {
        setIsDesktopMoreOpen(false);
      }
    };
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        setIsMoreMenuOpen(false);
        setIsDesktopMoreOpen(false);
      }
    };
    document.addEventListener('pointerdown', handleClickOutside);
    document.addEventListener('keydown', handleKeyDown);
    return () => {
      document.removeEventListener('pointerdown', handleClickOutside);
      document.removeEventListener('keydown', handleKeyDown);
    };
  }, []);

  // Desktop / Tablet full view tabs
  const allDesktopTabs = [
    { id: 'dashboard' as TabType, label: 'Dashboard', icon: LayoutDashboard },
    { id: 'people' as TabType, label: 'People', icon: Users },
    { id: 'transactions' as TabType, label: 'Ledger', icon: ReceiptText },
    { id: 'shopping' as TabType, label: 'Shopping 🛍', icon: ShoppingBag },
    { id: 'monthly' as TabType, label: 'Monthly', icon: CalendarDays },
    { id: 'yearly' as TabType, label: 'Yearly', icon: CalendarRange },
    { id: 'reports' as TabType, label: 'Reports', icon: FileBarChart2 },
    { id: 'reminders' as TabType, label: 'Reminders', icon: Bell },
    { id: 'settings' as TabType, label: 'Settings', icon: Settings }
  ];

  // Mobile dedicated 4 tabs + 1 More menu + Center Action
  const mobilePrimaryTabs = [
    { id: 'dashboard' as TabType, label: 'Dashboard', icon: LayoutDashboard },
    { id: 'people' as TabType, label: 'People', icon: Users },
    { id: 'transactions' as TabType, label: 'Ledger', icon: ReceiptText },
    { id: 'reminders' as TabType, label: 'Reminders', icon: Bell }
  ];

  const mobileMoreTabs = [
    { id: 'shopping' as TabType, label: 'Shopping 🛍 & Groceries', description: 'Groceries, home services & living spends', icon: ShoppingBag },
    { id: 'monthly' as TabType, label: 'Monthly Summary', description: 'Breakdown by calendar month', icon: CalendarDays },
    { id: 'yearly' as TabType, label: 'Yearly & Financial Year', description: 'Annual records & FY periods', icon: CalendarRange },
    { id: 'reports' as TabType, label: 'Financial Reports', description: 'Audit trails & CSV / PDF export', icon: FileBarChart2 },
    { id: 'settings' as TabType, label: 'Settings & Security', description: 'Currency, database sync & theme', icon: Settings }
  ];

  const isMoreTabActive = ['shopping', 'monthly', 'yearly', 'reports', 'settings'].includes(currentTab);

  return (
    <nav aria-label="Bottom Navigation" className="fixed bottom-2 sm:bottom-4 md:bottom-5 inset-x-0 z-40 px-2 sm:px-4 flex justify-center pointer-events-none">
      {/* 
        =========================================================
        1. MOBILE DEDICATED NAVIGATION BAR (< md screens)
        Optimized for 320px - 767px mobile screens
        Includes Reminders, People, Ledger, Dashboard, Plus, and 'More' (Settings, Monthly, Yearly, Reports)
        =========================================================
      */}
      <div className="md:hidden pointer-events-auto rounded-3xl os-liquid-dock liquid-glass-specular px-2 py-1.5 flex items-center justify-between w-full max-w-md relative">
        {/* Left Mobile Tabs: Dashboard & People */}
        <div className="flex items-center justify-around flex-1">
          <button
            type="button"
            onClick={() => onSelectTab('dashboard')}
            className={`android-ripple relative flex-1 py-1.5 px-1 rounded-2xl flex flex-col items-center justify-center transition-colors cursor-pointer min-h-[44px] ${
              currentTab === 'dashboard'
                ? 'text-emerald-700 dark:text-emerald-400 font-bold'
                : 'text-slate-700 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200'
            }`}
          >
            {currentTab === 'dashboard' && (
              <motion.div
                layoutId="active-tab-indicator-mobile"
                transition={{ type: 'spring', stiffness: 450, damping: 35 }}
                className="absolute inset-0 rounded-2xl os-liquid-pill -z-10"
              />
            )}
            <LayoutDashboard size={19} className={currentTab === 'dashboard' ? 'stroke-[2.4]' : 'stroke-[1.8]'} />
            <span className="text-[10px] mt-0.5 font-semibold leading-tight">Home</span>
          </button>

          <button
            type="button"
            onClick={() => onSelectTab('people')}
            className={`android-ripple relative flex-1 py-1.5 px-1 rounded-2xl flex flex-col items-center justify-center transition-colors cursor-pointer min-h-[44px] ${
              currentTab === 'people'
                ? 'text-emerald-700 dark:text-emerald-400 font-bold'
                : 'text-slate-700 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200'
            }`}
          >
            {currentTab === 'people' && (
              <motion.div
                layoutId="active-tab-indicator-mobile"
                transition={{ type: 'spring', stiffness: 450, damping: 35 }}
                className="absolute inset-0 rounded-2xl os-liquid-pill -z-10"
              />
            )}
            <Users size={19} className={currentTab === 'people' ? 'stroke-[2.4]' : 'stroke-[1.8]'} />
            <span className="text-[10px] mt-0.5 font-semibold leading-tight">People</span>
          </button>
        </div>

        {/* Center Quick Action Floating Button */}
        <div className="relative -top-3.5 mx-1 flex-shrink-0">
          <QuickAddRadialMenu
            onOpenGiveModal={onOpenGiveModal}
            onOpenReturnModal={onOpenReturnModal}
            onOpenAddPersonModal={onOpenAddPersonModal}
            onOpenScanQrModal={onOpenScanQrModal}
          />
        </div>

        {/* Right Mobile Tabs: Ledger, Reminders, and More Menu */}
        <div className="flex items-center justify-around flex-1" ref={moreMenuRef}>
          <button
            type="button"
            onClick={() => onSelectTab('transactions')}
            className={`android-ripple relative flex-1 py-1.5 px-1 rounded-2xl flex flex-col items-center justify-center transition-colors cursor-pointer min-h-[44px] ${
              currentTab === 'transactions'
                ? 'text-emerald-700 dark:text-emerald-400 font-bold'
                : 'text-slate-700 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200'
            }`}
          >
            {currentTab === 'transactions' && (
              <motion.div
                layoutId="active-tab-indicator-mobile"
                transition={{ type: 'spring', stiffness: 450, damping: 35 }}
                className="absolute inset-0 rounded-2xl os-liquid-pill -z-10"
              />
            )}
            <ReceiptText size={19} className={currentTab === 'transactions' ? 'stroke-[2.4]' : 'stroke-[1.8]'} />
            <span className="text-[10px] mt-0.5 font-medium leading-tight">Ledger</span>
          </button>

          <button
            type="button"
            onClick={() => onSelectTab('reminders')}
            className={`android-ripple relative flex-1 py-1.5 px-1 rounded-2xl flex flex-col items-center justify-center transition-colors cursor-pointer min-h-[44px] ${
              currentTab === 'reminders'
                ? 'text-emerald-700 dark:text-emerald-400 font-bold'
                : 'text-slate-500 dark:text-slate-400 hover:text-slate-800 dark:hover:text-slate-200'
            }`}
          >
            {currentTab === 'reminders' && (
              <motion.div
                layoutId="active-tab-indicator-mobile"
                transition={{ type: 'spring', stiffness: 450, damping: 35 }}
                className="absolute inset-0 rounded-2xl os-liquid-pill -z-10"
              />
            )}
            <div className="relative">
              <Bell size={19} className={currentTab === 'reminders' ? 'stroke-[2.4]' : 'stroke-[1.8]'} />
              {totalBadgeCount > 0 && (
                <span
                  aria-label={`${totalBadgeCount} pending reminders`}
                  className={`absolute -top-1.5 -right-2 px-1 min-w-[16px] h-[16px] rounded-full text-[9px] font-black text-white flex items-center justify-center border border-white dark:border-slate-900 shadow-sm ${
                    overdueCount > 0
                      ? 'bg-rose-600 animate-pulse'
                      : 'bg-amber-500'
                  }`}
                >
                  {totalBadgeCount > 99 ? '99+' : totalBadgeCount}
                </span>
              )}
            </div>
            <span className="text-[10px] mt-0.5 font-medium leading-tight">Reminders</span>
          </button>

          {/* More Action Button (Opening Mobile Drawer/Popup for Settings, Reports, Monthly, Yearly) */}
          <div className="relative flex-1">
            <button
              type="button"
              onClick={() => setIsMoreMenuOpen(prev => !prev)}
              aria-expanded={isMoreMenuOpen}
              aria-label="More Navigation Options"
              className={`android-ripple relative w-full py-1.5 px-1 rounded-2xl flex flex-col items-center justify-center transition-colors cursor-pointer min-h-[44px] ${
                isMoreTabActive || isMoreMenuOpen
                  ? 'text-emerald-700 dark:text-emerald-400 font-bold'
                  : 'text-slate-500 dark:text-slate-400 hover:text-slate-800 dark:hover:text-slate-200'
              }`}
            >
              {(isMoreTabActive || isMoreMenuOpen) && (
                <motion.div
                  layoutId="active-tab-indicator-mobile-more"
                  transition={{ type: 'spring', stiffness: 450, damping: 35 }}
                  className="absolute inset-0 rounded-2xl os-liquid-pill -z-10"
                />
              )}
              {isMoreTabActive && currentTab === 'shopping' ? (
                <ShoppingBag size={19} className="stroke-[2.4] text-emerald-600 dark:text-emerald-400" />
              ) : isMoreTabActive && currentTab === 'settings' ? (
                <Settings size={19} className="stroke-[2.4] text-emerald-600 dark:text-emerald-400" />
              ) : isMoreTabActive && currentTab === 'reports' ? (
                <FileBarChart2 size={19} className="stroke-[2.4] text-emerald-600 dark:text-emerald-400" />
              ) : isMoreTabActive && currentTab === 'monthly' ? (
                <CalendarDays size={19} className="stroke-[2.4] text-emerald-600 dark:text-emerald-400" />
              ) : isMoreTabActive && currentTab === 'yearly' ? (
                <CalendarRange size={19} className="stroke-[2.4] text-emerald-600 dark:text-emerald-400" />
              ) : (
                <MoreHorizontal size={19} className="stroke-[1.8]" />
              )}
              <span className="text-[10px] mt-0.5 font-medium leading-tight">
                {isMoreTabActive
                  ? currentTab === 'shopping'
                    ? 'Shopping'
                    : currentTab === 'settings'
                    ? 'Settings'
                    : currentTab === 'reports'
                    ? 'Reports'
                    : currentTab === 'monthly'
                    ? 'Monthly'
                    : 'Yearly'
                  : 'More'}
              </span>
            </button>

            {/* Mobile More Popover Menu */}
            <AnimatePresence>
              {isMoreMenuOpen && (
                <>
                  <motion.div
                    initial={{ opacity: 0 }}
                    animate={{ opacity: 1 }}
                    exit={{ opacity: 0 }}
                    onClick={() => setIsMoreMenuOpen(false)}
                    className="fixed inset-0 bg-black/20 backdrop-blur-[1px] z-40 pointer-events-auto"
                  />
                  <motion.div
                    initial={{ opacity: 0, y: 15, scale: 0.95 }}
                    animate={{ opacity: 1, y: 0, scale: 1 }}
                    exit={{ opacity: 0, y: 15, scale: 0.95 }}
                    transition={{ type: 'spring', stiffness: 450, damping: 30 }}
                    className="absolute bottom-16 right-0 w-64 max-w-[calc(100vw-1.5rem)] max-h-[70vh] overflow-y-auto p-2 rounded-3xl liquid-glass-floating border border-white/80 dark:border-white/20 shadow-2xl z-[60] space-y-1 bg-white/95 dark:bg-slate-900/95 backdrop-blur-xl"
                  >
                  <div className="px-3 py-2 border-b border-black/5 dark:border-white/10 flex items-center justify-between">
                    <span className="text-[11px] font-bold uppercase tracking-wider text-slate-400">
                      More Navigation
                    </span>
                    <span className="text-[10px] font-semibold px-2 py-0.5 rounded-full bg-blue-500/10 text-blue-600 dark:text-blue-400">
                      Settings & Tools
                    </span>
                  </div>

                  {/* Direct Scan QR Code Trigger */}
                  {onOpenScanQrModal && (
                    <button
                      type="button"
                      onClick={() => {
                        setIsMoreMenuOpen(false);
                        onOpenScanQrModal();
                      }}
                      className="w-full flex items-center gap-3 p-2.5 rounded-2xl text-left bg-emerald-500/10 hover:bg-emerald-500/20 text-emerald-700 dark:text-emerald-300 font-bold transition-all cursor-pointer border border-emerald-500/20 shadow-xs"
                    >
                      <div className="w-8 h-8 rounded-xl bg-emerald-600 text-white flex items-center justify-center flex-shrink-0 shadow-xs">
                        <QrCode size={16} />
                      </div>
                      <div className="flex-1 min-w-0">
                        <div className="text-xs font-bold truncate flex items-center gap-1.5">
                          <span>Scan QR Code</span>
                          <span className="text-[9px] px-1.5 py-0.2 rounded-full bg-emerald-500/20 text-emerald-700 dark:text-emerald-300 font-extrabold">LIVE</span>
                        </div>
                        <div className="text-[10px] text-slate-500 dark:text-slate-400 truncate">
                          Camera deep-link & UPI scanner
                        </div>
                      </div>
                    </button>
                  )}

                  {/* Direct AI Financial Advisor Trigger */}
                  {onOpenAiDrawer && (
                    <button
                      type="button"
                      onClick={() => {
                        setIsMoreMenuOpen(false);
                        onOpenAiDrawer();
                      }}
                      className="w-full flex items-center gap-3 p-2.5 rounded-2xl text-left bg-gradient-to-r from-blue-500/10 via-indigo-500/10 to-teal-500/10 hover:from-blue-500/20 hover:to-indigo-500/20 text-blue-600 dark:text-blue-400 font-bold transition-all cursor-pointer border border-blue-500/25 shadow-xs"
                    >
                      <div className="w-8 h-8 rounded-xl bg-gradient-to-tr from-blue-600 to-indigo-600 text-white flex items-center justify-center flex-shrink-0 shadow-xs">
                        <Sparkles size={16} className="animate-pulse" />
                      </div>
                      <div className="flex-1 min-w-0">
                        <div className="text-xs font-bold truncate flex items-center gap-1.5">
                          <span>AI Financial Advisor</span>
                          <span className="text-[9px] px-1.5 py-0.2 rounded-full bg-blue-500/20 text-blue-600 dark:text-blue-300 font-extrabold">NEW</span>
                        </div>
                        <div className="text-[10px] text-slate-500 dark:text-slate-400 truncate">
                          Ask debt, return & summary questions
                        </div>
                      </div>
                    </button>
                  )}

                  {mobileMoreTabs.map(tab => {
                    const Icon = tab.icon;
                    const isSelected = currentTab === tab.id;
                    return (
                      <button
                        key={tab.id}
                        type="button"
                        onClick={() => {
                          onSelectTab(tab.id);
                          setIsMoreMenuOpen(false);
                        }}
                        className={`android-ripple w-full flex items-center gap-3 p-2.5 rounded-2xl text-left transition-all cursor-pointer ${
                          isSelected
                            ? 'bg-emerald-600 text-white shadow-md'
                            : 'hover:bg-black/5 dark:hover:bg-white/10 text-slate-700 dark:text-slate-200'
                        }`}
                      >
                        <div
                          className={`w-8 h-8 rounded-xl flex items-center justify-center flex-shrink-0 ${
                            isSelected
                              ? 'bg-white/20 text-white'
                              : 'bg-black/5 dark:bg-white/5 text-slate-600 dark:text-slate-300'
                          }`}
                        >
                          <Icon size={16} />
                        </div>
                        <div className="flex-1 min-w-0">
                          <div className="text-xs font-bold truncate">{tab.label}</div>
                          <div className={`text-[10px] truncate ${isSelected ? 'text-white/80' : 'text-slate-400'}`}>
                            {tab.description}
                          </div>
                        </div>
                      </button>
                    );
                  })}

                  {/* Lock Vault button if security is armed */}
                  {settings.enabled && (settings.pinHash || settings.credentialId) && (
                    <button
                      type="button"
                      onClick={() => {
                        setIsMoreMenuOpen(false);
                        lockApp();
                      }}
                      className="w-full mt-1 flex items-center gap-3 p-2.5 rounded-2xl text-left bg-emerald-500/10 hover:bg-emerald-500/20 text-emerald-600 dark:text-emerald-400 font-bold transition-all cursor-pointer border border-emerald-500/20"
                    >
                      <div className="w-8 h-8 rounded-xl bg-emerald-500/20 text-emerald-600 dark:text-emerald-400 flex items-center justify-center flex-shrink-0">
                        <Lock size={15} />
                      </div>
                      <div className="flex-1 min-w-0">
                        <div className="text-xs font-bold truncate">Lock Vault Now</div>
                        <div className="text-[10px] text-emerald-500/80 truncate">
                          Face ID / Fingerprint / PIN
                        </div>
                      </div>
                    </button>
                  )}

                  {/* Mobile Direct Sign Out Button */}
                  {onLogoutRequest && (
                    <button
                      type="button"
                      onClick={() => {
                        setIsMoreMenuOpen(false);
                        onLogoutRequest();
                      }}
                      className="w-full mt-1 flex items-center gap-3 p-2.5 rounded-2xl text-left bg-rose-500/10 hover:bg-rose-500/20 text-rose-600 dark:text-rose-400 font-bold transition-all cursor-pointer border border-rose-500/25 shadow-xs"
                    >
                      <div className="w-8 h-8 rounded-xl bg-rose-500/20 text-rose-600 dark:text-rose-400 flex items-center justify-center flex-shrink-0">
                        <LogOut size={15} />
                      </div>
                      <div className="flex-1 min-w-0">
                        <div className="text-xs font-bold truncate">Sign Out</div>
                        <div className="text-[10px] text-rose-500/80 truncate">
                          End current session securely
                        </div>
                      </div>
                    </button>
                  )}
                  </motion.div>
                </>
              )}
            </AnimatePresence>
          </div>
        </div>
      </div>

      {/* 
        =========================================================
        2. TABLET & DESKTOP FULL NAVIGATION BAR (>= md screens)
        Optimized for 768px (iPads, Surface, Tablets) up to 4K Displays
        Displays all 8 tabs with icons and smooth spring indicators
        =========================================================
      */}
      <div className="hidden md:flex pointer-events-auto rounded-3xl os-liquid-dock liquid-glass-specular px-3 py-2 items-center gap-1 max-w-4xl w-full justify-between">
        {/* Left 4 Desktop/Tablet tabs */}
        <div className="flex items-center gap-1">
          {allDesktopTabs.slice(0, 4).map(item => {
            const Icon = item.icon;
            const isActive = currentTab === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => onSelectTab(item.id)}
                className={`android-ripple relative px-3 py-1.5 rounded-2xl flex flex-col items-center justify-center transition-colors cursor-pointer min-h-[44px] ${
                  isActive
                    ? 'text-emerald-700 dark:text-emerald-400 font-bold'
                    : 'text-slate-500 dark:text-slate-400 hover:text-slate-800 dark:hover:text-slate-200'
                }`}
              >
                {isActive && (
                  <motion.div
                    layoutId="active-tab-indicator-desktop"
                    transition={{ type: 'spring', stiffness: 450, damping: 35 }}
                    className="absolute inset-0 rounded-2xl os-liquid-pill -z-10"
                  />
                )}
                <Icon size={18} className={isActive ? 'stroke-[2.5]' : 'stroke-[1.8]'} />
                <span className="text-[10px] mt-0.5 whitespace-nowrap">{item.label}</span>
              </button>
            );
          })}
        </div>

        {/* Center Quick Action Floating Button */}
        <div className="relative -top-4 flex-shrink-0 mx-2">
          <QuickAddRadialMenu
            onOpenGiveModal={onOpenGiveModal}
            onOpenReturnModal={onOpenReturnModal}
            onOpenAddPersonModal={onOpenAddPersonModal}
            onOpenScanQrModal={onOpenScanQrModal}
          />
        </div>

        {/* Right Desktop/Tablet tabs + More button */}
        <div className="flex items-center gap-1" ref={desktopMoreRef}>
          {allDesktopTabs.slice(4).map(item => {
            const Icon = item.icon;
            const isActive = currentTab === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => onSelectTab(item.id)}
                className={`android-ripple relative px-2.5 py-1.5 rounded-2xl flex flex-col items-center justify-center transition-colors cursor-pointer min-h-[44px] ${
                  isActive
                    ? 'text-emerald-700 dark:text-emerald-400 font-bold'
                    : 'text-slate-500 dark:text-slate-400 hover:text-slate-800 dark:hover:text-slate-200'
                }`}
              >
                {isActive && (
                  <motion.div
                    layoutId="active-tab-indicator-desktop"
                    transition={{ type: 'spring', stiffness: 450, damping: 35 }}
                    className="absolute inset-0 rounded-2xl os-liquid-pill -z-10"
                  />
                )}
                <div className="relative">
                  <Icon size={18} className={isActive ? 'stroke-[2.5]' : 'stroke-[1.8]'} />
                  {item.id === 'reminders' && totalBadgeCount > 0 && (
                    <span
                      aria-label={`${totalBadgeCount} pending reminders`}
                      className={`absolute -top-1.5 -right-2 px-1 min-w-[15px] h-[15px] rounded-full text-[9px] font-black text-white flex items-center justify-center border border-white dark:border-slate-900 shadow-sm ${
                        overdueCount > 0
                          ? 'bg-rose-600 animate-pulse'
                          : 'bg-amber-500'
                      }`}
                    >
                      {totalBadgeCount > 99 ? '99+' : totalBadgeCount}
                    </span>
                  )}
                </div>
                <span className="text-[10px] mt-0.5 whitespace-nowrap">{item.label}</span>
              </button>
            );
          })}

          {/* Desktop More Action Button */}
          <div className="relative">
            <button
              type="button"
              onClick={() => setIsDesktopMoreOpen(prev => !prev)}
              aria-expanded={isDesktopMoreOpen}
              aria-label="More Quick Tools"
              className={`android-ripple relative px-2.5 py-1.5 rounded-2xl flex flex-col items-center justify-center transition-colors cursor-pointer min-h-[44px] ${
                isDesktopMoreOpen
                  ? 'text-emerald-700 dark:text-emerald-400 font-bold'
                  : 'text-slate-500 dark:text-slate-400 hover:text-slate-800 dark:hover:text-slate-200'
              }`}
            >
              {isDesktopMoreOpen && (
                <div className="absolute inset-0 rounded-2xl os-liquid-pill -z-10" />
              )}
              <MoreHorizontal size={18} className={isDesktopMoreOpen ? 'stroke-[2.5]' : 'stroke-[1.8]'} />
              <span className="text-[10px] mt-0.5 whitespace-nowrap">More</span>
            </button>

            <AnimatePresence>
              {isDesktopMoreOpen && (
                <motion.div
                  initial={{ opacity: 0, y: 15, scale: 0.95 }}
                  animate={{ opacity: 1, y: 0, scale: 1 }}
                  exit={{ opacity: 0, y: 15, scale: 0.95 }}
                  transition={{ type: 'spring', stiffness: 450, damping: 30 }}
                  className="absolute bottom-16 right-0 w-64 max-h-[70vh] overflow-y-auto p-2 rounded-3xl liquid-glass-floating border border-white/80 dark:border-white/20 shadow-2xl z-[60] space-y-1 bg-white/95 dark:bg-slate-900/95 backdrop-blur-xl"
                >
                  <div className="px-3 py-1.5 border-b border-black/5 dark:border-white/10 flex items-center justify-between">
                    <span className="text-[11px] font-bold uppercase tracking-wider text-slate-400">
                      Quick Tools
                    </span>
                    <span className="text-[10px] font-semibold px-2 py-0.5 rounded-full bg-emerald-500/10 text-emerald-700 dark:text-emerald-400">
                      v6.5.0
                    </span>
                  </div>

                  {onOpenScanQrModal && (
                    <button
                      type="button"
                      onClick={() => {
                        setIsDesktopMoreOpen(false);
                        onOpenScanQrModal();
                      }}
                      className="w-full flex items-center gap-3 p-2.5 rounded-2xl text-left bg-emerald-500/10 hover:bg-emerald-500/20 text-emerald-700 dark:text-emerald-300 font-bold transition-all cursor-pointer border border-emerald-500/20"
                    >
                      <div className="w-8 h-8 rounded-xl bg-emerald-600 text-white flex items-center justify-center flex-shrink-0">
                        <QrCode size={16} />
                      </div>
                      <div className="flex-1 min-w-0">
                        <div className="text-xs font-bold truncate">Scan QR Code</div>
                        <div className="text-[10px] text-slate-500 dark:text-slate-400 truncate">
                          Camera deep-link &amp; UPI scanner
                        </div>
                      </div>
                    </button>
                  )}

                  {onOpenAiDrawer && (
                    <button
                      type="button"
                      onClick={() => {
                        setIsDesktopMoreOpen(false);
                        onOpenAiDrawer();
                      }}
                      className="w-full flex items-center gap-3 p-2.5 rounded-2xl text-left bg-blue-500/10 hover:bg-blue-500/20 text-blue-700 dark:text-blue-300 font-bold transition-all cursor-pointer border border-blue-500/20"
                    >
                      <div className="w-8 h-8 rounded-xl bg-gradient-to-tr from-blue-600 to-indigo-600 text-white flex items-center justify-center flex-shrink-0">
                        <Sparkles size={15} />
                      </div>
                      <div className="flex-1 min-w-0">
                        <div className="text-xs font-bold truncate">AI Financial Advisor</div>
                        <div className="text-[10px] text-slate-500 dark:text-slate-400 truncate">
                          Ask debt &amp; recovery questions
                        </div>
                      </div>
                    </button>
                  )}

                  {onOpenAndroidInstall && (
                    <button
                      type="button"
                      onClick={() => {
                        setIsDesktopMoreOpen(false);
                        onOpenAndroidInstall();
                      }}
                      className="w-full flex items-center gap-3 p-2.5 rounded-2xl text-left bg-indigo-500/10 hover:bg-indigo-500/20 text-indigo-700 dark:text-indigo-300 font-bold transition-all cursor-pointer border border-indigo-500/20"
                    >
                      <div className="w-8 h-8 rounded-xl bg-indigo-600 text-white flex items-center justify-center flex-shrink-0">
                        <Smartphone size={15} />
                      </div>
                      <div className="flex-1 min-w-0">
                        <div className="text-xs font-bold truncate">Android APK &amp; AAB</div>
                        <div className="text-[10px] text-slate-500 dark:text-slate-400 truncate">
                          Download signed APK &amp; AAB
                        </div>
                      </div>
                    </button>
                  )}

                  {settings.enabled && (settings.pinHash || settings.credentialId) && (
                    <button
                      type="button"
                      onClick={() => {
                        setIsDesktopMoreOpen(false);
                        lockApp();
                      }}
                      className="w-full flex items-center gap-3 p-2.5 rounded-2xl text-left bg-emerald-500/10 hover:bg-emerald-500/20 text-emerald-600 dark:text-emerald-400 font-bold transition-all cursor-pointer border border-emerald-500/20"
                    >
                      <div className="w-8 h-8 rounded-xl bg-emerald-500/20 text-emerald-600 dark:text-emerald-400 flex items-center justify-center flex-shrink-0">
                        <Lock size={15} />
                      </div>
                      <div className="flex-1 min-w-0">
                        <div className="text-xs font-bold truncate">Lock Vault Now</div>
                        <div className="text-[10px] text-emerald-500/80 truncate">PIN / Biometric protection</div>
                      </div>
                    </button>
                  )}

                  {onLogoutRequest && (
                    <button
                      type="button"
                      onClick={() => {
                        setIsDesktopMoreOpen(false);
                        onLogoutRequest();
                      }}
                      className="w-full flex items-center gap-3 p-2.5 rounded-2xl text-left bg-rose-500/10 hover:bg-rose-500/20 text-rose-600 dark:text-rose-400 font-bold transition-all cursor-pointer border border-rose-500/20"
                    >
                      <div className="w-8 h-8 rounded-xl bg-rose-500/20 text-rose-600 dark:text-rose-400 flex items-center justify-center flex-shrink-0">
                        <LogOut size={15} />
                      </div>
                      <div className="flex-1 min-w-0">
                        <div className="text-xs font-bold truncate">Sign Out</div>
                        <div className="text-[10px] text-rose-500/80 truncate">End session securely</div>
                      </div>
                    </button>
                  )}
                </motion.div>
              )}
            </AnimatePresence>
          </div>
        </div>
      </div>
    </nav>
  );
};
