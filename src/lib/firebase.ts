import { initializeApp, getApps, getApp, FirebaseApp } from 'firebase/app';
import {
  getAuth,
  GoogleAuthProvider,
  signInWithPopup,
  signInWithRedirect,
  getRedirectResult,
  signInWithEmailAndPassword,
  createUserWithEmailAndPassword,
  signOut,
  onAuthStateChanged,
  sendPasswordResetEmail,
  sendEmailVerification,
  User as FirebaseUser,
  Auth
} from 'firebase/auth';
import { getFirestore, Firestore } from 'firebase/firestore';
import bundledConfig from '../../firebase-applet-config.json';

const env = typeof import.meta !== 'undefined' && import.meta.env ? import.meta.env : ({} as Record<string, any>);

const REVOKED_FIREBASE_API_KEY = 'AIzaSyDL-B5oHnSA3WixMdnwLgGA2_Q1wRDencQ';
const STALE_FIREBASE_PROJECT_ID = 'financialfree-c171e';

function pickSafeEnv(key: string, fallback: string, rejectedValue?: string): string {
  const raw = typeof env[key] === 'string' ? env[key].trim() : '';
  if (!raw || (rejectedValue && raw === rejectedValue)) {
    return fallback;
  }
  return raw;
}

const rawEnvProject = typeof env.VITE_FIREBASE_PROJECT_ID === 'string' ? env.VITE_FIREBASE_PROJECT_ID.trim() : '';
const rawEnvApiKey = typeof env.VITE_FIREBASE_API_KEY === 'string' ? env.VITE_FIREBASE_API_KEY.trim() : '';
const rawEnvAuthDomain = typeof env.VITE_FIREBASE_AUTH_DOMAIN === 'string' ? env.VITE_FIREBASE_AUTH_DOMAIN.trim() : '';
const useBundledDefaults =
  rawEnvProject === STALE_FIREBASE_PROJECT_ID ||
  rawEnvApiKey === REVOKED_FIREBASE_API_KEY ||
  rawEnvAuthDomain.includes(STALE_FIREBASE_PROJECT_ID);

const bundledDatabaseId =
  typeof (bundledConfig as Record<string, any>).firestoreDatabaseId === 'string'
    ? (bundledConfig as Record<string, any>).firestoreDatabaseId.trim()
    : '';

export const firebaseConfig = {
  apiKey: useBundledDefaults
    ? bundledConfig.apiKey
    : pickSafeEnv('VITE_FIREBASE_API_KEY', bundledConfig.apiKey, REVOKED_FIREBASE_API_KEY),
  authDomain: useBundledDefaults
    ? bundledConfig.authDomain
    : pickSafeEnv('VITE_FIREBASE_AUTH_DOMAIN', bundledConfig.authDomain),
  projectId: useBundledDefaults
    ? bundledConfig.projectId
    : pickSafeEnv('VITE_FIREBASE_PROJECT_ID', bundledConfig.projectId, STALE_FIREBASE_PROJECT_ID),
  storageBucket: useBundledDefaults
    ? bundledConfig.storageBucket
    : pickSafeEnv('VITE_FIREBASE_STORAGE_BUCKET', bundledConfig.storageBucket),
  messagingSenderId: useBundledDefaults
    ? bundledConfig.messagingSenderId
    : pickSafeEnv('VITE_FIREBASE_MESSAGING_SENDER_ID', bundledConfig.messagingSenderId),
  appId: useBundledDefaults
    ? bundledConfig.appId
    : pickSafeEnv('VITE_FIREBASE_APP_ID', bundledConfig.appId),
  measurementId: useBundledDefaults
    ? bundledConfig.measurementId
    : pickSafeEnv('VITE_FIREBASE_MEASUREMENT_ID', bundledConfig.measurementId)
};

export const firebaseDatabaseId =
  (typeof env.VITE_FIREBASE_DATABASE_ID === 'string' ? env.VITE_FIREBASE_DATABASE_ID.trim() : '') ||
  bundledDatabaseId ||
  undefined;

let appInstance: FirebaseApp | null = null;
let authInstance: Auth | null = null;
let firestoreInstance: Firestore | null = null;
let googleProviderInstance: GoogleAuthProvider | null = null;

function initWithConfig(cfg: typeof firebaseConfig, appName?: string) {
  const existing = appName ? getApps().find(a => a.name === appName) : getApps()[0];
  const fbApp = existing || (appName ? initializeApp(cfg, appName) : initializeApp(cfg));
  const fbAuth = getAuth(fbApp);
  const fbDb = firebaseDatabaseId && firebaseDatabaseId !== '(default)'
    ? getFirestore(fbApp, firebaseDatabaseId)
    : getFirestore(fbApp);
  const provider = new GoogleAuthProvider();
  provider.setCustomParameters({ prompt: 'select_account' });
  return { fbApp, fbAuth, fbDb, provider };
}

// Gracefully initialize Firebase only when an API key is provided and valid
if (firebaseConfig.apiKey && firebaseConfig.apiKey.trim().length > 0) {
  try {
    const initialized = initWithConfig(firebaseConfig);
    appInstance = initialized.fbApp;
    authInstance = initialized.fbAuth;
    firestoreInstance = initialized.fbDb;
    googleProviderInstance = initialized.provider;
  } catch (err) {
    console.warn('Firebase initialization skipped or failed safely:', err);
  }
}

export function recoverFirebaseWithBundledConfig(): {
  app: FirebaseApp | null;
  auth: Auth | null;
  firestore: Firestore | null;
  googleProvider: GoogleAuthProvider | null;
} {
  try {
    const fallbackCfg = {
      apiKey: bundledConfig.apiKey,
      authDomain: bundledConfig.authDomain,
      projectId: bundledConfig.projectId,
      storageBucket: bundledConfig.storageBucket,
      messagingSenderId: bundledConfig.messagingSenderId,
      appId: bundledConfig.appId,
      measurementId: bundledConfig.measurementId
    };
    const initialized = initWithConfig(fallbackCfg, 'financialfree-bundled');
    appInstance = initialized.fbApp;
    authInstance = initialized.fbAuth;
    firestoreInstance = initialized.fbDb;
    googleProviderInstance = initialized.provider;
    return {
      app: appInstance,
      auth: authInstance,
      firestore: firestoreInstance,
      googleProvider: googleProviderInstance
    };
  } catch (err) {
    console.warn('Firebase bundled recovery failed:', err);
    return {
      app: appInstance,
      auth: authInstance,
      firestore: firestoreInstance,
      googleProvider: googleProviderInstance
    };
  }
}

export const app = appInstance;
export const auth = authInstance;
export const firestore = firestoreInstance;
export const googleProvider = googleProviderInstance;
export const isFirebaseConfigured = !!(authInstance && firestoreInstance);

export {
  signInWithPopup,
  signInWithRedirect,
  getRedirectResult,
  signInWithEmailAndPassword,
  createUserWithEmailAndPassword,
  signOut,
  onAuthStateChanged,
  sendPasswordResetEmail,
  sendEmailVerification,
  type FirebaseUser
};
