import fs from 'fs';
import path from 'path';

interface FirebaseConfig {
  projectId: string;
  appId: string;
  apiKey: string;
  authDomain: string;
  firestoreDatabaseId?: string;
  storageBucket?: string;
  messagingSenderId?: string;
}

const REVOKED_FIREBASE_KEYS = new Set([
  'AIzaSyDL-B5oHnSA3WixMdnwLgGA2_Q1wRDencQ'
]);
const STALE_FIREBASE_PROJECTS = new Set([
  'financialfree-c171e'
]);

function pickValidApiKey(...candidates: Array<string | undefined>): string {
  for (const raw of candidates) {
    const val = (raw || '').trim();
    if (val && !REVOKED_FIREBASE_KEYS.has(val)) {
      return val;
    }
  }
  return 'AIzaSyCAiGwtVgGpUj6HfPVtRP9qmAIn3iahJdo';
}

function pickValidProjectId(...candidates: Array<string | undefined>): string {
  for (const raw of candidates) {
    const val = (raw || '').trim();
    if (val && !STALE_FIREBASE_PROJECTS.has(val)) {
      return val;
    }
  }
  return 'financialfreestudio';
}

let bundledConfig: Partial<FirebaseConfig> = {};
try {
  const configPath = path.join(process.cwd(), 'firebase-applet-config.json');
  if (fs.existsSync(configPath)) {
    bundledConfig = JSON.parse(fs.readFileSync(configPath, 'utf-8'));
  }
} catch {
  // Use defaults
}

const rawEnvProject = (process.env.FIREBASE_PROJECT_ID || process.env.VITE_FIREBASE_PROJECT_ID || '').trim();
const rawEnvApiKey = (process.env.FIREBASE_API_KEY || process.env.VITE_FIREBASE_API_KEY || '').trim();
const rawEnvAuthDomain = (process.env.FIREBASE_AUTH_DOMAIN || process.env.VITE_FIREBASE_AUTH_DOMAIN || '').trim();
const hasStaleOrRevokedEnv =
  STALE_FIREBASE_PROJECTS.has(rawEnvProject) ||
  REVOKED_FIREBASE_KEYS.has(rawEnvApiKey) ||
  Array.from(STALE_FIREBASE_PROJECTS).some(p => rawEnvAuthDomain.includes(p));

const resolvedProjectId = hasStaleOrRevokedEnv
  ? pickValidProjectId(bundledConfig.projectId)
  : pickValidProjectId(
      bundledConfig.projectId,
      process.env.FIREBASE_PROJECT_ID,
      process.env.VITE_FIREBASE_PROJECT_ID
    );

export let firebaseConfig: FirebaseConfig = {
  projectId: resolvedProjectId,
  appId: hasStaleOrRevokedEnv
    ? (bundledConfig.appId || '1:844725196136:web:d76436c027568bf1b2f2dd')
    : (bundledConfig.appId || process.env.FIREBASE_APP_ID || process.env.VITE_FIREBASE_APP_ID || '1:844725196136:web:d76436c027568bf1b2f2dd'),
  apiKey: hasStaleOrRevokedEnv
    ? pickValidApiKey(bundledConfig.apiKey)
    : pickValidApiKey(
        process.env.FIREBASE_API_KEY,
        process.env.VITE_FIREBASE_API_KEY,
        bundledConfig.apiKey
      ),
  authDomain: bundledConfig.authDomain || `${resolvedProjectId}.firebaseapp.com`,
  firestoreDatabaseId: bundledConfig.firestoreDatabaseId || process.env.FIREBASE_DATABASE_ID || process.env.VITE_FIREBASE_DATABASE_ID || '(default)',
  storageBucket: bundledConfig.storageBucket || `${resolvedProjectId}.firebasestorage.app`,
  messagingSenderId: hasStaleOrRevokedEnv
    ? (bundledConfig.messagingSenderId || '844725196136')
    : (bundledConfig.messagingSenderId || process.env.FIREBASE_MESSAGING_SENDER_ID || process.env.VITE_FIREBASE_MESSAGING_SENDER_ID || '844725196136')
};

function toFirestoreValue(val: any): any {
  if (val === null || val === undefined) return { nullValue: null };
  if (typeof val === 'string') return { stringValue: val };
  if (typeof val === 'boolean') return { booleanValue: val };
  if (typeof val === 'number') {
    return Number.isInteger(val) ? { integerValue: val.toString() } : { doubleValue: val };
  }
  if (Array.isArray(val)) {
    return { arrayValue: { values: val.map(toFirestoreValue) } };
  }
  if (typeof val === 'object') {
    const fields: Record<string, any> = {};
    for (const [k, v] of Object.entries(val)) {
      if (v !== undefined) fields[k] = toFirestoreValue(v);
    }
    return { mapValue: { fields } };
  }
  return { stringValue: String(val) };
}

function fromFirestoreValue(val: any): any {
  if (!val) return null;
  if ('stringValue' in val) return val.stringValue;
  if ('integerValue' in val) return parseInt(val.integerValue, 10);
  if ('doubleValue' in val) return Number(val.doubleValue);
  if ('booleanValue' in val) return val.booleanValue;
  if ('nullValue' in val) return null;
  if ('arrayValue' in val) {
    return (val.arrayValue.values || []).map(fromFirestoreValue);
  }
  if ('mapValue' in val) {
    const res: Record<string, any> = {};
    for (const [k, v] of Object.entries(val.mapValue.fields || {})) {
      res[k] = fromFirestoreValue(v);
    }
    return res;
  }
  return null;
}

function getBaseUrl(): string {
  const dbId = firebaseConfig.firestoreDatabaseId || '(default)';
  return `https://firestore.googleapis.com/v1/projects/${firebaseConfig.projectId}/databases/${dbId}/documents`;
}

export const firestoreRest = {
  async getCollection(collectionName: string): Promise<any[]> {
    try {
      const url = `${getBaseUrl()}/${collectionName}?key=${firebaseConfig.apiKey}`;
      const res = await fetch(url);
      if (!res.ok) return [];
      const json = await res.json();
      if (!json.documents || !Array.isArray(json.documents)) return [];
      return json.documents.map((doc: any) => {
        const fields: Record<string, any> = {};
        for (const [k, v] of Object.entries(doc.fields || {})) {
          fields[k] = fromFirestoreValue(v);
        }
        return fields;
      });
    } catch {
      return [];
    }
  },

  async getDoc(collectionName: string, docId: string): Promise<Record<string, any> | null> {
    try {
      const url = `${getBaseUrl()}/${collectionName}/${docId}?key=${firebaseConfig.apiKey}`;
      const res = await fetch(url);
      if (!res.ok) return null;
      const json = await res.json();
      if (!json.fields) return null;
      const fields: Record<string, any> = {};
      for (const [k, v] of Object.entries(json.fields)) {
        fields[k] = fromFirestoreValue(v);
      }
      return fields;
    } catch {
      return null;
    }
  },

  async setDoc(collectionName: string, docId: string, data: Record<string, any>): Promise<boolean> {
    try {
      const url = `${getBaseUrl()}/${collectionName}/${docId}?key=${firebaseConfig.apiKey}`;
      const fields: Record<string, any> = {};
      for (const [k, v] of Object.entries(data)) {
        if (v !== undefined) fields[k] = toFirestoreValue(v);
      }
      const res = await fetch(url, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ fields })
      });
      return res.ok;
    } catch {
      return false;
    }
  },

  async deleteDoc(collectionName: string, docId: string): Promise<boolean> {
    try {
      const url = `${getBaseUrl()}/${collectionName}/${docId}?key=${firebaseConfig.apiKey}`;
      const res = await fetch(url, { method: 'DELETE' });
      return res.ok;
    } catch {
      return false;
    }
  }
};
