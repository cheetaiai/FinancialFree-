import React, { createContext, useContext, useState, useEffect } from 'react';
import { User } from '../types';
import { api, getStoredToken, setStoredToken, removeStoredToken } from '../lib/api';
import { useToast } from './ToastContext';
import {
  auth,
  googleProvider,
  firebaseConfig,
  recoverFirebaseWithBundledConfig,
  signInWithPopup,
  signInWithRedirect,
  getRedirectResult,
  signOut as firebaseSignOut,
  onAuthStateChanged,
  sendPasswordResetEmail,
  sendEmailVerification as firebaseSendEmailVerification,
  FirebaseUser
} from '../lib/firebase';

export interface PasswordResetAnalysisResult {
  success: boolean;
  message: string;
  code?: string;
  resetLink?: string;
  firebaseEmailSent: boolean;
  firebaseError?: string;
  deliveryMethod: 'firebase_and_code' | 'code_only';
  targetEmail: string;
}

export interface UnauthorizedDomainInfo {
  domain: string;
  projectId: string;
  errorMessage: string;
}

export interface RegisterResponse {
  success: boolean;
  requiresApproval?: boolean;
  message?: string;
  user?: User;
}

export interface AdminSetupStatus {
  hasEnvAdminKey: boolean;
  hasConfiguredAdmin: boolean;
  requiresAdminClaim: boolean;
  unclaimedAdminEmails: string[];
}

interface AuthContextType {
  user: User | null;
  firebaseUser: FirebaseUser | null;
  isAuthenticated: boolean;
  isLoading: boolean;
  isRedirecting: boolean;
  authStatusMessage: string | null;
  authError: string | null;
  clearAuthError: () => void;
  adminSetupStatus: AdminSetupStatus | null;
  unauthorizedDomainInfo: UnauthorizedDomainInfo | null;
  clearUnauthorizedDomainError: () => void;
  refreshAdminSetupStatus: () => Promise<void>;
  login: (email: string, pass: string, rememberMe?: boolean) => Promise<boolean>;
  claimInitialAdmin: (email: string, password: string) => Promise<boolean>;
  register: (data: { email: string; password: string; name?: string; username?: string; termsAccepted?: boolean; role?: 'admin' | 'user'; adminKey?: string }) => Promise<RegisterResponse>;
  updateProfile: (data: { name?: string; username?: string; phone?: string; avatar_url?: string; upi_id?: string; mfa_enabled?: boolean }) => Promise<boolean>;
  deleteOwnAccount: () => Promise<boolean>;
  sendPasswordReset: (email: string) => Promise<PasswordResetAnalysisResult>;
  sendEmailVerification: () => Promise<{ success: boolean; message: string; code?: string; verificationLink?: string; firebaseSent?: boolean }>;
  verifyEmail: (code: string) => Promise<boolean>;
  verifyEmailByLink: (token: string, email?: string) => Promise<boolean>;
  loginWithGoogle: () => Promise<boolean>;
  logout: () => Promise<void>;
  changePassword: (curr: string, next: string) => Promise<boolean>;
}

const AuthContext = createContext<AuthContextType | undefined>(undefined);

const USER_CACHE_KEY = 'financialfree_auth_user_cache';

function getCachedUser(): User | null {
  try {
    const raw = localStorage.getItem(USER_CACHE_KEY);
    return raw ? JSON.parse(raw) : null;
  } catch {
    return null;
  }
}

function setCachedUser(user: User | null) {
  try {
    if (user) localStorage.setItem(USER_CACHE_KEY, JSON.stringify(user));
    else localStorage.removeItem(USER_CACHE_KEY);
  } catch {
    // ignore
  }
}

export const AuthProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const [user, setUser] = useState<User | null>(() => getCachedUser());
  const [firebaseUser, setFirebaseUser] = useState<FirebaseUser | null>(null);
  const [isLoading, setIsLoading] = useState<boolean>(() => !getCachedUser() && !!getStoredToken());
  const [isRedirecting, setIsRedirecting] = useState<boolean>(false);
  const [authStatusMessage, setAuthStatusMessage] = useState<string | null>(null);
  const [authError, setAuthError] = useState<string | null>(null);
  const [adminSetupStatus, setAdminSetupStatus] = useState<AdminSetupStatus | null>(null);
  const [unauthorizedDomainInfo, setUnauthorizedDomainInfo] = useState<UnauthorizedDomainInfo | null>(null);
  const { showToast } = useToast();

  const clearAuthError = () => {
    setAuthError(null);
  };

  const clearUnauthorizedDomainError = () => {
    setUnauthorizedDomainInfo(null);
  };

  const refreshAdminSetupStatus = async () => {
    try {
      const status = await api.getAdminSetupStatus();
      setAdminSetupStatus(status);
    } catch {
      // ignore on offline startup
    }
  };

  useEffect(() => {
    void refreshAdminSetupStatus();
  }, []);

  useEffect(() => {
    const handleAuthExpired = () => {
      removeStoredToken();
      setCachedUser(null);
      setUser(null);
      setFirebaseUser(null);
      try {
        sessionStorage.removeItem('financialfree_session_unlocked');
      } catch {}
    };
    window.addEventListener('financialfree_auth_expired', handleAuthExpired);
    return () => window.removeEventListener('financialfree_auth_expired', handleAuthExpired);
  }, []);

  useEffect(() => {
    let isMounted = true;
    let unsubscribe = () => {};

    // Listen to Firebase auth state safely
    if (auth) {
      try {
        unsubscribe = onAuthStateChanged(auth, async (fbUser) => {
          if (fbUser && isMounted) {
            setFirebaseUser(fbUser);
          } else if (isMounted) {
            setFirebaseUser(null);
          }
        });
      } catch (e) {
        console.warn('Firebase onAuthStateChanged uninitialized or error:', e);
      }
    }

    const initAuth = async () => {
      // Complete any pending Google OAuth redirect result (Android/mobile browsers)
      // Bound with a short timeout so slow/blocked iframes never stall app startup
      if (auth) {
        try {
          const redirectResult = await Promise.race([
            getRedirectResult(auth),
            new Promise<null>(resolve => setTimeout(() => resolve(null), 3000))
          ]);
          if (redirectResult?.user && isMounted) {
            const fbUser = redirectResult.user;
            const idToken = await fbUser.getIdToken();
            const res = await api.firebaseLogin({
              uid: fbUser.uid,
              email: fbUser.email,
              displayName: fbUser.displayName,
              photoURL: fbUser.photoURL,
              idToken
            });
            setStoredToken(res.token);
            setCachedUser(res.user);
            try {
              sessionStorage.setItem('financialfree_session_unlocked', 'true');
            } catch {}
            setFirebaseUser(fbUser);
            setUser(res.user);
            setIsLoading(false);
            showToast(`Welcome ${fbUser.displayName || fbUser.email}! Signed in via Google.`, 'success');
            return;
          }
        } catch (redirectErr: any) {
          console.warn('Firebase redirect result check:', redirectErr?.code || redirectErr?.message);
          if (redirectErr?.code === 'auth/unauthorized-domain') {
            setUnauthorizedDomainInfo({
              domain: typeof window !== 'undefined' ? window.location.hostname : 'unknown',
              projectId: firebaseConfig.projectId,
              errorMessage: redirectErr?.message || 'This domain is not authorized in Firebase Console.'
            });
          }
        }
      }

      const token = getStoredToken();
      if (!token) {
        setCachedUser(null);
        if (isMounted) {
          setUser(null);
          setIsLoading(false);
        }
        return;
      }

      try {
        const res = await api.getCurrentUser();
        if (isMounted) {
          setUser(prev => {
            const nextUser =
              prev && prev.id === res.user.id
                ? { ...res.user, email_verified: Boolean(prev.email_verified || res.user.email_verified) }
                : res.user;
            setCachedUser(nextUser);
            return nextUser;
          });
        }
      } catch (err) {
        console.warn('Session expired or invalid:', err);
        removeStoredToken();
        setCachedUser(null);
        if (isMounted) setUser(null);
      } finally {
        if (isMounted) setIsLoading(false);
      }
    };

    initAuth();

    return () => {
      isMounted = false;
      unsubscribe();
    };
  }, []);

  const login = async (email: string, pass: string, rememberMe: boolean = true): Promise<boolean> => {
    try {
      setAuthError(null);
      setAuthStatusMessage('Validating account credentials...');
      const res = await api.login(email, pass);
      setStoredToken(res.token, rememberMe);
      setCachedUser(res.user);
      try {
        sessionStorage.setItem('financialfree_session_unlocked', 'true');
      } catch {}
      setAuthStatusMessage('Initializing personal ledger...');
      setIsRedirecting(true);
      setUser(res.user);
      showToast('Welcome back to FinancialFree!', 'success');
      return true;
    } catch (err: any) {
      const msg = err.message || '';
      if (msg.includes('ACCOUNT_PENDING_APPROVAL')) {
        const friendly = 'Account Verification Pending: Your registration is awaiting administrator activation before you can sign in.';
        setAuthError(friendly);
        showToast(friendly, 'info');
      } else if (msg.includes('ACCOUNT_REJECTED')) {
        const friendly = 'Account Rejected: Your registration request could not be activated.';
        setAuthError(friendly);
        showToast(friendly, 'error');
      } else {
        const friendly = msg || 'Invalid email or password.';
        setAuthError(friendly);
        showToast(friendly, 'error');
      }
      return false;
    } finally {
      setTimeout(() => {
        setIsRedirecting(false);
        setAuthStatusMessage(null);
      }, 300);
    }
  };

  const claimInitialAdmin = async (email: string, password: string): Promise<boolean> => {
    try {
      setAuthError(null);
      setAuthStatusMessage('Configuring credentials...');
      const res = await api.claimInitialAdmin(email, password);
      setStoredToken(res.token);
      setCachedUser(res.user);
      try {
        sessionStorage.setItem('financialfree_session_unlocked', 'true');
      } catch {}
      setIsRedirecting(true);
      setUser(res.user);
      await refreshAdminSetupStatus();
      showToast(`Credentials configured for ${res.user.email}!`, 'success');
      return true;
    } catch (err: any) {
      const friendly = err.message || 'Failed to configure password';
      setAuthError(friendly);
      showToast(friendly, 'error');
      await refreshAdminSetupStatus();
      return false;
    } finally {
      setTimeout(() => {
        setIsRedirecting(false);
        setAuthStatusMessage(null);
      }, 300);
    }
  };

  const register = async (data: { email: string; password: string; name?: string; username?: string; termsAccepted?: boolean; role?: 'admin' | 'user'; adminKey?: string }): Promise<RegisterResponse> => {
    try {
      setAuthError(null);
      setAuthStatusMessage('Creating your account...');
      const res = await api.register(data);

      if (res.requires_approval) {
        showToast('Registration submitted! Account verification is pending activation.', 'info');
        return {
          success: true,
          requiresApproval: true,
          message: res.message || 'Your account request has been submitted for activation.',
          user: res.user
        };
      }

      setStoredToken(res.token);
      setCachedUser(res.user);
      try {
        sessionStorage.setItem('financialfree_session_unlocked', 'true');
      } catch {}
      setAuthStatusMessage('Setting up dashboard...');
      setIsRedirecting(true);
      setUser(res.user);
      showToast('Account successfully created! Welcome to FinancialFree.', 'success');
      return {
        success: true,
        requiresApproval: false,
        message: 'Account created successfully',
        user: res.user
      };
    } catch (err: any) {
      const friendly = err.message || 'Registration failed';
      setAuthError(friendly);
      showToast(friendly, 'error');
      return {
        success: false,
        requiresApproval: false,
        message: friendly
      };
    } finally {
      setTimeout(() => {
        setIsRedirecting(false);
        setAuthStatusMessage(null);
      }, 300);
    }
  };

  const updateProfile = async (data: { name?: string; username?: string; phone?: string; avatar_url?: string; upi_id?: string; mfa_enabled?: boolean }): Promise<boolean> => {
    try {
      const res = await api.updateProfile(data);
      if (res.user) {
        setUser(res.user);
        setCachedUser(res.user);
        showToast('Profile updated successfully!', 'success');
        return true;
      }
      return false;
    } catch (err: any) {
      showToast(err.message || 'Failed to update profile', 'error');
      return false;
    }
  };

  const deleteOwnAccount = async (): Promise<boolean> => {
    try {
      setIsLoading(true);
      await api.deleteOwnAccount();
      if (auth) {
        try {
          if (auth.currentUser) {
            await auth.currentUser.delete().catch(() => firebaseSignOut(auth!));
          } else {
            await firebaseSignOut(auth);
          }
        } catch {}
      }
      removeStoredToken();
      setCachedUser(null);
      setUser(null);
      setFirebaseUser(null);
      try {
        sessionStorage.removeItem('financialfree_session_unlocked');
      } catch {}
      showToast('Your FinancialFree account has been permanently deleted.', 'info');
      return true;
    } catch (err: any) {
      showToast(err.message || 'Could not delete account. Please sign in again and retry.', 'error');
      return false;
    } finally {
      setIsLoading(false);
    }
  };

  const sendPasswordReset = async (
    targetEmail: string
  ): Promise<PasswordResetAnalysisResult> => {
    const cleanEmail = targetEmail.trim().toLowerCase();
    let firebaseEmailSent = false;
    let firebaseError: string | undefined = undefined;

    // 1. Attempt native Firebase sendPasswordResetEmail to dispatch official Google password reset link
    if (auth) {
      try {
        const origin = typeof window !== 'undefined' ? window.location.origin : undefined;
        await sendPasswordResetEmail(auth, cleanEmail, origin ? { url: origin } : undefined);
        firebaseEmailSent = true;
      } catch (fbErr: any) {
        const fbCode = fbErr?.code || '';
        if (fbCode === 'auth/api-key-not-valid' || String(fbErr?.message || '').includes('api-key-not-valid')) {
          try {
            const recovered = recoverFirebaseWithBundledConfig();
            if (recovered.auth) {
              const origin = typeof window !== 'undefined' ? window.location.origin : undefined;
              await sendPasswordResetEmail(recovered.auth, cleanEmail, origin ? { url: origin } : undefined);
              firebaseEmailSent = true;
            }
          } catch (recErr: any) {
            firebaseError = recErr?.message || recErr?.code;
          }
        } else {
          console.warn('Firebase sendPasswordResetEmail notice:', fbCode || fbErr?.message);
          firebaseError = fbErr?.message || fbCode;
        }
      }
    }

    // 2. Simultaneously generate fail-safe verified 6-digit one-time code + direct reset link via backend vault
    try {
      const res = await api.forgotPassword(cleanEmail);
      const deliveryMethod = firebaseEmailSent ? 'firebase_and_code' : 'code_only';
      const resetLink = res.resetPath && typeof window !== 'undefined'
        ? `${window.location.origin}${res.resetPath}`
        : res.resetPath;

      if (firebaseEmailSent) {
        showToast(`Password reset link & 6-digit code dispatched to ${cleanEmail}!`, 'success');
      } else {
        showToast(res.message, 'success');
      }

      return {
        success: true,
        message: res.message,
        code: res.code,
        resetLink,
        firebaseEmailSent,
        firebaseError,
        deliveryMethod,
        targetEmail: cleanEmail
      };
    } catch (err: any) {
      // If backend failed but Firebase sent, still allow user to use Firebase link
      if (firebaseEmailSent) {
        showToast(`Official Firebase reset link dispatched to ${cleanEmail}!`, 'success');
        return {
          success: true,
          message: `Official Firebase reset link dispatched to ${cleanEmail}.`,
          firebaseEmailSent: true,
          deliveryMethod: 'firebase_and_code',
          targetEmail: cleanEmail
        };
      }
      showToast(err.message || 'Failed to process forgot password request', 'error');
      throw err;
    }
  };

  const sendEmailVerification = async (): Promise<{ success: boolean; message: string; code?: string; verificationLink?: string; firebaseSent?: boolean }> => {
    let firebaseSent = false;

    // Try sending native Firebase verification email if logged in with Firebase
    if (auth && auth.currentUser) {
      try {
        const origin = typeof window !== 'undefined' ? window.location.origin : undefined;
        await firebaseSendEmailVerification(auth.currentUser, origin ? { url: origin } : undefined);
        firebaseSent = true;
      } catch (fbErr: any) {
        console.warn('Firebase sendEmailVerification notice:', fbErr);
      }
    }

    try {
      const res = await api.sendVerificationCode();
      const verificationLink = res.verificationPath && typeof window !== 'undefined'
        ? `${window.location.origin}${res.verificationPath}`
        : res.verificationPath;
      if (firebaseSent) {
        showToast('Verification email link and in-app code dispatched successfully!', 'success');
      } else {
        showToast(res.message, 'success');
      }
      return { ...res, verificationLink, firebaseSent };
    } catch (err: any) {
      if (firebaseSent) {
        showToast('Verification link sent via Firebase to your inbox!', 'success');
        return { success: true, message: 'Verification link sent via Firebase', firebaseSent: true };
      }
      showToast(err.message || 'Failed to send verification code', 'error');
      throw err;
    }
  };

  const verifyEmail = async (code: string): Promise<boolean> => {
    try {
      const res = await api.verifyEmail(code);
      if (res.success) {
        if (res.user) {
          setUser(res.user);
          setCachedUser(res.user);
        } else if (user) {
          const updatedUser = { ...user, email_verified: true };
          setUser(updatedUser);
          setCachedUser(updatedUser);
        }
        showToast('Email verified successfully!', 'success');
        return true;
      }
      return false;
    } catch (err: any) {
      showToast(err.message || 'Failed to verify email code', 'error');
      return false;
    }
  };

  const verifyEmailByLink = async (token: string, email?: string): Promise<boolean> => {
    try {
      const res = await api.verifyEmailByLink(token, email);
      if (res.success) {
        if (res.user) {
          setUser(prev => {
            const next = prev && prev.id === res.user!.id ? { ...prev, ...res.user!, email_verified: true } : prev;
            if (next) setCachedUser(next);
            return next;
          });
        } else if (user) {
          const updatedUser = { ...user, email_verified: true };
          setUser(updatedUser);
          setCachedUser(updatedUser);
        }
        showToast(res.message || 'Email address verified via link!', 'success');
        return true;
      }
      return false;
    } catch (err: any) {
      showToast(err.message || 'Verification link is invalid or expired.', 'error');
      return false;
    }
  };

  const loginWithGoogle = async (): Promise<boolean> => {
    try {
      setAuthError(null);
      setUnauthorizedDomainInfo(null);

      if (!auth || !googleProvider) {
        const friendly = 'Google Sign-In is not configured on this environment. Please use email and password.';
        setAuthError(friendly);
        showToast(friendly, 'error');
        return false;
      }

      setAuthStatusMessage('Connecting securely to Google Authentication...');

      const popupPromise = signInWithPopup(auth, googleProvider);
      const timeoutPromise = new Promise((_, reject) =>
        setTimeout(() => reject(new Error('POPUP_TIMEOUT')), 45000)
      );

      const result: any = await Promise.race([popupPromise, timeoutPromise]);
      const fbUser = result.user;
      setAuthStatusMessage('Verifying Google ID token with server...');
      const idToken = await fbUser.getIdToken(true);

      const res = await api.firebaseLogin({
        uid: fbUser.uid,
        email: fbUser.email,
        displayName: fbUser.displayName,
        photoURL: fbUser.photoURL,
        idToken
      });

      setStoredToken(res.token);
      setCachedUser(res.user);
      try {
        sessionStorage.setItem('financialfree_session_unlocked', 'true');
      } catch {}
      setAuthStatusMessage('Synchronizing personal vault...');
      setIsRedirecting(true);
      setUser(res.user);
      setFirebaseUser(fbUser);
      showToast(`Welcome ${fbUser.displayName || fbUser.email || 'User'}! Signed in via Google.`, 'success');
      return true;
    } catch (err: any) {
      const errorCode = err?.code || '';
      const errorMessage = err?.message || '';
      console.warn('Firebase Google Auth error:', errorCode || errorMessage);

      if (
        errorCode === 'auth/api-key-not-valid' ||
        errorCode === 'auth/invalid-api-key' ||
        errorMessage.includes('api-key-not-valid')
      ) {
        try {
          const recovered = recoverFirebaseWithBundledConfig();
          if (recovered.auth && recovered.googleProvider) {
            setAuthStatusMessage('Retrying Google Sign-In with bundled configuration...');
            const retryRes: any = await signInWithPopup(recovered.auth, recovered.googleProvider);
            const fbUser = retryRes.user;
            const idToken = await fbUser.getIdToken(true);
            const res = await api.firebaseLogin({
              uid: fbUser.uid,
              email: fbUser.email,
              displayName: fbUser.displayName,
              photoURL: fbUser.photoURL,
              idToken
            });
            setStoredToken(res.token);
            setCachedUser(res.user);
            try {
              sessionStorage.setItem('financialfree_session_unlocked', 'true');
            } catch {}
            setUser(res.user);
            setFirebaseUser(fbUser);
            showToast(`Welcome ${fbUser.displayName || fbUser.email || 'User'}! Signed in via Google.`, 'success');
            return true;
          }
        } catch (retryErr: any) {
          console.warn('Bundled Firebase recovery failed:', retryErr?.code || retryErr?.message);
        }
        const friendly = 'Google Sign-In API key is invalid or restricted for this domain. Please use Email & Password Sign In.';
        setAuthError(friendly);
        showToast(friendly, 'error');
        return false;
      }

      if (errorCode === 'auth/popup-blocked' || errorMessage === 'POPUP_TIMEOUT') {
        if (auth && googleProvider) {
          try {
            setAuthStatusMessage('Redirecting to Google Sign-In...');
            await signInWithRedirect(auth, googleProvider);
            return false;
          } catch (redirectErr: any) {
            const friendly = redirectErr?.message || 'Google Sign-In redirect failed.';
            setAuthError(friendly);
            showToast(friendly, 'error');
            return false;
          }
        }
      }

      if (errorCode === 'auth/unauthorized-domain') {
        const domain = typeof window !== 'undefined' ? window.location.hostname : 'unknown';
        setUnauthorizedDomainInfo({
          domain,
          projectId: firebaseConfig.projectId,
          errorMessage: `Domain "${domain}" is not authorized for Google Sign-In on Firebase project "${firebaseConfig.projectId}".`
        });
        showToast(`Domain "${domain}" must be authorized in Firebase Console for Google Sign-In.`, 'error');
        return false;
      }

      if (errorCode === 'auth/operation-not-allowed') {
        const friendly = 'Google Sign-In is not enabled for this Firebase project. Enable Google under Firebase Console → Authentication → Sign-in method.';
        setAuthError(friendly);
        showToast(friendly, 'error');
        return false;
      }

      if (errorCode === 'auth/network-request-failed') {
        const friendly = 'Network error while connecting to Google Sign-In. Check your internet connection and try again.';
        setAuthError(friendly);
        showToast(friendly, 'error');
        return false;
      }

      if (errorCode === 'auth/popup-closed-by-user' || errorCode === 'auth/cancelled-popup-request') {
        showToast('Google sign-in was cancelled.', 'info');
        return false;
      }

      const friendly = errorMessage || 'Google Authentication failed. Please sign in with email & password.';
      setAuthError(friendly);
      showToast(friendly, 'error');
      return false;
    } finally {
      setTimeout(() => {
        setIsRedirecting(false);
        setAuthStatusMessage(null);
      }, 400);
    }
  };

  const logout = async () => {
    try {
      await api.logout();
    } catch (err) {
      console.warn('Logout error:', err);
    }
    if (auth) {
      try {
        await firebaseSignOut(auth);
      } catch (err) {
        console.warn('Firebase signout error:', err);
      }
    }
    removeStoredToken();
    setCachedUser(null);
    setUser(null);
    setFirebaseUser(null);
    try {
      sessionStorage.removeItem('financialfree_session_unlocked');
    } catch {}
    showToast('Logged out securely.', 'info');
  };

  const changePassword = async (curr: string, next: string): Promise<boolean> => {
    try {
      const res = await api.changePassword(curr, next);
      showToast(res.message || 'Password changed successfully', 'success');
      return true;
    } catch (err: any) {
      showToast(err.message || 'Failed to change password', 'error');
      return false;
    }
  };

  return (
    <AuthContext.Provider
      value={{
        user,
        firebaseUser,
        isAuthenticated: !!user,
        isLoading,
        isRedirecting,
        authStatusMessage,
        authError,
        clearAuthError,
        adminSetupStatus,
        unauthorizedDomainInfo,
        clearUnauthorizedDomainError,
        refreshAdminSetupStatus,
        claimInitialAdmin,
        login,
        register,
        updateProfile,
        deleteOwnAccount,
        sendPasswordReset,
        sendEmailVerification,
        verifyEmail,
        verifyEmailByLink,
        loginWithGoogle,
        logout,
        changePassword
      }}
    >
      {children}
    </AuthContext.Provider>
  );
};

export const useAuth = () => {
  const context = useContext(AuthContext);
  if (!context) throw new Error('useAuth must be used within AuthProvider');
  return context;
};
