import React, { useState, useEffect, Suspense, lazy, useCallback } from 'react';
import { motion, AnimatePresence } from 'motion/react';
import { Loader2, Sparkles } from 'lucide-react';
import { Person, Transaction, TransactionType } from './types';
import { AuthProvider, useAuth } from './context/AuthContext';
import { ThemeProvider } from './context/ThemeContext';
import { ToastProvider } from './context/ToastContext';
import { CurrencyProvider } from './context/CurrencyContext';
import { BudgetProvider } from './context/BudgetContext';
import { SyncProvider, useSync } from './context/SyncContext';
import { BiometricAuthProvider, useBiometricAuth } from './context/BiometricAuthContext';
import { PerformanceProvider } from './context/PerformanceContext';
import { AppUpdateProvider } from './context/AppUpdateContext';
import { AppUpdateBanner } from './components/update/AppUpdateBanner';
import { AppUpdateModal } from './components/update/AppUpdateModal';
import { BudgetAlertBanner } from './components/budget/BudgetAlertBanner';
import { LoginPage } from './pages/LoginPage';
import { DashboardPage } from './pages/DashboardPage';
import { PeoplePage } from './pages/PeoplePage';
import { TransactionsPage } from './pages/TransactionsPage';
import { PublicLedgerSharePage } from './pages/PublicLedgerSharePage';

const MonthlySummaryPage = lazy(() => import('./pages/MonthlySummaryPage').then(m => ({ default: m.MonthlySummaryPage })));
const YearlySummaryPage = lazy(() => import('./pages/YearlySummaryPage').then(m => ({ default: m.YearlySummaryPage })));
const ReportsPage = lazy(() => import('./pages/ReportsPage').then(m => ({ default: m.ReportsPage })));
const RemindersPage = lazy(() => import('./pages/RemindersPage').then(m => ({ default: m.RemindersPage })));
const SettingsPage = lazy(() => import('./pages/SettingsPage').then(m => ({ default: m.SettingsPage })));
const ShoppingGroceriesPage = lazy(() => import('./pages/ShoppingGroceriesPage').then(m => ({ default: m.ShoppingGroceriesPage })));
import { Navbar } from './components/layout/Navbar';
import { MobileTopSectionBar } from './components/layout/MobileTopSectionBar';
import { BottomNavigation, TabType } from './components/layout/BottomNavigation';
import { AddTransactionModal } from './components/AddTransactionModal';
import { AddPersonModal } from './components/AddPersonModal';
import { ReminderModal } from './components/ReminderModal';
import { AiFinancialChatDrawer } from './components/AiFinancialChatDrawer';
import { AppWalkthroughModal } from './components/onboarding/AppWalkthroughModal';
import { LogoutAnimationModal } from './components/auth/LogoutAnimationModal';
import { BiometricLockScreen } from './components/auth/BiometricLockScreen';
import { DataIntegrityModal } from './components/DataIntegrityModal';
import { DeviceFrameSimulator, DeviceMode } from './components/mobile/DeviceFrameSimulator';
import { OfflineIndicator } from './components/mobile/OfflineIndicator';
import { Offline404Page } from './components/network/Offline404Page';
import { ConfirmDialog } from './components/ui/ConfirmDialog';
import { AppSplashScreen } from './components/common/AppSplashScreen';
import { NotificationCenterDrawer, useAdminNotificationsSync } from './components/notifications/NotificationCenterDrawer';
import { MobileAppShowcaseModal } from './components/mobile/MobileAppShowcaseModal';
import { QrScannerModal } from './components/qr/QrScannerModal';
import { ShareSheetModal } from './components/ui/ShareSheetModal';
import { getShareOrigin } from './lib/api';

const PENDING_DEEP_LINK_KEY = 'ff_pending_deep_link';

function parseIncomingRoute(rawUrl: string): {
  kind: 'share' | 'pay' | 'tab' | 'notifications' | 'invite' | 'return_action' | null;
  value?: string;
  personId?: string;
  amount?: string;
  notes?: string;
} {
  try {
    let normalized = rawUrl.trim();
    if (!normalized) return { kind: null };
    if (normalized.startsWith('financialfree://')) {
      normalized = 'https://financialfree.vercel.app/' + normalized.replace(/^financialfree:\/\//, '').replace(/^\/+/, '');
    } else if (normalized.startsWith('/')) {
      normalized = 'https://financialfree.vercel.app' + normalized;
    }

    const parsed = new URL(normalized);
    const params = parsed.searchParams;
    const path = parsed.pathname.toLowerCase();

    const fromQueryShare = params.get('share') || params.get('s');
    if (fromQueryShare) return { kind: 'share', value: fromQueryShare.trim() };

    const fromQueryPay = params.get('pay') || params.get('ref');
    if (fromQueryPay) return { kind: 'pay', value: fromQueryPay.trim() };

    if (params.get('action') === 'return') {
      return {
        kind: 'return_action',
        personId: params.get('personId') || undefined,
        amount: params.get('amount') || undefined,
        notes: params.get('notes') || undefined
      };
    }

    if (path.startsWith('/share/') || path.startsWith('/shared/')) {
      const id = parsed.pathname.replace(/^\/(share|shared)\//i, '').split('/')[0]?.trim();
      if (id) return { kind: 'share', value: id };
    }

    if (path.startsWith('/pay/') || path.startsWith('/request/')) {
      const ref = parsed.pathname.replace(/^\/(pay|request)\//i, '').split('/')[0]?.trim();
      if (ref) return { kind: 'pay', value: ref };
    }

    if (path.startsWith('/tx/') || path.startsWith('/transactions')) {
      return { kind: 'tab', value: 'transactions' };
    }
    if (path.startsWith('/records/') || path.startsWith('/people')) {
      const pid = parsed.pathname.replace(/^\/(records|people)\/?/i, '').split('/')[0]?.trim();
      return { kind: 'tab', value: 'people', personId: pid || undefined };
    }
    if (path.startsWith('/reminders')) return { kind: 'tab', value: 'reminders' };
    if (path.startsWith('/account') || path.startsWith('/settings')) return { kind: 'tab', value: 'settings' };
    if (path.startsWith('/shopping')) return { kind: 'tab', value: 'shopping' };
    if (path.startsWith('/reports')) return { kind: 'tab', value: 'reports' };
    if (path.startsWith('/notifications')) return { kind: 'notifications' };
    if (path.startsWith('/invite')) return { kind: 'invite' };

    const hash = parsed.hash || '';
    if (hash.includes('/share/')) {
      const id = hash.split('/share/')[1]?.split('?')[0]?.split('/')[0]?.trim();
      if (id) return { kind: 'share', value: id };
    }
    if (hash.includes('/pay/')) {
      const ref = hash.split('/pay/')[1]?.split('?')[0]?.split('/')[0]?.trim();
      if (ref) return { kind: 'pay', value: ref };
    }

    const segment = parsed.pathname.replace(/^\//, '').split('/')[0]?.trim();
    if (
      segment &&
      /^[a-z0-9_-]{8,36}$/i.test(segment) &&
      !['login', 'register', 'dashboard', 'settings', 'reports', 'people', 'transactions', 'shopping', 'api', 'assets', '404', 'offline', 'invite', 'account', 'notifications'].includes(segment.toLowerCase())
    ) {
      return { kind: 'share', value: segment };
    }
  } catch {}
  return { kind: null };
}

const MainApp: React.FC = () => {
  const { isAuthenticated, isLoading, logout, verifyEmailByLink } = useAuth();
  const { isLocked } = useBiometricAuth();
  const { runIntegrityCheck } = useSync();
  const [currentTab, setCurrentTab] = useState<TabType>('dashboard');
  const [selectedPersonId, setSelectedPersonId] = useState<string | null>(null);
  const [deviceMode, setDeviceMode] = useState<DeviceMode>('responsive');
  const [initialResetParams, setInitialResetParams] = useState<{ email: string; resetToken: string } | null>(() => {
    try {
      const params = new URLSearchParams(window.location.search);
      const resetToken = params.get('resetToken');
      const email = params.get('email') || '';
      if (resetToken) {
        return { email, resetToken };
      }
    } catch {}
    return null;
  });

  const {
    notifications: adminNotifs,
    unreadCount: unreadAdminNotifCount,
    isLoading: isLoadingAdminNotifs,
    refresh: refreshAdminNotifs,
    markAsRead: markAdminNotifRead
  } = useAdminNotificationsSync();
  const [isNotifDrawerOpen, setIsNotifDrawerOpen] = useState(false);
  const [isAndroidShowcaseOpen, setIsAndroidShowcaseOpen] = useState(false);
  const [isInviteShareOpen, setIsInviteShareOpen] = useState(false);

  const initialParsed = typeof window !== 'undefined' ? parseIncomingRoute(window.location.href) : { kind: null };
  const [publicShareId, setPublicShareId] = useState<string | null>(
    initialParsed.kind === 'share' ? (initialParsed.value || null) : null
  );
  const [paymentRequestRef, setPaymentRequestRef] = useState<string | null>(
    initialParsed.kind === 'pay' ? (initialParsed.value || null) : null
  );

  // 404 / Connection Interrupted (Internet Loss) view state
  const [show404Page, setShow404Page] = useState<boolean>(() => {
    try {
      const path = window.location.pathname.toLowerCase();
      const hash = window.location.hash.toLowerCase();
      const params = new URLSearchParams(window.location.search);
      return (
        path === '/404' ||
        path.startsWith('/404') ||
        path === '/offline' ||
        path.startsWith('/offline') ||
        hash.includes('404') ||
        hash.includes('offline') ||
        params.get('error') === '404' ||
        params.get('page') === '404'
      );
    } catch {
      return false;
    }
  });

  // Listen for global custom event to trigger 404 view, and handle offline button touches
  useEffect(() => {
    const handleShow404 = () => setShow404Page(true);
    window.addEventListener('financialfree_show_404', handleShow404);

    // If network is offline and user touches/clicks any button or action, automatically show 404 errors page
    const handleGlobalOfflineClick = (e: MouseEvent | TouchEvent) => {
      if (typeof navigator !== 'undefined' && !navigator.onLine && !show404Page) {
        const target = e.target as HTMLElement | null;
        if (!target) return;
        // Elements with data-allow-offline are exempt (e.g. dismissing 5s toast, theme toggle, offline indicator close)
        if (target.closest('[data-allow-offline="true"]')) return;
        const clickable = target.closest('button, a, [role="button"], input[type="submit"], input[type="button"]');
        if (clickable) {
          setShow404Page(true);
        }
      }
    };

    document.addEventListener('click', handleGlobalOfflineClick, true);

    return () => {
      window.removeEventListener('financialfree_show_404', handleShow404);
      document.removeEventListener('click', handleGlobalOfflineClick, true);
    };
  }, [show404Page]);

  // App Walkthrough state (opened when clicked via Help / Tour button)
  const [isWalkthroughOpen, setIsWalkthroughOpen] = useState(false);

  // Logout state
  const [isLoggingOut, setIsLoggingOut] = useState(false);
  const [isLogoutConfirmOpen, setIsLogoutConfirmOpen] = useState(false);

  // Modals state
  const [isTxModalOpen, setIsTxModalOpen] = useState(false);
  const [txModalType, setTxModalType] = useState<TransactionType>('given');
  const [txModalPersonId, setTxModalPersonId] = useState<string | undefined>(undefined);
  const [txModalInitialAmount, setTxModalInitialAmount] = useState<string | undefined>(undefined);
  const [txModalInitialNotes, setTxModalInitialNotes] = useState<string | undefined>(undefined);
  const [editTx, setEditTx] = useState<Transaction | null>(null);

  const [isPersonModalOpen, setIsPersonModalOpen] = useState(false);
  const [editPerson, setEditPerson] = useState<Person | null>(null);
  const [scannedPersonDraft, setScannedPersonDraft] = useState<{ name: string; phone?: string } | null>(null);

  const [isReminderModalOpen, setIsReminderModalOpen] = useState(false);
  const [reminderPersonId, setReminderPersonId] = useState<string | undefined>(undefined);

  const [isAiDrawerOpen, setIsAiDrawerOpen] = useState(false);
  const [isQrScannerOpen, setIsQrScannerOpen] = useState(false);

  // Refresh trigger for components
  const [refreshKey, setRefreshKey] = useState(0);

  // Automated Data Integrity Check on App Load (Quiet Background Auto-Sync, Zero Interruption)
  useEffect(() => {
    if (isAuthenticated) {
      // Trigger automated quiet integrity check on app load to auto-reconcile without popping up any modals
      const timer = setTimeout(() => {
        runIntegrityCheck(false);
      }, 1500);

      return () => clearTimeout(timer);
    }
  }, [isAuthenticated, runIntegrityCheck]);

  // Reconciled listener
  useEffect(() => {
    const handleReconciled = () => {
      setRefreshKey(k => k + 1);
    };
    window.addEventListener('financialfree_data_reconciled', handleReconciled);
    return () => window.removeEventListener('financialfree_data_reconciled', handleReconciled);
  }, []);

  // Email Verification & Password Reset Link Listener (?verifyEmailToken=... / ?resetToken=...)
  useEffect(() => {
    try {
      const params = new URLSearchParams(window.location.search);
      const verifyToken = params.get('verifyEmailToken');
      const resetToken = params.get('resetToken');
      const linkEmail = params.get('email') || undefined;

      if (verifyToken) {
        verifyEmailByLink(verifyToken, linkEmail);
        window.history.replaceState({}, document.title, window.location.pathname);
      } else if (resetToken) {
        setInitialResetParams({ email: linkEmail || '', resetToken });
        window.history.replaceState({}, document.title, window.location.pathname);
      }
    } catch (e) {
      console.warn('Failed to parse auth link params:', e);
    }
  }, [verifyEmailByLink]);

  const applyDeepLink = useCallback((rawUrl: string) => {
    const parsed = parseIncomingRoute(rawUrl);
    if (!parsed.kind) return;

    if (parsed.kind === 'share' && parsed.value) {
      setPaymentRequestRef(null);
      setPublicShareId(parsed.value);
      return;
    }
    if (parsed.kind === 'pay' && parsed.value) {
      setPublicShareId(null);
      setPaymentRequestRef(parsed.value);
      return;
    }

    // Protected routes require authenticated session — preserve intended destination if signed out
    if (!isAuthenticated) {
      try {
        sessionStorage.setItem(PENDING_DEEP_LINK_KEY, rawUrl);
      } catch {}
      return;
    }

    setPublicShareId(null);
    setPaymentRequestRef(null);

    if (parsed.kind === 'tab' && parsed.value) {
      setCurrentTab(parsed.value as TabType);
      setSelectedPersonId(parsed.personId || null);
    } else if (parsed.kind === 'notifications') {
      setIsNotifDrawerOpen(true);
    } else if (parsed.kind === 'invite') {
      setIsInviteShareOpen(true);
    } else if (parsed.kind === 'return_action') {
      setTxModalType('returned');
      setTxModalPersonId(parsed.personId);
      setTxModalInitialAmount(parsed.amount);
      setTxModalInitialNotes(parsed.notes);
      setEditTx(null);
      setIsTxModalOpen(true);
    }
  }, [isAuthenticated]);

  // Capture initial protected deep link + listen for native Android App Links (onCreate/onNewIntent)
  useEffect(() => {
    if (typeof window !== 'undefined') {
      const currentParsed = parseIncomingRoute(window.location.href);
      if (
        currentParsed.kind &&
        currentParsed.kind !== 'share' &&
        currentParsed.kind !== 'pay'
      ) {
        if (!isAuthenticated) {
          try {
            sessionStorage.setItem(PENDING_DEEP_LINK_KEY, window.location.href);
          } catch {}
        } else {
          applyDeepLink(window.location.href);
          window.history.replaceState({}, document.title, '/');
        }
      }
    }

    const handleNativeDeepLink = (e: Event) => {
      const url = (e as CustomEvent)?.detail?.url;
      if (typeof url === 'string' && url) {
        applyDeepLink(url);
      }
    };

    window.addEventListener('financialfree_deep_link', handleNativeDeepLink as EventListener);
    return () => window.removeEventListener('financialfree_deep_link', handleNativeDeepLink as EventListener);
  }, [isAuthenticated, applyDeepLink]);

  // Restore pending deep link immediately after successful login
  useEffect(() => {
    if (!isAuthenticated) return;
    try {
      const pendingUrl = sessionStorage.getItem(PENDING_DEEP_LINK_KEY);
      if (pendingUrl) {
        sessionStorage.removeItem(PENDING_DEEP_LINK_KEY);
        applyDeepLink(pendingUrl);
        if (window.location.pathname !== '/') {
          window.history.replaceState({}, document.title, '/');
        }
      }
    } catch {}
  }, [isAuthenticated, applyDeepLink]);

  if (isLoading) {
    return (
      <div className="min-h-screen flex flex-col items-center justify-center gap-3">
        <Loader2 className="animate-spin text-emerald-500" size={32} />
        <span className="text-sm font-medium text-slate-500">Loading FinancialFree...</span>
      </div>
    );
  }

  if (show404Page) {
    return (
      <Offline404Page
        onRetrySuccess={() => {
          setShow404Page(false);
          window.history.pushState({}, '', '/');
        }}
        onCloseOrBack={() => {
          setShow404Page(false);
          window.history.pushState({}, '', '/');
        }}
      />
    );
  }

  if (publicShareId || paymentRequestRef) {
    return (
      <PublicLedgerSharePage
        shareId={publicShareId || undefined}
        paymentRequestRef={paymentRequestRef || undefined}
        onBackToApp={() => {
          setPublicShareId(null);
          setPaymentRequestRef(null);
          window.history.pushState({}, '', '/');
        }}
      />
    );
  }

  if (!isAuthenticated) {
    return (
      <>
        <LoginPage
          onOpenWalkthrough={() => setIsWalkthroughOpen(true)}
          initialResetParams={initialResetParams}
          onClearInitialResetParams={() => setInitialResetParams(null)}
        />
        <AppWalkthroughModal
          isOpen={isWalkthroughOpen}
          onClose={() => {
            setIsWalkthroughOpen(false);
            localStorage.setItem('financialfree_walkthrough_seen', 'true');
          }}
          onProceedToLogin={() => {
            setIsWalkthroughOpen(false);
            localStorage.setItem('financialfree_walkthrough_seen', 'true');
          }}
        />
      </>
    );
  }

  const handleOpenGiveModal = (personId?: string) => {
    setEditTx(null);
    setTxModalType('given');
    setTxModalPersonId(personId);
    setIsTxModalOpen(true);
  };

  const handleOpenReturnModal = (personId?: string, amount?: string, notes?: string) => {
    setEditTx(null);
    setTxModalType('returned');
    setTxModalPersonId(personId);
    setTxModalInitialAmount(amount);
    setTxModalInitialNotes(notes);
    setIsTxModalOpen(true);
  };

  const handleEditTransaction = (tx: Transaction) => {
    setEditTx(tx);
    setTxModalType(tx.transaction_type);
    setTxModalPersonId(tx.person_id);
    setIsTxModalOpen(true);
  };

  const handleOpenAddPerson = (personToEdit?: Person) => {
    setEditPerson(personToEdit || null);
    setIsPersonModalOpen(true);
  };

  const handleOpenReminder = (personId?: string) => {
    setReminderPersonId(personId);
    setIsReminderModalOpen(true);
  };

  return (
    <DeviceFrameSimulator
      deviceMode={deviceMode}
      onChangeDeviceMode={setDeviceMode}
    >
      <div className="min-h-screen flex flex-col selection:bg-blue-500 selection:text-white relative">
        {/* Top Navigation */}
        <Navbar
          onOpenAiDrawer={() => setIsAiDrawerOpen(true)}
          onNavigateTab={tab => {
            setSelectedPersonId(null);
            setCurrentTab(tab);
          }}
          currentTab={currentTab}
          onOpenWalkthrough={() => setIsWalkthroughOpen(true)}
          onLogoutRequest={() => setIsLoggingOut(true)}
          onOpenNotifications={() => setIsNotifDrawerOpen(true)}
          unreadAdminNotifCount={unreadAdminNotifCount}
          onOpenAndroidInstall={() => setIsAndroidShowcaseOpen(true)}
          currentDeviceMode={deviceMode}
          onSelectDeviceMode={setDeviceMode}
        />

        {/* Mobile Top Features Bar with Liquid-Glass Effects and Moving Section Indicator */}
        <MobileTopSectionBar
          currentTab={currentTab}
          onSelectTab={tab => {
            setSelectedPersonId(null);
            setCurrentTab(tab);
          }}
        />

        {/* Main Content Area */}
        <main className="flex-1 max-w-7xl w-full mx-auto px-3 sm:px-6 pt-3 sm:pt-4 pb-32 md:pb-24">
          {/* Over-The-Air Software Update Notification Banner with Live File Analysis */}
          <AppUpdateBanner className="mb-3" />

          {/* Budget In-App Alert Banner */}
          <BudgetAlertBanner className="mb-4" />

          <AnimatePresence mode="wait">
            <motion.div
              key={currentTab + (selectedPersonId || '') + refreshKey}
              initial={{ opacity: 0, y: 12, scale: 0.992 }}
              animate={{ opacity: 1, y: 0, scale: 1 }}
              exit={{ opacity: 0, y: -8, scale: 0.992 }}
              transition={{ duration: 0.24, ease: [0.16, 1, 0.3, 1] }}
            >
              <Suspense
                fallback={
                  <div className="p-8 rounded-3xl liquid-glass-primary border border-slate-200/60 dark:border-white/10 flex items-center justify-center gap-3">
                    <Loader2 className="animate-spin text-emerald-500" size={22} />
                    <span className="text-xs font-semibold text-slate-500">Loading view...</span>
                  </div>
                }
              >
                {currentTab === 'dashboard' && (
                  <DashboardPage
                    onNavigateToPeople={() => setCurrentTab('people')}
                    onNavigateToTransactions={() => setCurrentTab('transactions')}
                    onNavigateToShopping={() => setCurrentTab('shopping')}
                    onOpenGiveModal={handleOpenGiveModal}
                    onOpenReturnModal={handleOpenReturnModal}
                    onOpenAddPersonModal={() => handleOpenAddPerson()}
                    onOpenReminderModal={handleOpenReminder}
                    onOpenAiDrawer={() => setIsAiDrawerOpen(true)}
                  />
                )}

                {currentTab === 'people' && (
                  <PeoplePage
                    selectedPersonId={selectedPersonId}
                    onClearSelectedPerson={() => setSelectedPersonId(null)}
                    onOpenGiveModal={handleOpenGiveModal}
                    onOpenReturnModal={handleOpenReturnModal}
                    onOpenAddPersonModal={handleOpenAddPerson}
                    onOpenReminderModal={handleOpenReminder}
                    onOpenAiDrawer={() => setIsAiDrawerOpen(true)}
                    onOpenScanQrModal={() => setIsQrScannerOpen(true)}
                  />
                )}

                {currentTab === 'transactions' && (
                  <TransactionsPage
                    onOpenGiveModal={() => handleOpenGiveModal()}
                    onOpenReturnModal={() => handleOpenReturnModal()}
                    onEditTransaction={handleEditTransaction}
                  />
                )}

                {currentTab === 'shopping' && <ShoppingGroceriesPage />}

                {currentTab === 'monthly' && <MonthlySummaryPage />}

                {currentTab === 'yearly' && <YearlySummaryPage />}

                {currentTab === 'reports' && <ReportsPage />}

                {currentTab === 'reminders' && (
                  <RemindersPage onOpenReminderModal={() => handleOpenReminder()} />
                )}

                {currentTab === 'settings' && (
                  <SettingsPage
                    onOpenWalkthrough={() => setIsWalkthroughOpen(true)}
                    onOpenAiDrawer={() => setIsAiDrawerOpen(true)}
                    onLogoutRequest={() => setIsLogoutConfirmOpen(true)}
                    currentDeviceMode={deviceMode}
                    onSelectDeviceMode={setDeviceMode}
                  />
                )}
              </Suspense>
            </motion.div>
          </AnimatePresence>
        </main>

        {/* Floating AI Agent Trigger Button (Right Side) */}
        <motion.button
          whileHover={{ scale: 1.06, y: -2 }}
          whileTap={{ scale: 0.95 }}
          onClick={() => setIsAiDrawerOpen(true)}
          className="fixed bottom-[88px] md:bottom-24 right-3 sm:right-6 z-40 flex items-center gap-1.5 sm:gap-2 px-3 sm:px-3.5 py-2 sm:py-2.5 rounded-2xl bg-gradient-to-r from-blue-600 via-indigo-600 to-teal-500 text-white font-semibold text-xs shadow-xl shadow-blue-500/25 cursor-pointer border border-white/20 backdrop-blur-md"
          title="Open FinancialFree AI Agent"
        >
          <Sparkles size={14} className="animate-spin-slow shrink-0" />
          <span className="font-bold text-[11px] sm:text-xs">AI</span>
          <span className="hidden sm:inline font-semibold">Copilot</span>
          <span className="w-2 h-2 rounded-full bg-emerald-400 animate-pulse shrink-0"></span>
        </motion.button>

        {/* Floating Bottom Navigation Bar */}
        <BottomNavigation
          currentTab={currentTab}
          onSelectTab={tab => {
            setSelectedPersonId(null);
            setCurrentTab(tab);
          }}
          onOpenGiveModal={() => handleOpenGiveModal()}
          onOpenReturnModal={() => handleOpenReturnModal()}
          onOpenAddPersonModal={() => handleOpenAddPerson()}
          onOpenScanQrModal={() => setIsQrScannerOpen(true)}
          onOpenAiDrawer={() => setIsAiDrawerOpen(true)}
          onOpenAndroidInstall={() => setIsAndroidShowcaseOpen(true)}
          onLogoutRequest={() => setIsLogoutConfirmOpen(true)}
        />

        {/* Global Transaction Modal */}
        <AddTransactionModal
          isOpen={isTxModalOpen}
          onClose={() => {
            setIsTxModalOpen(false);
            setEditTx(null);
            setTxModalInitialAmount(undefined);
            setTxModalInitialNotes(undefined);
          }}
          onSuccess={() => setRefreshKey(k => k + 1)}
          initialType={txModalType}
          initialPersonId={txModalPersonId}
          initialAmount={txModalInitialAmount}
          initialNotes={txModalInitialNotes}
          editTransaction={editTx}
        />

        {/* Global Person Modal */}
        <AddPersonModal
          isOpen={isPersonModalOpen}
          onClose={() => {
            setIsPersonModalOpen(false);
            setEditPerson(null);
            setScannedPersonDraft(null);
          }}
          onSuccess={() => {
            setScannedPersonDraft(null);
            setRefreshKey(k => k + 1);
          }}
          editPerson={editPerson}
          initialFullName={scannedPersonDraft?.name}
          initialPhone={scannedPersonDraft?.phone}
        />

        {/* Global Reminder Modal */}
        <ReminderModal
          isOpen={isReminderModalOpen}
          onClose={() => {
            setIsReminderModalOpen(false);
            setReminderPersonId(undefined);
          }}
          onSuccess={() => setRefreshKey(k => k + 1)}
          initialPersonId={reminderPersonId}
        />

        {/* Global AI Chat Drawer */}
        <AiFinancialChatDrawer
          isOpen={isAiDrawerOpen}
          onClose={() => setIsAiDrawerOpen(false)}
        />

        {/* 3-Page Walkthrough Tour Modal (with Page-Turn Animations & Feature Highlights) */}
        <AppWalkthroughModal
          isOpen={isWalkthroughOpen}
          onClose={() => {
            setIsWalkthroughOpen(false);
            localStorage.setItem('financialfree_walkthrough_seen', 'true');
          }}
          onProceedToLogin={() => {
            setIsWalkthroughOpen(false);
            localStorage.setItem('financialfree_walkthrough_seen', 'true');
          }}
        />

        {/* Silent Background Sync & Local Phone Storage is Primary — No Interruption Modals */}

        {/* Global Sign Out Confirmation Dialog */}
        <ConfirmDialog
          isOpen={isLogoutConfirmOpen}
          onClose={() => setIsLogoutConfirmOpen(false)}
          onConfirm={() => {
            setIsLogoutConfirmOpen(false);
            setIsLoggingOut(true);
          }}
          title="Sign Out of FinancialFree?"
          message="FinancialFree v6.5.0 — Are you sure you want to sign out? Your records and settings are synced in your secure Cloud vault."
          confirmText="Yes, Sign Out"
          isDestructive={true}
        />

        {/* Logout Animation Transition Modal */}
        <LogoutAnimationModal
          isOpen={isLoggingOut}
          onFinished={() => {
            setIsLoggingOut(false);
            logout();
          }}
        />

        {/* Real-Time Connectivity Offline/Online Notification */}
        <OfflineIndicator onOpen404={() => setShow404Page(true)} />

        {/* Over-the-Air Software Update & Binary Verification Modal */}
        <AppUpdateModal />

        {/* Notification Center Drawer (Admin Alerts + APK Update Alerts) */}
        <NotificationCenterDrawer
          isOpen={isNotifDrawerOpen}
          onClose={() => setIsNotifDrawerOpen(false)}
          notifications={adminNotifs}
          isLoading={isLoadingAdminNotifs}
          onRefresh={refreshAdminNotifs}
          onMarkAsRead={markAdminNotifRead}
          onNavigateToReminders={() => {
            setIsNotifDrawerOpen(false);
            setCurrentTab('reminders');
          }}
          onNavigateScreen={(dest) => {
            setIsNotifDrawerOpen(false);
            applyDeepLink(dest);
          }}
        />

        {/* App Invite Share Sheet */}
        <ShareSheetModal
          isOpen={isInviteShareOpen}
          onClose={() => setIsInviteShareOpen(false)}
          title="Invite to FinancialFree v6.5.0"
          text="Track lending, repayments, shared ledgers, and instant UPI payment requests with FinancialFree:"
          url={`${getShareOrigin()}/invite`}
          badgeLabel="App Invitation Link"
        />

        {/* Android & Mobile App Install Showcase Modal */}
        <MobileAppShowcaseModal
          isOpen={isAndroidShowcaseOpen}
          onClose={() => setIsAndroidShowcaseOpen(false)}
          currentDeviceMode={deviceMode}
          onSelectDeviceMode={setDeviceMode}
        />

        {/* Global QR Code Scanner Modal */}
        <QrScannerModal
          isOpen={isQrScannerOpen}
          onClose={() => setIsQrScannerOpen(false)}
          onScannedReturnLink={(personId, amount, notes) => {
            handleOpenReturnModal(personId || undefined, amount, notes);
          }}
          onScannedContact={(name, phone) => {
            setEditPerson(null);
            setScannedPersonDraft({ name, phone });
            setIsPersonModalOpen(true);
          }}
        />

        {/* Biometric (WebAuthn) & Quick PIN Vault Lock Screen */}
        <AnimatePresence>
          {isLocked && <BiometricLockScreen />}
        </AnimatePresence>
      </div>
    </DeviceFrameSimulator>
  );
};

export function App() {
  const [showSplash, setShowSplash] = useState(true);

  return (
    <PerformanceProvider>
      <ThemeProvider>
        <ToastProvider>
          <AuthProvider>
            <SyncProvider>
              <CurrencyProvider>
                <BudgetProvider>
                  <AppUpdateProvider>
                    <BiometricAuthProvider>
                      <AnimatePresence>
                        {showSplash && (
                          <AppSplashScreen onComplete={() => setShowSplash(false)} />
                        )}
                      </AnimatePresence>
                      <MainApp />
                    </BiometricAuthProvider>
                  </AppUpdateProvider>
                </BudgetProvider>
              </CurrencyProvider>
            </SyncProvider>
          </AuthProvider>
        </ToastProvider>
      </ThemeProvider>
    </PerformanceProvider>
  );
}

export default App;
