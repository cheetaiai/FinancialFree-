import React, { useState } from 'react';
import { useAuth, PasswordResetAnalysisResult } from '../context/AuthContext';
import { motion, AnimatePresence } from 'motion/react';
import {
  Lock,
  Mail,
  ArrowRight,
  ShieldCheck,
  Compass,
  User as UserIcon,
  KeyRound,
  Eye,
  EyeOff,
  ShieldAlert,
  Shield,
  CheckCircle2,
  X,
  Sparkles,
  Clock,
  RefreshCw,
  Zap,
  Link2
} from 'lucide-react';
import { LiquidGlassCard } from '../components/ui/LiquidGlassCard';
import { LiquidButton } from '../components/ui/LiquidButton';
import { AppLogo } from '../components/common/AppLogo';
import { useToast } from '../context/ToastContext';
import { api } from '../lib/api';
import { AppUpdateModal } from '../components/update/AppUpdateModal';
import { useAppUpdate } from '../context/AppUpdateContext';

interface LoginPageProps {
  onOpenWalkthrough?: () => void;
  initialResetParams?: { email: string; resetToken: string } | null;
  onClearInitialResetParams?: () => void;
}

export const LoginPage: React.FC<LoginPageProps> = ({
  onOpenWalkthrough,
  initialResetParams,
  onClearInitialResetParams
}) => {
  const {
    login,
    register,
    claimInitialAdmin,
    adminSetupStatus,
    sendPasswordReset,
    loginWithGoogle,
    unauthorizedDomainInfo,
    clearUnauthorizedDomainError,
    authStatusMessage,
    isRedirecting
  } = useAuth();
  const { showToast } = useToast();
  const { hasUpdateAvailable, isUpdateInstalled, latestVersion } = useAppUpdate();

  const [authMode, setAuthMode] = useState<'login' | 'register'>('login');
  const [pendingDeepLinkPath] = useState<string | null>(() => {
    try {
      return sessionStorage.getItem('ff_pending_deep_link');
    } catch {
      return null;
    }
  });

  // Login form state
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);

  // Register form state
  const [regName, setRegName] = useState('');
  const [regEmail, setRegEmail] = useState('');
  const [regRole, setRegRole] = useState<'admin' | 'user'>('user');
  const [regAdminKey, setRegAdminKey] = useState('');
  const [regPassword, setRegPassword] = useState('');
  const [regConfirmPassword, setRegConfirmPassword] = useState('');
  const [showRegPassword, setShowRegPassword] = useState(false);

  // Loading states
  const [isLoading, setIsLoading] = useState(false);

  // First-time Admin Claim Setup state
  const [showAdminClaimForm, setShowAdminClaimForm] = useState(false);
  const [claimEmail, setClaimEmail] = useState('');
  const [claimPassword, setClaimPassword] = useState('');
  const [claimConfirmPassword, setClaimConfirmPassword] = useState('');

  React.useEffect(() => {
    if (adminSetupStatus?.requiresAdminClaim && adminSetupStatus.unclaimedAdminEmails.length > 0 && !claimEmail) {
      setClaimEmail(adminSetupStatus.unclaimedAdminEmails[0]);
    }
  }, [adminSetupStatus, claimEmail]);

  const handleClaimAdminSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (isLoading) return;
    if (!claimEmail.trim()) {
      showToast('Select an administrator email address.', 'error');
      return;
    }
    if (claimPassword.trim().length < 8) {
      showToast('Administrator password must be at least 8 characters long.', 'error');
      return;
    }
    if (claimPassword !== claimConfirmPassword) {
      showToast('Passwords do not match.', 'error');
      return;
    }
    setIsLoading(true);
    const ok = await claimInitialAdmin(claimEmail.trim(), claimPassword.trim());
    setIsLoading(false);
    if (ok) {
      setShowAdminClaimForm(false);
      setClaimPassword('');
      setClaimConfirmPassword('');
    }
  };

  // Forgot Password modal states
  const [isForgotModalOpen, setIsForgotModalOpen] = useState(false);
  const [forgotStep, setForgotStep] = useState<'request' | 'verify'>('request');
  const [forgotEmail, setForgotEmail] = useState('');
  const [forgotCode, setForgotCode] = useState('');
  const [forgotNewPassword, setForgotNewPassword] = useState('');
  const [forgotConfirmPassword, setForgotConfirmPassword] = useState('');
  const [isForgotLoading, setIsForgotLoading] = useState(false);
  const [generatedCodeHint, setGeneratedCodeHint] = useState<string | null>(null);
  const [activeResetToken, setActiveResetToken] = useState<string | null>(null);
  const [resetAnalysis, setResetAnalysis] = useState<PasswordResetAnalysisResult | null>(null);

  React.useEffect(() => {
    if (initialResetParams?.resetToken) {
      setForgotEmail(initialResetParams.email || '');
      setActiveResetToken(initialResetParams.resetToken);
      setForgotStep('verify');
      setIsForgotModalOpen(true);
      onClearInitialResetParams?.();
    }
  }, [initialResetParams, onClearInitialResetParams]);

  // Pending Admin Approval state
  const [pendingApprovalInfo, setPendingApprovalInfo] = useState<{
    name: string;
    email: string;
    submittedAt: string;
  } | null>(null);
  const [isCheckingApproval, setIsCheckingApproval] = useState(false);

  const handleCheckApprovalStatus = async () => {
    if (!pendingApprovalInfo?.email) return;
    try {
      setIsCheckingApproval(true);
      const res = await api.checkApprovalStatus(pendingApprovalInfo.email);
      if (res.status === 'approved') {
        showToast('🎉 Your account has been approved by the administrator! You can now sign in.', 'success');
        setEmail(pendingApprovalInfo.email);
        setPendingApprovalInfo(null);
        setAuthMode('login');
      } else if (res.status === 'rejected') {
        showToast('Your registration request was rejected by an administrator.', 'error');
      } else {
        showToast('Your registration is still awaiting administrator approval. Please check again shortly.', 'info');
      }
    } catch {
      showToast('Could not reach verification server. Please retry.', 'error');
    } finally {
      setIsCheckingApproval(false);
    }
  };

  const handleLoginSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (isLoading) return;

    if (!email.trim() || !password) {
      showToast('Please enter both email and password.', 'error');
      return;
    }

    setIsLoading(true);
    const success = await login(email.trim(), password);
    if (!success) {
      try {
        const check = await api.checkApprovalStatus(email.trim());
        if (check.status === 'pending') {
          setPendingApprovalInfo({
            name: check.name || email.trim().split('@')[0],
            email: email.trim(),
            submittedAt: 'Awaiting administrator approval'
          });
        }
      } catch {
        // ignore
      }
    }
    setIsLoading(false);
  };

  const handleRegisterSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (isLoading) return;

    if (!regName.trim()) {
      showToast('Please enter your full name.', 'error');
      return;
    }

    if (!regEmail.trim()) {
      showToast('Please enter a valid email address.', 'error');
      return;
    }

    if (regRole === 'admin' && !regAdminKey.trim()) {
      showToast('Admin Key is required when selecting the Administrator role.', 'error');
      return;
    }

    if (regPassword.length < 6) {
      showToast('Password must be at least 6 characters long.', 'error');
      return;
    }

    if (regPassword !== regConfirmPassword) {
      showToast('Passwords do not match.', 'error');
      return;
    }

    setIsLoading(true);
    const regResult = await register({
      email: regEmail.trim(),
      password: regPassword,
      name: regName.trim(),
      role: regRole,
      adminKey: regAdminKey.trim()
    });

    if (regResult.success) {
      if (regResult.requiresApproval) {
        setPendingApprovalInfo({
          name: regName.trim(),
          email: regEmail.trim(),
          submittedAt: new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })
        });
      } else {
        showToast('Account created successfully! Welcome to FinancialFree.', 'success');
      }
    }

    setIsLoading(false);
  };

  // Forgot Password Actions
  const handleRequestResetCode = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!forgotEmail || !forgotEmail.trim()) {
      showToast('Please enter your account email.', 'error');
      return;
    }

    try {
      setIsForgotLoading(true);
      const res = await sendPasswordReset(forgotEmail.trim());
      setResetAnalysis(res);
      if (res.code) {
        setGeneratedCodeHint(res.code);
      }
      if (res.resetLink) {
        try {
          const parsedUrl = new URL(res.resetLink, window.location.origin);
          const token = parsedUrl.searchParams.get('resetToken');
          if (token) setActiveResetToken(token);
        } catch {}
      }
      setForgotStep('verify');
    } catch {
      // Toast already shown in AuthContext
    } finally {
      setIsForgotLoading(false);
    }
  };

  const handleResetPassword = async (e: React.FormEvent) => {
    e.preventDefault();
    const hasValidCode = forgotCode && forgotCode.trim().length === 6;
    if (!hasValidCode && !activeResetToken) {
      showToast('Please enter the 6-digit verification code or open the reset link.', 'error');
      return;
    }
    if (forgotNewPassword.length < 6) {
      showToast('New password must be at least 6 characters long.', 'error');
      return;
    }
    if (forgotNewPassword !== forgotConfirmPassword) {
      showToast('New passwords do not match.', 'error');
      return;
    }

    try {
      setIsForgotLoading(true);
      const res = await api.resetPassword(
        forgotEmail.trim(),
        forgotCode.trim(),
        forgotNewPassword,
        hasValidCode ? undefined : activeResetToken || undefined
      );
      showToast(res.message || 'Password successfully reset! You can now sign in.', 'success');
      setIsForgotModalOpen(false);
      setForgotStep('request');
      setForgotCode('');
      setActiveResetToken(null);
      setForgotNewPassword('');
      setForgotConfirmPassword('');
      setEmail(forgotEmail);
    } catch (err: any) {
      showToast(err.message || 'Failed to reset password', 'error');
    } finally {
      setIsForgotLoading(false);
    }
  };

  return (
    <div className="min-h-screen flex flex-col items-center justify-center p-4 sm:p-6 relative overflow-hidden bg-slate-950/40">
      {/* Background ambient liquid glow orbs */}
      <div className="absolute top-1/4 left-1/4 w-96 h-96 bg-blue-500/15 rounded-full blur-3xl pointer-events-none -z-10 animate-pulse" />
      <div className="absolute bottom-1/4 right-1/4 w-96 h-96 bg-indigo-500/15 rounded-full blur-3xl pointer-events-none -z-10 animate-pulse" />



      <motion.div
        initial={{ opacity: 0, y: 20, scale: 0.96 }}
        animate={{ opacity: 1, y: 0, scale: 1 }}
        transition={{ type: 'spring', stiffness: 350, damping: 28 }}
        className="w-full max-w-md z-10"
      >
        <LiquidGlassCard variant="floating" className="p-6 sm:p-8 border border-white/80 dark:border-white/10 shadow-2xl">
          {/* Logo & Header */}
          <div className="flex flex-col items-center text-center mb-5">
            <div className="relative mb-2">
              <AppLogo size="xl" animate={true} />
            </div>

            <h1 className="text-2xl sm:text-3xl font-black tracking-tight text-slate-900 dark:text-white">
              FinancialFree
            </h1>
            <p className="text-xs sm:text-sm text-slate-500 dark:text-slate-400 mt-0.5">
              Personal Money Lending & Return Tracker
            </p>

            <div className="mt-2.5 inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-emerald-500/10 text-emerald-600 dark:text-emerald-400 text-xs font-semibold border border-emerald-500/20">
              <ShieldCheck size={14} />
              <span>Secure Multi-User Portal</span>
            </div>
          </div>

          {/* PENDING ADMIN APPROVAL STATE */}
          {pendingApprovalInfo ? (
            <div className="space-y-4 py-2 animate-in fade-in duration-200">
              <div className="text-center py-2 space-y-2">
                <div className="w-14 h-14 rounded-3xl bg-amber-500/15 border border-amber-500/30 text-amber-600 dark:text-amber-400 flex items-center justify-center mx-auto shadow-lg shadow-amber-500/15">
                  <Clock size={28} className="animate-pulse" />
                </div>
                <h3 className="text-base font-black text-slate-900 dark:text-white">
                  Registration Awaiting Approval
                </h3>
                <p className="text-xs text-slate-600 dark:text-slate-300 max-w-xs mx-auto">
                  Your account request has been submitted to the administrator. Once approved, you can log in immediately.
                </p>
              </div>

              <div className="p-3.5 rounded-2xl bg-amber-500/10 border border-amber-500/25 space-y-2.5">
                <div className="flex items-center justify-between text-xs">
                  <span className="font-semibold text-slate-600 dark:text-slate-400">Full Name</span>
                  <span className="font-bold text-slate-900 dark:text-white">{pendingApprovalInfo.name}</span>
                </div>
                <div className="flex items-center justify-between text-xs">
                  <span className="font-semibold text-slate-600 dark:text-slate-400">Email Address</span>
                  <span className="font-mono text-slate-900 dark:text-white font-medium">{pendingApprovalInfo.email}</span>
                </div>
                <div className="flex items-center justify-between text-xs">
                  <span className="font-semibold text-slate-600 dark:text-slate-400">Submitted At</span>
                  <span className="text-slate-700 dark:text-slate-300">{pendingApprovalInfo.submittedAt}</span>
                </div>
                <div className="flex items-center justify-between text-xs pt-2 border-t border-amber-500/20">
                  <span className="font-semibold text-slate-600 dark:text-slate-400">Current Status</span>
                  <span className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full text-[11px] font-black bg-amber-500/20 text-amber-700 dark:text-amber-300 border border-amber-500/30">
                    <span className="w-1.5 h-1.5 rounded-full bg-amber-500" />
                    <span>Pending Admin Approval</span>
                  </span>
                </div>
              </div>

              <div className="space-y-2 pt-1">
                <LiquidButton
                  variant="secondary"
                  size="md"
                  onClick={handleCheckApprovalStatus}
                  disabled={isCheckingApproval}
                  icon={<RefreshCw size={15} className={isCheckingApproval ? 'animate-spin' : ''} />}
                  className="w-full font-bold text-slate-800 dark:text-slate-100"
                >
                  {isCheckingApproval ? 'Checking Approval Status...' : 'Check Approval Status Now'}
                </LiquidButton>

                <button
                  type="button"
                  onClick={() => {
                    setEmail(pendingApprovalInfo.email);
                    setPendingApprovalInfo(null);
                    setAuthMode('login');
                  }}
                  className="w-full py-2.5 rounded-2xl text-xs font-bold text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors cursor-pointer"
                >
                  ← Return to Sign In
                </button>
              </div>
            </div>
          ) : (
            <>
              {/* Section Indicator: Sign In vs Create Account */}
              <div className="relative p-1 rounded-2xl liquid-glass-secondary border border-white/60 dark:border-white/10 flex items-center mb-5">
            <button
              type="button"
              onClick={() => setAuthMode('login')}
              className={`relative flex-1 py-2 text-xs font-bold transition-colors cursor-pointer rounded-xl flex items-center justify-center gap-1.5 ${
                authMode === 'login'
                  ? 'text-slate-900 dark:text-white'
                  : 'text-slate-500 dark:text-slate-400 hover:text-slate-700 dark:hover:text-slate-200'
              }`}
            >
              {authMode === 'login' && (
                <motion.div
                  layoutId="auth-tab-indicator"
                  transition={{ type: 'spring', stiffness: 450, damping: 35 }}
                  className="absolute inset-0 rounded-xl bg-white dark:bg-slate-800 shadow-sm border border-slate-200/60 dark:border-white/10 -z-10"
                />
              )}
              <Lock size={13} />
              <span>Sign In</span>
            </button>

            <button
              type="button"
              onClick={() => setAuthMode('register')}
              className={`relative flex-1 py-2 text-xs font-bold transition-colors cursor-pointer rounded-xl flex items-center justify-center gap-1.5 ${
                authMode === 'register'
                  ? 'text-slate-900 dark:text-white'
                  : 'text-slate-500 dark:text-slate-400 hover:text-slate-700 dark:hover:text-slate-200'
              }`}
            >
              {authMode === 'register' && (
                <motion.div
                  layoutId="auth-tab-indicator"
                  transition={{ type: 'spring', stiffness: 450, damping: 35 }}
                  className="absolute inset-0 rounded-xl bg-white dark:bg-slate-800 shadow-sm border border-slate-200/60 dark:border-white/10 -z-10"
                />
              )}
              <UserIcon size={13} />
              <span>Create Account</span>
            </button>
          </div>

          {/* AUTH FORM: LOGIN */}
          {authMode === 'login' && (
            <form onSubmit={handleLoginSubmit} className="space-y-4">
              {unauthorizedDomainInfo && (
                <div className="p-3 rounded-2xl bg-rose-500/10 border border-rose-500/30 text-xs text-rose-800 dark:text-rose-200 flex items-start gap-2.5">
                  <ShieldAlert size={16} className="text-rose-500 shrink-0 mt-0.5" />
                  <div className="flex-1 leading-relaxed space-y-1">
                    <div className="font-bold">Firebase Authorized Domain Required</div>
                    <p>{unauthorizedDomainInfo.errorMessage}</p>
                    <p className="text-[11px] opacity-90">
                      Add <code className="font-mono font-bold px-1 py-0.5 rounded bg-black/10 dark:bg-white/10">{unauthorizedDomainInfo.domain}</code> in Firebase Console → Authentication → Settings → Authorized domains for <span className="font-mono font-semibold">{unauthorizedDomainInfo.projectId}</span>.
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={clearUnauthorizedDomainError}
                    className="p-1 rounded-lg hover:bg-black/10 dark:hover:bg-white/10 cursor-pointer"
                    aria-label="Dismiss alert"
                  >
                    <X size={14} />
                  </button>
                </div>
              )}

              {pendingDeepLinkPath && (
                <div className="p-3 rounded-2xl bg-emerald-500/12 border border-emerald-500/30 text-xs text-emerald-900 dark:text-emerald-200 flex items-start gap-2.5">
                  <Link2 size={16} className="text-emerald-500 shrink-0 mt-0.5" />
                  <div className="leading-relaxed">
                    <strong>Link Redirect Ready:</strong> Sign in to continue to{' '}
                    <code className="font-mono font-bold px-1 py-0.5 rounded bg-black/10 dark:bg-white/10">
                      {pendingDeepLinkPath}
                    </code>
                    .
                  </div>
                </div>
              )}

              {adminSetupStatus?.requiresAdminClaim && (
                <div className="p-3.5 rounded-2xl bg-emerald-500/12 border border-emerald-500/30 text-xs space-y-2.5">
                  <div className="flex items-start justify-between gap-2">
                    <div className="flex items-start gap-2 text-emerald-900 dark:text-emerald-200">
                      <KeyRound size={16} className="text-emerald-500 shrink-0 mt-0.5" />
                      <div>
                        <div className="font-bold">First-Time Administrator Setup Required</div>
                        <p className="text-[11px] opacity-90 mt-0.5">
                          No server admin key is set yet. Set your initial administrator password once to activate admin login and lock bootstrap setup.
                        </p>
                      </div>
                    </div>
                    <button
                      type="button"
                      onClick={() => setShowAdminClaimForm(prev => !prev)}
                      className="px-2.5 py-1 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white text-[11px] font-bold shrink-0 cursor-pointer"
                    >
                      {showAdminClaimForm ? 'Close' : 'Set Admin Password'}
                    </button>
                  </div>

                  {showAdminClaimForm && (
                    <div className="pt-2 border-t border-emerald-500/20 space-y-2.5">
                      <div>
                        <label className="block text-[11px] font-semibold uppercase tracking-wider text-slate-600 dark:text-slate-300 mb-1">
                          Authorized Admin Email
                        </label>
                        <select
                          value={claimEmail}
                          onChange={e => setClaimEmail(e.target.value)}
                          className="w-full px-3 py-2 rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-white/15 text-xs font-mono text-slate-900 dark:text-white"
                        >
                          {(adminSetupStatus.unclaimedAdminEmails || []).map(addr => (
                            <option key={addr} value={addr}>{addr}</option>
                          ))}
                        </select>
                      </div>
                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                        <input
                          type="password"
                          value={claimPassword}
                          onChange={e => setClaimPassword(e.target.value)}
                          placeholder="New password (min 8 chars)"
                          className="w-full px-3 py-2 rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-white/15 text-xs text-slate-900 dark:text-white"
                        />
                        <input
                          type="password"
                          value={claimConfirmPassword}
                          onChange={e => setClaimConfirmPassword(e.target.value)}
                          placeholder="Confirm admin password"
                          className="w-full px-3 py-2 rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-white/15 text-xs text-slate-900 dark:text-white"
                        />
                      </div>
                      <LiquidButton
                        type="button"
                        variant="primary"
                        size="sm"
                        isLoading={isLoading}
                        onClick={handleClaimAdminSubmit}
                        className="w-full bg-emerald-600 hover:bg-emerald-500"
                      >
                        Activate Admin Account &amp; Sign In
                      </LiquidButton>
                    </div>
                  )}
                </div>
              )}

              <div className="p-3 rounded-2xl bg-blue-500/10 border border-blue-500/20 text-xs text-blue-900 dark:text-blue-200 flex items-start gap-2.5">
                <ShieldCheck size={16} className="text-blue-500 shrink-0 mt-0.5" />
                <div className="leading-relaxed">
                  <strong>Secure Sign In:</strong> Sign in with your approved account credentials or Google Account.
                </div>
              </div>

              <div>
                <label className="block text-xs font-semibold uppercase tracking-wider text-slate-500 dark:text-slate-400 mb-1 ml-1">
                  Account Email
                </label>
                <div className="relative">
                  <Mail size={16} className="absolute left-3.5 top-1/2 -translate-y-1/2 text-slate-400" />
                  <input
                    type="email"
                    required
                    value={email}
                    onChange={e => setEmail(e.target.value)}
                    placeholder="user@financialfree.com or admin@..."
                    autoComplete="email"
                    className="w-full pl-10 pr-4 py-2.5 rounded-2xl liquid-glass-secondary border border-slate-200/70 dark:border-white/10 text-slate-900 dark:text-white text-sm font-medium glass-input"
                  />
                </div>
              </div>

              <div>
                <div className="flex items-center justify-between mb-1 ml-1 mr-1">
                  <label className="text-xs font-semibold uppercase tracking-wider text-slate-500 dark:text-slate-400">
                    Password
                  </label>
                  <button
                    type="button"
                    onClick={() => {
                      setForgotEmail(email);
                      setIsForgotModalOpen(true);
                      setForgotStep('request');
                    }}
                    className="text-[11px] font-semibold text-blue-600 dark:text-blue-400 hover:underline cursor-pointer"
                  >
                    Forgot Password?
                  </button>
                </div>
                <div className="relative">
                  <Lock size={16} className="absolute left-3.5 top-1/2 -translate-y-1/2 text-slate-400" />
                  <input
                    type={showPassword ? 'text' : 'password'}
                    required
                    value={password}
                    onChange={e => setPassword(e.target.value)}
                    placeholder="••••••••••••"
                    autoComplete="current-password"
                    className="w-full pl-10 pr-12 py-2.5 rounded-2xl liquid-glass-secondary border border-slate-200/70 dark:border-white/10 text-slate-900 dark:text-white text-sm font-medium glass-input"
                  />
                  <button
                    type="button"
                    onClick={() => setShowPassword(!showPassword)}
                    className="absolute right-3.5 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-600 dark:hover:text-slate-200 cursor-pointer"
                  >
                    {showPassword ? <EyeOff size={15} /> : <Eye size={15} />}
                  </button>
                </div>
              </div>

              <LiquidButton
                type="submit"
                variant="primary"
                size="lg"
                isLoading={isLoading}
                className="w-full mt-2 bg-gradient-to-r from-blue-600 to-indigo-600 hover:from-blue-500 hover:to-indigo-500 cursor-pointer"
                icon={<ArrowRight size={18} />}
              >
                Sign In to FinancialFree
              </LiquidButton>

              <div className="relative flex items-center py-1">
                <div className="flex-grow border-t border-slate-200 dark:border-white/10" />
                <span className="flex-shrink mx-3 text-[11px] font-semibold uppercase tracking-wider text-slate-400 dark:text-slate-500">
                  Or continue with
                </span>
                <div className="flex-grow border-t border-slate-200 dark:border-white/10" />
              </div>

              <button
                type="button"
                disabled={isLoading}
                onClick={async () => {
                  if (isLoading) return;
                  setIsLoading(true);
                  try {
                    await loginWithGoogle();
                  } finally {
                    setIsLoading(false);
                  }
                }}
                className="w-full py-2.5 px-4 rounded-2xl liquid-glass-secondary border border-slate-200/80 dark:border-white/15 hover:bg-slate-100/80 dark:hover:bg-white/10 text-slate-900 dark:text-white text-sm font-bold flex items-center justify-center gap-2.5 transition-all cursor-pointer disabled:opacity-50"
              >
                <svg className="w-4 h-4 shrink-0" viewBox="0 0 24 24" aria-hidden="true">
                  <path fill="#4285F4" d="M22.56 12.25c0-.78-.07-1.53-.2-2.25H12v4.26h5.92c-.26 1.37-1.04 2.53-2.21 3.31v2.77h3.57c2.08-1.92 3.28-4.74 3.28-8.09z" />
                  <path fill="#34A853" d="M12 23c2.97 0 5.46-.98 7.28-2.66l-3.57-2.77c-.98.66-2.23 1.06-3.71 1.06-2.86 0-5.29-1.93-6.16-4.53H2.18v2.84C3.99 20.53 7.7 23 12 23z" />
                  <path fill="#FBBC05" d="M5.84 14.09c-.22-.66-.35-1.36-.35-2.09s.13-1.43.35-2.09V7.07H2.18C1.43 8.55 1 10.22 1 12s.43 3.45 1.18 4.93l2.85-2.22.81-.62z" />
                  <path fill="#EA4335" d="M12 5.38c1.62 0 3.06.56 4.21 1.64l3.15-3.15C17.45 2.09 14.97 1 12 1 7.7 1 3.99 3.47 2.18 7.07l3.66 2.84c.87-2.6 3.3-4.53 6.16-4.53z" />
                </svg>
                <span>Continue with Google</span>
              </button>
            </form>
          )}

          {/* AUTH FORM: REGISTER (FULL NAME, EMAIL, ROLE, PASSWORD, ADMIN KEY - NO PHONE, NO HCAPTCHA) */}
          {authMode === 'register' && (
            <form onSubmit={handleRegisterSubmit} className="space-y-3.5">
              <div className="p-3 rounded-2xl bg-amber-500/10 border border-amber-500/20 text-xs text-amber-900 dark:text-amber-200 flex items-start gap-2.5">
                <Shield size={16} className="text-amber-500 shrink-0 mt-0.5" />
                <div className="leading-relaxed">
                  <strong>Account Access:</strong> Standard accounts wait for Administrator approval unless auto-approved by workspace policy. Administrator accounts require the server-configured Admin Setup Key.
                </div>
              </div>

              <div>
                <label className="block text-xs font-semibold uppercase tracking-wider text-slate-500 dark:text-slate-400 mb-1 ml-1">
                  Full Name
                </label>
                <div className="relative">
                  <UserIcon size={16} className="absolute left-3.5 top-1/2 -translate-y-1/2 text-slate-400" />
                  <input
                    type="text"
                    required
                    value={regName}
                    onChange={e => setRegName(e.target.value)}
                    placeholder="Administrator or User Name"
                    autoComplete="name"
                    className="w-full pl-10 pr-4 py-2.5 rounded-2xl liquid-glass-secondary border border-slate-200/70 dark:border-white/10 text-slate-900 dark:text-white text-sm font-medium glass-input"
                  />
                </div>
              </div>

              <div>
                <label className="block text-xs font-semibold uppercase tracking-wider text-slate-500 dark:text-slate-400 mb-1 ml-1">
                  Email Address
                </label>
                <div className="relative">
                  <Mail size={16} className="absolute left-3.5 top-1/2 -translate-y-1/2 text-slate-400" />
                  <input
                    type="email"
                    required
                    value={regEmail}
                    onChange={e => setRegEmail(e.target.value)}
                    placeholder="user@financialfree.com"
                    autoComplete="email"
                    className="w-full pl-10 pr-4 py-2.5 rounded-2xl liquid-glass-secondary border border-slate-200/70 dark:border-white/10 text-slate-900 dark:text-white text-sm font-medium glass-input"
                  />
                </div>
              </div>

              {/* ROLE SELECTION */}
              <div>
                <label className="block text-xs font-semibold uppercase tracking-wider text-slate-500 dark:text-slate-400 mb-1 ml-1">
                  Account Role Selection
                </label>
                <div className="grid grid-cols-2 gap-2">
                  <button
                    type="button"
                    onClick={() => setRegRole('admin')}
                    className={`py-2 px-3 rounded-xl border text-xs font-bold flex items-center justify-center gap-1.5 cursor-pointer transition-all ${
                      regRole === 'admin'
                        ? 'bg-blue-600 text-white border-blue-500 shadow-sm'
                        : 'liquid-glass-secondary border-slate-200/70 dark:border-white/10 text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
                    }`}
                  >
                    <ShieldCheck size={14} />
                    <span>Administrator</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => setRegRole('user')}
                    className={`py-2 px-3 rounded-xl border text-xs font-bold flex items-center justify-center gap-1.5 cursor-pointer transition-all ${
                      regRole === 'user'
                        ? 'bg-indigo-600 text-white border-indigo-500 shadow-sm'
                        : 'liquid-glass-secondary border-slate-200/70 dark:border-white/10 text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
                    }`}
                  >
                    <UserIcon size={14} />
                    <span>Standard User</span>
                  </button>
                </div>
              </div>

              {/* ADMIN AUTHORIZATION KEY (REQUIRED IF SELECTING ADMIN ROLE) */}
              <div>
                <div className="flex items-center justify-between mb-1 ml-1">
                  <label className="text-xs font-semibold uppercase tracking-wider text-slate-500 dark:text-slate-400">
                    Admin Key {regRole === 'admin' ? '(Required for Admin Role)' : '(Optional for Standard Users)'}
                  </label>
                  {regRole === 'admin' && (
                    <span className="text-[10px] text-amber-500 font-bold">Required for Admin</span>
                  )}
                </div>
                <div className="relative">
                  <KeyRound size={16} className="absolute left-3.5 top-1/2 -translate-y-1/2 text-slate-400" />
                  <input
                    type="password"
                    required={regRole === 'admin'}
                    value={regAdminKey}
                    onChange={e => setRegAdminKey(e.target.value)}
                    placeholder={regRole === 'admin' ? 'Enter server Admin Setup Key' : 'Optional Admin Setup Key'}
                    className={`w-full pl-10 pr-4 py-2.5 rounded-2xl liquid-glass-secondary border ${
                      regRole === 'admin' ? 'border-amber-500/40 bg-amber-500/5' : 'border-slate-200/70 dark:border-white/10'
                    } text-slate-900 dark:text-white text-sm font-medium glass-input`}
                  />
                </div>
                <p className="text-[10px] text-slate-400 dark:text-slate-500 mt-1 ml-1">
                  {regRole === 'admin'
                    ? 'Required when selecting Administrator: Enter master Admin Key or existing admin credentials.'
                    : 'Standard user creation does not require an admin key.'}
                </p>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                <div>
                  <label className="block text-xs font-semibold uppercase tracking-wider text-slate-500 dark:text-slate-400 mb-1 ml-1">
                    Password
                  </label>
                  <div className="relative">
                    <Lock size={15} className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" />
                    <input
                      type={showRegPassword ? 'text' : 'password'}
                      required
                      value={regPassword}
                      onChange={e => setRegPassword(e.target.value)}
                      placeholder="Min 6 chars"
                      className="w-full pl-9 pr-3 py-2 rounded-2xl liquid-glass-secondary border border-slate-200/70 dark:border-white/10 text-slate-900 dark:text-white text-xs font-medium glass-input"
                    />
                  </div>
                </div>

                <div>
                  <label className="block text-xs font-semibold uppercase tracking-wider text-slate-500 dark:text-slate-400 mb-1 ml-1">
                    Confirm Password
                  </label>
                  <div className="relative">
                    <Lock size={15} className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" />
                    <input
                      type={showRegPassword ? 'text' : 'password'}
                      required
                      value={regConfirmPassword}
                      onChange={e => setRegConfirmPassword(e.target.value)}
                      placeholder="Repeat password"
                      className="w-full pl-9 pr-3 py-2 rounded-2xl liquid-glass-secondary border border-slate-200/70 dark:border-white/10 text-slate-900 dark:text-white text-xs font-medium glass-input"
                    />
                  </div>
                </div>
              </div>

              <div className="p-3 rounded-2xl liquid-glass-secondary border border-emerald-500/25 text-[11px] text-slate-600 dark:text-slate-300 flex items-start gap-2">
                <ShieldCheck size={14} className="text-emerald-500 shrink-0 mt-0.5" />
                <span>
                  Accounts are protected by PBKDF2 password hashing, Firebase Authentication, and Administrator RBAC.
                </span>
              </div>

              <LiquidButton
                type="submit"
                variant="primary"
                size="lg"
                isLoading={isLoading}
                className="w-full mt-2 bg-gradient-to-r from-emerald-600 to-teal-600 hover:from-emerald-500 hover:to-teal-500 cursor-pointer"
                icon={<ArrowRight size={18} />}
              >
                Create Account & Enter App
              </LiquidButton>
            </form>
          )}
          </>
          )}

          {/* 3-Step Walkthrough trigger */}
          {onOpenWalkthrough && (
            <div className="mt-4 text-center">
              <button
                type="button"
                onClick={onOpenWalkthrough}
                className="inline-flex items-center gap-1.5 text-xs text-blue-600 dark:text-blue-400 hover:underline font-semibold cursor-pointer"
              >
                <Compass size={14} />
                <span>View 3-Step App Overview & Features</span>
              </button>
            </div>
          )}

          <div className="mt-5 text-center text-[11px] text-slate-400 dark:text-slate-500">
            Protected by PBKDF2 hash encryption & role-based administrator security
          </div>
        </LiquidGlassCard>
      </motion.div>

      {/* Forgot Password & Verification Modal (No hCaptcha) */}
      <AnimatePresence>
        {isForgotModalOpen && (
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/60 backdrop-blur-md"
          >
            <motion.div
              initial={{ scale: 0.92, opacity: 0, y: 15 }}
              animate={{ scale: 1, opacity: 1, y: 0 }}
              exit={{ scale: 0.92, opacity: 0, y: 15 }}
              className="p-6 sm:p-7 rounded-3xl bg-white/95 dark:bg-slate-900/95 text-slate-900 dark:text-white max-w-md w-full shadow-2xl border border-slate-200 dark:border-white/20 relative"
            >
              <button
                type="button"
                onClick={() => setIsForgotModalOpen(false)}
                className="absolute right-4 top-4 p-1 rounded-full text-slate-400 hover:text-slate-700 dark:hover:text-white hover:bg-black/5 dark:hover:bg-white/10 transition-colors"
              >
                <X size={18} />
              </button>

              <div className="flex items-center gap-2.5 mb-4">
                <div className="p-2 rounded-xl bg-blue-500/20 text-blue-600 dark:text-blue-400">
                  <KeyRound size={20} />
                </div>
                <div>
                  <h3 className="text-base font-bold text-slate-900 dark:text-white">
                    {forgotStep === 'request' ? 'Reset Password' : 'Enter Verification Code'}
                  </h3>
                  <p className="text-xs text-slate-600 dark:text-slate-400">
                    {forgotStep === 'request'
                      ? 'Enter your administrator email to receive a recovery code'
                      : `Enter the 6-digit code sent to ${forgotEmail}`}
                  </p>
                </div>
              </div>

              {forgotStep === 'request' ? (
                <form onSubmit={handleRequestResetCode} className="space-y-4">
                  <div>
                    <label className="block text-xs font-semibold uppercase tracking-wider text-slate-600 dark:text-slate-400 mb-1">
                      Account Email
                    </label>
                    <div className="relative">
                      <Mail size={16} className="absolute left-3.5 top-1/2 -translate-y-1/2 text-slate-400" />
                      <input
                        type="email"
                        required
                        value={forgotEmail}
                        onChange={e => setForgotEmail(e.target.value)}
                        placeholder="admin@financialfree.com"
                        className="w-full pl-10 pr-4 py-2.5 rounded-2xl liquid-glass-secondary border border-slate-200 dark:border-white/10 text-slate-900 dark:text-white text-sm font-medium glass-input"
                      />
                    </div>
                  </div>

                  <div className="flex gap-2 pt-1">
                    <LiquidButton
                      type="button"
                      variant="secondary"
                      size="md"
                      onClick={() => setIsForgotModalOpen(false)}
                      className="flex-1"
                    >
                      Cancel
                    </LiquidButton>
                    <LiquidButton
                      type="submit"
                      variant="primary"
                      size="md"
                      isLoading={isForgotLoading}
                      className="flex-1 bg-gradient-to-r from-blue-600 to-indigo-600"
                    >
                      Send Code
                    </LiquidButton>
                  </div>
                </form>
              ) : (
                <form onSubmit={handleResetPassword} className="space-y-3.5">
                  {generatedCodeHint && (
                    <div className="p-2.5 rounded-xl bg-emerald-500/15 border border-emerald-500/30 text-emerald-300 flex items-center justify-between gap-2">
                      <div className="flex items-center gap-2">
                        <span className="font-bold text-[11px]">Recovery Code:</span>
                        <span className="font-mono text-sm font-black tracking-widest text-white bg-emerald-950/70 px-2 py-0.5 rounded-lg border border-emerald-500/40">
                          {generatedCodeHint}
                        </span>
                      </div>
                      <div className="flex items-center gap-2">
                        <button
                          type="button"
                          onClick={() => {
                            navigator.clipboard.writeText(generatedCodeHint);
                            showToast('Code copied to clipboard!', 'success');
                          }}
                          className="text-[11px] px-2 py-1 rounded-lg bg-emerald-500/20 hover:bg-emerald-500/30 text-emerald-200 font-bold cursor-pointer"
                        >
                          Copy
                        </button>
                        <button
                          type="button"
                          onClick={() => setForgotCode(generatedCodeHint)}
                          className="text-[11px] px-2 py-1 rounded-lg bg-white text-slate-900 hover:bg-slate-100 font-bold cursor-pointer shadow-xs"
                        >
                          Auto Fill
                        </button>
                      </div>
                    </div>
                  )}

                  {resetAnalysis?.resetLink && (
                    <div className="p-2.5 rounded-xl bg-blue-500/15 border border-blue-500/30 text-xs space-y-1.5">
                      <div className="flex items-center justify-between gap-2">
                        <span className="font-bold text-blue-700 dark:text-blue-300 flex items-center gap-1">
                          <Link2 size={12} />
                          <span>Direct Password Reset Link</span>
                        </span>
                        <button
                          type="button"
                          onClick={() => {
                            navigator.clipboard.writeText(resetAnalysis.resetLink || '');
                            showToast('Reset link copied!', 'success');
                          }}
                          className="text-[11px] font-bold text-blue-600 dark:text-blue-300 underline cursor-pointer"
                        >
                          Copy Link
                        </button>
                      </div>
                      <div className="text-[10px] font-mono text-slate-600 dark:text-slate-300 truncate bg-black/5 dark:bg-black/30 px-2 py-1 rounded-lg">
                        {resetAnalysis.resetLink}
                      </div>
                    </div>
                  )}

                  {activeResetToken && !forgotCode && (
                    <div className="p-2.5 rounded-xl bg-emerald-500/15 border border-emerald-500/30 text-xs text-emerald-700 dark:text-emerald-300 font-semibold">
                      Reset Link Token Active — enter your new password below or optionally use the 6-digit code.
                    </div>
                  )}

                  <div>
                    <label className="block text-xs font-semibold uppercase tracking-wider text-slate-700 dark:text-slate-400 mb-1">
                      6-Digit Verification Code {activeResetToken ? '(Optional with Reset Link)' : ''}
                    </label>
                    <input
                      type="text"
                      maxLength={6}
                      required={!activeResetToken}
                      value={forgotCode}
                      onChange={e => setForgotCode(e.target.value.replace(/\D/g, ''))}
                      placeholder="123456"
                      className="w-full px-4 py-2.5 rounded-2xl liquid-glass-secondary border border-slate-300 dark:border-white/10 text-slate-900 dark:text-white text-center font-mono text-lg tracking-widest font-bold glass-input"
                    />
                  </div>

                  <div>
                    <label className="block text-xs font-semibold uppercase tracking-wider text-slate-700 dark:text-slate-400 mb-1">
                      New Password
                    </label>
                    <input
                      type="password"
                      required
                      value={forgotNewPassword}
                      onChange={e => setForgotNewPassword(e.target.value)}
                      placeholder="••••••••••••"
                      className="w-full px-4 py-2.5 rounded-2xl liquid-glass-secondary border border-slate-300 dark:border-white/10 text-slate-900 dark:text-white text-sm font-medium glass-input"
                    />
                  </div>

                  <div>
                    <label className="block text-xs font-semibold uppercase tracking-wider text-slate-700 dark:text-slate-400 mb-1">
                      Confirm New Password
                    </label>
                    <input
                      type="password"
                      required
                      value={forgotConfirmPassword}
                      onChange={e => setForgotConfirmPassword(e.target.value)}
                      placeholder="••••••••••••"
                      className="w-full px-4 py-2.5 rounded-2xl liquid-glass-secondary border border-slate-300 dark:border-white/10 text-slate-900 dark:text-white text-sm font-medium glass-input"
                    />
                  </div>

                  <div className="flex gap-2 pt-2">
                    <LiquidButton
                      type="button"
                      variant="secondary"
                      size="md"
                      onClick={() => setForgotStep('request')}
                      className="flex-1"
                    >
                      Back
                    </LiquidButton>
                    <LiquidButton
                      type="submit"
                      variant="primary"
                      size="md"
                      isLoading={isForgotLoading}
                      className="flex-1 bg-gradient-to-r from-emerald-600 to-teal-600"
                    >
                      Reset Password
                    </LiquidButton>
                  </div>
                </form>
              )}
            </motion.div>
          </motion.div>
        )}
      </AnimatePresence>

      {/* Login & Redirect Overlay */}
      <AnimatePresence>
        {(isRedirecting || (authStatusMessage && isLoading)) && (
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/60 backdrop-blur-md"
          >
            <motion.div
              initial={{ scale: 0.9, opacity: 0, y: 15 }}
              animate={{ scale: 1, opacity: 1, y: 0 }}
              exit={{ scale: 0.9, opacity: 0, y: 15 }}
              className="p-6 sm:p-8 rounded-3xl liquid-glass-card liquid-glass-specular max-w-sm w-full text-center space-y-4 shadow-2xl border border-white/20"
            >
              <div className="relative mx-auto w-16 h-16 flex items-center justify-center">
                <div className="absolute inset-0 rounded-full border-4 border-blue-500/20 border-t-blue-500 animate-spin" />
                <div className="w-10 h-10 rounded-2xl bg-blue-500/20 text-blue-400 flex items-center justify-center">
                  <ShieldCheck size={22} className="animate-pulse" />
                </div>
              </div>

              <div>
                <h3 className="text-base font-bold text-slate-900 dark:text-white tracking-tight">
                  Authenticating Session
                </h3>
                <p className="text-xs text-blue-600 dark:text-blue-300 font-semibold mt-1 animate-pulse">
                  {authStatusMessage || 'Redirecting to your FinancialFree ledger...'}
                </p>
              </div>

              <div className="w-full bg-white/10 h-1.5 rounded-full overflow-hidden">
                <div className="h-full bg-gradient-to-r from-blue-400 via-indigo-400 to-blue-400 w-full animate-[pulse_1s_ease-in-out_infinite]" />
              </div>
            </motion.div>
          </motion.div>
        )}
      </AnimatePresence>

      {/* Small Subtle Liquid-Glass Update Notification Pill at bottom of screen */}
      {hasUpdateAvailable && !isUpdateInstalled && (
        <motion.div
          initial={{ opacity: 0, y: 12, scale: 0.95 }}
          animate={{ opacity: 1, y: 0, scale: 1 }}
          className="fixed bottom-4 left-1/2 -translate-x-1/2 z-20 w-auto px-2"
        >
          <button
            type="button"
            onClick={() => {
              showToast(
                `✨ Update ${latestVersion} is available! Please log in to your account to install and activate it securely.`,
                'info'
              );
            }}
            className="inline-flex items-center gap-2 px-4 py-2 rounded-full text-xs font-semibold bg-slate-900/90 hover:bg-slate-900 text-blue-300 hover:text-white border border-blue-500/30 transition-all cursor-pointer shadow-xl backdrop-blur-xl group"
          >
            <Sparkles size={13} className="text-emerald-400" />
            <span>FinancialFree <strong className="font-extrabold text-white">v{latestVersion.replace(/^v\.?/i, '')}</strong> available</span>
            <span className="text-[11px] text-emerald-400 group-hover:text-emerald-200 font-bold ml-1">• Login to Install →</span>
          </button>
        </motion.div>
      )}
    </div>
  );
};
