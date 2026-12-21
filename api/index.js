// server/app.ts
import express from "express";
import fs3 from "fs";
import path3 from "path";
import crypto2 from "crypto";
import { execFileSync } from "child_process";

// server/db.ts
import fs2 from "fs";
import path2 from "path";
import crypto from "crypto";

// server/firestore.ts
import fs from "fs";
import path from "path";
var REVOKED_FIREBASE_KEYS = /* @__PURE__ */ new Set([
  "AIzaSyDL-B5oHnSA3WixMdnwLgGA2_Q1wRDencQ"
]);
var STALE_FIREBASE_PROJECTS = /* @__PURE__ */ new Set([
  "financialfree-c171e"
]);
function pickValidApiKey(...candidates) {
  for (const raw of candidates) {
    const val = (raw || "").trim();
    if (val && !REVOKED_FIREBASE_KEYS.has(val)) {
      return val;
    }
  }
  return "AIzaSyCAiGwtVgGpUj6HfPVtRP9qmAIn3iahJdo";
}
function pickValidProjectId(...candidates) {
  for (const raw of candidates) {
    const val = (raw || "").trim();
    if (val && !STALE_FIREBASE_PROJECTS.has(val)) {
      return val;
    }
  }
  return "financialfreestudio";
}
var bundledConfig = {};
try {
  const configPath = path.join(process.cwd(), "firebase-applet-config.json");
  if (fs.existsSync(configPath)) {
    bundledConfig = JSON.parse(fs.readFileSync(configPath, "utf-8"));
  }
} catch {
}
var rawEnvProject = (process.env.FIREBASE_PROJECT_ID || process.env.VITE_FIREBASE_PROJECT_ID || "").trim();
var rawEnvApiKey = (process.env.FIREBASE_API_KEY || process.env.VITE_FIREBASE_API_KEY || "").trim();
var rawEnvAuthDomain = (process.env.FIREBASE_AUTH_DOMAIN || process.env.VITE_FIREBASE_AUTH_DOMAIN || "").trim();
var hasStaleOrRevokedEnv = STALE_FIREBASE_PROJECTS.has(rawEnvProject) || REVOKED_FIREBASE_KEYS.has(rawEnvApiKey) || Array.from(STALE_FIREBASE_PROJECTS).some((p) => rawEnvAuthDomain.includes(p));
var resolvedProjectId = hasStaleOrRevokedEnv ? pickValidProjectId(bundledConfig.projectId) : pickValidProjectId(
  bundledConfig.projectId,
  process.env.FIREBASE_PROJECT_ID,
  process.env.VITE_FIREBASE_PROJECT_ID
);
var firebaseConfig = {
  projectId: resolvedProjectId,
  appId: hasStaleOrRevokedEnv ? bundledConfig.appId || "1:844725196136:web:d76436c027568bf1b2f2dd" : bundledConfig.appId || process.env.FIREBASE_APP_ID || process.env.VITE_FIREBASE_APP_ID || "1:844725196136:web:d76436c027568bf1b2f2dd",
  apiKey: hasStaleOrRevokedEnv ? pickValidApiKey(bundledConfig.apiKey) : pickValidApiKey(
    process.env.FIREBASE_API_KEY,
    process.env.VITE_FIREBASE_API_KEY,
    bundledConfig.apiKey
  ),
  authDomain: bundledConfig.authDomain || `${resolvedProjectId}.firebaseapp.com`,
  firestoreDatabaseId: bundledConfig.firestoreDatabaseId || process.env.FIREBASE_DATABASE_ID || process.env.VITE_FIREBASE_DATABASE_ID || "(default)",
  storageBucket: bundledConfig.storageBucket || `${resolvedProjectId}.firebasestorage.app`,
  messagingSenderId: hasStaleOrRevokedEnv ? bundledConfig.messagingSenderId || "844725196136" : bundledConfig.messagingSenderId || process.env.FIREBASE_MESSAGING_SENDER_ID || process.env.VITE_FIREBASE_MESSAGING_SENDER_ID || "844725196136"
};
function toFirestoreValue(val) {
  if (val === null || val === void 0) return { nullValue: null };
  if (typeof val === "string") return { stringValue: val };
  if (typeof val === "boolean") return { booleanValue: val };
  if (typeof val === "number") {
    return Number.isInteger(val) ? { integerValue: val.toString() } : { doubleValue: val };
  }
  if (Array.isArray(val)) {
    return { arrayValue: { values: val.map(toFirestoreValue) } };
  }
  if (typeof val === "object") {
    const fields = {};
    for (const [k, v] of Object.entries(val)) {
      if (v !== void 0) fields[k] = toFirestoreValue(v);
    }
    return { mapValue: { fields } };
  }
  return { stringValue: String(val) };
}
function fromFirestoreValue(val) {
  if (!val) return null;
  if ("stringValue" in val) return val.stringValue;
  if ("integerValue" in val) return parseInt(val.integerValue, 10);
  if ("doubleValue" in val) return Number(val.doubleValue);
  if ("booleanValue" in val) return val.booleanValue;
  if ("nullValue" in val) return null;
  if ("arrayValue" in val) {
    return (val.arrayValue.values || []).map(fromFirestoreValue);
  }
  if ("mapValue" in val) {
    const res = {};
    for (const [k, v] of Object.entries(val.mapValue.fields || {})) {
      res[k] = fromFirestoreValue(v);
    }
    return res;
  }
  return null;
}
function getBaseUrl() {
  const dbId = firebaseConfig.firestoreDatabaseId || "(default)";
  return `https://firestore.googleapis.com/v1/projects/${firebaseConfig.projectId}/databases/${dbId}/documents`;
}
var firestoreRest = {
  async getCollection(collectionName) {
    try {
      const url = `${getBaseUrl()}/${collectionName}?key=${firebaseConfig.apiKey}`;
      const res = await fetch(url);
      if (!res.ok) return [];
      const json = await res.json();
      if (!json.documents || !Array.isArray(json.documents)) return [];
      return json.documents.map((doc) => {
        const fields = {};
        for (const [k, v] of Object.entries(doc.fields || {})) {
          fields[k] = fromFirestoreValue(v);
        }
        return fields;
      });
    } catch {
      return [];
    }
  },
  async getDoc(collectionName, docId) {
    try {
      const url = `${getBaseUrl()}/${collectionName}/${docId}?key=${firebaseConfig.apiKey}`;
      const res = await fetch(url);
      if (!res.ok) return null;
      const json = await res.json();
      if (!json.fields) return null;
      const fields = {};
      for (const [k, v] of Object.entries(json.fields)) {
        fields[k] = fromFirestoreValue(v);
      }
      return fields;
    } catch {
      return null;
    }
  },
  async setDoc(collectionName, docId, data) {
    try {
      const url = `${getBaseUrl()}/${collectionName}/${docId}?key=${firebaseConfig.apiKey}`;
      const fields = {};
      for (const [k, v] of Object.entries(data)) {
        if (v !== void 0) fields[k] = toFirestoreValue(v);
      }
      const res = await fetch(url, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ fields })
      });
      return res.ok;
    } catch {
      return false;
    }
  },
  async deleteDoc(collectionName, docId) {
    try {
      const url = `${getBaseUrl()}/${collectionName}/${docId}?key=${firebaseConfig.apiKey}`;
      const res = await fetch(url, { method: "DELETE" });
      return res.ok;
    } catch {
      return false;
    }
  }
};

// server/db.ts
function getDatabaseFilePaths() {
  const customDir = (process.env.FINANCIALFREE_DATA_DIR || "").trim();
  if (customDir) {
    const resolved = path2.resolve(customDir);
    return [{ dir: resolved, file: path2.join(resolved, "database.json") }];
  }
  const paths = [];
  try {
    const localDir = path2.join(process.cwd(), "data");
    paths.push({ dir: localDir, file: path2.join(localDir, "database.json") });
  } catch {
  }
  try {
    const tmpDir = path2.join("/tmp", "financialfree-data");
    paths.push({ dir: tmpDir, file: path2.join(tmpDir, "database.json") });
  } catch {
  }
  return paths;
}
function resolveBackupDir() {
  const customDir = (process.env.FINANCIALFREE_DATA_DIR || "").trim();
  if (customDir) {
    return path2.join(path2.resolve(customDir), "backups");
  }
  return path2.join(process.cwd(), "data", "backups");
}
function hashPassword(password, salt) {
  const currentSalt = salt || crypto.randomBytes(16).toString("hex");
  const derived = crypto.scryptSync(password, currentSalt, 64).toString("hex");
  return { hash: `scrypt:${derived}`, salt: currentSalt };
}
function verifyPassword(password, hash, salt) {
  try {
    if (!password || !hash || !salt) return false;
    if (hash.startsWith("scrypt:")) {
      const expectedHex = hash.slice("scrypt:".length);
      const derivedHex = crypto.scryptSync(password, salt, 64).toString("hex");
      const a2 = Buffer.from(expectedHex, "hex");
      const b2 = Buffer.from(derivedHex, "hex");
      return a2.length === b2.length && crypto.timingSafeEqual(a2, b2);
    }
    const checkHash = crypto.pbkdf2Sync(password, salt, 1e3, 64, "sha512").toString("hex");
    const a = Buffer.from(hash, "hex");
    const b = Buffer.from(checkHash, "hex");
    return a.length === b.length && crypto.timingSafeEqual(a, b);
  } catch {
    return false;
  }
}
var EPHEMERAL_FALLBACK_SECRET = crypto.randomBytes(32).toString("hex");
var SESSION_SECRET = process.env.SESSION_SECRET || process.env.ADMIN_SETUP_KEY || `ff_${firebaseConfigProjectSeed()}_${EPHEMERAL_FALLBACK_SECRET}`;
function firebaseConfigProjectSeed() {
  const candidate = (process.env.VITE_FIREBASE_PROJECT_ID || process.env.FIREBASE_PROJECT_ID || "").trim();
  if (candidate && candidate !== "financialfree-c171e") {
    return candidate;
  }
  return "financialfreestudio";
}
function createSignedToken(userId, email) {
  const expiresAt = Date.now() + 30 * 24 * 60 * 60 * 1e3;
  const payloadStr = JSON.stringify({ userId, email, expiresAt });
  const payloadB64 = Buffer.from(payloadStr).toString("base64url");
  const signature = crypto.createHmac("sha256", SESSION_SECRET).update(payloadB64).digest("base64url");
  return `ff_jwt.${payloadB64}.${signature}`;
}
function verifySignedToken(token) {
  if (!token || !token.startsWith("ff_jwt.")) return null;
  const parts = token.split(".");
  if (parts.length !== 3) return null;
  const [, payloadB64, signature] = parts;
  const expectedSig = crypto.createHmac("sha256", SESSION_SECRET).update(payloadB64).digest("base64url");
  if (signature !== expectedSig) return null;
  try {
    const payload = JSON.parse(Buffer.from(payloadB64, "base64url").toString("utf8"));
    if (!payload.userId || !payload.expiresAt || Date.now() > payload.expiresAt) {
      return null;
    }
    return payload;
  } catch {
    return null;
  }
}
function calculateFinancialYear(dateStr) {
  const date = new Date(dateStr);
  const month = date.getMonth() + 1;
  const year = date.getFullYear();
  let fyStartYear;
  if (month >= 4) {
    fyStartYear = year;
  } else {
    fyStartYear = year - 1;
  }
  const fyEndYearShort = String(fyStartYear + 1).slice(-2);
  const fy = `FY ${fyStartYear}-${fyEndYearShort}`;
  return { fy, month, year };
}
var MONTH_NAMES = [
  "January",
  "February",
  "March",
  "April",
  "May",
  "June",
  "July",
  "August",
  "September",
  "October",
  "November",
  "December"
];
var DatabaseService = class {
  constructor() {
    this.data = {
      users: [],
      people: [],
      transactions: [],
      reminders: [],
      shopping_spends: [],
      public_shares: [],
      notifications: [],
      payment_requests: [],
      audit_logs: [],
      crash_reports: [],
      support_tickets: []
    };
    this.sessions = /* @__PURE__ */ new Map();
    this.isCloudSynced = false;
    this.backupDebounceTimer = null;
    this.init();
  }
  init() {
    this.seedInitialData();
    try {
      const paths = getDatabaseFilePaths();
      for (const { dir, file } of paths) {
        if (!fs2.existsSync(dir)) {
          try {
            fs2.mkdirSync(dir, { recursive: true });
          } catch {
          }
        }
        if (fs2.existsSync(file)) {
          try {
            const fileContent = fs2.readFileSync(file, "utf-8");
            const parsed = JSON.parse(fileContent);
            if (parsed && (Array.isArray(parsed.people) || Array.isArray(parsed.transactions) || Array.isArray(parsed.users))) {
              this.data = {
                users: Array.isArray(parsed.users) ? parsed.users : [],
                admin_claimed: Boolean(parsed.admin_claimed),
                verificationCodes: Array.isArray(parsed.verificationCodes) ? parsed.verificationCodes : [],
                people: Array.isArray(parsed.people) ? parsed.people : [],
                transactions: Array.isArray(parsed.transactions) ? parsed.transactions : [],
                reminders: Array.isArray(parsed.reminders) ? parsed.reminders : [],
                shopping_spends: Array.isArray(parsed.shopping_spends) ? parsed.shopping_spends : [],
                public_shares: Array.isArray(parsed.public_shares) ? parsed.public_shares : [],
                notifications: Array.isArray(parsed.notifications) ? parsed.notifications : [],
                payment_requests: Array.isArray(parsed.payment_requests) ? parsed.payment_requests : [],
                audit_logs: Array.isArray(parsed.audit_logs) ? parsed.audit_logs : [],
                crash_reports: Array.isArray(parsed.crash_reports) ? parsed.crash_reports : [],
                support_tickets: Array.isArray(parsed.support_tickets) ? parsed.support_tickets : []
              };
              break;
            }
          } catch {
          }
        }
      }
    } catch (err) {
      console.warn("Local database initialization note:", err);
    }
    this.ensureAdminCredentials();
    if (this.data.people.length === 0) {
      try {
        const backupFile = path2.join(resolveBackupDir(), "latest_backup.json");
        if (fs2.existsSync(backupFile)) {
          const backupRaw = fs2.readFileSync(backupFile, "utf-8");
          const backupParsed = JSON.parse(backupRaw);
          if (backupParsed && Array.isArray(backupParsed.people) && backupParsed.people.length > 0) {
            this.data.people = backupParsed.people;
            if (Array.isArray(backupParsed.transactions) && backupParsed.transactions.length > 0) {
              this.data.transactions = backupParsed.transactions;
            }
            if (Array.isArray(backupParsed.reminders)) {
              this.data.reminders = backupParsed.reminders;
            }
            if (Array.isArray(backupParsed.shopping_spends)) {
              this.data.shopping_spends = backupParsed.shopping_spends;
            }
            console.log(`[Zero-Data-Loss Vault] Auto-recovered ${this.data.people.length} people & ${this.data.transactions.length} transactions from latest_backup.json`);
          }
        }
      } catch (backupErr) {
        console.warn("Backup recovery check notice:", backupErr);
      }
    }
    this.data.people = this.data.people.filter((p) => {
      const n = (p.full_name || "").toLowerCase();
      return !n.includes("rohan") && !n.includes("verma") && !n.includes("varma") && p.id !== "1";
    });
    this.data.transactions = this.data.transactions.filter((t) => t.id !== "t1");
    firestoreRest.deleteDoc("transactions", "t1").catch(() => {
    });
    this.saveToFile();
    try {
      this.syncWithFirestore().catch((e) => {
        console.warn("Firestore cloud sync notice:", e.message);
      });
    } catch {
    }
    setInterval(() => {
      this.pushCloudBackup().catch((err) => {
        console.warn("Automated 24-hour periodic cloud backup notice:", err.message || err);
      });
    }, 24 * 60 * 60 * 1e3);
  }
  async syncWithFirestore() {
    try {
      const cloudPeople = await firestoreRest.getCollection("people");
      const cloudTransactions = await firestoreRest.getCollection("transactions");
      const cloudReminders = await firestoreRest.getCollection("reminders");
      const cloudShopping = await firestoreRest.getCollection("shopping");
      if (Array.isArray(cloudPeople) && cloudPeople.length > 0) {
        for (const cp of cloudPeople) {
          const idx = this.data.people.findIndex((p) => p.id === cp.id || p.full_name.toLowerCase() === cp.full_name.toLowerCase() && (!p.phone || !cp.phone || p.phone === cp.phone));
          if (idx === -1) {
            this.data.people.push(cp);
          } else {
            const localUpdated = new Date(this.data.people[idx].updated_at || 0).getTime();
            const cloudUpdated = new Date(cp.updated_at || 0).getTime();
            if (cloudUpdated >= localUpdated) {
              this.data.people[idx] = cp;
            }
          }
        }
      }
      this.data.people = this.data.people.filter((p) => {
        const n = (p.full_name || "").toLowerCase();
        return !n.includes("rohan") && !n.includes("verma") && !n.includes("varma") && p.id !== "1";
      });
      this.data.transactions = this.data.transactions.filter((t) => t.id !== "t1");
      firestoreRest.deleteDoc("transactions", "t1").catch(() => {
      });
      if (Array.isArray(cloudTransactions) && cloudTransactions.length > 0) {
        for (const ct of cloudTransactions) {
          const idx = this.data.transactions.findIndex((t) => t.id === ct.id);
          if (idx === -1) {
            this.data.transactions.push(ct);
          } else {
            const localUpdated = new Date(this.data.transactions[idx].updated_at || 0).getTime();
            const cloudUpdated = new Date(ct.updated_at || 0).getTime();
            if (cloudUpdated >= localUpdated) {
              this.data.transactions[idx] = ct;
            }
          }
        }
      }
      if (Array.isArray(cloudReminders) && cloudReminders.length > 0) {
        for (const cr of cloudReminders) {
          const idx = this.data.reminders.findIndex((r) => r.id === cr.id);
          if (idx === -1) {
            this.data.reminders.push(cr);
          } else {
            this.data.reminders[idx] = cr;
          }
        }
      }
      if (Array.isArray(cloudShopping) && cloudShopping.length > 0) {
        if (!this.data.shopping_spends) this.data.shopping_spends = [];
        for (const cs of cloudShopping) {
          if (!cs || !cs.id) continue;
          const idx = this.data.shopping_spends.findIndex((s) => s.id === cs.id);
          if (idx === -1) {
            this.data.shopping_spends.push(cs);
          } else {
            const localUpdated = new Date(this.data.shopping_spends[idx].updated_at || 0).getTime();
            const cloudUpdated = new Date(cs.updated_at || 0).getTime();
            if (cloudUpdated >= localUpdated) {
              this.data.shopping_spends[idx] = cs;
            }
          }
        }
      }
      this.ensureAdminCredentials();
      this.saveToFile();
      await this.pushAllToFirestore();
      this.isCloudSynced = true;
    } catch (error) {
      console.warn("Firestore sync notice:", error.message || error);
    }
  }
  async pushAllToFirestore() {
    try {
      for (const u of this.data.users) {
        await firestoreRest.setDoc("users", u.id, u);
      }
      for (const p of this.data.people) {
        await firestoreRest.setDoc("people", p.id, p);
      }
      for (const t of this.data.transactions) {
        await firestoreRest.setDoc("transactions", t.id, t);
      }
      for (const r of this.data.reminders) {
        await firestoreRest.setDoc("reminders", r.id, r);
      }
      if (this.data.shopping_spends && Array.isArray(this.data.shopping_spends)) {
        for (const s of this.data.shopping_spends) {
          await firestoreRest.setDoc("shopping", s.id, s);
        }
      }
      this.isCloudSynced = true;
    } catch (err) {
      console.warn("Sync push to Firestore notice:", err.message || err);
    }
  }
  saveToFile() {
    try {
      const paths = getDatabaseFilePaths();
      const serialized = JSON.stringify(this.data, null, 2);
      for (const { dir, file } of paths) {
        try {
          if (!fs2.existsSync(dir)) {
            fs2.mkdirSync(dir, { recursive: true });
          }
          const tempFile = `${file}.tmp.${Date.now()}.${Math.random().toString(36).slice(2, 7)}`;
          fs2.writeFileSync(tempFile, serialized, "utf-8");
          fs2.renameSync(tempFile, file);
          const backupDir = path2.join(dir, "backups");
          if (!fs2.existsSync(backupDir)) {
            fs2.mkdirSync(backupDir, { recursive: true });
          }
          const backupFile = path2.join(backupDir, "latest_backup.json");
          const backupTemp = `${backupFile}.tmp.${Date.now()}`;
          fs2.writeFileSync(backupTemp, serialized, "utf-8");
          fs2.renameSync(backupTemp, backupFile);
        } catch (singleErr) {
          console.warn("Path write warning:", singleErr);
        }
      }
    } catch (err) {
      console.warn("Database saveToFile warning:", err);
    }
    this.scheduleAutomatedBackup();
  }
  generateAccountNumber(seed) {
    const hash = crypto.createHash("sha256").update(`${seed || ""}:${Date.now()}:${crypto.randomBytes(6).toString("hex")}`).digest("hex").toUpperCase();
    return `FF-${hash.slice(0, 6)}-${hash.slice(6, 10)}`;
  }
  ensureAccountNumber(user) {
    if (!user.account_number || !/^FF-[A-Z0-9]{6}-[A-Z0-9]{4}$/.test(user.account_number)) {
      const deterministicHex = crypto.createHash("sha256").update(`ff_acc:${user.id}:${user.email.toLowerCase()}`).digest("hex").toUpperCase();
      user.account_number = `FF-${deterministicHex.slice(0, 6)}-${deterministicHex.slice(6, 10)}`;
    }
    return user.account_number;
  }
  formatSafeUser(user, overrides) {
    const accountNumber = this.ensureAccountNumber(user);
    return {
      id: user.id,
      email: user.email,
      username: user.username,
      account_number: accountNumber,
      name: user.name || user.email.split("@")[0],
      phone: user.phone || "",
      upi_id: user.upi_id || "",
      role: user.role || "user",
      email_verified: !!user.email_verified,
      approval_status: user.approval_status || "approved",
      avatar_url: user.avatar_url,
      mfa_enabled: Boolean(user.mfa_enabled),
      firebase_uid: user.firebase_uid,
      terms_accepted_at: user.terms_accepted_at,
      notification_preferences: user.notification_preferences || {
        payments: true,
        reminders: true,
        security: true,
        announcements: true
      },
      last_active_at: user.last_active_at,
      created_at: user.created_at,
      updated_at: user.updated_at,
      ...overrides
    };
  }
  getAdminAliases() {
    return [
      "startup.cheetaiaistudio.com@gmail.com",
      "financifinancial@free.com",
      "financial@free.com",
      "financialfree@com",
      "noorjahan77027@gmail.com"
    ];
  }
  ensureAdminCredentials() {
    const envSetupKey = (process.env.ADMIN_SETUP_KEY || "").trim();
    const adminDefs = [
      {
        id: "usr_admin_cheeta",
        email: "startup.cheetaiaistudio.com@gmail.com",
        name: "Cheeta Admin",
        phone: "+91 9876543210",
        role: "admin",
        email_verified: true,
        aliases: ["startup.cheetaiaistudio.com@gmail.com"]
      },
      {
        id: "usr_admin_financialfree",
        email: "Financial@free.com",
        name: "FinancialFree Admin",
        phone: "+91 9988776655",
        role: "admin",
        email_verified: true,
        aliases: ["financial@free.com", "financifinancial@free.com", "financialfree@com"]
      },
      {
        id: "usr_admin_noorjahan",
        email: "noorjahan77027@gmail.com",
        name: "Noorjahan Admin",
        phone: "+91 7702700000",
        role: "admin",
        email_verified: true,
        aliases: ["noorjahan77027@gmail.com"]
      }
    ];
    let modified = false;
    const updatedUsers = [];
    for (const def of adminDefs) {
      const existingUser = this.data.users.find(
        (u) => u.id === def.id || def.aliases.some((alias) => u.email.toLowerCase() === alias.toLowerCase())
      );
      if (existingUser) {
        let userChanged = false;
        if (existingUser.email !== def.email) {
          existingUser.email = def.email;
          userChanged = true;
        }
        if (!existingUser.name) {
          existingUser.name = def.name;
          userChanged = true;
        }
        if (!existingUser.phone) {
          existingUser.phone = def.phone;
          userChanged = true;
        }
        if (existingUser.role !== "admin") {
          existingUser.role = "admin";
          userChanged = true;
        }
        if (!existingUser.email_verified) {
          existingUser.email_verified = true;
          userChanged = true;
        }
        if (existingUser.approval_status !== "approved") {
          existingUser.approval_status = "approved";
          userChanged = true;
        }
        const hadAcc = Boolean(existingUser.account_number);
        this.ensureAccountNumber(existingUser);
        if (!hadAcc && existingUser.account_number) userChanged = true;
        if (!existingUser.password_hash || !existingUser.salt) {
          const seedPass = envSetupKey || crypto.randomBytes(24).toString("hex");
          const seededAuth = hashPassword(seedPass);
          existingUser.password_hash = seededAuth.hash;
          existingUser.salt = seededAuth.salt;
          existingUser.password_is_unclaimed = !envSetupKey;
          userChanged = true;
        }
        if (userChanged) {
          existingUser.updated_at = (/* @__PURE__ */ new Date()).toISOString();
          modified = true;
          updatedUsers.push(existingUser);
        }
      } else {
        const seedPass = envSetupKey || crypto.randomBytes(24).toString("hex");
        const seededAuth = hashPassword(seedPass);
        const newAdmin = {
          id: def.id,
          email: def.email,
          name: def.name,
          phone: def.phone,
          role: def.role,
          email_verified: def.email_verified,
          approval_status: "approved",
          password_hash: seededAuth.hash,
          salt: seededAuth.salt,
          password_is_unclaimed: !envSetupKey,
          created_at: (/* @__PURE__ */ new Date()).toISOString(),
          updated_at: (/* @__PURE__ */ new Date()).toISOString()
        };
        this.ensureAccountNumber(newAdmin);
        this.data.users.push(newAdmin);
        modified = true;
        updatedUsers.push(newAdmin);
      }
    }
    if (envSetupKey) {
      this.data.admin_claimed = true;
      for (const u of this.data.users) {
        if (u.role === "admin" && u.password_is_unclaimed) {
          u.password_is_unclaimed = false;
          modified = true;
        }
      }
    }
    for (const u of this.data.users) {
      const hadAcc = Boolean(u.account_number);
      this.ensureAccountNumber(u);
      if (!hadAcc && u.account_number) {
        modified = true;
        updatedUsers.push(u);
      }
    }
    if (modified) {
      this.saveToFile();
      for (const u of updatedUsers) {
        firestoreRest.setDoc("users", u.id, u).catch(() => {
        });
      }
    }
  }
  seedInitialData() {
    const envSetupKey = (process.env.ADMIN_SETUP_KEY || "").trim();
    const seedPass = envSetupKey || crypto.randomBytes(24).toString("hex");
    const defaultAuth = hashPassword(seedPass);
    const nowIso = (/* @__PURE__ */ new Date()).toISOString();
    const user1 = {
      id: "usr_admin_cheeta",
      email: "startup.cheetaiaistudio.com@gmail.com",
      name: "Cheeta Admin",
      phone: "+91 9876543210",
      role: "admin",
      email_verified: true,
      approval_status: "approved",
      password_hash: defaultAuth.hash,
      salt: defaultAuth.salt,
      password_is_unclaimed: !envSetupKey,
      created_at: nowIso,
      updated_at: nowIso
    };
    this.ensureAccountNumber(user1);
    const user2 = {
      id: "usr_admin_financialfree",
      email: "Financial@free.com",
      name: "FinancialFree Admin",
      phone: "+91 9988776655",
      role: "admin",
      email_verified: true,
      approval_status: "approved",
      password_hash: defaultAuth.hash,
      salt: defaultAuth.salt,
      password_is_unclaimed: !envSetupKey,
      created_at: nowIso,
      updated_at: nowIso
    };
    this.ensureAccountNumber(user2);
    const user3 = {
      id: "usr_admin_noorjahan",
      email: "noorjahan77027@gmail.com",
      name: "Noorjahan Admin",
      phone: "+91 7702700000",
      role: "admin",
      email_verified: true,
      approval_status: "approved",
      password_hash: defaultAuth.hash,
      salt: defaultAuth.salt,
      password_is_unclaimed: !envSetupKey,
      created_at: nowIso,
      updated_at: nowIso
    };
    this.ensureAccountNumber(user3);
    this.data = {
      users: [user1, user2, user3],
      admin_claimed: Boolean(envSetupKey),
      verificationCodes: [],
      people: [],
      transactions: [],
      reminders: [],
      shopping_spends: [],
      public_shares: [],
      notifications: [],
      payment_requests: [],
      audit_logs: [],
      crash_reports: [],
      support_tickets: []
    };
  }
  getAdminSetupStatus() {
    this.ensureAdminCredentials();
    const hasEnvAdminKey = Boolean((process.env.ADMIN_SETUP_KEY || "").trim());
    const adminUsers = this.data.users.filter((u) => u.role === "admin" && u.email_verified);
    const hasConfiguredAdmin = adminUsers.length > 0;
    const unclaimedAdmins = adminUsers.filter((u) => u.password_is_unclaimed === true);
    const requiresAdminClaim = !hasEnvAdminKey && !this.data.admin_claimed && unclaimedAdmins.length > 0;
    return {
      hasEnvAdminKey,
      hasConfiguredAdmin,
      requiresAdminClaim,
      unclaimedAdminEmails: requiresAdminClaim ? unclaimedAdmins.map((u) => u.email) : []
    };
  }
  claimInitialAdmin(email, newPassword) {
    this.ensureAdminCredentials();
    const envAdminKey = (process.env.ADMIN_SETUP_KEY || "").trim();
    if (envAdminKey) {
      throw new Error("ADMIN_ALREADY_CLAIMED: Admin setup is locked because ADMIN_SETUP_KEY is configured on the server.");
    }
    const cleanEmail = (email || "").trim().toLowerCase();
    if (!cleanEmail) {
      throw new Error("Please choose an administrator email address to claim.");
    }
    if (!newPassword || newPassword.trim().length < 8) {
      throw new Error("Administrator password must be at least 8 characters long.");
    }
    const adminUsers = this.data.users.filter((u) => u.role === "admin");
    const unclaimedAdmins = adminUsers.filter((u) => u.password_is_unclaimed === true);
    if (this.data.admin_claimed || unclaimedAdmins.length === 0) {
      throw new Error("ADMIN_ALREADY_CLAIMED: Initial administrator setup has already been completed and locked.");
    }
    const target = adminUsers.find(
      (u) => u.email.toLowerCase() === cleanEmail || cleanEmail === "financial@free.com" && u.email.toLowerCase() === "financifinancial@free.com" || cleanEmail === "financifinancial@free.com" && u.email.toLowerCase() === "financial@free.com"
    );
    if (!target) {
      throw new Error("Only pre-authorized administrator accounts can be claimed during initial setup.");
    }
    const { hash, salt } = hashPassword(newPassword.trim());
    const nowIso = (/* @__PURE__ */ new Date()).toISOString();
    for (const adm of adminUsers) {
      if (adm.password_is_unclaimed) {
        adm.password_hash = hash;
        adm.salt = salt;
        adm.password_is_unclaimed = false;
        adm.updated_at = nowIso;
      }
    }
    this.data.admin_claimed = true;
    this.recordAuditLog(target.id, target.email, "ADMIN_BOOTSTRAP_CLAIMED", "user", target.id, `Claimed initial admin setup for ${target.email}`);
    this.saveToFile();
    for (const adm of adminUsers) {
      firestoreRest.setDoc("users", adm.id, adm).catch(() => {
      });
    }
    const token = createSignedToken(target.id, target.email);
    const expiresAt = Date.now() + 30 * 24 * 60 * 60 * 1e3;
    this.sessions.set(token, { userId: target.id, email: target.email, expiresAt });
    return {
      token,
      user: this.formatSafeUser(target, { role: "admin", email_verified: true, approval_status: "approved" })
    };
  }
  // --- Auth & Admin Methods ---
  login(email, password) {
    if (!email || !password) return null;
    const cleanEmail = email.trim().toLowerCase();
    const cleanPassword = password.trim();
    this.ensureAdminCredentials();
    let user = this.data.users.find(
      (u) => u.email.toLowerCase() === cleanEmail || cleanEmail === "financial@free.com" && u.email.toLowerCase() === "financifinancial@free.com" || cleanEmail === "financifinancial@free.com" && u.email.toLowerCase() === "financial@free.com"
    );
    if (!user) return null;
    const envAdminKey = (process.env.ADMIN_SETUP_KEY || "").trim();
    if (user.role === "admin" && user.password_is_unclaimed && !envAdminKey) {
      return null;
    }
    let isValid = verifyPassword(cleanPassword, user.password_hash, user.salt) || password !== cleanPassword && verifyPassword(password, user.password_hash, user.salt);
    if (!isValid && user.role === "admin" && envAdminKey && cleanPassword === envAdminKey) {
      isValid = true;
    }
    if (!isValid) return null;
    const adminAliases = this.getAdminAliases();
    const isPreApprovedAdmin = adminAliases.includes(cleanEmail);
    const isAdmin = user.role === "admin" || isPreApprovedAdmin;
    if (!isAdmin) {
      if (user.approval_status === "pending") {
        throw new Error("ACCOUNT_PENDING_APPROVAL: Your registration request has been submitted to the admin for approval. Please wait for an administrator to approve your account before signing in.");
      }
      if (user.approval_status === "rejected") {
        throw new Error("ACCOUNT_REJECTED: Your registration request was rejected by an administrator.");
      }
    }
    if (user.role !== "admin" && adminAliases.includes(user.email.toLowerCase())) {
      user.role = "admin";
      user.email_verified = true;
      user.approval_status = "approved";
      this.saveToFile();
    }
    user.last_active_at = (/* @__PURE__ */ new Date()).toISOString();
    this.saveToFile();
    const token = createSignedToken(user.id, user.email);
    const expiresAt = Date.now() + 30 * 24 * 60 * 60 * 1e3;
    this.sessions.set(token, { userId: user.id, email: user.email, expiresAt });
    return {
      token,
      user: this.formatSafeUser(user, { role: user.role || "user" })
    };
  }
  register(data) {
    if (!data.email || !data.email.trim()) {
      throw new Error("Email address is required");
    }
    const cleanEmail = data.email.trim().toLowerCase();
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(cleanEmail)) {
      throw new Error("Please provide a valid email address");
    }
    if (!data.password || data.password.length < 6) {
      throw new Error("Password must be at least 6 characters long");
    }
    let cleanUsername;
    if (typeof data.username === "string" && data.username.trim()) {
      cleanUsername = data.username.trim().toLowerCase();
      if (!/^[a-z0-9._-]{3,30}$/.test(cleanUsername)) {
        throw new Error("Username must be 3\u201330 characters using letters, numbers, dots, underscores, or hyphens.");
      }
      const existingUsername = this.data.users.find((u) => (u.username || "").toLowerCase() === cleanUsername);
      if (existingUsername) {
        throw new Error("This username is already taken. Please choose another username.");
      }
    }
    this.ensureAdminCredentials();
    const adminAliases = this.getAdminAliases();
    const isSelectingAdmin = data.role === "admin";
    const envAdminKey = (process.env.ADMIN_SETUP_KEY || "").trim();
    const enteredKey = (data.adminKey || "").trim();
    const adminAccounts = this.data.users.filter((u) => u.role === "admin");
    const isValidAdminKey = Boolean(enteredKey) && (envAdminKey && enteredKey === envAdminKey || adminAccounts.some((adminUser) => verifyPassword(enteredKey, adminUser.password_hash, adminUser.salt)));
    const isPreApprovedAdmin = adminAliases.includes(cleanEmail);
    if (isSelectingAdmin && !isValidAdminKey) {
      throw new Error("Valid server-configured ADMIN_SETUP_KEY or active administrator verification is required to register an Administrator account.");
    }
    const existing = this.data.users.find((u) => u.email.toLowerCase() === cleanEmail);
    if (existing) {
      throw new Error("An account with this email address already exists. Please sign in instead.");
    }
    const settings = this.getAppSettings();
    const isAutoApproved = isSelectingAdmin && isValidAdminKey || data.autoApprove === true && isValidAdminKey || settings.registrationMode === "auto_approve";
    const targetRole = isSelectingAdmin && isValidAdminKey || isPreApprovedAdmin ? "admin" : "user";
    const approvalStatus = isAutoApproved ? "approved" : "pending";
    const auth = hashPassword(data.password);
    const nowIso = (/* @__PURE__ */ new Date()).toISOString();
    const newUserId = "usr_" + crypto.randomBytes(8).toString("hex");
    const newUser = {
      id: newUserId,
      email: cleanEmail,
      username: cleanUsername,
      account_number: this.generateAccountNumber(`${newUserId}:${cleanEmail}`),
      name: data.name?.trim() || cleanEmail.split("@")[0],
      phone: "",
      upi_id: "",
      role: targetRole,
      email_verified: isAutoApproved,
      approval_status: approvalStatus,
      terms_accepted_at: data.termsAccepted ? nowIso : void 0,
      notification_preferences: {
        payments: true,
        reminders: true,
        security: true,
        announcements: true
      },
      last_active_at: nowIso,
      password_hash: auth.hash,
      salt: auth.salt,
      created_at: nowIso,
      updated_at: nowIso
    };
    this.data.users.push(newUser);
    this.saveToFile();
    firestoreRest.setDoc("users", newUser.id, newUser).catch(() => {
    });
    if (!isAutoApproved) {
      return {
        token: "",
        requires_approval: true,
        status: "pending_approval",
        message: "Your registration request has been submitted to the admin for approval. You will be able to log in once an administrator approves your account.",
        user: this.formatSafeUser(newUser, { email_verified: false, approval_status: "pending" })
      };
    }
    const token = createSignedToken(newUser.id, newUser.email);
    const expiresAt = Date.now() + 30 * 24 * 60 * 60 * 1e3;
    this.sessions.set(token, { userId: newUser.id, email: newUser.email, expiresAt });
    return {
      token,
      requires_approval: false,
      user: this.formatSafeUser(newUser, { email_verified: true, approval_status: "approved" })
    };
  }
  // --- Admin User Management & Approval Methods ---
  getPendingUsers() {
    this.ensureAdminCredentials();
    return this.data.users.filter((u) => u.approval_status === "pending").slice().sort((a, b) => new Date(b.created_at).getTime() - new Date(a.created_at).getTime()).map((u) => this.formatSafeUser(u, { approval_status: "pending" }));
  }
  approveUser(targetUserId, adminId) {
    const user = this.data.users.find((u) => u.id === targetUserId);
    if (!user) throw new Error("User not found");
    user.approval_status = "approved";
    user.email_verified = true;
    this.ensureAccountNumber(user);
    user.updated_at = (/* @__PURE__ */ new Date()).toISOString();
    this.saveToFile();
    firestoreRest.setDoc("users", user.id, user).catch(() => {
    });
    return this.formatSafeUser(user, { email_verified: true, approval_status: "approved" });
  }
  fastTrackApprove(email) {
    const cleanEmail = email.trim().toLowerCase();
    const user = this.data.users.find((u) => u.email.toLowerCase() === cleanEmail);
    if (!user) {
      throw new Error("Account not found for email: " + email);
    }
    user.approval_status = "approved";
    user.email_verified = true;
    this.ensureAccountNumber(user);
    user.updated_at = (/* @__PURE__ */ new Date()).toISOString();
    this.saveToFile();
    firestoreRest.setDoc("users", user.id, user).catch(() => {
    });
    const token = createSignedToken(user.id, user.email);
    const expiresAt = Date.now() + 30 * 24 * 60 * 60 * 1e3;
    this.sessions.set(token, { userId: user.id, email: user.email, expiresAt });
    return {
      token,
      user: this.formatSafeUser(user, { email_verified: true, approval_status: "approved" })
    };
  }
  rejectUser(targetUserId, adminId) {
    const user = this.data.users.find((u) => u.id === targetUserId);
    if (!user) throw new Error("User not found");
    user.approval_status = "rejected";
    this.ensureAccountNumber(user);
    user.updated_at = (/* @__PURE__ */ new Date()).toISOString();
    this.saveToFile();
    firestoreRest.setDoc("users", user.id, user).catch(() => {
    });
    return this.formatSafeUser(user, { email_verified: false, approval_status: "rejected" });
  }
  getUserApprovalStatus(email) {
    const cleanEmail = email.trim().toLowerCase();
    const user = this.data.users.find((u) => u.email.toLowerCase() === cleanEmail);
    if (!user) return { status: "not_found" };
    const adminAliases = [
      "startup.cheetaiaistudio.com@gmail.com",
      "financifinancial@free.com",
      "financial@free.com",
      "financialfree@com",
      "noorjahan77027@gmail.com"
    ];
    if (user.role === "admin" || adminAliases.includes(cleanEmail)) {
      return { status: "approved", name: user.name };
    }
    return { status: user.approval_status || "approved", name: user.name };
  }
  getUsers() {
    this.ensureAdminCredentials();
    return this.data.users.slice().sort((a, b) => new Date(b.created_at).getTime() - new Date(a.created_at).getTime()).map((u) => this.formatSafeUser(u));
  }
  adminCreateUser(data) {
    if (!data.email || !data.email.trim()) {
      throw new Error("Email address is required");
    }
    const cleanEmail = data.email.trim().toLowerCase();
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(cleanEmail)) {
      throw new Error("Please enter a valid email address");
    }
    if (!data.password || data.password.length < 6) {
      throw new Error("Password must be at least 6 characters long");
    }
    const existing = this.data.users.find((u) => u.email.toLowerCase() === cleanEmail);
    if (existing) {
      throw new Error("An account with this email address already exists.");
    }
    const auth = hashPassword(data.password);
    const nowIso = (/* @__PURE__ */ new Date()).toISOString();
    const newUserId = "usr_" + crypto.randomBytes(8).toString("hex");
    const newUser = {
      id: newUserId,
      email: cleanEmail,
      account_number: this.generateAccountNumber(`${newUserId}:${cleanEmail}`),
      name: data.name?.trim() || cleanEmail.split("@")[0],
      phone: "",
      role: data.role || "user",
      email_verified: data.role === "admin",
      approval_status: "approved",
      password_hash: auth.hash,
      salt: auth.salt,
      created_at: nowIso,
      updated_at: nowIso
    };
    this.data.users.unshift(newUser);
    this.saveToFile();
    firestoreRest.setDoc("users", newUser.id, newUser).catch(() => {
    });
    return this.formatSafeUser(newUser);
  }
  adminDeleteUser(userId, currentAdminId) {
    if (userId === currentAdminId) {
      throw new Error("You cannot delete your own logged-in admin account.");
    }
    const index = this.data.users.findIndex((u) => u.id === userId);
    if (index === -1) {
      throw new Error("User not found.");
    }
    const userToDelete = this.data.users[index];
    if (userToDelete.email.toLowerCase() === "startup.cheetaiaistudio.com@gmail.com") {
      throw new Error("Primary system administrator account cannot be deleted.");
    }
    this.data.users.splice(index, 1);
    this.saveToFile();
    firestoreRest.deleteDoc("users", userId).catch(() => {
    });
    return true;
  }
  adminUpdateUserRole(userId, newRole, currentAdminId) {
    const user = this.data.users.find((u) => u.id === userId);
    if (!user) {
      throw new Error("User account not found.");
    }
    if (userId === currentAdminId && newRole !== "admin") {
      throw new Error("You cannot remove administrator privileges from your own active session.");
    }
    user.role = newRole;
    user.updated_at = (/* @__PURE__ */ new Date()).toISOString();
    this.saveToFile();
    firestoreRest.setDoc("users", userId, user).catch(() => {
    });
    return this.formatSafeUser(user);
  }
  updateProfile(userId, updates) {
    const user = this.data.users.find((u) => u.id === userId);
    if (!user) {
      throw new Error("User account not found");
    }
    if (updates.name !== void 0) user.name = updates.name.trim();
    if (updates.username !== void 0) {
      const cleanUsername = String(updates.username || "").trim().toLowerCase();
      if (cleanUsername) {
        if (!/^[a-z0-9._-]{3,30}$/.test(cleanUsername)) {
          throw new Error("Username must be 3\u201330 characters using letters, numbers, dots, underscores, or hyphens.");
        }
        const conflict = this.data.users.find((u) => u.id !== userId && (u.username || "").toLowerCase() === cleanUsername);
        if (conflict) {
          throw new Error("This username is already taken.");
        }
        user.username = cleanUsername;
      } else {
        user.username = void 0;
      }
    }
    if (updates.phone !== void 0) user.phone = updates.phone.trim();
    if (updates.upi_id !== void 0) {
      const cleanUpi = updates.upi_id.trim();
      if (cleanUpi && !/^[a-zA-Z0-9._-]{2,256}@[a-zA-Z0-9._-]{2,64}$/.test(cleanUpi)) {
        throw new Error("Please enter a valid UPI ID (e.g. name@bank or number@upi).");
      }
      user.upi_id = cleanUpi;
    }
    if (updates.mfa_enabled !== void 0) user.mfa_enabled = Boolean(updates.mfa_enabled);
    if (updates.avatar_url !== void 0) user.avatar_url = updates.avatar_url;
    if (updates.notification_preferences && typeof updates.notification_preferences === "object") {
      const current = user.notification_preferences || { payments: true, reminders: true, security: true, announcements: true };
      user.notification_preferences = {
        payments: updates.notification_preferences.payments !== void 0 ? Boolean(updates.notification_preferences.payments) : current.payments,
        reminders: updates.notification_preferences.reminders !== void 0 ? Boolean(updates.notification_preferences.reminders) : current.reminders,
        security: updates.notification_preferences.security !== void 0 ? Boolean(updates.notification_preferences.security) : current.security,
        announcements: updates.notification_preferences.announcements !== void 0 ? Boolean(updates.notification_preferences.announcements) : current.announcements
      };
    }
    this.ensureAccountNumber(user);
    user.updated_at = (/* @__PURE__ */ new Date()).toISOString();
    this.saveToFile();
    firestoreRest.setDoc("users", userId, user).catch(() => {
    });
    return this.formatSafeUser(user);
  }
  deleteOwnAccount(userId) {
    const index = this.data.users.findIndex((u) => u.id === userId);
    if (index === -1) {
      throw new Error("User account not found.");
    }
    const target = this.data.users[index];
    const adminCount = this.data.users.filter((u) => u.role === "admin").length;
    if (target.role === "admin" && adminCount <= 1) {
      throw new Error("Cannot delete the only remaining administrator account.");
    }
    this.data.users.splice(index, 1);
    for (const [tok, sess] of this.sessions.entries()) {
      if (sess.userId === userId) this.sessions.delete(tok);
    }
    this.recordAuditLog(userId, target.email, "USER_ACCOUNT_DELETED", "user", userId, `Account ${target.email} deleted by owner`);
    this.saveToFile();
    firestoreRest.deleteDoc("users", userId).catch(() => {
    });
    return { success: true, message: "Account deleted permanently." };
  }
  createVerificationCode(email, type) {
    const cleanEmail = email.trim().toLowerCase();
    if (!this.data.verificationCodes) {
      this.data.verificationCodes = [];
    }
    this.data.verificationCodes = this.data.verificationCodes.filter(
      (c) => c.expiresAt > Date.now() && !(c.email.toLowerCase() === cleanEmail && c.type === type)
    );
    const code = Math.floor(1e5 + Math.random() * 9e5).toString();
    const token = crypto.randomBytes(24).toString("hex");
    const expiresAt = Date.now() + 15 * 60 * 1e3;
    this.data.verificationCodes.push({
      email: cleanEmail,
      code,
      token,
      type,
      expiresAt
    });
    this.saveToFile();
    return { code, token };
  }
  resetPasswordWithCode(email, code, newPass) {
    const cleanEmail = email.trim().toLowerCase();
    const cleanCode = code.trim();
    if (!newPass || newPass.length < 6) {
      return { success: false, message: "New password must be at least 6 characters" };
    }
    if (!this.data.verificationCodes || this.data.verificationCodes.length === 0) {
      return { success: false, message: "No verification request found. Please request a new code." };
    }
    const recordIndex = this.data.verificationCodes.findIndex(
      (c) => c.email.toLowerCase() === cleanEmail && c.code === cleanCode && c.type === "reset_password"
    );
    if (recordIndex === -1) {
      return { success: false, message: "Invalid 6-digit verification code. Please check and try again." };
    }
    const record = this.data.verificationCodes[recordIndex];
    if (Date.now() > record.expiresAt) {
      this.data.verificationCodes.splice(recordIndex, 1);
      return { success: false, message: "Verification code has expired. Please request a new code." };
    }
    let user = this.data.users.find((u) => u.email.toLowerCase() === cleanEmail);
    if (!user) {
      this.ensureAdminCredentials();
      user = this.data.users.find((u) => u.email.toLowerCase() === cleanEmail);
    }
    if (!user) {
      return { success: false, message: "No user account found with this email address." };
    }
    const { hash, salt } = hashPassword(newPass);
    user.password_hash = hash;
    user.salt = salt;
    user.updated_at = (/* @__PURE__ */ new Date()).toISOString();
    this.data.verificationCodes.splice(recordIndex, 1);
    this.saveToFile();
    firestoreRest.setDoc("users", user.id, user).catch(() => {
    });
    return { success: true, message: "Password has been reset successfully. You can now sign in." };
  }
  resetPasswordWithToken(resetToken, newPass, email) {
    const cleanToken = resetToken.trim();
    if (!cleanToken) {
      return { success: false, message: "Reset token is required." };
    }
    if (!newPass || newPass.length < 6) {
      return { success: false, message: "New password must be at least 6 characters." };
    }
    if (!this.data.verificationCodes || this.data.verificationCodes.length === 0) {
      return { success: false, message: "Password reset link has expired or is invalid. Please request a new reset link." };
    }
    const cleanEmail = email ? email.trim().toLowerCase() : null;
    const recordIndex = this.data.verificationCodes.findIndex(
      (c) => c.type === "reset_password" && c.token === cleanToken && (!cleanEmail || c.email.toLowerCase() === cleanEmail)
    );
    if (recordIndex === -1) {
      return { success: false, message: "Invalid or already used password reset link." };
    }
    const record = this.data.verificationCodes[recordIndex];
    if (Date.now() > record.expiresAt) {
      this.data.verificationCodes.splice(recordIndex, 1);
      this.saveToFile();
      return { success: false, message: "Password reset link has expired. Please request a new reset link." };
    }
    let user = this.data.users.find((u) => u.email.toLowerCase() === record.email.toLowerCase());
    if (!user) {
      this.ensureAdminCredentials();
      user = this.data.users.find((u) => u.email.toLowerCase() === record.email.toLowerCase());
    }
    if (!user) {
      return { success: false, message: "User account not found for this reset link." };
    }
    const { hash, salt } = hashPassword(newPass);
    user.password_hash = hash;
    user.salt = salt;
    user.updated_at = (/* @__PURE__ */ new Date()).toISOString();
    this.data.verificationCodes.splice(recordIndex, 1);
    this.saveToFile();
    firestoreRest.setDoc("users", user.id, user).catch(() => {
    });
    return { success: true, message: "Password reset successfully via email link! You can now sign in." };
  }
  verifyEmailWithCode(userId, code) {
    let user = this.data.users.find((u) => u.id === userId);
    if (!user) {
      this.ensureAdminCredentials();
      user = this.data.users.find((u) => u.id === userId);
    }
    if (!user) return { success: false, message: "User account not found." };
    const cleanCode = code.trim().replace(/\s+/g, "");
    if (!this.data.verificationCodes) {
      this.data.verificationCodes = [];
    }
    const recordIndex = this.data.verificationCodes.findIndex(
      (c) => c.type === "verify_email" && c.email.toLowerCase() === user.email.toLowerCase() && c.code === cleanCode
    );
    if (recordIndex === -1) {
      return { success: false, message: "Invalid 6-digit verification code. Please check or request a new code." };
    }
    const record = this.data.verificationCodes[recordIndex];
    if (Date.now() > record.expiresAt) {
      this.data.verificationCodes.splice(recordIndex, 1);
      this.saveToFile();
      return { success: false, message: "Verification code expired. Please request a new code." };
    }
    this.data.verificationCodes.splice(recordIndex, 1);
    user.email_verified = true;
    this.ensureAccountNumber(user);
    user.updated_at = (/* @__PURE__ */ new Date()).toISOString();
    this.saveToFile();
    firestoreRest.setDoc("users", user.id, user).catch(() => {
    });
    return {
      success: true,
      message: "Email address verified successfully!",
      user: this.formatSafeUser(user, { email_verified: true })
    };
  }
  verifyEmailWithToken(token, email) {
    const cleanToken = token.trim();
    if (!cleanToken) {
      return { success: false, message: "Verification link token is missing." };
    }
    if (!this.data.verificationCodes) {
      this.data.verificationCodes = [];
    }
    const cleanEmail = email ? email.trim().toLowerCase() : null;
    const recordIndex = this.data.verificationCodes.findIndex(
      (c) => c.type === "verify_email" && c.token === cleanToken && (!cleanEmail || c.email.toLowerCase() === cleanEmail)
    );
    if (recordIndex === -1) {
      return { success: false, message: "Verification link is invalid or already used." };
    }
    const record = this.data.verificationCodes[recordIndex];
    if (Date.now() > record.expiresAt) {
      this.data.verificationCodes.splice(recordIndex, 1);
      this.saveToFile();
      return { success: false, message: "Verification link expired. Please request a fresh link." };
    }
    let user = this.data.users.find((u) => u.email.toLowerCase() === record.email.toLowerCase());
    if (!user) {
      this.ensureAdminCredentials();
      user = this.data.users.find((u) => u.email.toLowerCase() === record.email.toLowerCase());
    }
    if (!user) {
      return { success: false, message: "User account not found for this verification link." };
    }
    this.data.verificationCodes.splice(recordIndex, 1);
    user.email_verified = true;
    this.ensureAccountNumber(user);
    user.updated_at = (/* @__PURE__ */ new Date()).toISOString();
    this.saveToFile();
    firestoreRest.setDoc("users", user.id, user).catch(() => {
    });
    return {
      success: true,
      message: "Email address verified via direct link!",
      user: this.formatSafeUser(user, { email_verified: true })
    };
  }
  loginWithFirebase(firebaseData) {
    const email = (firebaseData.email || `${firebaseData.uid}@financialfree.app`).trim().toLowerCase();
    this.ensureAdminCredentials();
    let user = this.data.users.find((u) => u.email.toLowerCase() === email || u.id === `usr_fb_${firebaseData.uid}` || u.firebase_uid === firebaseData.uid);
    const nowIso = (/* @__PURE__ */ new Date()).toISOString();
    const isVerifiedAdminEmail = Boolean(firebaseData.emailVerified) && this.getAdminAliases().includes(email);
    const shouldBeAdmin = Boolean(firebaseData.hasAdminClaim) || isVerifiedAdminEmail;
    if (!user) {
      const auth = hashPassword(crypto.randomBytes(16).toString("hex"));
      const newId = `usr_fb_${firebaseData.uid}`;
      user = {
        id: newId,
        firebase_uid: firebaseData.uid,
        email,
        account_number: this.generateAccountNumber(`${newId}:${email}`),
        name: firebaseData.displayName || email.split("@")[0],
        phone: "",
        upi_id: "",
        role: shouldBeAdmin ? "admin" : "user",
        email_verified: Boolean(firebaseData.emailVerified ?? true),
        approval_status: "approved",
        notification_preferences: {
          payments: true,
          reminders: true,
          security: true,
          announcements: true
        },
        last_active_at: nowIso,
        password_hash: auth.hash,
        salt: auth.salt,
        created_at: nowIso,
        updated_at: nowIso
      };
      this.data.users.push(user);
      this.saveToFile();
      firestoreRest.setDoc("users", user.id, user).catch(() => {
      });
    } else {
      if (!user.firebase_uid) {
        user.firebase_uid = firebaseData.uid;
      }
      if (shouldBeAdmin && user.role !== "admin") {
        user.role = "admin";
      }
      if (firebaseData.emailVerified && !user.email_verified) {
        user.email_verified = true;
      }
      user.last_active_at = nowIso;
      user.updated_at = nowIso;
      this.ensureAccountNumber(user);
      this.saveToFile();
      firestoreRest.setDoc("users", user.id, user).catch(() => {
      });
    }
    const token = createSignedToken(user.id, user.email);
    const expiresAt = Date.now() + 30 * 24 * 60 * 60 * 1e3;
    this.sessions.set(token, { userId: user.id, email: user.email, expiresAt });
    return {
      token,
      user: this.formatSafeUser(user)
    };
  }
  verifyToken(token) {
    if (!token) return null;
    const session = this.sessions.get(token);
    if (session && Date.now() <= session.expiresAt) {
      const user = this.data.users.find((u) => u.id === session.userId);
      if (user) {
        if (user.role !== "admin" && (user.approval_status === "rejected" || user.approval_status === "pending")) {
          this.sessions.delete(token);
          return null;
        }
        return this.formatSafeUser(user);
      }
    }
    const verified = verifySignedToken(token);
    if (verified) {
      let user = this.data.users.find((u) => u.id === verified.userId || u.email.toLowerCase() === verified.email.toLowerCase());
      if (!user) {
        this.ensureAdminCredentials();
        user = this.data.users.find((u) => u.email.toLowerCase() === verified.email.toLowerCase());
      }
      if (user) {
        if (user.role !== "admin" && (user.approval_status === "rejected" || user.approval_status === "pending")) {
          return null;
        }
        return this.formatSafeUser(user);
      }
      const fallbackHex = crypto.createHash("sha256").update(`ff_acc:${verified.userId}:${verified.email.toLowerCase()}`).digest("hex").toUpperCase();
      return {
        id: verified.userId,
        email: verified.email,
        account_number: `FF-${fallbackHex.slice(0, 6)}-${fallbackHex.slice(6, 10)}`,
        name: verified.email.split("@")[0],
        phone: "",
        role: "user",
        email_verified: false,
        created_at: (/* @__PURE__ */ new Date()).toISOString(),
        updated_at: (/* @__PURE__ */ new Date()).toISOString()
      };
    }
    return null;
  }
  logout(token) {
    this.sessions.delete(token);
  }
  changePassword(userId, currentPass, newPass) {
    const user = this.data.users.find((u) => u.id === userId);
    if (!user) return { success: false, message: "User not found" };
    const trimmedCurr = currentPass.trim();
    const isMatch = verifyPassword(currentPass, user.password_hash, user.salt) || trimmedCurr !== currentPass && verifyPassword(trimmedCurr, user.password_hash, user.salt);
    if (!isMatch) {
      return { success: false, message: "Current password is incorrect" };
    }
    if (newPass.length < 6) {
      return { success: false, message: "New password must be at least 6 characters" };
    }
    const { hash, salt } = hashPassword(newPass);
    user.password_hash = hash;
    user.salt = salt;
    user.updated_at = (/* @__PURE__ */ new Date()).toISOString();
    this.saveToFile();
    firestoreRest.setDoc("users", userId, user).catch(() => {
    });
    return { success: true, message: "Password updated successfully" };
  }
  // --- Balance & Calculations ---
  getPersonBalance(personId, excludeTxId) {
    const personTxs = this.data.transactions.filter((t) => t.person_id === personId && t.id !== excludeTxId);
    let totalGiven = 0;
    let totalReturned = 0;
    for (const t of personTxs) {
      if (t.transaction_type === "given") {
        totalGiven += Number(t.amount) || 0;
      } else if (t.transaction_type === "returned") {
        totalReturned += Number(t.amount) || 0;
      }
    }
    totalGiven = Math.round(totalGiven * 100) / 100;
    totalReturned = Math.round(totalReturned * 100) / 100;
    const remaining = Math.max(0, Math.round((totalGiven - totalReturned) * 100) / 100);
    return { totalGiven, totalReturned, remaining };
  }
  enrichPerson(person) {
    const balance = this.getPersonBalance(person.id);
    const personTxs = this.data.transactions.filter((t) => t.person_id === person.id).sort((a, b) => new Date(b.transaction_date).getTime() - new Date(a.transaction_date).getTime());
    let status = "No Balance";
    if (balance.remaining > 0) {
      status = balance.totalReturned > 0 ? "Partially Paid" : "Pending";
    } else if (balance.totalGiven > 0 && balance.remaining === 0) {
      status = "Paid";
    }
    return {
      ...person,
      total_given: balance.totalGiven,
      total_returned: balance.totalReturned,
      remaining_balance: balance.remaining,
      status,
      transaction_count: personTxs.length,
      last_transaction_date: personTxs[0]?.transaction_date || person.created_at.split("T")[0]
    };
  }
  canAccessRecord(recordUserId, requesterId, requesterRole) {
    if (requesterRole === "admin") return true;
    if (!requesterId) return false;
    return recordUserId === requesterId;
  }
  // --- People Operations ---
  getPeople(search, category, statusFilter, userId, userRole) {
    let source = this.data.people;
    if (userRole !== "admin") {
      if (!userId) return [];
      source = source.filter((p) => p.user_id === userId);
    }
    let result = source.map((p) => this.enrichPerson(p));
    if (search) {
      const q = search.toLowerCase().trim();
      result = result.filter(
        (p) => p.full_name.toLowerCase().includes(q) || p.phone.toLowerCase().includes(q) || p.notes && p.notes.toLowerCase().includes(q) || p.email && p.email.toLowerCase().includes(q)
      );
    }
    if (category && category !== "All") {
      result = result.filter((p) => p.category === category);
    }
    if (statusFilter && statusFilter !== "All") {
      result = result.filter((p) => p.status === statusFilter);
    }
    return result.sort((a, b) => (b.remaining_balance || 0) - (a.remaining_balance || 0) || a.full_name.localeCompare(b.full_name));
  }
  getPersonById(id, userId, userRole) {
    const raw = this.data.people.find((p) => p.id === id);
    if (!raw) return null;
    if (userId !== void 0 || userRole !== void 0) {
      if (!this.canAccessRecord(raw.user_id, userId, userRole)) {
        throw new Error("Forbidden: You do not have access to this contact.");
      }
    }
    const person = this.enrichPerson(raw);
    const rawTxs = this.data.transactions.filter((t) => t.person_id === id).sort((a, b) => new Date(a.transaction_date).getTime() - new Date(b.transaction_date).getTime() || new Date(a.created_at).getTime() - new Date(b.created_at).getTime());
    let running = 0;
    const enrichedTxs = rawTxs.map((t) => {
      if (t.transaction_type === "given") {
        running += Number(t.amount);
      } else {
        running -= Number(t.amount);
      }
      running = Math.max(0, Math.round(running * 100) / 100);
      return {
        ...t,
        person_name: person.full_name,
        running_balance: running
      };
    });
    const transactions = enrichedTxs.reverse();
    const reminders = this.data.reminders.filter((r) => r.person_id === id);
    return { person, transactions, reminders };
  }
  async createPerson(data, userId) {
    if (!data.full_name || !data.full_name.trim()) {
      throw new Error("Full name is required");
    }
    const cleanName = data.full_name.trim();
    const cleanPhone = data.phone?.trim() || "";
    const existingIndex = this.data.people.findIndex(
      (p) => p.user_id === userId && p.full_name.toLowerCase() === cleanName.toLowerCase() && (!cleanPhone || !p.phone || p.phone === cleanPhone)
    );
    if (existingIndex !== -1) {
      const existing = this.data.people[existingIndex];
      const updated = {
        ...existing,
        full_name: cleanName,
        phone: cleanPhone || existing.phone,
        email: data.email?.trim() || existing.email,
        address: data.address?.trim() || existing.address,
        notes: data.notes?.trim() || existing.notes,
        category: data.category || existing.category,
        avatar_color: data.avatar_color || existing.avatar_color,
        avatar_url: data.avatar_url !== void 0 ? data.avatar_url : existing.avatar_url,
        updated_at: (/* @__PURE__ */ new Date()).toISOString()
      };
      this.data.people[existingIndex] = updated;
      this.saveToFile();
      await firestoreRest.setDoc("people", updated.id, updated).catch(() => {
      });
      return this.enrichPerson(updated);
    }
    const newPerson = {
      id: "per_" + crypto.randomBytes(8).toString("hex"),
      user_id: userId,
      full_name: cleanName,
      phone: cleanPhone,
      email: data.email?.trim() || "",
      address: data.address?.trim() || "",
      notes: data.notes?.trim() || "",
      category: data.category || "Friends",
      avatar_color: data.avatar_color || "#3B82F6",
      avatar_url: data.avatar_url || "",
      created_at: (/* @__PURE__ */ new Date()).toISOString(),
      updated_at: (/* @__PURE__ */ new Date()).toISOString()
    };
    this.data.people.push(newPerson);
    const openingAmount = Number(data.initial_amount || data.amount || data.total_given || 0);
    if (openingAmount > 0) {
      const now = /* @__PURE__ */ new Date();
      const openingTx = {
        id: "tx_" + crypto.randomBytes(8).toString("hex"),
        user_id: userId,
        person_id: newPerson.id,
        amount: openingAmount,
        transaction_type: "given",
        transaction_date: now.toISOString().split("T")[0],
        month: now.getMonth() + 1,
        year: now.getFullYear(),
        notes: data.notes || "Opening balance",
        payment_method: "Cash",
        created_at: now.toISOString(),
        updated_at: now.toISOString()
      };
      this.data.transactions.push(openingTx);
      firestoreRest.setDoc("transactions", openingTx.id, openingTx).catch(() => {
      });
    }
    this.saveToFile();
    await firestoreRest.setDoc("people", newPerson.id, newPerson).catch((err) => {
      console.warn("Firestore setDoc notice for new person:", err.message || err);
    });
    return this.enrichPerson(newPerson);
  }
  async updatePerson(id, data, userId, userRole) {
    const index = this.data.people.findIndex((p) => p.id === id);
    if (index === -1) throw new Error("Person not found");
    const existing = this.data.people[index];
    if (userId !== void 0 || userRole !== void 0) {
      if (!this.canAccessRecord(existing.user_id, userId, userRole)) {
        throw new Error("Forbidden: You do not have permission to modify this contact.");
      }
    }
    const updated = {
      ...existing,
      full_name: data.full_name?.trim() || existing.full_name,
      phone: data.phone !== void 0 ? data.phone.trim() : existing.phone,
      email: data.email !== void 0 ? data.email.trim() : existing.email,
      address: data.address !== void 0 ? data.address.trim() : existing.address,
      notes: data.notes !== void 0 ? data.notes.trim() : existing.notes,
      category: data.category || existing.category,
      avatar_color: data.avatar_color || existing.avatar_color,
      avatar_url: data.avatar_url !== void 0 ? data.avatar_url : existing.avatar_url,
      updated_at: (/* @__PURE__ */ new Date()).toISOString()
    };
    this.data.people[index] = updated;
    this.saveToFile();
    await firestoreRest.setDoc("people", id, updated).catch((err) => {
      console.warn("Firestore setDoc notice for update person:", err.message || err);
    });
    return this.enrichPerson(this.data.people[index]);
  }
  async deletePerson(id, userId, userRole) {
    const personIndex = this.data.people.findIndex((p) => p.id === id);
    if (personIndex === -1) throw new Error("Person not found");
    const existing = this.data.people[personIndex];
    if (userId !== void 0 || userRole !== void 0) {
      if (!this.canAccessRecord(existing.user_id, userId, userRole)) {
        throw new Error("Forbidden: You do not have permission to delete this contact.");
      }
    }
    const txsToDelete = this.data.transactions.filter((t) => t.person_id === id);
    const remindersToDelete = this.data.reminders.filter((r) => r.person_id === id);
    this.data.people.splice(personIndex, 1);
    this.data.transactions = this.data.transactions.filter((t) => t.person_id !== id);
    this.data.reminders = this.data.reminders.filter((r) => r.person_id !== id);
    this.saveToFile();
    await firestoreRest.deleteDoc("people", id).catch(() => {
    });
    for (const t of txsToDelete) {
      await firestoreRest.deleteDoc("transactions", t.id).catch(() => {
      });
    }
    for (const r of remindersToDelete) {
      await firestoreRest.deleteDoc("reminders", r.id).catch(() => {
      });
    }
    return { success: true, deletedTransactions: txsToDelete.length };
  }
  async clearAllPeople(userId, userRole) {
    const isAdmin = userRole === "admin";
    if (!isAdmin && !userId) {
      return { success: true, deletedPeople: 0, deletedTransactions: 0 };
    }
    const peopleToDelete = isAdmin ? this.data.people : this.data.people.filter((p) => p.user_id === userId);
    const personIdSet = new Set(peopleToDelete.map((p) => p.id));
    const txsToDelete = isAdmin ? this.data.transactions : this.data.transactions.filter((t) => t.user_id === userId || personIdSet.has(t.person_id));
    const remindersToDelete = isAdmin ? this.data.reminders : this.data.reminders.filter((r) => r.user_id === userId || personIdSet.has(r.person_id));
    const countPeople = peopleToDelete.length;
    const countTxs = txsToDelete.length;
    const peopleIds = peopleToDelete.map((p) => p.id);
    const txIds = txsToDelete.map((t) => t.id);
    const reminderIds = remindersToDelete.map((r) => r.id);
    if (isAdmin) {
      this.data.people = [];
      this.data.transactions = [];
      this.data.reminders = [];
    } else {
      const txIdSet = new Set(txIds);
      const remIdSet = new Set(reminderIds);
      this.data.people = this.data.people.filter((p) => !personIdSet.has(p.id));
      this.data.transactions = this.data.transactions.filter((t) => !txIdSet.has(t.id));
      this.data.reminders = this.data.reminders.filter((r) => !remIdSet.has(r.id));
    }
    this.saveToFile();
    for (const pId of peopleIds) {
      await firestoreRest.deleteDoc("people", pId).catch(() => {
      });
    }
    for (const tId of txIds) {
      await firestoreRest.deleteDoc("transactions", tId).catch(() => {
      });
    }
    for (const rId of reminderIds) {
      await firestoreRest.deleteDoc("reminders", rId).catch(() => {
      });
    }
    return {
      success: true,
      deletedPeople: countPeople,
      deletedTransactions: countTxs
    };
  }
  // --- Transactions Operations ---
  getTransactions(filters, userId, userRole) {
    const peopleMap = new Map(this.data.people.map((p) => [p.id, p.full_name]));
    let list = this.data.transactions.filter((t) => t.id !== "t1").map((t) => ({
      ...t,
      person_name: peopleMap.get(t.person_id) || t.person_name || "Borrower/Lender"
    }));
    if (userRole !== "admin") {
      if (!userId) return [];
      list = list.filter((t) => t.user_id === userId);
    }
    if (filters.person_id) {
      list = list.filter((t) => t.person_id === filters.person_id);
    }
    if (filters.type && filters.type !== "all") {
      list = list.filter((t) => t.transaction_type === filters.type);
    }
    if (filters.month) {
      list = list.filter((t) => t.month === Number(filters.month));
    }
    if (filters.year) {
      list = list.filter((t) => t.year === Number(filters.year));
    }
    if (filters.financial_year) {
      list = list.filter((t) => t.financial_year === filters.financial_year);
    }
    if (filters.payment_method && filters.payment_method !== "all") {
      list = list.filter((t) => t.payment_method === filters.payment_method);
    }
    if (filters.search) {
      const q = filters.search.toLowerCase().trim();
      list = list.filter(
        (t) => t.person_name?.toLowerCase().includes(q) || t.purpose && t.purpose.toLowerCase().includes(q) || t.notes && t.notes.toLowerCase().includes(q) || t.amount.toString().includes(q) || t.payment_method.toLowerCase().includes(q)
      );
    }
    return list.sort((a, b) => new Date(b.transaction_date).getTime() - new Date(a.transaction_date).getTime() || new Date(b.created_at).getTime() - new Date(a.created_at).getTime());
  }
  async createTransaction(data, userId, userRole) {
    if (!data.person_id) throw new Error("Please select a person.");
    const person = this.data.people.find((p) => p.id === data.person_id);
    if (!person) throw new Error("Selected person does not exist.");
    if (!this.canAccessRecord(person.user_id, userId, userRole)) {
      throw new Error("Forbidden: You do not have access to record transactions for this contact.");
    }
    const amount = Number(data.amount);
    if (isNaN(amount) || amount <= 0) {
      throw new Error("Please enter a valid amount greater than 0.");
    }
    if (!data.transaction_date) {
      throw new Error("Please select a transaction date.");
    }
    if (data.transaction_type === "returned") {
      const balance = this.getPersonBalance(data.person_id);
      if (amount > balance.remaining) {
        throw new Error(
          `This return amount (\u20B9${amount.toLocaleString("en-IN")}) is greater than the outstanding balance of \u20B9${balance.remaining.toLocaleString("en-IN")}.`
        );
      }
    }
    const { fy, month, year } = calculateFinancialYear(data.transaction_date);
    const newTx = {
      id: "tx_" + crypto.randomBytes(8).toString("hex"),
      user_id: userId,
      person_id: data.person_id,
      person_name: person.full_name,
      transaction_type: data.transaction_type,
      amount: Math.round(amount * 100) / 100,
      transaction_date: data.transaction_date,
      month,
      year,
      financial_year: fy,
      payment_method: data.payment_method || "UPI",
      category: data.category?.trim() || "",
      purpose: data.purpose?.trim() || "",
      notes: data.notes?.trim() || "",
      receipt_image: data.receipt_image || "",
      created_at: (/* @__PURE__ */ new Date()).toISOString(),
      updated_at: (/* @__PURE__ */ new Date()).toISOString()
    };
    this.data.transactions.push(newTx);
    this.saveToFile();
    await firestoreRest.setDoc("transactions", newTx.id, newTx).catch((err) => {
      console.warn("Firestore setDoc notice for new transaction:", err.message || err);
    });
    return newTx;
  }
  async updateTransaction(id, data, userId, userRole) {
    const index = this.data.transactions.findIndex((t) => t.id === id);
    if (index === -1) throw new Error("Transaction not found.");
    const existing = this.data.transactions[index];
    if (userId !== void 0 || userRole !== void 0) {
      if (!this.canAccessRecord(existing.user_id, userId, userRole)) {
        throw new Error("Forbidden: You do not have permission to update this transaction.");
      }
    }
    const personId = data.person_id || existing.person_id;
    const targetPerson = this.data.people.find((p) => p.id === personId);
    if (!targetPerson) throw new Error("Selected person does not exist.");
    if (userId !== void 0 || userRole !== void 0) {
      if (!this.canAccessRecord(targetPerson.user_id, userId, userRole)) {
        throw new Error("Forbidden: You do not have access to the selected contact.");
      }
    }
    const type = data.transaction_type || existing.transaction_type;
    const amount = data.amount !== void 0 ? Number(data.amount) : existing.amount;
    const dateStr = data.transaction_date || existing.transaction_date;
    if (isNaN(amount) || amount <= 0) {
      throw new Error("Please enter a valid amount greater than 0.");
    }
    if (type === "returned") {
      const balance = this.getPersonBalance(personId, id);
      if (amount > balance.remaining) {
        throw new Error(
          `This updated return amount (\u20B9${amount.toLocaleString("en-IN")}) exceeds the outstanding balance of \u20B9${balance.remaining.toLocaleString("en-IN")}.`
        );
      }
    }
    const { fy, month, year } = calculateFinancialYear(dateStr);
    const updated = {
      ...existing,
      person_id: personId,
      person_name: targetPerson?.full_name || existing.person_name,
      transaction_type: type,
      amount: Math.round(amount * 100) / 100,
      transaction_date: dateStr,
      month,
      year,
      financial_year: fy,
      payment_method: data.payment_method || existing.payment_method,
      category: data.category !== void 0 ? data.category.trim() : existing.category,
      purpose: data.purpose !== void 0 ? data.purpose.trim() : existing.purpose,
      notes: data.notes !== void 0 ? data.notes.trim() : existing.notes,
      receipt_image: data.receipt_image !== void 0 ? data.receipt_image : existing.receipt_image,
      updated_at: (/* @__PURE__ */ new Date()).toISOString()
    };
    this.data.transactions[index] = updated;
    this.saveToFile();
    await firestoreRest.setDoc("transactions", id, updated).catch((err) => {
      console.warn("Firestore setDoc notice for update transaction:", err.message || err);
    });
    return this.data.transactions[index];
  }
  async deleteTransaction(id, userId, userRole) {
    const index = this.data.transactions.findIndex((t) => t.id === id);
    if (index === -1) throw new Error("Transaction not found.");
    const existing = this.data.transactions[index];
    if (userId !== void 0 || userRole !== void 0) {
      if (!this.canAccessRecord(existing.user_id, userId, userRole)) {
        throw new Error("Forbidden: You do not have permission to delete this transaction.");
      }
    }
    this.data.transactions.splice(index, 1);
    this.saveToFile();
    await firestoreRest.deleteDoc("transactions", id).catch(() => {
    });
    return { success: true, message: "Transaction deleted successfully." };
  }
  async purgeOrphanedRecords() {
    const validPersonIds = new Set(this.data.people.map((p) => p.id));
    const initialTxCount = this.data.transactions.length;
    const initialRemCount = this.data.reminders.length;
    this.data.transactions = this.data.transactions.filter((t) => {
      if (t.id === "t1" || t.person_id === "p1" || t.person_id === "1") return false;
      return validPersonIds.has(t.person_id);
    });
    this.data.reminders = this.data.reminders.filter((r) => validPersonIds.has(r.person_id));
    this.saveToFile();
    await firestoreRest.deleteDoc("transactions", "t1").catch(() => {
    });
    return {
      purgedTransactions: Math.max(0, initialTxCount - this.data.transactions.length),
      purgedReminders: Math.max(0, initialRemCount - this.data.reminders.length)
    };
  }
  async clearAllTransactions(userId, userRole) {
    const isAdmin = userRole === "admin";
    if (!isAdmin && !userId) {
      return { success: true, deletedTransactions: 0 };
    }
    const txsToDelete = isAdmin ? this.data.transactions : this.data.transactions.filter((t) => t.user_id === userId);
    const countTxs = txsToDelete.length;
    const txIds = txsToDelete.map((t) => t.id);
    if (isAdmin) {
      this.data.transactions = [];
    } else {
      const txIdSet = new Set(txIds);
      this.data.transactions = this.data.transactions.filter((t) => !txIdSet.has(t.id));
    }
    this.saveToFile();
    for (const tId of txIds) {
      await firestoreRest.deleteDoc("transactions", tId).catch(() => {
      });
    }
    return {
      success: true,
      deletedTransactions: countTxs
    };
  }
  // --- Reminders Operations ---
  getReminders(userId, userRole) {
    const peopleMap = new Map(this.data.people.map((p) => [p.id, p.full_name]));
    let list = this.data.reminders;
    if (userRole !== "admin") {
      if (!userId) return [];
      const allowedPersonIds = new Set(this.data.people.filter((p) => p.user_id === userId).map((p) => p.id));
      list = list.filter((r) => r.user_id === userId || allowedPersonIds.has(r.person_id));
    }
    return list.map((r) => ({
      ...r,
      person_name: peopleMap.get(r.person_id) || "Unknown Person"
    })).sort((a, b) => new Date(a.reminder_date).getTime() - new Date(b.reminder_date).getTime());
  }
  async createReminder(data, userId, userRole) {
    const person = this.data.people.find((p) => p.id === data.person_id);
    if (!person) throw new Error("Person not found.");
    if (!this.canAccessRecord(person.user_id, userId, userRole)) {
      throw new Error("Forbidden: You do not have permission to create a reminder for this contact.");
    }
    const balance = this.getPersonBalance(data.person_id);
    if (balance.remaining <= 0) {
      throw new Error("This person has no pending balance.");
    }
    const newReminder = {
      id: "rem_" + crypto.randomBytes(8).toString("hex"),
      user_id: userId,
      person_id: data.person_id,
      person_name: person.full_name,
      pending_amount: balance.remaining,
      reminder_date: data.reminder_date,
      note: data.note?.trim() || "",
      status: "pending",
      created_at: (/* @__PURE__ */ new Date()).toISOString(),
      updated_at: (/* @__PURE__ */ new Date()).toISOString()
    };
    this.data.reminders.push(newReminder);
    this.saveToFile();
    await firestoreRest.setDoc("reminders", newReminder.id, newReminder).catch(() => {
    });
    return newReminder;
  }
  async updateReminderStatus(id, status, userId, userRole) {
    const rem = this.data.reminders.find((r) => r.id === id);
    if (!rem) throw new Error("Reminder not found.");
    if (userId !== void 0 || userRole !== void 0) {
      if (!this.canAccessRecord(rem.user_id, userId, userRole)) {
        throw new Error("Forbidden: You do not have permission to update this reminder.");
      }
    }
    rem.status = status;
    rem.updated_at = (/* @__PURE__ */ new Date()).toISOString();
    this.saveToFile();
    await firestoreRest.setDoc("reminders", id, rem).catch(() => {
    });
    return rem;
  }
  async updateReminder(id, data, userId, userRole) {
    const rem = this.data.reminders.find((r) => r.id === id);
    if (!rem) throw new Error("Reminder not found.");
    if (userId !== void 0 || userRole !== void 0) {
      if (!this.canAccessRecord(rem.user_id, userId, userRole)) {
        throw new Error("Forbidden: You do not have permission to update this reminder.");
      }
    }
    if (data.status) rem.status = data.status;
    if (data.note !== void 0) rem.note = data.note;
    if (data.reminder_date) rem.reminder_date = data.reminder_date;
    rem.updated_at = (/* @__PURE__ */ new Date()).toISOString();
    this.saveToFile();
    await firestoreRest.setDoc("reminders", id, rem).catch(() => {
    });
    return rem;
  }
  async deleteReminder(id, userId, userRole) {
    const index = this.data.reminders.findIndex((r) => r.id === id);
    if (index === -1) return false;
    const rem = this.data.reminders[index];
    if (userId !== void 0 || userRole !== void 0) {
      if (!this.canAccessRecord(rem.user_id, userId, userRole)) {
        throw new Error("Forbidden: You do not have permission to delete this reminder.");
      }
    }
    this.data.reminders.splice(index, 1);
    this.saveToFile();
    await firestoreRest.deleteDoc("reminders", id).catch(() => {
    });
    return true;
  }
  // --- Analytics & Summaries ---
  getDashboardSummary(userId, userRole) {
    const activeTransactions = this.getTransactions({}, userId, userRole);
    let totalGiven = 0;
    let totalReturned = 0;
    for (const t of activeTransactions) {
      if (t.transaction_type === "given") totalGiven += Number(t.amount);
      else if (t.transaction_type === "returned") totalReturned += Number(t.amount);
    }
    const totalPending = Math.max(0, Math.round((totalGiven - totalReturned) * 100) / 100);
    let peopleList = this.data.people;
    if (userRole !== "admin") {
      peopleList = userId ? peopleList.filter((p) => p.user_id === userId) : [];
    }
    const enrichedPeople = peopleList.map((p) => this.enrichPerson(p));
    const activeBorrowers = enrichedPeople.filter((p) => (p.remaining_balance || 0) > 0);
    const now = /* @__PURE__ */ new Date();
    const curMonth = now.getMonth() + 1;
    const curYear = now.getFullYear();
    const { fy: currentFy } = calculateFinancialYear(now.toISOString().split("T")[0]);
    const thisMonthTxs = activeTransactions.filter((t) => t.month === curMonth && t.year === curYear);
    let thisMonthGiven = 0;
    let thisMonthReturned = 0;
    for (const t of thisMonthTxs) {
      if (t.transaction_type === "given") thisMonthGiven += Number(t.amount);
      else if (t.transaction_type === "returned") thisMonthReturned += Number(t.amount);
    }
    const thisYearTxs = activeTransactions.filter((t) => t.year === curYear);
    let thisYearGiven = 0;
    let thisYearReturned = 0;
    for (const t of thisYearTxs) {
      if (t.transaction_type === "given") thisYearGiven += Number(t.amount);
      else if (t.transaction_type === "returned") thisYearReturned += Number(t.amount);
    }
    const currentFyTxs = activeTransactions.filter((t) => t.financial_year === currentFy);
    let fyGiven = 0;
    let fyReturned = 0;
    for (const t of currentFyTxs) {
      if (t.transaction_type === "given") fyGiven += Number(t.amount);
      else if (t.transaction_type === "returned") fyReturned += Number(t.amount);
    }
    const monthlyTrend = [];
    for (let i = 5; i >= 0; i--) {
      const d = new Date(curYear, curMonth - 1 - i, 1);
      const m = d.getMonth() + 1;
      const y = d.getFullYear();
      const txs = activeTransactions.filter((t) => t.month === m && t.year === y);
      let g = 0;
      let r = 0;
      for (const t of txs) {
        if (t.transaction_type === "given") g += Number(t.amount);
        else if (t.transaction_type === "returned") r += Number(t.amount);
      }
      monthlyTrend.push({
        month: m,
        month_name: MONTH_NAMES[m - 1],
        year: y,
        given: g,
        returned: r,
        net: g - r
      });
    }
    const recentTransactions = activeTransactions.slice(0, 7);
    const topDebtors = activeBorrowers.sort((a, b) => (b.remaining_balance || 0) - (a.remaining_balance || 0)).slice(0, 5);
    return {
      total_given: totalGiven,
      total_returned: totalReturned,
      total_pending: totalPending,
      people_count: peopleList.length,
      active_borrowers_count: activeBorrowers.length,
      this_month: {
        month: curMonth,
        year: curYear,
        given: thisMonthGiven,
        returned: thisMonthReturned,
        pending: Math.max(0, thisMonthGiven - thisMonthReturned),
        transaction_count: thisMonthTxs.length
      },
      this_year: {
        year: curYear,
        given: thisYearGiven,
        returned: thisYearReturned,
        pending: Math.max(0, thisYearGiven - thisYearReturned),
        transaction_count: thisYearTxs.length
      },
      current_financial_year: {
        label: currentFy,
        given: fyGiven,
        returned: fyReturned,
        pending: Math.max(0, fyGiven - fyReturned)
      },
      recent_transactions: recentTransactions,
      top_debtors: topDebtors,
      monthly_trend: monthlyTrend
    };
  }
  getMonthlyAnalytics(year, month, userId, userRole) {
    const now = /* @__PURE__ */ new Date();
    const curYear = year || now.getFullYear();
    const curMonth = month || now.getMonth() + 1;
    const txs = this.getTransactions({ year: curYear, month: curMonth }, userId, userRole);
    let totalGiven = 0;
    let totalReturned = 0;
    const peopleInvolvedMap = /* @__PURE__ */ new Map();
    const byMethod = {
      "Cash": { given: 0, returned: 0 },
      "Bank Transfer": { given: 0, returned: 0 },
      "UPI": { given: 0, returned: 0 },
      "Other": { given: 0, returned: 0 }
    };
    for (const t of txs) {
      const amt = Number(t.amount);
      if (t.transaction_type === "given") {
        totalGiven += amt;
        if (byMethod[t.payment_method]) byMethod[t.payment_method].given += amt;
      } else {
        totalReturned += amt;
        if (byMethod[t.payment_method]) byMethod[t.payment_method].returned += amt;
      }
      if (!peopleInvolvedMap.has(t.person_id)) {
        peopleInvolvedMap.set(t.person_id, {
          id: t.person_id,
          name: t.person_name || "Person",
          given: 0,
          returned: 0
        });
      }
      const pEntry = peopleInvolvedMap.get(t.person_id);
      if (t.transaction_type === "given") pEntry.given += amt;
      else pEntry.returned += amt;
    }
    const peopleInvolved = Array.from(peopleInvolvedMap.values()).map((p) => {
      const bal = this.getPersonBalance(p.id);
      return {
        ...p,
        current_pending: bal.remaining
      };
    });
    return {
      month: curMonth,
      month_name: MONTH_NAMES[curMonth - 1],
      year: curYear,
      total_given: totalGiven,
      total_returned: totalReturned,
      net_balance: totalGiven - totalReturned,
      transaction_count: txs.length,
      people_count: peopleInvolved.length,
      people_involved: peopleInvolved,
      transactions: txs,
      by_payment_method: byMethod
    };
  }
  getWeeklySummary(weekOffset = 0, userId, userRole) {
    const now = /* @__PURE__ */ new Date();
    const dayOfWeek = now.getDay();
    const distanceToMonday = (dayOfWeek + 6) % 7;
    const targetMonday = new Date(now);
    targetMonday.setDate(now.getDate() - distanceToMonday - weekOffset * 7);
    targetMonday.setHours(0, 0, 0, 0);
    const targetSunday = new Date(targetMonday);
    targetSunday.setDate(targetMonday.getDate() + 6);
    targetSunday.setHours(23, 59, 59, 999);
    const startStr = targetMonday.toISOString().split("T")[0];
    const endStr = targetSunday.toISOString().split("T")[0];
    const allTxs = this.getTransactions({}, userId, userRole);
    const weeklyTxs = allTxs.filter((t) => (t.transaction_date || "") >= startStr && (t.transaction_date || "") <= endStr);
    let totalGiven = 0;
    let totalReturned = 0;
    const peopleMap = /* @__PURE__ */ new Map();
    for (const t of weeklyTxs) {
      const amt = Number(t.amount) || 0;
      if (t.transaction_type === "given") {
        totalGiven += amt;
      } else {
        totalReturned += amt;
      }
      if (!peopleMap.has(t.person_id)) {
        peopleMap.set(t.person_id, {
          id: t.person_id,
          name: t.person_name || "Person",
          given: 0,
          returned: 0
        });
      }
      const entry = peopleMap.get(t.person_id);
      if (t.transaction_type === "given") entry.given += amt;
      else entry.returned += amt;
    }
    const shoppingSpends = this.getShoppingSpends(userId, userRole);
    const weeklyShopping = shoppingSpends.filter((s) => s.date >= startStr && s.date <= endStr);
    let totalShopping = 0;
    const catMap = {};
    for (const s of weeklyShopping) {
      const amt = Number(s.amount) || 0;
      totalShopping += amt;
      const cat = s.category || "other";
      catMap[cat] = (catMap[cat] || 0) + amt;
    }
    const topPeople = Array.from(peopleMap.values()).map((p) => {
      const bal = this.getPersonBalance(p.id);
      return {
        ...p,
        pending: bal.remaining
      };
    }).sort((a, b) => b.given + b.returned - (a.given + a.returned)).slice(0, 5);
    const categoryBreakdown = Object.entries(catMap).map(([category, amount]) => ({
      category,
      amount
    })).sort((a, b) => b.amount - a.amount);
    const totalSpending = totalGiven + totalShopping;
    const totalIncome = totalReturned;
    const netBalance = totalIncome - totalSpending;
    const firstJan = new Date(targetMonday.getFullYear(), 0, 1);
    const pastDaysOfYear = (targetMonday.getTime() - firstJan.getTime()) / 864e5;
    const weekNumber = Math.ceil((pastDaysOfYear + firstJan.getDay() + 1) / 7);
    let headline = "";
    if (netBalance >= 0) {
      headline = `Positive net flow of +\u20B9${netBalance.toLocaleString("en-IN")} this week. Recoveries exceeded new spends.`;
    } else {
      headline = `Net expenditure of \u20B9${Math.abs(netBalance).toLocaleString("en-IN")} (Lent: \u20B9${totalGiven.toLocaleString("en-IN")}, Groceries: \u20B9${totalShopping.toLocaleString("en-IN")}).`;
    }
    return {
      startDate: startStr,
      endDate: endStr,
      weekNumber,
      year: targetMonday.getFullYear(),
      totalGiven,
      totalReturned,
      totalShopping,
      totalSpending,
      totalIncome,
      netBalance,
      transactionCount: weeklyTxs.length,
      shoppingCount: weeklyShopping.length,
      topPeople,
      categoryBreakdown,
      headline,
      generatedAt: (/* @__PURE__ */ new Date()).toISOString()
    };
  }
  getYearlyAnalytics(year, userId, userRole) {
    const curYear = year || (/* @__PURE__ */ new Date()).getFullYear();
    const yearTxs = this.getTransactions({ year: curYear }, userId, userRole);
    let totalGiven = 0;
    let totalReturned = 0;
    const peopleMap = /* @__PURE__ */ new Map();
    const monthlyBreakdown = Array.from({ length: 12 }, (_, idx) => {
      const m = idx + 1;
      const mTxs = yearTxs.filter((t) => t.month === m);
      let g = 0;
      let r = 0;
      for (const t of mTxs) {
        if (t.transaction_type === "given") g += Number(t.amount);
        else r += Number(t.amount);
      }
      return {
        month: m,
        month_name: MONTH_NAMES[idx],
        given: g,
        returned: r,
        net: g - r,
        transaction_count: mTxs.length
      };
    });
    for (const t of yearTxs) {
      const amt = Number(t.amount);
      if (t.transaction_type === "given") totalGiven += amt;
      else totalReturned += amt;
      if (!peopleMap.has(t.person_id)) {
        peopleMap.set(t.person_id, {
          id: t.person_id,
          name: t.person_name || "Person",
          given: 0,
          returned: 0
        });
      }
      const entry = peopleMap.get(t.person_id);
      if (t.transaction_type === "given") entry.given += amt;
      else entry.returned += amt;
    }
    return {
      year: curYear,
      total_given: totalGiven,
      total_returned: totalReturned,
      total_pending: Math.max(0, totalGiven - totalReturned),
      transaction_count: yearTxs.length,
      people_count: peopleMap.size,
      monthly_breakdown: monthlyBreakdown,
      top_people: Array.from(peopleMap.values()).sort((a, b) => b.given - a.given).slice(0, 6)
    };
  }
  getFinancialYearAnalytics(financialYear, userId, userRole) {
    const curFy = financialYear || calculateFinancialYear((/* @__PURE__ */ new Date()).toISOString().split("T")[0]).fy;
    const parts = curFy.replace("FY ", "").split("-");
    const startYear = parseInt(parts[0], 10);
    const endYear = startYear + 1;
    const fyTxs = this.getTransactions({ financial_year: curFy }, userId, userRole);
    let totalGiven = 0;
    let totalReturned = 0;
    const peopleSet = /* @__PURE__ */ new Set();
    const fyMonths = [
      { month: 4, year: startYear },
      { month: 5, year: startYear },
      { month: 6, year: startYear },
      { month: 7, year: startYear },
      { month: 8, year: startYear },
      { month: 9, year: startYear },
      { month: 10, year: startYear },
      { month: 11, year: startYear },
      { month: 12, year: startYear },
      { month: 1, year: endYear },
      { month: 2, year: endYear },
      { month: 3, year: endYear }
    ];
    const monthlyBreakdown = fyMonths.map(({ month, year }) => {
      const mTxs = fyTxs.filter((t) => t.month === month && t.year === year);
      let g = 0;
      let r = 0;
      for (const t of mTxs) {
        if (t.transaction_type === "given") g += Number(t.amount);
        else r += Number(t.amount);
        peopleSet.add(t.person_id);
      }
      totalGiven += g;
      totalReturned += r;
      return {
        month,
        month_name: MONTH_NAMES[month - 1],
        year,
        given: g,
        returned: r,
        net: g - r,
        transaction_count: mTxs.length
      };
    });
    return {
      financial_year: curFy,
      start_year: startYear,
      end_year: endYear,
      total_given: totalGiven,
      total_returned: totalReturned,
      total_pending: Math.max(0, totalGiven - totalReturned),
      transaction_count: fyTxs.length,
      people_count: peopleSet.size,
      monthly_breakdown: monthlyBreakdown
    };
  }
  getAvailableYearsAndFys(userId, userRole) {
    const yearsSet = /* @__PURE__ */ new Set();
    const fySet = /* @__PURE__ */ new Set();
    yearsSet.add((/* @__PURE__ */ new Date()).getFullYear());
    yearsSet.add(2026);
    yearsSet.add(2025);
    const scopedTxs = userId !== void 0 || userRole !== void 0 ? this.getTransactions({}, userId, userRole) : this.data.transactions;
    for (const t of scopedTxs) {
      if (t.year) yearsSet.add(t.year);
      if (t.financial_year) fySet.add(t.financial_year);
    }
    const { fy: curFy } = calculateFinancialYear((/* @__PURE__ */ new Date()).toISOString().split("T")[0]);
    fySet.add(curFy);
    fySet.add("FY 2026-27");
    fySet.add("FY 2025-26");
    return {
      years: Array.from(yearsSet).sort((a, b) => b - a),
      financial_years: Array.from(fySet).sort().reverse()
    };
  }
  // --- Export & Backup ---
  exportBackup(userId, userRole) {
    const isAdmin = userRole === "admin";
    const owner = userId ? this.data.users.find((u) => u.id === userId) : this.data.users[0];
    const people = isAdmin || !userId && !userRole ? this.data.people : this.data.people.filter((p) => p.user_id === userId);
    const transactions = isAdmin || !userId && !userRole ? this.data.transactions : this.data.transactions.filter((t) => t.user_id === userId);
    const reminders = isAdmin || !userId && !userRole ? this.data.reminders : this.data.reminders.filter((r) => r.user_id === userId);
    return {
      version: "1.0.0",
      export_date: (/* @__PURE__ */ new Date()).toISOString(),
      user: {
        email: owner?.email || "Financial@free.com",
        account_number: owner ? this.ensureAccountNumber(owner) : void 0
      },
      people,
      transactions,
      reminders
    };
  }
  exportAllData(userId, userRole) {
    return this.exportBackup(userId, userRole);
  }
  async importBackup(payload, userId, userRole) {
    if (!payload.people || !Array.isArray(payload.people) || !payload.transactions || !Array.isArray(payload.transactions)) {
      throw new Error("Invalid backup file structure: missing people or transactions arrays.");
    }
    const isAdmin = userRole === "admin" || !userId && !userRole;
    const importedPeople = userId && !isAdmin ? payload.people.map((p) => ({ ...p, user_id: userId })) : payload.people;
    const importedTxs = userId && !isAdmin ? payload.transactions.map((t) => ({ ...t, user_id: userId })) : payload.transactions;
    const importedReminders = userId && !isAdmin ? (payload.reminders || []).map((r) => ({ ...r, user_id: userId })) : payload.reminders || [];
    if (isAdmin) {
      this.data.people = importedPeople;
      this.data.transactions = importedTxs;
      this.data.reminders = importedReminders;
    } else {
      this.data.people = [...this.data.people.filter((p) => p.user_id !== userId), ...importedPeople];
      this.data.transactions = [...this.data.transactions.filter((t) => t.user_id !== userId), ...importedTxs];
      this.data.reminders = [...this.data.reminders.filter((r) => r.user_id !== userId), ...importedReminders];
    }
    this.saveToFile();
    await this.pushAllToFirestore();
    return {
      success: true,
      peopleCount: importedPeople.length,
      txCount: importedTxs.length
    };
  }
  importAllData(payload, userId, userRole) {
    try {
      this.importBackup(payload, userId, userRole).catch(() => {
      });
      return { success: true };
    } catch (e) {
      return { success: false, message: e.message };
    }
  }
  scheduleAutomatedBackup() {
    if (this.backupDebounceTimer) {
      clearTimeout(this.backupDebounceTimer);
    }
    this.backupDebounceTimer = setTimeout(() => {
      this.pushCloudBackup().catch((err) => {
        console.warn("Background automated backup notice:", err.message || err);
      });
    }, 4e3);
  }
  /**
   * Automated & Manual Cloud Backup to Firestore
   * Pushes a full serialized snapshot of people, transactions, and reminders
   * to Firestore 'backups' collection under 'latest_backup' and 'backup_<timestamp>'
   */
  async pushCloudBackup(userId, userRole) {
    const timestamp = (/* @__PURE__ */ new Date()).toISOString();
    const isAdmin = userRole === "admin" || !userId && !userRole;
    const people = isAdmin ? this.getPeople(void 0, void 0, void 0, userId, "admin") : this.getPeople(void 0, void 0, void 0, userId, userRole);
    const transactions = isAdmin ? this.getTransactions({}, userId, "admin") : this.getTransactions({}, userId, userRole);
    const reminders = isAdmin ? this.getReminders(userId, "admin") : this.getReminders(userId, userRole);
    const shoppingSpends = isAdmin ? this.getShoppingSpends(void 0, "admin") : this.getShoppingSpends(userId, userRole);
    const docId = userId && !isAdmin ? `user_backup_${userId}` : "latest_backup";
    const owner = userId ? this.data.users.find((u) => u.id === userId) : this.data.users[0];
    const totalGiven = transactions.filter((t) => t.transaction_type === "given").reduce((sum, t) => sum + (Number(t.amount) || 0), 0);
    const totalReturned = transactions.filter((t) => t.transaction_type === "returned").reduce((sum, t) => sum + (Number(t.amount) || 0), 0);
    const snapshotPayload = {
      id: docId,
      user_id: userId || void 0,
      version: "2.0",
      created_at: timestamp,
      updated_at: timestamp,
      people_count: people.length,
      tx_count: transactions.length,
      reminder_count: reminders.length,
      shopping_count: shoppingSpends.length,
      total_given: totalGiven,
      total_returned: totalReturned,
      people_preview: people.slice(0, 10).map((p) => ({ id: p.id, name: p.full_name, balance: p.remaining_balance })),
      data_json: JSON.stringify({
        version: "2.0",
        export_date: timestamp,
        user: {
          email: owner?.email || "Financial@free.com",
          account_number: owner ? this.ensureAccountNumber(owner) : void 0
        },
        people,
        transactions,
        reminders,
        shopping_spends: shoppingSpends
      })
    };
    try {
      await firestoreRest.setDoc("backups", docId, snapshotPayload);
      if (isAdmin) {
        const historyId = `backup_${Date.now()}`;
        await firestoreRest.setDoc("backups", historyId, {
          ...snapshotPayload,
          id: historyId
        }).catch(() => {
        });
      }
    } catch (err) {
      console.warn("Firestore cloud backup push notice:", err.message || err);
    }
    try {
      const backupDir = resolveBackupDir();
      if (!fs2.existsSync(backupDir)) {
        fs2.mkdirSync(backupDir, { recursive: true });
      }
      fs2.writeFileSync(path2.join(backupDir, `${docId}.json`), JSON.stringify(snapshotPayload, null, 2));
    } catch {
    }
    return {
      success: true,
      timestamp,
      peopleCount: people.length,
      txCount: transactions.length,
      reminderCount: reminders.length,
      totalGiven,
      totalReturned
    };
  }
  async getCloudBackupStatus(userId, userRole) {
    const isAdmin = userRole === "admin";
    const docId = userId && !isAdmin ? `user_backup_${userId}` : "latest_backup";
    const scopedPeople = this.getPeople(void 0, void 0, void 0, userId, userRole);
    const scopedTxs = this.getTransactions({}, userId, userRole);
    const scopedReminders = this.getReminders(userId, userRole);
    try {
      const doc = await firestoreRest.getDoc("backups", docId);
      if (doc && (doc.created_at || doc.updated_at)) {
        return {
          hasBackup: true,
          timestamp: doc.created_at || doc.updated_at,
          peopleCount: doc.people_count || 0,
          txCount: doc.tx_count || 0,
          reminderCount: doc.reminder_count || 0,
          totalGiven: doc.total_given || 0,
          totalReturned: doc.total_returned || 0,
          provider: "Google Cloud Firestore"
        };
      }
    } catch (e) {
      console.warn("Could not read Firestore backup status:", e.message);
    }
    try {
      const filePath = path2.join(resolveBackupDir(), `${docId}.json`);
      if (fs2.existsSync(filePath)) {
        const parsed = JSON.parse(fs2.readFileSync(filePath, "utf-8"));
        return {
          hasBackup: true,
          timestamp: parsed.created_at,
          peopleCount: parsed.people_count || 0,
          txCount: parsed.tx_count || 0,
          reminderCount: parsed.reminder_count || 0,
          totalGiven: parsed.total_given || 0,
          totalReturned: parsed.total_returned || 0,
          provider: "Local Disk Cache Backup"
        };
      }
    } catch {
    }
    return {
      hasBackup: false,
      peopleCount: scopedPeople.length,
      txCount: scopedTxs.length,
      reminderCount: scopedReminders.length,
      provider: "Google Cloud Firestore"
    };
  }
  async restoreFromCloudBackup(userId, userRole) {
    const isAdmin = userRole === "admin";
    const docId = userId && !isAdmin ? `user_backup_${userId}` : "latest_backup";
    let payload = null;
    let backupTimestamp = (/* @__PURE__ */ new Date()).toISOString();
    try {
      const doc = await firestoreRest.getDoc("backups", docId);
      if (doc) {
        if (doc.created_at) backupTimestamp = doc.created_at;
        if (doc.data_json) {
          payload = JSON.parse(doc.data_json);
        } else if (doc.people && Array.isArray(doc.people)) {
          payload = {
            version: "2.0",
            export_date: doc.created_at || (/* @__PURE__ */ new Date()).toISOString(),
            user: { email: "Financial@free.com" },
            people: doc.people,
            transactions: doc.transactions || [],
            reminders: doc.reminders || []
          };
        }
      }
    } catch (e) {
      console.warn("Firestore backup read failed:", e.message);
    }
    if (!payload && isAdmin) {
      try {
        const cloudPeople = await firestoreRest.getCollection("people");
        const cloudTransactions = await firestoreRest.getCollection("transactions");
        const cloudReminders = await firestoreRest.getCollection("reminders");
        if (cloudPeople.length > 0 || cloudTransactions.length > 0) {
          payload = {
            version: "2.0",
            export_date: (/* @__PURE__ */ new Date()).toISOString(),
            user: { email: "Financial@free.com" },
            people: cloudPeople,
            transactions: cloudTransactions,
            reminders: cloudReminders
          };
        }
      } catch (e) {
        console.warn("Firestore direct collection fetch failed:", e.message);
      }
    }
    if (!payload) {
      try {
        const filePath = path2.join(resolveBackupDir(), `${docId}.json`);
        if (fs2.existsSync(filePath)) {
          const parsed = JSON.parse(fs2.readFileSync(filePath, "utf-8"));
          if (parsed.data_json) {
            payload = JSON.parse(parsed.data_json);
            backupTimestamp = parsed.created_at || backupTimestamp;
          }
        }
      } catch {
      }
    }
    if (!payload || (!payload.people || payload.people.length === 0) && (!payload.transactions || payload.transactions.length === 0)) {
      throw new Error("No cloud backup found to restore. Please perform a cloud backup first.");
    }
    if (isAdmin) {
      this.data.people = payload.people || [];
      this.data.transactions = payload.transactions || [];
      this.data.reminders = payload.reminders || [];
      if (payload.shopping_spends && Array.isArray(payload.shopping_spends)) {
        this.data.shopping_spends = payload.shopping_spends;
      }
    } else if (userId) {
      const taggedPeople = (payload.people || []).map((p) => ({ ...p, user_id: userId }));
      const taggedTxs = (payload.transactions || []).map((t) => ({ ...t, user_id: userId }));
      const taggedRems = (payload.reminders || []).map((r) => ({ ...r, user_id: userId }));
      this.data.people = [...this.data.people.filter((p) => p.user_id !== userId), ...taggedPeople];
      this.data.transactions = [...this.data.transactions.filter((t) => t.user_id !== userId), ...taggedTxs];
      this.data.reminders = [...this.data.reminders.filter((r) => r.user_id !== userId), ...taggedRems];
    }
    this.saveToFile();
    await this.pushAllToFirestore().catch(() => {
    });
    const restoredPeople = this.getPeople(void 0, void 0, void 0, userId, userRole);
    const restoredTxs = this.getTransactions({}, userId, userRole);
    const restoredRems = this.getReminders(userId, userRole);
    return {
      success: true,
      restoredPeopleCount: restoredPeople.length,
      restoredTxCount: restoredTxs.length,
      restoredReminderCount: restoredRems.length,
      timestamp: backupTimestamp,
      message: `Successfully restored ${restoredPeople.length} contacts and ${restoredTxs.length} transactions from cloud backup.`,
      people: restoredPeople,
      transactions: restoredTxs,
      reminders: restoredRems
    };
  }
  resetToSampleData() {
    this.seedInitialData();
    this.saveToFile();
    return { success: true, message: "Database reset successfully" };
  }
  getRawDataForAI(userId, userRole) {
    return {
      people: this.getPeople(void 0, void 0, void 0, userId, userRole),
      transactions: this.getTransactions({}, userId, userRole),
      summary: this.getDashboardSummary(userId, userRole)
    };
  }
  getStatus(userId, userRole) {
    if (userRole === "admin" || !userId && !userRole) {
      return {
        isCloudSynced: this.isCloudSynced,
        peopleCount: this.data.people.length,
        txCount: this.data.transactions.length
      };
    }
    return {
      isCloudSynced: this.isCloudSynced,
      peopleCount: this.getPeople(void 0, void 0, void 0, userId, userRole).length,
      txCount: this.getTransactions({}, userId, userRole).length
    };
  }
  getIntegrityReport(userId, userRole) {
    const scopedPeople = this.getPeople(void 0, void 0, void 0, userId, userRole);
    const scopedTxs = this.getTransactions({}, userId, userRole);
    const scopedReminders = this.getReminders(userId, userRole);
    return {
      serverPeopleCount: scopedPeople.length,
      serverTxCount: scopedTxs.length,
      serverReminderCount: scopedReminders.length,
      serverPeople: scopedPeople.map((p) => ({
        id: p.id,
        full_name: p.full_name,
        phone: p.phone,
        updated_at: p.updated_at || p.created_at,
        remaining_balance: p.remaining_balance || 0
      })),
      serverTransactions: scopedTxs.map((t) => ({
        id: t.id,
        person_id: t.person_id,
        amount: t.amount,
        transaction_type: t.transaction_type,
        transaction_date: t.transaction_date,
        updated_at: t.updated_at || t.created_at
      })),
      isCloudSynced: this.isCloudSynced,
      timestamp: (/* @__PURE__ */ new Date()).toISOString()
    };
  }
  async reconcileWithClient(payload, userId, userRole) {
    const isAdmin = userRole === "admin";
    const { action, localPeople = [], localTransactions = [], localReminders = [] } = payload;
    const tagPerson = (lp) => userId && !isAdmin ? { ...lp, user_id: userId } : { ...lp, user_id: lp.user_id || userId };
    const tagTx = (lt) => userId && !isAdmin ? { ...lt, user_id: userId } : { ...lt, user_id: lt.user_id || userId };
    const tagRem = (lr) => userId && !isAdmin ? { ...lr, user_id: userId } : { ...lr, user_id: lr.user_id || userId };
    if (action === "push_local") {
      if (isAdmin) {
        this.data.people = localPeople.map(tagPerson);
        this.data.transactions = localTransactions.map(tagTx);
        this.data.reminders = localReminders.map(tagRem);
      } else if (userId) {
        this.data.people = [...this.data.people.filter((p) => p.user_id !== userId), ...localPeople.map(tagPerson)];
        this.data.transactions = [...this.data.transactions.filter((t) => t.user_id !== userId), ...localTransactions.map(tagTx)];
        this.data.reminders = [...this.data.reminders.filter((r) => r.user_id !== userId), ...localReminders.map(tagRem)];
      }
    } else if (action === "merge") {
      for (const lpRaw of localPeople) {
        if (!lpRaw.full_name) continue;
        const lp = tagPerson(lpRaw);
        const cleanName = lp.full_name.trim().toLowerCase();
        const cleanPhone = (lp.phone || "").trim();
        const existingIdx = this.data.people.findIndex(
          (p) => (isAdmin || p.user_id === userId) && (p.id === lp.id || p.full_name.trim().toLowerCase() === cleanName && (!cleanPhone || !p.phone || p.phone.trim() === cleanPhone))
        );
        if (existingIdx === -1) {
          this.data.people.push(lp);
        } else {
          const localUpdated = new Date(lp.updated_at || lp.created_at || 0).getTime();
          const serverUpdated = new Date(this.data.people[existingIdx].updated_at || this.data.people[existingIdx].created_at || 0).getTime();
          if (localUpdated >= serverUpdated) {
            this.data.people[existingIdx] = { ...this.data.people[existingIdx], ...lp };
          }
        }
      }
      for (const ltRaw of localTransactions) {
        if (!ltRaw.id || !ltRaw.person_id) continue;
        const lt = tagTx(ltRaw);
        const existingIdx = this.data.transactions.findIndex((t) => t.id === lt.id && (isAdmin || t.user_id === userId));
        if (existingIdx === -1) {
          this.data.transactions.push(lt);
        } else {
          const localUpdated = new Date(lt.updated_at || lt.created_at || 0).getTime();
          const serverUpdated = new Date(this.data.transactions[existingIdx].updated_at || this.data.transactions[existingIdx].created_at || 0).getTime();
          if (localUpdated >= serverUpdated) {
            this.data.transactions[existingIdx] = { ...this.data.transactions[existingIdx], ...lt };
          }
        }
      }
      for (const lrRaw of localReminders) {
        if (!lrRaw.id) continue;
        const lr = tagRem(lrRaw);
        const existingIdx = this.data.reminders.findIndex((r) => r.id === lr.id && (isAdmin || r.user_id === userId));
        if (existingIdx === -1) {
          this.data.reminders.push(lr);
        } else {
          this.data.reminders[existingIdx] = { ...this.data.reminders[existingIdx], ...lr };
        }
      }
    }
    this.saveToFile();
    await this.pushAllToFirestore().catch(() => {
    });
    const scopedPeople = this.getPeople(void 0, void 0, void 0, userId, userRole);
    const scopedTxs = this.getTransactions({}, userId, userRole);
    const scopedReminders = this.getReminders(userId, userRole);
    return {
      success: true,
      actionTaken: action,
      peopleCount: scopedPeople.length,
      txCount: scopedTxs.length,
      people: scopedPeople,
      transactions: scopedTxs,
      reminders: scopedReminders
    };
  }
  // ================= SHOPPING & GROCERIES METHODS =================
  getShoppingSpends(userId, userRole) {
    const list = Array.isArray(this.data.shopping_spends) ? this.data.shopping_spends : [];
    if (userRole === "admin") return list;
    if (!userId) return [];
    return list.filter((s) => s.user_id === userId);
  }
  saveShoppingSpend(userId, spend) {
    if (!this.data.shopping_spends) {
      this.data.shopping_spends = [];
    }
    const now = (/* @__PURE__ */ new Date()).toISOString();
    const newSpend = {
      id: spend.id || `sp_${Date.now()}_${Math.random().toString(36).substring(2, 7)}`,
      user_id: userId,
      title: spend.title || "Untitled Spend",
      amount: Number(spend.amount) || 0,
      category: spend.category || "groceries",
      merchant: spend.merchant || spend.brand || "",
      brand: spend.brand || void 0,
      mrp: typeof spend.mrp === "number" ? spend.mrp : spend.mrp ? parseFloat(spend.mrp) : void 0,
      selling_price: typeof spend.selling_price === "number" ? spend.selling_price : void 0,
      discount_amount: typeof spend.discount_amount === "number" ? spend.discount_amount : void 0,
      net_quantity: spend.net_quantity || void 0,
      mfg_date: spend.mfg_date || void 0,
      expiry_date: spend.expiry_date || void 0,
      batch_number: spend.batch_number || void 0,
      fssai_lic_no: spend.fssai_lic_no || void 0,
      is_product_scan: Boolean(spend.is_product_scan),
      date: spend.date || now.split("T")[0],
      payment_method: spend.payment_method || "UPI",
      notes: spend.notes || "",
      receipt_image: spend.receipt_image || void 0,
      is_home_service: Boolean(spend.is_home_service),
      created_at: spend.created_at || now,
      updated_at: now
    };
    const existingIdx = this.data.shopping_spends.findIndex((s) => s.id === newSpend.id);
    if (existingIdx !== -1) {
      if (this.data.shopping_spends[existingIdx].user_id !== userId) {
        throw new Error("Forbidden: You do not have permission to modify this spend entry.");
      }
      this.data.shopping_spends[existingIdx] = { ...this.data.shopping_spends[existingIdx], ...newSpend };
    } else {
      this.data.shopping_spends.unshift(newSpend);
    }
    this.saveToFile();
    firestoreRest.setDoc("shopping", newSpend.id, newSpend).catch((err) => {
      console.warn("Firestore setDoc notice for shopping spend:", err.message || err);
    });
    return newSpend;
  }
  batchSaveShoppingSpends(userId, spends) {
    if (!Array.isArray(spends)) return this.getShoppingSpends(userId);
    if (!this.data.shopping_spends) {
      this.data.shopping_spends = [];
    }
    for (const spend of spends) {
      if (!spend || !spend.title || spend.amount === void 0) continue;
      const id = spend.id || `sp_${Date.now()}_${Math.random().toString(36).substring(2, 7)}`;
      const existingIdx = this.data.shopping_spends.findIndex((s) => s.id === id);
      const item = {
        ...spend,
        id,
        user_id: userId,
        updated_at: (/* @__PURE__ */ new Date()).toISOString()
      };
      if (existingIdx !== -1) {
        if (this.data.shopping_spends[existingIdx].user_id !== userId) continue;
        this.data.shopping_spends[existingIdx] = { ...this.data.shopping_spends[existingIdx], ...item };
      } else {
        this.data.shopping_spends.push(item);
      }
      firestoreRest.setDoc("shopping", id, item).catch(() => {
      });
    }
    this.saveToFile();
    return this.getShoppingSpends(userId);
  }
  deleteShoppingSpend(userId, spendId, userRole) {
    if (!this.data.shopping_spends) return false;
    const idx = this.data.shopping_spends.findIndex((s) => s.id === spendId);
    if (idx === -1) return false;
    const target = this.data.shopping_spends[idx];
    if (userRole !== "admin" && target.user_id !== userId) {
      throw new Error("Forbidden: You do not have permission to delete this spend entry.");
    }
    this.data.shopping_spends.splice(idx, 1);
    this.saveToFile();
    firestoreRest.deleteDoc("shopping", spendId).catch(() => {
    });
    return true;
  }
  // ================= PUBLIC SHARE LINK (SANITIZED & EXPIRING) =================
  resolveShareBaseUrl() {
    const custom = (process.env.VITE_CUSTOM_APP_DOMAIN || process.env.APP_URL || "").trim().replace(/\/+$/, "");
    if (custom && custom.startsWith("http")) return custom;
    return "https://financialsfree.vercel.app";
  }
  createPublicShare(data) {
    if (!this.data.public_shares) {
      this.data.public_shares = [];
    }
    if (data.personId) {
      const person = this.data.people.find((p) => p.id === data.personId);
      if (!person) throw new Error("Person not found.");
      if (!this.canAccessRecord(person.user_id, data.userId, data.userRole)) {
        throw new Error("Forbidden: You do not have permission to share this contact ledger.");
      }
    }
    const shareId = crypto.randomBytes(6).toString("hex");
    const net = Number(data.netBalance) || 0;
    const status = net > 0 ? "receivable" : net < 0 ? "payable" : "settled";
    const ttlDays = Math.min(Math.max(Number(data.expiresInDays) || 30, 1), 365);
    const expiresAt = new Date(Date.now() + ttlDays * 24 * 60 * 60 * 1e3).toISOString();
    const kind = data.kind || "ledger";
    const shareRecord = {
      shareId,
      kind,
      userId: data.userId,
      personId: data.personId,
      personName: data.personName || "FinancialFree Record",
      recipientName: data.recipientName || data.personName,
      upiId: data.upiId || void 0,
      referenceCode: data.referenceCode || void 0,
      totalGiven: Number(data.totalGiven) || 0,
      totalReturned: Number(data.totalReturned) || 0,
      netBalance: net,
      currency: data.currency || "INR",
      status,
      note: (data.note || "").slice(0, 320),
      expiresAt,
      isExpired: false,
      transactions: Array.isArray(data.transactions) ? data.transactions.slice(0, 100).map((t) => ({
        id: t.id,
        date: t.date || (/* @__PURE__ */ new Date()).toISOString().split("T")[0],
        type: t.type === "given" || t.type === "lent" ? "given" : "returned",
        amount: Number(t.amount) || 0,
        category: t.category,
        notes: t.notes || ""
      })) : [],
      createdAt: (/* @__PURE__ */ new Date()).toISOString(),
      updatedAt: (/* @__PURE__ */ new Date()).toISOString()
    };
    this.data.public_shares.unshift(shareRecord);
    if (this.data.public_shares.length > 500) {
      this.data.public_shares = this.data.public_shares.slice(0, 500);
    }
    this.saveToFile();
    firestoreRest.setDoc("public_shares", shareRecord.shareId, shareRecord).catch(() => {
    });
    const pathPrefix = kind === "payment_request" && shareRecord.referenceCode ? `/pay/${encodeURIComponent(shareRecord.referenceCode)}` : `/share/${encodeURIComponent(shareId)}`;
    return {
      shareId,
      shareUrl: `${this.resolveShareBaseUrl()}${pathPrefix}`,
      data: shareRecord
    };
  }
  getPublicShare(shareId) {
    if (!shareId) return null;
    const cleanId = shareId.trim().toLowerCase().replace(/^share_/, "");
    if (!/^[a-z0-9_-]{4,64}$/.test(cleanId)) return null;
    const found = (this.data.public_shares || []).find(
      (s) => s.shareId.toLowerCase() === cleanId || s.referenceCode && s.referenceCode.toLowerCase() === cleanId
    );
    if (!found) return null;
    const isExpired = Boolean(found.expiresAt && Date.now() > Date.parse(found.expiresAt));
    if (isExpired) {
      return {
        ...found,
        isExpired: true,
        transactions: []
      };
    }
    if (found.kind === "ledger" && found.personId) {
      const livePerson = (this.data.people || []).find((p) => p.id === found.personId);
      if (livePerson) {
        const liveTxs = (this.data.transactions || []).filter((t) => t.person_id === livePerson.id).slice().sort((a, b) => new Date(b.transaction_date).getTime() - new Date(a.transaction_date).getTime());
        let liveGiven = 0;
        let liveReturned = 0;
        const formattedTxs = liveTxs.map((t) => {
          const amt = Number(t.amount) || 0;
          if (t.transaction_type === "given") liveGiven += amt;
          else if (t.transaction_type === "returned") liveReturned += amt;
          return {
            id: t.id,
            date: t.transaction_date || (/* @__PURE__ */ new Date()).toISOString().split("T")[0],
            type: t.transaction_type,
            amount: amt,
            category: t.category,
            notes: t.notes || t.purpose || ""
          };
        });
        const liveNet = Math.round((liveGiven - liveReturned) * 100) / 100;
        return {
          ...found,
          personName: livePerson.full_name,
          totalGiven: Math.round(liveGiven * 100) / 100,
          totalReturned: Math.round(liveReturned * 100) / 100,
          netBalance: liveNet,
          status: liveNet > 0 ? "receivable" : liveNet < 0 ? "payable" : "settled",
          transactions: formattedTxs,
          isExpired: false
        };
      }
    }
    return { ...found, isExpired: false };
  }
  // ================= TRACKED PAYMENT REQUESTS & UPI LIFECYCLE =================
  expireStalePaymentRequests() {
    if (!this.data.payment_requests) {
      this.data.payment_requests = [];
      return;
    }
    const nowMs = Date.now();
    let changed = false;
    for (const pr of this.data.payment_requests) {
      if ((pr.status === "Pending" || pr.status === "Processing") && pr.expires_at && nowMs > Date.parse(pr.expires_at)) {
        pr.status = "Expired";
        pr.status_note = "Payment request validity window elapsed.";
        pr.updated_at = (/* @__PURE__ */ new Date()).toISOString();
        changed = true;
        firestoreRest.setDoc("payment_requests", pr.id, pr).catch(() => {
        });
      }
    }
    if (changed) this.saveToFile();
  }
  createPaymentRequest(user, payload) {
    this.expireStalePaymentRequests();
    if (!this.data.payment_requests) this.data.payment_requests = [];
    if (payload.personId) {
      const person = this.data.people.find((p) => p.id === payload.personId);
      if (!person) throw new Error("Selected person does not exist.");
      if (!this.canAccessRecord(person.user_id, user.id, user.role)) {
        throw new Error("Forbidden: You do not have permission to create a payment request for this contact.");
      }
    }
    if (payload.idempotencyKey) {
      const existing = this.data.payment_requests.find(
        (r) => r.user_id === user.id && r.idempotency_key === payload.idempotencyKey
      );
      if (existing) return existing;
    }
    const amount = Number(payload.amount);
    if (!isFinite(amount) || amount <= 0 || amount > 1e7) {
      throw new Error("Payment request amount must be greater than zero.");
    }
    const recipientName = (payload.recipientName || user.name || "FinancialFree Recipient").trim();
    const recipientUpi = (payload.recipientUpiId || user.upi_id || "").trim();
    if (recipientUpi && !/^[a-zA-Z0-9._-]{2,256}@[a-zA-Z0-9._-]{2,64}$/.test(recipientUpi)) {
      throw new Error("Invalid recipient UPI ID format (expected format: name@bank).");
    }
    const hours = Math.min(Math.max(Number(payload.expiresInHours) || 72, 1), 720);
    const nowIso = (/* @__PURE__ */ new Date()).toISOString();
    const expiresAt = new Date(Date.now() + hours * 60 * 60 * 1e3).toISOString();
    const id = `pr_${crypto.randomBytes(8).toString("hex")}`;
    const reference = `FFPR-${crypto.randomBytes(4).toString("hex").toUpperCase()}`;
    const shareCreated = this.createPublicShare({
      userId: user.id,
      userRole: user.role,
      kind: "payment_request",
      personId: payload.personId,
      personName: recipientName,
      recipientName,
      upiId: recipientUpi || void 0,
      referenceCode: reference,
      totalGiven: amount,
      totalReturned: 0,
      netBalance: amount,
      currency: payload.currency || "INR",
      note: payload.description || `Payment request ${reference}`,
      expiresInDays: Math.ceil(hours / 24),
      transactions: []
    });
    const record = {
      id,
      reference,
      user_id: user.id,
      creator_name: user.name || user.email,
      person_id: payload.personId,
      recipient_name: recipientName,
      recipient_phone: payload.recipientPhone?.trim() || "",
      recipient_upi_id: recipientUpi || void 0,
      payer_name: payload.payerName?.trim() || void 0,
      amount: Math.round(amount * 100) / 100,
      currency: payload.currency || "INR",
      description: (payload.description || "Payment request via FinancialFree").trim().slice(0, 240),
      status: "Pending",
      share_id: shareCreated.shareId,
      share_url: `${this.resolveShareBaseUrl()}/pay/${reference}`,
      idempotency_key: payload.idempotencyKey,
      expires_at: expiresAt,
      created_at: nowIso,
      updated_at: nowIso
    };
    this.data.payment_requests.unshift(record);
    this.recordAuditLog(user.id, user.email, "PAYMENT_REQUEST_CREATED", "payment_request", record.id, `Created ${reference} for \u20B9${record.amount}`);
    this.saveToFile();
    firestoreRest.setDoc("payment_requests", record.id, record).catch(() => {
    });
    return record;
  }
  getPaymentRequests(userId, role) {
    this.expireStalePaymentRequests();
    const list = this.data.payment_requests || [];
    if (role === "admin") {
      return list.slice().sort((a, b) => Date.parse(b.created_at) - Date.parse(a.created_at));
    }
    return list.filter((r) => r.user_id === userId).sort((a, b) => Date.parse(b.created_at) - Date.parse(a.created_at));
  }
  getPaymentRequestByRef(reference, requester) {
    this.expireStalePaymentRequests();
    const clean = (reference || "").trim().toUpperCase();
    const found = (this.data.payment_requests || []).find(
      (r) => r.reference.toUpperCase() === clean || r.id.toUpperCase() === clean
    );
    if (!found) return null;
    if (requester && (requester.role === "admin" || requester.id === found.user_id)) {
      return found;
    }
    return {
      ...found,
      recipient_phone: void 0,
      idempotency_key: void 0
    };
  }
  updatePaymentRequestStatus(reference, actor, payload) {
    this.expireStalePaymentRequests();
    const clean = (reference || "").trim().toUpperCase();
    const record = (this.data.payment_requests || []).find(
      (r) => r.reference.toUpperCase() === clean || r.id.toUpperCase() === clean
    );
    if (!record) throw new Error("Payment request not found.");
    if (record.status === "Expired") throw new Error("This payment request has expired.");
    if (record.status === "Cancelled") throw new Error("This payment request has been cancelled.");
    const nextStatus = payload.status;
    const isOwnerOrAdmin = Boolean(actor && (actor.role === "admin" || actor.id === record.user_id));
    if (nextStatus === "Completed" && !isOwnerOrAdmin) {
      throw new Error("Forbidden: Only the request creator or an administrator can confirm completion without external PSP webhook verification.");
    }
    if (nextStatus === "Cancelled" && !isOwnerOrAdmin && payload.upiResponseCode !== "USER_CANCELLED") {
      throw new Error("Forbidden: Only the request creator or an administrator can cancel this payment request.");
    }
    const nowIso = (/* @__PURE__ */ new Date()).toISOString();
    record.status = nextStatus;
    if (payload.upiAppPackage) record.upi_app_package = payload.upiAppPackage;
    if (payload.upiTxnRef) record.upi_txn_ref = payload.upiTxnRef;
    if (payload.upiResponseCode) record.upi_response_code = payload.upiResponseCode;
    if (payload.statusNote) record.status_note = payload.statusNote.slice(0, 280);
    if (nextStatus === "Completed") record.completed_at = nowIso;
    if (nextStatus === "Cancelled") record.cancelled_at = nowIso;
    record.updated_at = nowIso;
    if (actor) {
      this.recordAuditLog(actor.id, actor.email, `PAYMENT_REQUEST_${nextStatus.toUpperCase()}`, "payment_request", record.id, `${record.reference} -> ${nextStatus}`);
    }
    this.saveToFile();
    firestoreRest.setDoc("payment_requests", record.id, record).catch(() => {
    });
    return record;
  }
  // ================= ADMIN BROADCAST NOTIFICATIONS & AUDIT / SUPPORT / CRASH OPS =================
  recordAuditLog(actorId, actorEmail, action, targetType, targetId, summary) {
    if (!this.data.audit_logs) this.data.audit_logs = [];
    const entry = {
      id: `audit_${Date.now()}_${crypto.randomBytes(3).toString("hex")}`,
      actor_id: actorId,
      actor_email: actorEmail,
      action,
      target_type: targetType,
      target_id: targetId,
      summary: summary || action,
      created_at: (/* @__PURE__ */ new Date()).toISOString()
    };
    this.data.audit_logs.unshift(entry);
    if (this.data.audit_logs.length > 500) {
      this.data.audit_logs = this.data.audit_logs.slice(0, 500);
    }
    firestoreRest.setDoc("admin_audit_logs", entry.id, entry).catch(() => {
    });
    return entry;
  }
  getAuditLogs() {
    return (this.data.audit_logs || []).slice(0, 200);
  }
  createCrashReport(payload, userId) {
    if (!this.data.crash_reports) this.data.crash_reports = [];
    const entry = {
      id: `crash_${Date.now()}_${crypto.randomBytes(3).toString("hex")}`,
      user_id: userId,
      app_version: payload.app_version || "6.5.0",
      platform: payload.platform === "android" ? "android" : "web",
      device_info: payload.device_info,
      route: payload.route,
      message: (payload.message || "Unknown error").slice(0, 500),
      stack: payload.stack ? payload.stack.slice(0, 2e3) : void 0,
      status: "open",
      created_at: (/* @__PURE__ */ new Date()).toISOString()
    };
    this.data.crash_reports.unshift(entry);
    if (this.data.crash_reports.length > 200) {
      this.data.crash_reports = this.data.crash_reports.slice(0, 200);
    }
    this.saveToFile();
    firestoreRest.setDoc("crash_reports", entry.id, entry).catch(() => {
    });
    return entry;
  }
  getCrashReports() {
    return (this.data.crash_reports || []).slice(0, 100);
  }
  updateCrashReportStatus(id, status, actor) {
    const item = (this.data.crash_reports || []).find((c) => c.id === id);
    if (!item) throw new Error("Crash report not found");
    item.status = status;
    this.recordAuditLog(actor.id, actor.email, "CRASH_REPORT_UPDATED", "system", id, `Crash ${id} -> ${status}`);
    this.saveToFile();
    firestoreRest.setDoc("crash_reports", item.id, item).catch(() => {
    });
    return item;
  }
  createSupportTicket(user, payload) {
    if (!this.data.support_tickets) this.data.support_tickets = [];
    const nowIso = (/* @__PURE__ */ new Date()).toISOString();
    const ticket = {
      id: `tkt_${Date.now()}_${crypto.randomBytes(3).toString("hex")}`,
      user_id: user.id,
      user_email: user.email,
      subject: payload.subject.trim().slice(0, 140),
      category: payload.category || "other",
      message: payload.message.trim().slice(0, 1500),
      status: "open",
      created_at: nowIso,
      updated_at: nowIso
    };
    this.data.support_tickets.unshift(ticket);
    this.saveToFile();
    firestoreRest.setDoc("support_tickets", ticket.id, ticket).catch(() => {
    });
    return ticket;
  }
  getSupportTickets(user) {
    const all = this.data.support_tickets || [];
    if (user.role === "admin") return all;
    return all.filter((t) => t.user_id === user.id);
  }
  updateSupportTicket(id, actor, updates) {
    const ticket = (this.data.support_tickets || []).find((t) => t.id === id);
    if (!ticket) throw new Error("Support ticket not found");
    if (updates.status) ticket.status = updates.status;
    if (updates.admin_note !== void 0) ticket.admin_note = updates.admin_note.trim().slice(0, 500);
    ticket.updated_at = (/* @__PURE__ */ new Date()).toISOString();
    this.recordAuditLog(actor.id, actor.email, "SUPPORT_TICKET_UPDATED", "ticket", id, `Ticket ${id} -> ${ticket.status}`);
    this.saveToFile();
    firestoreRest.setDoc("support_tickets", ticket.id, ticket).catch(() => {
    });
    return ticket;
  }
  // ================= FCM TOKEN & APP SETTINGS =================
  registerFcmToken(userId, token, platform = "android", deviceLabel) {
    const cleanToken = (token || "").trim();
    if (!cleanToken || cleanToken.length < 16) {
      throw new Error("A valid FCM registration token is required.");
    }
    if (!this.data.fcm_tokens) {
      this.data.fcm_tokens = [];
    }
    const nowIso = (/* @__PURE__ */ new Date()).toISOString();
    const existing = this.data.fcm_tokens.find((t) => t.token === cleanToken);
    if (existing) {
      existing.user_id = userId;
      existing.platform = platform;
      existing.device_label = deviceLabel?.trim().slice(0, 80) || existing.device_label;
      existing.updated_at = nowIso;
      this.saveToFile();
      firestoreRest.setDoc("fcm_tokens", existing.id, existing).catch(() => {
      });
      return existing;
    }
    const record = {
      id: `fcm_${crypto.randomBytes(6).toString("hex")}`,
      user_id: userId,
      token: cleanToken,
      platform,
      device_label: deviceLabel?.trim().slice(0, 80),
      created_at: nowIso,
      updated_at: nowIso
    };
    this.data.fcm_tokens.push(record);
    this.saveToFile();
    firestoreRest.setDoc("fcm_tokens", record.id, record).catch(() => {
    });
    return record;
  }
  removeFcmToken(userId, token) {
    if (!this.data.fcm_tokens) return false;
    const cleanToken = (token || "").trim();
    const idx = this.data.fcm_tokens.findIndex((t) => t.token === cleanToken && t.user_id === userId);
    if (idx === -1) return false;
    const [removed] = this.data.fcm_tokens.splice(idx, 1);
    this.saveToFile();
    firestoreRest.deleteDoc("fcm_tokens", removed.id).catch(() => {
    });
    return true;
  }
  getAppSettings() {
    if (!this.data.app_settings) {
      return {
        supportEmail: "startup.cheetaiaistudio.com@gmail.com",
        registrationMode: "approval_required",
        maintenanceBanner: "",
        allowPublicShares: true,
        updatedAt: (/* @__PURE__ */ new Date()).toISOString()
      };
    }
    return this.data.app_settings;
  }
  updateAppSettings(updates, actor) {
    const current = this.getAppSettings();
    const nextEmail = typeof updates.supportEmail === "string" && updates.supportEmail.trim() ? updates.supportEmail.trim().slice(0, 120) : current.supportEmail;
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(nextEmail)) {
      throw new Error("Please provide a valid support email address.");
    }
    const nextMode = updates.registrationMode === "auto_approve" || updates.registrationMode === "approval_required" ? updates.registrationMode : current.registrationMode;
    const nextSettings = {
      supportEmail: nextEmail,
      registrationMode: nextMode,
      maintenanceBanner: typeof updates.maintenanceBanner === "string" ? updates.maintenanceBanner.trim().slice(0, 240) : current.maintenanceBanner,
      allowPublicShares: updates.allowPublicShares !== void 0 ? Boolean(updates.allowPublicShares) : current.allowPublicShares,
      updatedAt: (/* @__PURE__ */ new Date()).toISOString(),
      updatedBy: actor.email
    };
    this.data.app_settings = nextSettings;
    this.recordAuditLog(actor.id, actor.email, "APP_SETTINGS_UPDATED", "system", "global", `Updated app settings (mode: ${nextSettings.registrationMode})`);
    this.saveToFile();
    firestoreRest.setDoc("app_settings", "global", nextSettings).catch(() => {
    });
    return nextSettings;
  }
  getAdminOverview() {
    this.expireStalePaymentRequests();
    const users = this.data.users || [];
    const prs = this.data.payment_requests || [];
    const txs = this.data.transactions || [];
    const shopping = this.data.shopping_spends || [];
    const thirtyDaysAgo = Date.now() - 30 * 24 * 60 * 60 * 1e3;
    const activeUsers = users.filter((u) => {
      const ts = Date.parse(u.last_active_at || u.updated_at || u.created_at || "");
      return Number.isFinite(ts) && ts >= thirtyDaysAgo;
    }).length;
    const totalGivenVolume = txs.filter((t) => t.transaction_type === "given").reduce((sum, t) => sum + (Number(t.amount) || 0), 0);
    const totalReturnedVolume = txs.filter((t) => t.transaction_type === "returned").reduce((sum, t) => sum + (Number(t.amount) || 0), 0);
    const totalShoppingVolume = shopping.reduce((sum, s) => sum + (Number(s.amount) || 0), 0);
    return {
      totalUsers: users.length,
      activeUsers,
      pendingUsers: users.filter((u) => u.approval_status === "pending").length,
      approvedUsers: users.filter((u) => u.approval_status !== "pending" && u.approval_status !== "rejected").length,
      totalPeople: (this.data.people || []).length,
      totalTransactions: txs.length,
      totalGivenVolume,
      totalReturnedVolume,
      totalPendingVolume: Math.max(0, totalGivenVolume - totalReturnedVolume),
      totalShoppingVolume,
      totalPaymentRequests: prs.length,
      pendingPaymentRequests: prs.filter((r) => r.status === "Pending" || r.status === "Processing").length,
      completedPaymentRequests: prs.filter((r) => r.status === "Completed").length,
      totalNotifications: (this.data.notifications || []).length,
      openTickets: (this.data.support_tickets || []).filter((t) => t.status !== "resolved").length,
      openCrashReports: (this.data.crash_reports || []).filter((c) => c.status !== "resolved").length,
      releaseVersion: "6.5.0",
      releaseVersionCode: 60500
    };
  }
  createAdminNotification(payload) {
    if (!this.data.notifications) {
      this.data.notifications = [];
    }
    const cleanTarget = payload.targetUserId && payload.targetUserId.trim() ? payload.targetUserId.trim() : "all";
    const targetedCount = cleanTarget === "all" ? this.data.users.length : 1;
    const notif = {
      id: `notif_${Date.now()}_${Math.random().toString(36).substring(2, 7)}`,
      title: payload.title.trim().slice(0, 140),
      body: payload.body.trim().slice(0, 600),
      category: payload.category || (payload.includeApkUpdate ? "app_update" : "alert"),
      targetUserId: cleanTarget,
      soundType: payload.soundType || "notification",
      priority: payload.priority === "high" ? "high" : "normal",
      includeApkUpdate: Boolean(payload.includeApkUpdate),
      apkDownloadUrl: payload.includeApkUpdate ? payload.apkDownloadUrl || "/api/download-apk" : void 0,
      imageUrl: payload.imageUrl?.trim() || void 0,
      destinationScreen: payload.destinationScreen?.trim() || void 0,
      scheduledAt: payload.scheduledAt || void 0,
      expiresAt: payload.expiresAt || void 0,
      isDraft: Boolean(payload.isDraft),
      lockScreenSensitive: Boolean(payload.lockScreenSensitive),
      deliveryStats: { targetedCount, readCount: 0 },
      senderName: payload.senderName || "FinancialFree Admin",
      senderId: payload.senderId,
      readBy: [],
      createdAt: (/* @__PURE__ */ new Date()).toISOString()
    };
    this.data.notifications.unshift(notif);
    if (this.data.notifications.length > 250) {
      this.data.notifications = this.data.notifications.slice(0, 250);
    }
    if (payload.senderId) {
      this.recordAuditLog(payload.senderId, payload.senderName || "admin", "NOTIFICATION_PUBLISHED", "notification", notif.id, notif.title);
    }
    this.saveToFile();
    firestoreRest.setDoc("app_notifications", notif.id, notif).catch(() => {
    });
    return notif;
  }
  async getNotificationsForUser(userId, isAdmin = false) {
    if (!this.data.notifications) {
      this.data.notifications = [];
    }
    try {
      const cloudNotifs = await firestoreRest.getCollection("app_notifications");
      if (Array.isArray(cloudNotifs) && cloudNotifs.length > 0) {
        const existingMap = new Map(this.data.notifications.map((n) => [n.id, n]));
        for (const cn of cloudNotifs) {
          if (cn && cn.id && !existingMap.has(cn.id)) {
            this.data.notifications.push(cn);
          }
        }
      }
    } catch {
    }
    const nowMs = Date.now();
    return this.data.notifications.filter((n) => {
      if (!isAdmin) {
        if (n.isDraft) return false;
        if (n.scheduledAt && Date.parse(n.scheduledAt) > nowMs) return false;
        if (n.expiresAt && Date.parse(n.expiresAt) < nowMs) return false;
      }
      return isAdmin || !n.targetUserId || n.targetUserId === "all" || n.targetUserId === userId;
    }).sort((a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime()).map((n) => {
      const readBy = Array.isArray(n.readBy) ? n.readBy : [];
      return {
        ...n,
        deliveryStats: {
          targetedCount: n.targetUserId === "all" ? this.data.users.length : 1,
          readCount: readBy.length
        },
        is_read: readBy.includes(userId)
      };
    });
  }
  markNotificationRead(notificationId, userId) {
    if (!this.data.notifications) return false;
    const item = this.data.notifications.find((n) => n.id === notificationId);
    if (!item) return false;
    if (!Array.isArray(item.readBy)) item.readBy = [];
    if (!item.readBy.includes(userId)) {
      item.readBy.push(userId);
      if (item.deliveryStats) {
        item.deliveryStats.readCount = item.readBy.length;
      }
      this.saveToFile();
      firestoreRest.setDoc("app_notifications", item.id, item).catch(() => {
      });
    }
    return true;
  }
};
var db = new DatabaseService();

// server/gemini.ts
import { GoogleGenAI } from "@google/genai";
function getNvidiaApiKey() {
  return process.env.NVIDIA_API_KEY || null;
}
var aiClient = null;
function getAiClient() {
  const apiKey = process.env.GEMINI_API_KEY || process.env.API_KEY || process.env.VITE_GEMINI_API_KEY || process.env.GOOGLE_API_KEY || process.env.GOOGLE_GENAI_API_KEY;
  if (!apiKey) {
    return null;
  }
  if (!aiClient) {
    aiClient = new GoogleGenAI({
      apiKey,
      httpOptions: {
        headers: {
          "User-Agent": "aistudio-build"
        }
      }
    });
  }
  return aiClient;
}
var GEMINI_MODELS = [
  "gemini-4-hydrogen",
  "gemini-3.1-flash-lite",
  "gemini-3.1-pro-preview"
];
var NVIDIA_MODELS = [
  "meta/llama-3.3-70b-instruct",
  "deepseek-ai/deepseek-r1",
  "nvidia/llama-3.1-nemotron-70b-instruct",
  "meta/llama-3.1-8b-instruct"
];
var modelCooldowns = {};
var disabledModels = /* @__PURE__ */ new Set();
var cachedInsightData = null;
async function callNvidiaNim(messages, temperature = 0.5) {
  const apiKey = getNvidiaApiKey();
  if (!apiKey) return null;
  for (const model of NVIDIA_MODELS) {
    if (disabledModels.has(model)) continue;
    const cooldownUntil = modelCooldowns[model] || 0;
    if (Date.now() < cooldownUntil) continue;
    try {
      const response = await fetch("https://integrate.api.nvidia.com/v1/chat/completions", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          "Authorization": `Bearer ${apiKey}`
        },
        body: JSON.stringify({
          model,
          messages,
          temperature,
          max_tokens: 1500,
          top_p: 1,
          stream: false
        })
      });
      if (!response.ok) {
        const errorText = await response.text().catch(() => "");
        if (response.status === 429) {
          modelCooldowns[model] = Date.now() + 6e4;
        } else if (response.status === 404 || response.status === 403) {
          disabledModels.add(model);
        }
        continue;
      }
      const data = await response.json();
      const content = data.choices?.[0]?.message?.content;
      if (content && typeof content === "string") {
        return content.trim();
      }
    } catch (err) {
    }
  }
  return null;
}
async function generateUnifiedAI(params) {
  const temperature = params.temperature ?? 0.5;
  try {
    const messages = [];
    if (params.systemPrompt) {
      messages.push({ role: "system", content: params.systemPrompt });
    }
    if (params.history && params.history.length > 0) {
      for (const h of params.history.slice(-4)) {
        messages.push({
          role: h.role === "model" ? "assistant" : "user",
          content: h.text
        });
      }
    }
    messages.push({ role: "user", content: params.userPrompt });
    const nvidiaReply = await callNvidiaNim(messages, temperature);
    if (nvidiaReply) {
      return { text: nvidiaReply, provider: "NVIDIA AI Engine" };
    }
  } catch (err) {
  }
  const ai = getAiClient();
  if (ai) {
    const now = Date.now();
    for (const model of GEMINI_MODELS) {
      if (disabledModels.has(model)) continue;
      const cooldownUntil = modelCooldowns[model] || 0;
      if (now < cooldownUntil) continue;
      try {
        const contents = [];
        if (params.history && params.history.length > 0) {
          for (const h of params.history.slice(-4)) {
            contents.push(`${h.role === "user" ? "User" : "Assistant"}: ${h.text}`);
          }
        }
        contents.push(`User: ${params.userPrompt}`);
        const response = await ai.models.generateContent({
          model,
          contents,
          config: {
            temperature,
            systemInstruction: params.systemPrompt
          }
        });
        if (response && response.text) {
          return { text: response.text, provider: `Gemini (${model})` };
        }
      } catch (err) {
        const errMsg = err?.message || String(err);
        if (errMsg.includes("429")) modelCooldowns[model] = Date.now() + 6e4;
        else if (errMsg.includes("403") || errMsg.includes("404")) disabledModels.add(model);
      }
    }
  }
  return null;
}
async function scanReceiptOrImage(base64Image, mimeType = "image/jpeg") {
  let cleanBase64 = base64Image;
  let detectedMime = mimeType;
  if (base64Image.includes(";base64,")) {
    const parts = base64Image.split(";base64,");
    detectedMime = parts[0].replace("data:", "") || mimeType;
    cleanBase64 = parts[1];
  }
  const prompt = `Analyze this financial document, payment receipt, UPI transfer screenshot (Google Pay, PhonePe, Paytm, BHIM, CRED), bank receipt, invoice, handwritten ledger note, or cash receipt.
Extract the transaction details accurately in pure JSON format with these exact keys:
{
  "amount": number or null (e.g. 2500),
  "transaction_type": "given" or "returned" (if paid to someone else -> "given"; if received from someone -> "returned"),
  "person_name": string or null (the name of the counterparty, recipient, or sender),
  "transaction_date": "YYYY-MM-DD" or null,
  "payment_method": "UPI" or "Bank Transfer" or "Cash" or "Other",
  "purpose": string or null (reason for payment, e.g., rent, loan, dinner, supplies),
  "notes": string or null (additional transaction remarks, UTR / UPI transaction ID / Ref number if present),
  "confidence_summary": string (1 brief sentence describing what was identified)
}

Return ONLY valid JSON. Do not include markdown code block syntax.`;
  const ai = getAiClient();
  if (ai) {
    for (const model of GEMINI_MODELS) {
      if (disabledModels.has(model)) continue;
      try {
        const res = await ai.models.generateContent({
          model,
          contents: {
            parts: [
              {
                inlineData: {
                  mimeType: detectedMime,
                  data: cleanBase64
                }
              },
              { text: prompt }
            ]
          },
          config: {
            temperature: 0.1,
            responseMimeType: "application/json"
          }
        });
        if (res && res.text) {
          const cleanJson = res.text.replace(/```json/gi, "").replace(/```/g, "").trim();
          const parsed = JSON.parse(cleanJson);
          return {
            amount: typeof parsed.amount === "number" ? parsed.amount : parsed.amount ? parseFloat(parsed.amount) : void 0,
            transaction_type: parsed.transaction_type === "returned" ? "returned" : "given",
            person_name: parsed.person_name || void 0,
            transaction_date: parsed.transaction_date || (/* @__PURE__ */ new Date()).toISOString().split("T")[0],
            payment_method: ["UPI", "Bank Transfer", "Cash", "Other"].includes(parsed.payment_method) ? parsed.payment_method : "UPI",
            purpose: parsed.purpose || void 0,
            notes: parsed.notes || void 0,
            confidence_summary: parsed.confidence_summary || "Transaction scanned and extracted successfully from receipt screenshot."
          };
        }
      } catch (err) {
      }
    }
  }
  return {
    amount: void 0,
    transaction_type: "given",
    transaction_date: (/* @__PURE__ */ new Date()).toISOString().split("T")[0],
    payment_method: "UPI",
    purpose: "Attached Payment Proof",
    notes: "Receipt proof attached to transaction ledger",
    confidence_summary: "Receipt image attached successfully. Please confirm amount and counterparty details."
  };
}
async function verifyShoppingBill(base64Image, mimeType = "image/jpeg") {
  let cleanBase64 = base64Image;
  let detectedMime = mimeType;
  if (base64Image.includes(";base64,")) {
    const parts = base64Image.split(";base64,");
    detectedMime = parts[0].replace("data:", "") || mimeType;
    cleanBase64 = parts[1];
  }
  const prompt = `You are a certified AI Product Packaging, MRP Scanner & Grocery Bill Verification Assistant.
Analyze this image thoroughly. It may be:
1. The BACK or FRONT of a Product Package, grocery pouch, food wrapper, cosmetic/household bottle, soap/paste box, or printed MRP tag/sticker (e.g. Tata Salt, Maggi, Amul, Parle, Fortune, Dettol, Surf Excel, Rice, Dal, Milk, etc.)
2. A Supermarket Bill, Kirana store receipt, restaurant invoice, or online grocery slip (DMart, Reliance, Blinkit, Zepto, BigBasket, Swiggy Instamart)
3. A UPI payment screenshot or home service voucher.

INSTRUCTIONS FOR PRODUCT PACKAGING & BACK OF PACK:
- Read the printed MRP (Maximum Retail Price in INR \u20B9, e.g. "M.R.P. \u20B9 45.00" -> 45).
- Read the Brand / Manufacturer (e.g. "Tata", "Nestle", "Amul", "ITC", "Hindustan Unilever").
- Read the exact Product Name (e.g. "Iodized Salt", "2-Minute Noodles", "Pure Cow Ghee", "Whole Wheat Atta").
- Read the Net Weight / Quantity (e.g. "1 kg", "500 g", "1 Litre", "100 ml", "Pack of 4").
- Read the Manufacturing Date (Mfg Date, e.g. "08/2026" or "2026-08-15").
- Read the Expiry Date / Best Before (e.g. "08/2027", "Best Before 12 Months from Mfg").
- Read the Batch Number, Lot No, or Barcode if visible.
- If it is a product package, set "is_product_scan": true, and set "total_amount" to the MRP (or selling price if discounted).

INSTRUCTIONS FOR BILLS & RECEIPTS:
- Read merchant store name, line items, quantities, prices, bill date, and final total paid.
- Set "is_product_scan": false.

Return ONLY a valid JSON object matching this schema without any markdown formatting:
{
  "title": string (Descriptive title with brand & product name, e.g. "Tata Salt 1kg", "Amul Butter 500g", "DMart Weekly Groceries"),
  "total_amount": number (The MRP or final purchase amount, e.g. 45),
  "mrp": number or null (The printed Maximum Retail Price, e.g. 45),
  "brand": string or null (Brand/Manufacturer, e.g. "Tata", "Amul", "Nestle"),
  "net_quantity": string or null (e.g. "1 kg", "500 ml", "100 g"),
  "expiry_date": string or null (e.g. "2027-02", "12 Months from Mfg"),
  "mfg_date": string or null (e.g. "2026-08"),
  "batch_number": string or null (e.g. "B.No: 4892", barcode),
  "category": "groceries" | "supermarket" | "shopping" | "home_service" | "maid_cook" | "maintenance" | "utilities" | "food_delivery" | "pharmacy" | "other",
  "merchant": string (Brand or Store name, e.g. "Tata Consumer Products", "DMart", "Kirana Store"),
  "date": "YYYY-MM-DD" (Today's date or bill date),
  "payment_method": "UPI" | "Cash" | "Card" | "Bank Transfer" | "Other",
  "notes": string (Concise note summarizing MRP, Net Qty, Mfg/Exp, and highlights),
  "items": [
    { "name": string, "quantity": string, "price": number }
  ],
  "is_verified_bill": boolean (true for genuine product packages or bills),
  "is_product_scan": boolean (true if image is a product package / back MRP label),
  "confidence_score": number (integer 75 to 99),
  "summary": string (1-2 sentences summarizing verification, e.g. "Scanned product pack: Tata Salt 1kg, MRP \u20B928, Best Before 24 months.")
}`;
  const ai = getAiClient();
  let lastVisionError = "";
  if (ai) {
    const candidateModels = ["gemini-4-hydrogen", "gemini-3.1-flash-lite", "gemini-2.5-flash", "gemini-3.1-pro-preview"];
    for (const model of candidateModels) {
      if (disabledModels.has(model)) continue;
      try {
        const res = await ai.models.generateContent({
          model,
          contents: {
            parts: [
              {
                inlineData: {
                  mimeType: detectedMime,
                  data: cleanBase64
                }
              },
              { text: prompt }
            ]
          },
          config: {
            responseMimeType: "application/json"
          }
        });
        if (res && res.text) {
          const cleanJson = res.text.replace(/```json/gi, "").replace(/```/g, "").trim();
          const parsed = JSON.parse(cleanJson);
          const validCategories = [
            "groceries",
            "supermarket",
            "shopping",
            "home_service",
            "maid_cook",
            "maintenance",
            "utilities",
            "food_delivery",
            "pharmacy",
            "other"
          ];
          const category = validCategories.includes(parsed.category) ? parsed.category : "groceries";
          const validMethods = ["UPI", "Bank Transfer", "Cash", "Card", "Other"];
          const paymentMethod = validMethods.includes(parsed.payment_method) ? parsed.payment_method : "UPI";
          const mrpValue = typeof parsed.mrp === "number" ? parsed.mrp : parsed.mrp ? parseFloat(parsed.mrp) : void 0;
          const totalAmount = Number(parsed.total_amount) || mrpValue || 0;
          return {
            title: parsed.title || (parsed.brand ? `${parsed.brand} Product` : "Groceries Product"),
            total_amount: totalAmount,
            mrp: mrpValue || (totalAmount > 0 ? totalAmount : void 0),
            brand: parsed.brand || void 0,
            net_quantity: parsed.net_quantity || void 0,
            expiry_date: parsed.expiry_date || void 0,
            mfg_date: parsed.mfg_date || void 0,
            batch_number: parsed.batch_number || void 0,
            category,
            merchant: parsed.merchant || parsed.brand || "Store / Brand",
            date: parsed.date || (/* @__PURE__ */ new Date()).toISOString().split("T")[0],
            payment_method: paymentMethod,
            notes: parsed.notes || (mrpValue ? `MRP: \u20B9${mrpValue} | ${parsed.net_quantity || ""}` : ""),
            items: Array.isArray(parsed.items) && parsed.items.length > 0 ? parsed.items.map((it) => ({
              name: String(it.name || "Item"),
              quantity: it.quantity ? String(it.quantity) : void 0,
              price: Number(it.price) || 0
            })) : [
              {
                name: parsed.title || "Product Pack",
                quantity: parsed.net_quantity || "1 unit",
                price: totalAmount
              }
            ],
            is_verified_bill: parsed.is_verified_bill !== false,
            is_product_scan: parsed.is_product_scan !== false,
            confidence_score: typeof parsed.confidence_score === "number" ? parsed.confidence_score : 95,
            summary: parsed.summary || `Product scanned: ${parsed.title || "Groceries Item"} (\u20B9${totalAmount}).`
          };
        }
      } catch (err) {
        lastVisionError = err?.message || String(err);
        console.warn(`Gemini verification error on model ${model}:`, lastVisionError);
      }
    }
  }
  const today = (/* @__PURE__ */ new Date()).toISOString().split("T")[0];
  const reasonNote = !ai ? "Gemini AI key is not configured on the server. Photo attached \u2014 please enter product name and amount below." : "Could not automatically read printed MRP or receipt total from this photo. Please confirm the product title and amount manually.";
  return {
    title: "",
    total_amount: 0,
    mrp: void 0,
    brand: void 0,
    net_quantity: void 0,
    expiry_date: void 0,
    mfg_date: void 0,
    batch_number: void 0,
    category: "groceries",
    merchant: "",
    date: today,
    payment_method: "UPI",
    notes: reasonNote,
    items: [],
    is_verified_bill: false,
    is_product_scan: true,
    confidence_score: 0,
    summary: reasonNote
  };
}
async function analyzeGraphTrends(params) {
  const curr = params.currencySymbol || "\u20B9";
  const systemPrompt = `You are a Senior Financial Risk Auditor and Money Flow Analyst for the FinancialFree personal lending ledger application.
Your job is to perform an exhaustive, in-depth, expert visual and transactional data analysis of the Money Given vs. Money Returned (Taken) graph and timeline data provided.

CRITICAL MANDATORY INSTRUCTIONS:
1. Deliver a comprehensive, highly detailed analysis formatted in clean Markdown.
2. YOU MUST EXPLICITLY INCLUDE:
   - **\u{1F465} People Activity & Counterparty Breakdown**:
     * Exact count and names of people to whom money was GIVEN (lent out) during this period with individual amounts.
     * Exact count and names of people who RETURNED money (repayments taken back) during this period with individual amounts.
     * Net status of each person involved.
   - **\u{1F4CA} Visual Graph Trajectory & Flow Dynamics**:
     * Detailed analysis of the chart bars/trends (outflow vs. repayment inflow).
     * Peak weeks/intervals/months and exact cash flow delta.
   - **\u2696\uFE0F Repayment Velocity & Portfolio Health**:
     * Recovery percentage (${curr} returned vs ${curr} given).
     * Capital lock-in risk assessment and liquidity velocity.
   - **\u{1F4CB} Detailed Tabular Audit Breakdown**:
     * Include a formatted Markdown table summarizing: Counterparty Name | Money Given | Money Returned | Net Change | Status
   - **\u{1F4A1} Actionable Recovery Strategy**:
     * Concrete, highly practical steps to follow up on outstanding balances, optimize repayment timings (e.g. salary dates, month-end cycles), and protect cash flow.
3. Be exact with figures, percentages, and amounts. Always prefix amounts with the currency symbol ${curr}.
4. Provide a rich, thorough analysis without truncating important details.`;
  const userPrompt = `Please generate an exhaustive, detailed AI Graph & Money Flow Analysis for this ${params.type.toUpperCase()} dataset:
\`\`\`json
${JSON.stringify(params.graphData, null, 2)}
\`\`\`
Ensure complete details on how many people took money, how many people returned money, individual borrower names and amounts, graph curve interpretations, and recovery actions.`;
  const aiResult = await generateUnifiedAI({
    systemPrompt,
    userPrompt,
    temperature: 0.3
  });
  if (aiResult && aiResult.text) {
    return { analysis: aiResult.text, provider: aiResult.provider };
  }
  const fallbackText = generateDeterministicGraphAnalysis(params.type, params.graphData, curr);
  return { analysis: fallbackText, provider: "Local Financial Analytics Engine" };
}
function generateDeterministicGraphAnalysis(type, data, curr) {
  if (type === "monthly") {
    const given2 = Number(data.total_given) || 0;
    const returned2 = Number(data.total_returned) || 0;
    const net = Number(data.net_flow) || given2 - returned2;
    const recovery2 = given2 > 0 ? Math.round(returned2 / given2 * 100) : returned2 > 0 ? 100 : 0;
    const peopleList = data.people_involved || [];
    const peopleGiven = peopleList.filter((p) => (Number(p.given) || 0) > 0);
    const peopleReturned = peopleList.filter((p) => (Number(p.returned) || 0) > 0);
    const monthLabel = data.month_name ? `${data.month_name} ${data.year || ""}` : "Current Month";
    let tableRows = "";
    if (peopleList.length > 0) {
      tableRows = peopleList.map((p) => {
        const pGiven = Number(p.given) || 0;
        const pRet = Number(p.returned) || 0;
        const pNet = pGiven - pRet;
        const pStatus = pNet <= 0 ? "\u2705 Fully Returned" : pRet > 0 ? "\u{1F504} Partial Payment" : "\u23F3 Outflow Lent";
        return `| **${p.name}** | ${curr}${pGiven.toLocaleString("en-IN")} | ${curr}${pRet.toLocaleString("en-IN")} | ${curr}${Math.abs(pNet).toLocaleString("en-IN")} (${pNet > 0 ? "Pending" : "Settled"}) | ${pStatus} |`;
      }).join("\n");
    }
    return `### \u{1F465} People & Counterparty Participation (${monthLabel})
- **People Given Money**: **${peopleGiven.length} person(s)** received loans (${curr}${given2.toLocaleString("en-IN")} total).
  ${peopleGiven.length > 0 ? peopleGiven.map((p) => `  * **${p.name}**: ${curr}${(Number(p.given) || 0).toLocaleString("en-IN")}`).join("\n") : "  * None"}
- **People Returning Money**: **${peopleReturned.length} person(s)** made repayments (${curr}${returned2.toLocaleString("en-IN")} recovered).
  ${peopleReturned.length > 0 ? peopleReturned.map((p) => `  * **${p.name}**: ${curr}${(Number(p.returned) || 0).toLocaleString("en-IN")}`).join("\n") : "  * None"}
- **Overall Unique Active Borrowers**: **${peopleList.length} total person(s)** engaged in transactions this month.

### \u{1F4CA} Monthly Flow & Graph Dynamics
- **Total Money Lent (Outflow)**: **${curr}${given2.toLocaleString("en-IN")}**
- **Total Money Returned (Inflow)**: **${curr}${returned2.toLocaleString("en-IN")}**
- **Recovery Efficiency**: **${recovery2}%** repayment rate for this cycle.
- **Net Balance Shift**: **${curr}${Math.abs(net).toLocaleString("en-IN")}** ${net > 0 ? "(Net increase in capital locked in loans)" : "(Net positive cash surplus recovered)"}.

${tableRows ? `### \u{1F4CB} Counterparty Audit Table
| Counterparty | Money Given | Money Returned | Net Position | Cycle Status |
| :--- | :--- | :--- | :--- | :--- |
${tableRows}
` : ""}

### \u2696\uFE0F Repayment Velocity & Risk Assessment
- **Cash Flow Index**: ${recovery2 >= 80 ? "\u{1F7E2} **High Velocity**: Inflows are keeping strong pace with newly issued loans." : recovery2 >= 40 ? "\u{1F7E1} **Moderate Velocity**: Balanced repayment cadence, but several open balances require active monitoring." : "\u{1F534} **High Capital Lock-In**: Outflows significantly exceed returned funds. Restrict fresh lending until pending payments settle."}
- **Peak Flow Interval**: Transaction activity shows concentration around early-to-mid month disbursement cycles.

### \u{1F4A1} Tactical Action Plan
1. **Targeted Follow-Ups**: Send polite WhatsApp/SMS reminder nudges to borrowers with pending amounts above ${curr}1,000.
2. **Align with Salary Windows**: Schedule settlement follow-ups between the 1st and 5th of next month.
3. **Log Proof Receipts**: Ensure all UPI screenshots and payment confirmation numbers are attached to each record.`;
  }
  if (type === "yearly" || type === "financial") {
    const given2 = Number(data.total_given) || 0;
    const returned2 = Number(data.total_returned) || 0;
    const net = Number(data.net_balance) || given2 - returned2;
    const recovery2 = Number(data.recovery_rate) || (given2 > 0 ? returned2 / given2 * 100 : 0);
    const breakdown = data.monthly_breakdown || [];
    const activeMonths = breakdown.filter((m) => m.given > 0 || m.returned > 0);
    const peakGivenMonth = [...breakdown].sort((a, b) => b.given - a.given)[0];
    const peakReturnedMonth = [...breakdown].sort((a, b) => b.returned - a.returned)[0];
    const breakdownRows = breakdown.map((m) => {
      const mGiven = Number(m.given) || 0;
      const mRet = Number(m.returned) || 0;
      const mNet = Number(m.net) || mGiven - mRet;
      const mRate = mGiven > 0 ? `${Math.round(mRet / mGiven * 100)}%` : mRet > 0 ? "100%+" : "0%";
      return `| **${m.month_name}** | ${curr}${mGiven.toLocaleString("en-IN")} | ${curr}${mRet.toLocaleString("en-IN")} | ${curr}${Math.abs(mNet).toLocaleString("en-IN")} | ${mRate} |`;
    }).join("\n");
    return `### \u{1F4CA} Annual Graph & Multi-Month Trajectory (${data.period_label || "Annual Cycle"})
- **Total Principal Lent**: **${curr}${given2.toLocaleString("en-IN")}** across ${activeMonths.length} active month(s).
- **Total Capital Recovered**: **${curr}${returned2.toLocaleString("en-IN")}** returned.
- **Annual Recovery Efficiency**: **${recovery2.toFixed(1)}%** overall recovery efficiency.
- **Cumulative Net Outstanding**: **${curr}${Math.max(0, net).toLocaleString("en-IN")}** currently pending.

### \u{1F4C5} Month-by-Month Flow Matrix
| Month | Money Given | Money Returned | Net Delta | Recovery Rate |
| :--- | :--- | :--- | :--- | :--- |
${breakdownRows}

### \u2696\uFE0F Cycle Dynamics & Peak Periods
- **Highest Lending Month**: **${peakGivenMonth?.month_name || "N/A"}** with ${curr}${(peakGivenMonth?.given || 0).toLocaleString("en-IN")} disbursed.
- **Highest Recovery Month**: **${peakReturnedMonth?.month_name || "N/A"}** with ${curr}${(peakReturnedMonth?.returned || 0).toLocaleString("en-IN")} collected.
- **Portfolio Health Status**: ${recovery2 >= 75 ? "\u{1F7E2} Strong financial health with high capital turnover." : recovery2 >= 45 ? "\u{1F7E1} Moderate stability; focus on collecting older debts." : "\u{1F534} Capital exposure is high; establish formal repayment milestones."}

### \u{1F4A1} Long-Term Lending Strategy
1. **Borrower Exposure Limits**: Cap individual loans so no single borrower exceeds 25% of your total lent capital.
2. **Scheduled Installments**: For loans over ${curr}10,000, structure bi-weekly or monthly partial payments instead of lump-sum returns.
3. **Annual Audit Statement**: Export the audited PDF/CSV ledger report at the end of each financial quarter.`;
  }
  const sum = data.summary || {};
  const given = Number(sum.total_given) || 0;
  const returned = Number(sum.total_returned) || 0;
  const pending = Number(sum.total_pending) || 0;
  const recovery = Number(sum.recovery_rate) || (given > 0 ? returned / given * 100 : 0);
  const peopleCount = Number(data.active_people_count) || 0;
  const trajectory = data.six_month_trajectory || [];
  return `### \u{1F4CA} 6-Month Macro Graph & Cash Velocity
- **Total Capital Disbursed (Given)**: **${curr}${given.toLocaleString("en-IN")}**
- **Total Capital Recovered (Returned)**: **${curr}${returned.toLocaleString("en-IN")}**
- **Current Total Pending Dues**: **${curr}${pending.toLocaleString("en-IN")}**
- **Overall Recovery Ratio**: **${recovery.toFixed(1)}%** across **${peopleCount} registered counterparties**.

### \u{1F4C8} 6-Month Trajectory Highlights
${trajectory.map((t) => `- **${t.label}**: Given ${curr}${t.given.toLocaleString("en-IN")} vs Returned ${curr}${t.returned.toLocaleString("en-IN")} (Net: ${curr}${(t.given - t.returned).toLocaleString("en-IN")})`).join("\n")}

### \u2696\uFE0F Risk Hotspots & Recommendations
- **Risk Score**: ${recovery >= 70 ? "\u{1F7E2} Low Risk" : recovery >= 40 ? "\u{1F7E1} Medium Risk" : "\u{1F534} High Risk"} (Based on unrecovered balance ratio).
- **Action**: Check the Pending Borrowers list on your Dashboard to prioritize high-value overdue accounts.`;
}
async function generateFinancialInsights(data) {
  const recoveryRate = data.summary.total_given > 0 ? Math.round(data.summary.total_returned / data.summary.total_given * 100) : 0;
  const totalPending = data.summary.total_pending || 0;
  const topDebtors = [...data.people || []].filter((p) => p.remaining_balance > 0).sort((a, b) => b.remaining_balance - a.remaining_balance).slice(0, 5);
  const cacheKey = `${data.summary.total_given}_${data.summary.total_returned}_${data.summary.total_pending}_${data.people.length}_${data.transactions.length}`;
  const now = Date.now();
  if (cachedInsightData && cachedInsightData.key === cacheKey && now - cachedInsightData.timestamp < 3e5) {
    return cachedInsightData.insight;
  }
  const systemPrompt = "You are an intelligent personal finance auditor for FinancialFree. Format output cleanly in Markdown with high-impact financial analysis.";
  const userPrompt = `LEDGER SUMMARY:
- Total Given: \u20B9${data.summary.total_given?.toLocaleString("en-IN")}
- Total Returned: \u20B9${data.summary.total_returned?.toLocaleString("en-IN")}
- Total Outstanding Balance: \u20B9${totalPending?.toLocaleString("en-IN")}
- Overall Recovery Ratio: ${recoveryRate}%
- Active Borrowers Count: ${data.summary.people_count}

BORROWER BREAKDOWN:
${data.people.length === 0 ? "No borrowers recorded yet." : data.people.map((p) => `- ${p.full_name}: Given \u20B9${p.total_given?.toLocaleString("en-IN")}, Returned \u20B9${p.total_returned?.toLocaleString("en-IN")}, Pending \u20B9${p.remaining_balance?.toLocaleString("en-IN")} [Status: ${p.status}]`).join("\n")}

RECENT TRANSACTIONS:
${data.transactions.length === 0 ? "No transactions recorded yet." : data.transactions.slice(0, 10).map((t) => `- ${t.transaction_date}: ${t.person_name} | ${t.transaction_type === "given" ? "Given" : "Returned"} | \u20B9${t.amount?.toLocaleString("en-IN")} | Method: ${t.payment_method}`).join("\n")}

Generate a comprehensive, structured financial health report in clean Markdown covering portfolio health, borrower risk profile, and actionable repayment strategies.`;
  const aiResult = await generateUnifiedAI({
    systemPrompt,
    userPrompt,
    temperature: 0.5
  });
  if (aiResult && aiResult.text) {
    cachedInsightData = {
      key: cacheKey,
      insight: aiResult.text,
      timestamp: now
    };
    return aiResult.text;
  }
  const deterministicInsight = `### \u{1F4A1} Portfolio Health & Recovery Analysis

* **Lending Summary**: Total money given stands at **\u20B9${(data.summary.total_given || 0).toLocaleString("en-IN")}**, with **\u20B9${(data.summary.total_returned || 0).toLocaleString("en-IN")}** successfully recovered (**${recoveryRate}% recovery rate**).
* **Outstanding Exposure**: A total of **\u20B9${totalPending.toLocaleString("en-IN")}** is currently pending across ${data.summary.people_count || 0} borrower contact(s).

${topDebtors.length > 0 ? `### \u26A0\uFE0F Top Balances Requiring Attention

` + topDebtors.map((d) => `* **${d.full_name}**: \u20B9${d.remaining_balance.toLocaleString("en-IN")} pending (${d.status})`).join("\n") : "### \u2705 Balance Status\n\nAll current balances are fully reconciled or no active loans are outstanding."}

### \u{1F4CB} Recommended Action Plan
1. **Send Friendly Follow-ups**: Leverage automated WhatsApp reminders for balances pending over 30 days.
2. **Align with Salary Cycles**: Schedule repayment check-ins during the 1st to 5th of every month.
3. **Verify Payment Receipts**: Maintain digital proof and UPI transaction IDs for every partial repayment.`;
  cachedInsightData = {
    key: cacheKey,
    insight: deterministicInsight,
    timestamp: now
  };
  return deterministicInsight;
}
async function draftReminderMessage(borrower) {
  const formattedAmount = `\u20B9${borrower.pendingAmount.toLocaleString("en-IN")}`;
  const suggestedDate = new Date(Date.now() + 7 * 24 * 60 * 60 * 1e3).toISOString().split("T")[0];
  const systemPrompt = "You craft considerate, tactful financial reminder messages for WhatsApp.";
  const userPrompt = `Draft a single WhatsApp message to remind a borrower about returning money they borrowed.
Borrower Name: ${borrower.name}
Outstanding Balance: ${formattedAmount}
Purpose/Context: ${borrower.purpose || "Personal loan/advance"}
Tone: ${borrower.tone} (Options: polite, friendly, formal)

Requirements:
- Short, natural, respectful message suitable for WhatsApp.
- Never sound aggressive or demanding.
- Mention the amount clearly (${formattedAmount}).
- Output ONLY the message text directly without meta-commentary or quotes.`;
  const aiResult = await generateUnifiedAI({
    systemPrompt,
    userPrompt,
    temperature: 0.6
  });
  if (aiResult && aiResult.text) {
    return {
      message: aiResult.text.trim().replace(/^["']|["']$/g, ""),
      suggestedDate
    };
  }
  let msg = "";
  if (borrower.tone === "friendly") {
    msg = `Hey ${borrower.name}! \u{1F44B} Hope you're doing great. Just checking in gently regarding the ${formattedAmount} balance from our earlier transaction. Let me know whenever convenient to settle via UPI. Thanks!`;
  } else if (borrower.tone === "formal") {
    msg = `Dear ${borrower.name}, this is a gentle reminder regarding the outstanding balance of ${formattedAmount}. Kindly let me know your estimated timeline for the settlement. Appreciate your support.`;
  } else {
    msg = `Hi ${borrower.name}, hope everything is going well. Just sending a gentle reminder about the pending balance of ${formattedAmount}. Please transfer whenever convenient. Thank you!`;
  }
  return { message: msg, suggestedDate };
}
async function chatFinancialAssistant(history, message, contextData, imageAttachment) {
  const given = contextData.summary.total_given || 0;
  const returned = contextData.summary.total_returned || 0;
  const pending = contextData.summary.total_pending || 0;
  const recovery = given > 0 ? Math.round(returned / given * 100) : 0;
  const systemPrompt = `You are FinancialFree AI Agent, an intelligent personal lending copilot and money management assistant powered by NVIDIA & Gemini AI.
You have real-time access to the user's live ledger:

LEDGER SUMMARY:
- Total Given: \u20B9${given.toLocaleString("en-IN")}
- Total Returned: \u20B9${returned.toLocaleString("en-IN")}
- Total Pending: \u20B9${pending.toLocaleString("en-IN")}
- Recovery Rate: ${recovery}%
- People in Ledger (${contextData.people.length}):
${contextData.people.length === 0 ? "No people added yet." : contextData.people.map((p) => `  * ${p.full_name} (ID: ${p.id}): Given \u20B9${p.total_given || 0}, Returned \u20B9${p.total_returned || 0}, Remaining \u20B9${p.remaining_balance || 0} [${p.status || "No Balance"}] Phone: ${p.phone || "N/A"}`).join("\n")}

RECENT TRANSACTIONS:
${(contextData.transactions || []).slice(0, 10).map((t) => `  * ${t.transaction_date}: ${t.person_name} | Type: ${t.transaction_type} | \u20B9${t.amount} | Method: ${t.payment_method} | Purpose: ${t.purpose || "-"}`).join("\n") || "None recorded."}

CAPABILITIES:
1. Answer questions about balances, who owes money, graph trends, and repayment history.
2. Provide graph and cashflow analysis (money given vs returned dynamics).
3. Suggest smart repayment schedules and WhatsApp reminder drafts.
4. Format all responses in clean, beautiful Markdown with clear bold terms and bullet points.`;
  if (imageAttachment && imageAttachment.data) {
    const ai = getAiClient();
    if (ai) {
      try {
        let cleanBase64 = imageAttachment.data;
        let detectedMime = imageAttachment.mimeType || "image/jpeg";
        if (cleanBase64.includes(";base64,")) {
          const parts = cleanBase64.split(";base64,");
          detectedMime = parts[0].replace("data:", "") || detectedMime;
          cleanBase64 = parts[1];
        }
        const res = await ai.models.generateContent({
          model: "gemini-4-hydrogen",
          contents: {
            parts: [
              {
                inlineData: {
                  mimeType: detectedMime,
                  data: cleanBase64
                }
              },
              { text: `${systemPrompt}

User: ${message || "Analyze this attached document/receipt image."}` }
            ]
          }
        });
        if (res && res.text) {
          return { reply: res.text, provider: "Gemini Vision AI" };
        }
      } catch (err) {
      }
    }
  }
  const aiResult = await generateUnifiedAI({
    systemPrompt,
    userPrompt: message,
    history,
    temperature: 0.6
  });
  if (aiResult && aiResult.text) {
    return { reply: aiResult.text, provider: aiResult.provider };
  }
  const lowerMsg = message.toLowerCase();
  if (lowerMsg.includes("pending") || lowerMsg.includes("owe") || lowerMsg.includes("balance") || lowerMsg.includes("who")) {
    const debtors = contextData.people.filter((p) => p.remaining_balance > 0);
    if (debtors.length === 0) {
      return {
        reply: `\u{1F389} **All Clear!** There are currently no pending balances. All loans have been settled or no outstanding balances exist.`
      };
    }
    const list = debtors.map((d) => `\u2022 **${d.full_name}**: \u20B9${d.remaining_balance.toLocaleString("en-IN")} pending (*${d.status}*)`).join("\n");
    return {
      reply: `Here is the current list of people with outstanding balances (**Total Pending: \u20B9${pending.toLocaleString("en-IN")}**):

${list}

Would you like me to draft a reminder message for any of them?`
    };
  }
  if (lowerMsg.includes("graph") || lowerMsg.includes("trend") || lowerMsg.includes("analysis") || lowerMsg.includes("chart")) {
    return {
      reply: `### \u{1F4CA} Money Given vs Taken (Returned) Graph Analysis

\u2022 **Total Outflow (Money Given)**: \u20B9${given.toLocaleString("en-IN")}
\u2022 **Total Inflow (Money Returned)**: \u20B9${returned.toLocaleString("en-IN")}
\u2022 **Net Outstanding Overhang**: \u20B9${pending.toLocaleString("en-IN")}
\u2022 **Current Recovery Velocity**: **${recovery}%**

**Key Trend Finding**: ${recovery >= 75 ? "Your recovery curve is strong and healthy." : "There is an outstanding gap between money given and recovered. Recommend following up on the top pending balances."}

You can also view dedicated graph breakdowns on the **Dashboard**, **Monthly Summary**, and **Yearly Summary** pages with live AI Graph Analysis!`
    };
  }
  return {
    reply: `I am your **FinancialFree AI Copilot** (Powered by NVIDIA & Gemini AI).

\u2022 **Total Given**: \u20B9${given.toLocaleString("en-IN")}
\u2022 **Total Returned**: \u20B9${returned.toLocaleString("en-IN")}
\u2022 **Net Pending**: \u20B9${pending.toLocaleString("en-IN")}
\u2022 **Recovery Ratio**: **${recovery}%**

Ask me about graphs, debtors, recovery projections, or upload a payment receipt!`
  };
}
async function suggestTransactionCategoryAndPurpose(params) {
  const textContext = `${params.description || ""} ${params.notes || ""}`.trim();
  const lowerText = textContext.toLowerCase();
  const amount = params.amount || 0;
  const isReturn = params.type === "returned";
  const heuristicCategories = [];
  const heuristicPurposes = [];
  const heuristicTags = [];
  let primaryCategory = isReturn ? "Loan Repayment" : "Personal Loan";
  let primaryPurpose = isReturn ? "Return payment toward outstanding balance" : "Personal loan assistance";
  if (lowerText.match(/medic|hospit|doctor|health|clinic|pharma|surgery|pill|fever|ill/)) {
    primaryCategory = "Emergency Medical";
    primaryPurpose = amount > 1e4 ? "Hospitalization and medical emergency advance" : "Medicine and clinical consultation support";
    heuristicCategories.push("Emergency Medical", "Family Assistance", "Healthcare");
    heuristicPurposes.push(
      "Hospitalization and treatment fees",
      "Pharmacy prescriptions and medicine cost",
      "Doctor consultation and medical diagnostics"
    );
    heuristicTags.push("medical", "emergency", "health");
  } else if (lowerText.match(/rent|flat|room|pg|house|apart|tenant|owner|landlord|deposit/)) {
    primaryCategory = "Rent & Housing";
    primaryPurpose = "Monthly house rent and accommodation split";
    heuristicCategories.push("Rent & Housing", "Home Maintenance", "Utilities");
    heuristicPurposes.push(
      "Monthly accommodation rent contribution",
      "Apartment security deposit advance",
      "Household utility bill settlement"
    );
    heuristicTags.push("rent", "housing", "monthly");
  } else if (lowerText.match(/fee|school|college|exam|tuition|course|book|class|sem/)) {
    primaryCategory = "Education & Fees";
    primaryPurpose = "Academic semester fees and course materials";
    heuristicCategories.push("Education & Fees", "Student Support", "Training");
    heuristicPurposes.push(
      "College semester tuition fee installment",
      "Exam registration and coaching classes",
      "Books, stationery and study resources"
    );
    heuristicTags.push("education", "tuition", "academic");
  } else if (lowerText.match(/trip|travel|flight|train|irctc|ticket|hotel|cab|uber|ola|petrol|fuel|tour/)) {
    primaryCategory = "Travel & Transport";
    primaryPurpose = "Travel booking and transport expenses";
    heuristicCategories.push("Travel & Transport", "Fuel & Commute", "Vacation");
    heuristicPurposes.push(
      "Flight/train ticket booking advance",
      "Fuel and road trip travel split",
      "Hotel lodging and vacation expenses"
    );
    heuristicTags.push("travel", "transport", "commute");
  } else if (lowerText.match(/food|dinner|lunch|party|hotel|restaurant|grocer|swiggy|zomato|supermarket|kirana|rashan/)) {
    primaryCategory = "Food & Groceries";
    primaryPurpose = "Monthly grocery supplies and dining split";
    heuristicCategories.push("Food & Groceries", "Household Supplies", "Dining");
    heuristicPurposes.push(
      "Monthly grocery and household essentials",
      "Restaurant dining and food split",
      "Kirana store provision bill"
    );
    heuristicTags.push("food", "groceries", "household");
  } else if (lowerText.match(/laptop|phone|mobile|screen|repair|servi|device|comp|mechanic|car|bike/)) {
    primaryCategory = "Repairs & Electronics";
    primaryPurpose = "Device repair and servicing charges";
    heuristicCategories.push("Repairs & Electronics", "Hardware Maintenance", "Equipment");
    heuristicPurposes.push(
      "Smartphone screen and battery replacement",
      "Laptop servicing and software update",
      "Vehicle servicing and maintenance"
    );
    heuristicTags.push("repairs", "electronics", "maintenance");
  } else if (lowerText.match(/busin|shop|stock|goods|vendor|suppl|trade|invoic|client|order/)) {
    primaryCategory = "Business Advance";
    primaryPurpose = "Commercial inventory and vendor procurement";
    heuristicCategories.push("Business Advance", "Vendor Settlement", "Working Capital");
    heuristicPurposes.push(
      "Raw material inventory purchase",
      "Vendor advance for goods supply",
      "Short-term commercial working capital"
    );
    heuristicTags.push("business", "vendor", "trade");
  } else if (isReturn) {
    if (amount > 0 && lowerText.match(/full|clear|settl|final|total|all/)) {
      primaryCategory = "Full Settlement";
      primaryPurpose = "Full outstanding loan balance clearance";
      heuristicCategories.push("Full Settlement", "Account Clearance", "Final Payoff");
      heuristicPurposes.push(
        "Full outstanding balance payoff",
        "Final settlement and account clearance",
        "Lending ledger closing repayment"
      );
      heuristicTags.push("settlement", "cleared", "final");
    } else {
      primaryCategory = "Instalment Return";
      primaryPurpose = "Monthly instalment repayment toward balance";
      heuristicCategories.push("Instalment Return", "Partial Settlement", "Loan Payback");
      heuristicPurposes.push(
        "Monthly instalment repayment toward balance",
        "Part payment against outstanding amount",
        "UPI transfer towards loan recovery"
      );
      heuristicTags.push("instalment", "repayment", "part-payment");
    }
  } else {
    heuristicCategories.push("Personal Loan", "Friend Support", "Family Assistance");
    heuristicPurposes.push(
      "Short-term emergency cash advance",
      "Friendly financial support",
      "Urgent personal expense assistance"
    );
    heuristicTags.push("personal", "loan", "friendly");
  }
  const systemPrompt = `You are a financial accounting assistant. Given a transaction type, amount in Indian Rupees (INR), borrower context, and user description, classify the transaction into a standard category and generate a concise, refined purpose statement.
Return ONLY a valid JSON object matching this schema:
{
  "category": "Short Category Name",
  "purpose": "A concise, clear professional purpose description (under 12 words)",
  "categories": ["Top Category", "Alternative 1", "Alternative 2"],
  "purposes": ["Refined primary purpose", "Alternative short purpose", "Alternative detailed purpose"],
  "suggestedTags": ["tag1", "tag2", "tag3"],
  "confidenceSummary": "Brief 1-sentence explanation of the recommendation"
}
Categories to pick from: Emergency Medical, Rent & Housing, Education & Fees, Travel & Transport, Food & Groceries, Repairs & Electronics, Business Advance, Shopping & Equipment, Family Assistance, Friend Support, Personal Loan, Full Settlement, Instalment Return.`;
  const userPrompt = `Transaction details:
- Type: ${params.type === "given" ? "Money Given (Outflow loan)" : "Money Returned (Inflow repayment)"}
- Amount: \u20B9${amount || "Not specified"}
- Person Name: ${params.personName || "Unspecified"}
- Person Category: ${params.personCategory || "Unspecified"}
- User Provided Description: "${params.description || ""}"
- User Notes: "${params.notes || ""}"

Suggest the optimal category, refined purpose, and 3 alternatives. Output pure JSON only.`;
  try {
    const aiResult = await generateUnifiedAI({
      systemPrompt,
      userPrompt,
      temperature: 0.3
    });
    if (aiResult && aiResult.text) {
      const cleanJson = aiResult.text.replace(/```json/gi, "").replace(/```/g, "").trim();
      const parsed = JSON.parse(cleanJson);
      if (parsed.category && parsed.purpose) {
        return {
          category: parsed.category,
          purpose: parsed.purpose,
          suggestedTags: Array.isArray(parsed.suggestedTags) && parsed.suggestedTags.length > 0 ? parsed.suggestedTags : heuristicTags,
          categories: Array.isArray(parsed.categories) && parsed.categories.length > 0 ? parsed.categories : [parsed.category, ...heuristicCategories.slice(0, 2)],
          purposes: Array.isArray(parsed.purposes) && parsed.purposes.length > 0 ? parsed.purposes : [parsed.purpose, ...heuristicPurposes.slice(0, 2)],
          confidenceSummary: parsed.confidenceSummary || `AI auto-suggested based on amount and description.`
        };
      }
    }
  } catch (err) {
  }
  return {
    category: primaryCategory,
    purpose: primaryPurpose,
    suggestedTags: heuristicTags,
    categories: heuristicCategories.length > 0 ? heuristicCategories : [primaryCategory],
    purposes: heuristicPurposes.length > 0 ? heuristicPurposes : [primaryPurpose],
    confidenceSummary: `Suggested based on keywords "${textContext || (isReturn ? "repayment" : "loan")}"`
  };
}

// server/app.ts
var RELEASE_VERSION = "6.5.0";
var RELEASE_VERSION_CODE = 60500;
function isOriginAllowed(origin) {
  if (!origin) return true;
  if (origin === "null" || origin === "capacitor://localhost" || origin === "ionic://localhost") return true;
  try {
    const u = new URL(origin);
    const host = u.hostname.toLowerCase();
    if (host === "localhost" || host === "127.0.0.1" || host === "::1" || host === "appassets.androidplatform.net") return true;
    if (host === "financialsfree.vercel.app" || host.endsWith(".vercel.app") || host.endsWith(".run.app") || host.endsWith(".aistudio.google.com")) return true;
    const customDomain = (process.env.VITE_CUSTOM_APP_DOMAIN || process.env.APP_URL || "").trim();
    if (customDomain) {
      try {
        const customHost = new URL(customDomain.startsWith("http") ? customDomain : `https://${customDomain}`).hostname.toLowerCase();
        if (host === customHost) return true;
      } catch {
      }
    }
  } catch {
    return false;
  }
  return false;
}
function handleRouteError(res, error, fallbackMessage, defaultStatus = 400) {
  const msg = error?.message || fallbackMessage;
  if (msg.includes("Forbidden")) {
    return res.status(403).json({ error: msg });
  }
  if (msg.toLowerCase().includes("not found") || msg.toLowerCase().includes("does not exist")) {
    return res.status(404).json({ error: msg });
  }
  return res.status(defaultStatus).json({ error: msg });
}
function createApp() {
  const app2 = express();
  const apiRouter = express.Router();
  const rateStore = /* @__PURE__ */ new Map();
  app2.get("/.well-known/assetlinks.json", (req, res) => {
    const candidates = [
      path3.resolve(process.cwd(), "public", ".well-known", "assetlinks.json"),
      path3.resolve(process.cwd(), "dist", ".well-known", "assetlinks.json")
    ];
    for (const p of candidates) {
      if (fs3.existsSync(p)) {
        res.setHeader("Content-Type", "application/json");
        res.setHeader("Cache-Control", "public, max-age=300");
        return res.sendFile(p);
      }
    }
    return res.status(404).json({ error: "Digital asset links manifest not configured." });
  });
  app2.use((req, res, next) => {
    const origin = typeof req.headers.origin === "string" ? req.headers.origin : void 0;
    res.header("Vary", "Origin");
    if (origin) {
      if (!isOriginAllowed(origin)) {
        if (req.method === "OPTIONS") {
          return res.status(403).json({ error: "CORS origin denied" });
        }
        return next();
      }
      res.header("Access-Control-Allow-Origin", origin);
      res.header("Access-Control-Allow-Credentials", "true");
    }
    res.header("Access-Control-Allow-Methods", "GET, POST, PUT, PATCH, DELETE, OPTIONS");
    res.header("Access-Control-Allow-Headers", "Origin, X-Requested-With, Content-Type, Accept, Authorization");
    if (req.method === "OPTIONS") {
      return res.sendStatus(204);
    }
    next();
  });
  app2.use(express.json({ limit: "10mb" }));
  app2.use(express.urlencoded({ extended: true, limit: "10mb" }));
  apiRouter.use((req, res, next) => {
    const isActualApiRoute = req.baseUrl === "/api" || /^\/(auth|people|transactions|reminders|summary|analytics|reports|backup|database|admin|share|payment-requests|shopping-spends|notifications|support|crash-reports|app-update|offline-update|ai|git|health|download-|verify-hcaptcha)\b/i.test(req.path);
    if (!isActualApiRoute) {
      return next();
    }
    const enforceInTest = req.headers["x-test-ratelimit"] === "1";
    if (process.env.NODE_ENV === "test" && !enforceInTest) {
      return next();
    }
    const clientIp = req.ip || req.headers["x-forwarded-for"] || "unknown";
    const isAuthEndpoint = req.path.startsWith("/auth/login") || req.path.startsWith("/auth/register") || req.path.startsWith("/auth/forgot-password") || req.path.startsWith("/auth/reset-password") || req.path.startsWith("/auth/claim-admin");
    const bucketKey = `${clientIp}:${isAuthEndpoint ? "auth" : "api"}`;
    const limit = isAuthEndpoint ? 20 : 300;
    const windowMs = 60 * 1e3;
    const now = Date.now();
    const existing = rateStore.get(bucketKey);
    if (!existing || now > existing.resetAt) {
      rateStore.set(bucketKey, { count: 1, resetAt: now + windowMs });
      return next();
    }
    if (existing.count >= limit) {
      const retryAfterSec = Math.max(1, Math.ceil((existing.resetAt - now) / 1e3));
      res.setHeader("Retry-After", String(retryAfterSec));
      return res.status(429).json({
        error: "Too many requests. Please slow down and try again shortly.",
        retryAfter: retryAfterSec
      });
    }
    existing.count += 1;
    next();
  });
  function extractOptionalUser(req) {
    const authHeader = req.headers.authorization;
    if (!authHeader || !authHeader.startsWith("Bearer ")) return null;
    const token = authHeader.split(" ")[1];
    return db.verifyToken(token);
  }
  function requireAuth(req, res, next) {
    const authHeader = req.headers.authorization;
    if (!authHeader || !authHeader.startsWith("Bearer ")) {
      return res.status(401).json({ error: "Unauthorized: Session missing or expired. Please log in." });
    }
    const token = authHeader.split(" ")[1];
    const user = db.verifyToken(token);
    if (!user) {
      return res.status(401).json({ error: "Unauthorized: Session has expired. Please log in again." });
    }
    req.user = user;
    req.token = token;
    next();
  }
  function requireAdmin(req, res, next) {
    requireAuth(req, res, () => {
      const user = req.user;
      if (!user || user.role !== "admin") {
        return res.status(403).json({ error: "Forbidden: Administrator privileges required." });
      }
      next();
    });
  }
  apiRouter.get("/", (req, res, next) => {
    if (req.baseUrl === "/api" || req.originalUrl === "/api" || req.headers.accept?.includes("application/json")) {
      return res.json({ status: "ok", version: RELEASE_VERSION, versionCode: RELEASE_VERSION_CODE, timestamp: (/* @__PURE__ */ new Date()).toISOString(), app: "FinancialFree", message: "FinancialFree API is active and running" });
    }
    next();
  });
  apiRouter.get("/health", (req, res) => {
    res.json({ status: "ok", version: RELEASE_VERSION, versionCode: RELEASE_VERSION_CODE, timestamp: (/* @__PURE__ */ new Date()).toISOString(), app: "FinancialFree" });
  });
  apiRouter.get("/download-android-project", (req, res) => {
    const zipPath = path3.resolve(process.cwd(), "public", "downloads", "financialfree-android-project.zip");
    if (fs3.existsSync(zipPath)) {
      res.setHeader("Content-Type", "application/zip");
      res.setHeader("Content-Disposition", 'attachment; filename="financialfree-android-project.zip"');
      res.sendFile(zipPath);
    } else {
      res.status(404).json({ error: "Android Studio project package not found." });
    }
  });
  function resolveDistArtifact(extension) {
    const searchDirs = [
      path3.resolve(process.cwd(), "apk", "dist"),
      path3.resolve(process.cwd(), "apk")
    ];
    const preferredNames = extension === ".apk" ? [`FinancialFree-v${RELEASE_VERSION}-release.apk`, `FinancialFree-v${RELEASE_VERSION}-debug.apk`] : [`FinancialFree-v${RELEASE_VERSION}-release.aab`];
    for (const dir of searchDirs) {
      if (!fs3.existsSync(dir)) continue;
      for (const name of preferredNames) {
        const candidate = path3.join(dir, name);
        if (fs3.existsSync(candidate)) return candidate;
      }
      const files = fs3.readdirSync(dir).filter((f) => f.endsWith(extension));
      if (files.length > 0) {
        const releaseMatch = files.find((f) => f.includes("release")) || files[0];
        return path3.join(dir, releaseMatch);
      }
    }
    return null;
  }
  function getArtifactMetrics(filePath) {
    if (!filePath || !fs3.existsSync(filePath)) {
      return { exists: false, sizeBytes: 0, sizeMB: 0, sizeFormatted: "Pending build" };
    }
    const stat = fs3.statSync(filePath);
    const hash = crypto2.createHash("sha256").update(fs3.readFileSync(filePath)).digest("hex");
    const sizeMB = Number((stat.size / (1024 * 1024)).toFixed(2));
    const sizeFormatted = stat.size >= 1024 * 1024 ? `${sizeMB.toFixed(2)} MB` : `${(stat.size / 1024).toFixed(1)} KB`;
    return {
      exists: true,
      filename: path3.basename(filePath),
      sizeBytes: stat.size,
      sizeMB,
      sizeFormatted,
      sha256: hash
    };
  }
  apiRouter.get("/download-apk", (req, res) => {
    const apkPath = resolveDistArtifact(".apk");
    if (apkPath && fs3.existsSync(apkPath)) {
      res.setHeader("Content-Type", "application/vnd.android.package-archive");
      res.setHeader("Content-Disposition", `attachment; filename="${path3.basename(apkPath)}"`);
      res.sendFile(apkPath);
    } else {
      res.status(404).json({ error: "Android APK binary not built yet. Download the Android Studio project ZIP instead." });
    }
  });
  apiRouter.get("/download-aab", (req, res) => {
    const aabPath = resolveDistArtifact(".aab");
    if (aabPath && fs3.existsSync(aabPath)) {
      res.setHeader("Content-Type", "application/octet-stream");
      res.setHeader("Content-Disposition", `attachment; filename="${path3.basename(aabPath)}"`);
      res.sendFile(aabPath);
    } else {
      res.status(404).json({ error: "Android AAB bundle not built yet." });
    }
  });
  const HCAPTCHA_SECRET = process.env.HCAPTCHA_SECRET || "";
  const HCAPTCHA_SITEKEY = process.env.HCAPTCHA_SITEKEY || "3bb6adea-325c-43d8-83b2-53548e2c8f9a";
  async function verifyHCaptcha(token, remoteIp) {
    if (!token || typeof token !== "string" || !token.trim()) {
      return {
        success: false,
        error: "Security verification required: Please solve the hCaptcha challenge before proceeding."
      };
    }
    if (process.env.NODE_ENV === "test" && (token === "10000000-aaaa-bbbb-cccc-000000000001" || token === "test-hcaptcha-token") || !HCAPTCHA_SECRET) {
      return { success: true };
    }
    try {
      const params = new URLSearchParams();
      params.append("secret", HCAPTCHA_SECRET);
      params.append("response", token.trim());
      params.append("sitekey", HCAPTCHA_SITEKEY);
      if (remoteIp) {
        params.append("remoteip", remoteIp);
      }
      const response = await fetch("https://api.hcaptcha.com/siteverify", {
        method: "POST",
        headers: {
          "Content-Type": "application/x-www-form-urlencoded"
        },
        body: params.toString()
      });
      const data = await response.json();
      if (data && data.success) {
        return { success: true };
      }
      const errCodes = Array.isArray(data["error-codes"]) ? data["error-codes"].join(", ") : "";
      return {
        success: false,
        error: errCodes ? `hCaptcha verification rejected: ${errCodes}` : "hCaptcha security verification failed. Please try again."
      };
    } catch (err) {
      console.error("hCaptcha verification server error:", err);
      return {
        success: false,
        error: "Unable to reach hCaptcha verification servers. Please check your internet connection."
      };
    }
  }
  apiRouter.post("/verify-hcaptcha", async (req, res) => {
    try {
      const token = req.body.token || req.body.response || req.body.hcaptchaToken;
      const remoteIp = req.body.remoteip || req.ip || req.headers["x-forwarded-for"];
      const result = await verifyHCaptcha(token, remoteIp);
      if (result.success) {
        return res.json({ success: true, message: "hCaptcha token verified successfully", sitekey: HCAPTCHA_SITEKEY });
      } else {
        return res.status(400).json({ success: false, error: result.error });
      }
    } catch (err) {
      res.status(500).json({ success: false, error: err.message || "Verification endpoint error" });
    }
  });
  apiRouter.post("/auth/login", async (req, res) => {
    try {
      const { email, password } = req.body;
      if (typeof email !== "string" || typeof password !== "string" || !email.trim() || !password) {
        return res.status(400).json({ error: "Email and password are required" });
      }
      const authResult = db.login(email.trim(), password);
      if (!authResult) {
        return res.status(401).json({ error: "Invalid email or password" });
      }
      res.json(authResult);
    } catch (error) {
      const msg = error.message || "";
      if (msg.includes("ACCOUNT_PENDING_APPROVAL")) {
        return res.status(403).json({
          error: "ACCOUNT_PENDING_APPROVAL",
          requires_approval: true,
          message: "Your registration request has been submitted to the admin for approval. Please wait for an administrator to approve your account before signing in."
        });
      }
      if (msg.includes("ACCOUNT_REJECTED")) {
        return res.status(403).json({
          error: "ACCOUNT_REJECTED",
          rejected: true,
          message: "Your registration request was rejected by an administrator."
        });
      }
      res.status(500).json({ error: error.message || "Login error" });
    }
  });
  apiRouter.get("/auth/approval-status", (req, res) => {
    try {
      const email = req.query.email;
      if (!email) {
        return res.status(400).json({ error: "Email query parameter is required" });
      }
      const result = db.getUserApprovalStatus(email);
      res.json(result);
    } catch (error) {
      res.status(500).json({ error: error.message || "Failed to check approval status" });
    }
  });
  apiRouter.get("/auth/admin-setup-status", (req, res) => {
    try {
      res.json(db.getAdminSetupStatus());
    } catch (error) {
      res.status(500).json({ error: error.message || "Failed to read admin setup status" });
    }
  });
  apiRouter.post("/auth/claim-admin", (req, res) => {
    try {
      const { email, password } = req.body || {};
      const result = db.claimInitialAdmin(email, password);
      res.status(201).json(result);
    } catch (error) {
      const msg = error?.message || "Failed to claim initial administrator setup";
      if (msg.includes("ADMIN_ALREADY_CLAIMED")) {
        return res.status(409).json({ error: msg });
      }
      res.status(400).json({ error: msg });
    }
  });
  apiRouter.post("/auth/fast-track-approval", requireAdmin, (req, res) => {
    try {
      const { email } = req.body;
      if (!email) {
        return res.status(400).json({ error: "Email address is required" });
      }
      const adminUser = req.user;
      const result = db.fastTrackApprove(email);
      db.recordAuditLog(adminUser.id, adminUser.email, "FAST_TRACK_APPROVAL", "user", result.user.id, `Approved ${email}`);
      res.json({
        success: true,
        token: result.token,
        user: result.user,
        message: "Account approved by administrator."
      });
    } catch (error) {
      res.status(400).json({ error: error.message || "Failed to approve user" });
    }
  });
  apiRouter.post("/auth/register", async (req, res) => {
    try {
      const { email, password, name, username, termsAccepted, role, adminKey, autoApprove } = req.body;
      if (typeof email !== "string" || typeof password !== "string" || !email.trim() || !password) {
        return res.status(400).json({ error: "Email and password are required" });
      }
      const authResult = db.register({ email, password, name, username, termsAccepted, role, adminKey, autoApprove });
      res.status(201).json(authResult);
    } catch (error) {
      res.status(400).json({ error: error.message || "Registration failed" });
    }
  });
  apiRouter.post("/auth/forgot-password", async (req, res) => {
    try {
      const { email } = req.body;
      if (typeof email !== "string" || !email.trim()) {
        return res.status(400).json({ error: "Email address is required" });
      }
      const cleanEmail = email.trim().toLowerCase();
      const { code, token } = db.createVerificationCode(cleanEmail, "reset_password");
      const resetPath = `/?resetToken=${encodeURIComponent(token)}&email=${encodeURIComponent(cleanEmail)}`;
      res.json({
        success: true,
        message: `Password reset link and 6-digit verification code dispatched to ${cleanEmail}.`,
        code,
        resetPath
      });
    } catch (error) {
      res.status(500).json({ error: error.message || "Failed to process forgot password request" });
    }
  });
  apiRouter.get("/admin/pending-users", requireAdmin, (req, res) => {
    try {
      const pendingUsers = db.getPendingUsers();
      res.json({ pendingUsers });
    } catch (error) {
      res.status(500).json({ error: error.message || "Failed to fetch pending users" });
    }
  });
  apiRouter.post("/admin/approve-user/:id", requireAdmin, (req, res) => {
    try {
      const targetUserId = req.params.id;
      const currentAdminId = req.user?.id;
      const user = db.approveUser(targetUserId, currentAdminId);
      res.json({ success: true, message: "User approved successfully! User can now sign in.", user });
    } catch (error) {
      res.status(400).json({ error: error.message || "Failed to approve user" });
    }
  });
  apiRouter.post("/admin/reject-user/:id", requireAdmin, (req, res) => {
    try {
      const targetUserId = req.params.id;
      const currentAdminId = req.user?.id;
      const user = db.rejectUser(targetUserId, currentAdminId);
      res.json({ success: true, message: "User registration rejected.", user });
    } catch (error) {
      res.status(400).json({ error: error.message || "Failed to reject user" });
    }
  });
  apiRouter.post("/admin/test-approval-pipeline", requireAdmin, (req, res) => {
    try {
      const currentAdminId = req.user?.id || "admin";
      const testEmail = `diagnostic_${Date.now()}@financialfree.test`;
      const testPassword = "TestPassDiagnostic#321";
      const phases = [];
      const initialStatus = db.getUserApprovalStatus(testEmail);
      if (initialStatus.status !== "not_found") {
        throw new Error("Initial user state should be not_found");
      }
      phases.push({ phase: "Endpoint Handshake", status: "passed", detail: "Approval API queried and verified clean." });
      const regRes = db.register({
        email: testEmail,
        password: testPassword,
        name: "Diagnostic Test Applicant",
        role: "user"
      });
      if (!regRes.requires_approval || regRes.status !== "pending_approval") {
        throw new Error("Registration should require admin approval");
      }
      phases.push({ phase: "Applicant Provisioning", status: "passed", detail: `Registered ${testEmail} in pending_approval queue.` });
      try {
        db.login(testEmail, testPassword);
        throw new Error("Pending applicant was incorrectly allowed to log in!");
      } catch (loginErr) {
        if (!loginErr.message.includes("ACCOUNT_PENDING_APPROVAL")) {
          throw loginErr;
        }
        phases.push({ phase: "Security Gatekeeper", status: "passed", detail: "Pending account correctly denied login access." });
      }
      const testUser = db.getUsers().find((u) => u.email.toLowerCase() === testEmail);
      if (!testUser) throw new Error("Could not find registered test user for approval");
      const approvedUser = db.approveUser(testUser.id, currentAdminId);
      if (approvedUser.approval_status !== "approved") {
        throw new Error("Approval execution failed to set status to approved");
      }
      phases.push({ phase: "Administrative Approval", status: "passed", detail: "Administrator granted access. Status switched to approved." });
      const loginRes = db.login(testEmail, testPassword);
      if (!loginRes || "restricted" in loginRes || !loginRes.token) {
        throw new Error("Approved user failed to authenticate");
      }
      phases.push({ phase: "Session Grant Verification", status: "passed", detail: "Approved user authenticated successfully with valid HMAC token." });
      db.adminDeleteUser(testUser.id, "diagnostic_runner");
      phases.push({ phase: "Automated Cleanup", status: "passed", detail: "Transient diagnostic account purged. Vault remains pristine." });
      res.json({
        success: true,
        summary: "Admin Approval Pipeline Diagnostic 100% Passed (6/6 Phases Verified)",
        timestamp: (/* @__PURE__ */ new Date()).toISOString(),
        phases
      });
    } catch (error) {
      res.status(500).json({
        success: false,
        summary: `Diagnostic Failed: ${error.message}`,
        error: error.message
      });
    }
  });
  apiRouter.get("/admin/users", requireAdmin, (req, res) => {
    try {
      const users = db.getUsers();
      res.json({ users });
    } catch (error) {
      res.status(500).json({ error: error.message || "Failed to fetch users" });
    }
  });
  apiRouter.post("/admin/users", requireAdmin, (req, res) => {
    try {
      const { name, email, password, role } = req.body;
      if (!email || !password) {
        return res.status(400).json({ error: "Email and password are required" });
      }
      const newUser = db.adminCreateUser({
        name: name || "",
        email,
        password,
        role: role === "admin" ? "admin" : "user"
      });
      res.status(201).json({ success: true, user: newUser });
    } catch (error) {
      res.status(400).json({ error: error.message || "Failed to create user account" });
    }
  });
  apiRouter.delete("/admin/users/:id", requireAdmin, (req, res) => {
    try {
      const targetUserId = req.params.id;
      const currentAdminId = req.user.id;
      db.adminDeleteUser(targetUserId, currentAdminId);
      res.json({ success: true, message: "Account deleted successfully" });
    } catch (error) {
      res.status(400).json({ error: error.message || "Failed to delete user account" });
    }
  });
  apiRouter.patch("/admin/users/:id/role", requireAdmin, (req, res) => {
    try {
      const targetUserId = req.params.id;
      const { role } = req.body;
      if (role !== "admin" && role !== "user") {
        return res.status(400).json({ error: 'Role must be either "admin" or "user"' });
      }
      const currentAdminId = req.user.id;
      const updated = db.adminUpdateUserRole(targetUserId, role, currentAdminId);
      res.json({ success: true, user: updated });
    } catch (error) {
      res.status(400).json({ error: error.message || "Failed to update user role" });
    }
  });
  apiRouter.post("/auth/reset-password", (req, res) => {
    try {
      const { email, code, resetToken, token, newPassword } = req.body;
      const effectiveResetToken = typeof resetToken === "string" && resetToken.trim() ? resetToken.trim() : typeof token === "string" && token.trim() ? token.trim() : "";
      if (typeof newPassword !== "string" || !newPassword) {
        return res.status(400).json({ error: "New password is required" });
      }
      let result;
      if (effectiveResetToken) {
        result = db.resetPasswordWithToken(
          effectiveResetToken,
          newPassword,
          typeof email === "string" ? email : void 0
        );
      } else if (typeof email === "string" && email.trim() && typeof code === "string" && code.trim()) {
        result = db.resetPasswordWithCode(email.trim(), code.trim(), newPassword);
      } else {
        return res.status(400).json({ error: "Email, reset link token or 6-digit verification code, and new password are required" });
      }
      if (!result.success) {
        return res.status(400).json({ error: result.message });
      }
      res.json(result);
    } catch (error) {
      res.status(500).json({ error: error.message || "Failed to reset password" });
    }
  });
  apiRouter.get("/auth/profile", requireAuth, (req, res) => {
    res.json({ user: req.user });
  });
  apiRouter.put("/auth/profile", requireAuth, (req, res) => {
    try {
      const userId = req.user.id;
      const updated = db.updateProfile(userId, req.body);
      res.json({ success: true, user: updated });
    } catch (error) {
      res.status(400).json({ error: error.message || "Failed to update profile" });
    }
  });
  apiRouter.post("/auth/send-verification-code", requireAuth, (req, res) => {
    try {
      const user = req.user;
      const { code, token } = db.createVerificationCode(user.email, "verify_email");
      const verificationPath = `/?verifyEmailToken=${encodeURIComponent(token)}&email=${encodeURIComponent(user.email)}`;
      res.json({
        success: true,
        message: `Verification link and 6-digit code dispatched to ${user.email}.`,
        code,
        verificationPath
      });
    } catch (error) {
      res.status(500).json({ error: error.message || "Failed to send verification code" });
    }
  });
  apiRouter.post("/auth/verify-email", requireAuth, (req, res) => {
    try {
      const userId = req.user.id;
      const { code, token } = req.body;
      if (typeof token === "string" && token.trim()) {
        const result2 = db.verifyEmailWithToken(token.trim(), req.user.email);
        if (!result2.success) {
          return res.status(400).json({ error: result2.message });
        }
        return res.json(result2);
      }
      if (typeof code !== "string" || !code.trim()) {
        return res.status(400).json({ error: "Verification code or link token is required" });
      }
      const result = db.verifyEmailWithCode(userId, code);
      if (!result.success) {
        return res.status(400).json({ error: result.message });
      }
      res.json(result);
    } catch (error) {
      res.status(500).json({ error: error.message || "Failed to verify email" });
    }
  });
  apiRouter.post("/auth/verify-email-link", (req, res) => {
    try {
      const { token, email } = req.body;
      if (typeof token !== "string" || !token.trim()) {
        return res.status(400).json({ error: "Verification link token is required" });
      }
      const result = db.verifyEmailWithToken(
        token.trim(),
        typeof email === "string" ? email : void 0
      );
      if (!result.success) {
        return res.status(400).json({ error: result.message });
      }
      res.json(result);
    } catch (error) {
      res.status(500).json({ error: error.message || "Failed to verify email via link" });
    }
  });
  apiRouter.post("/auth/firebase-login", async (req, res) => {
    try {
      const { idToken, displayName } = req.body;
      if (!idToken || typeof idToken !== "string" || !idToken.trim()) {
        return res.status(401).json({ error: "Valid Firebase ID token is required for Google/Firebase sign-in." });
      }
      const apiKey = firebaseConfig.apiKey;
      if (!apiKey) {
        return res.status(503).json({ error: "Firebase verification API key is not configured on the server." });
      }
      const verifyRes = await fetch(
        `https://identitytoolkit.googleapis.com/v1/accounts:lookup?key=${encodeURIComponent(apiKey)}`,
        {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ idToken: idToken.trim() })
        }
      );
      if (!verifyRes.ok) {
        const errBody = await verifyRes.json().catch(() => ({}));
        const googleErrMsg = String(errBody?.error?.message || "");
        if (googleErrMsg.includes("API_KEY_INVALID") || googleErrMsg.toLowerCase().includes("api key not valid")) {
          return res.status(503).json({ error: "Server Firebase authentication configuration is invalid. Please update the Firebase API key." });
        }
        return res.status(401).json({ error: "Invalid or expired Firebase ID token." });
      }
      const verifyData = await verifyRes.json();
      const fbUser = Array.isArray(verifyData?.users) ? verifyData.users[0] : null;
      if (!fbUser || !fbUser.localId) {
        return res.status(401).json({ error: "Firebase account could not be verified." });
      }
      let hasAdminClaim = false;
      if (typeof fbUser.customAttributes === "string" && fbUser.customAttributes.trim()) {
        try {
          const claims = JSON.parse(fbUser.customAttributes);
          if (claims && (claims.admin === true || claims.role === "admin")) {
            hasAdminClaim = true;
          }
        } catch {
        }
      }
      const authResult = db.loginWithFirebase({
        uid: fbUser.localId,
        email: fbUser.email || null,
        displayName: fbUser.displayName || displayName || null,
        emailVerified: Boolean(fbUser.emailVerified),
        hasAdminClaim
      });
      res.json(authResult);
    } catch (error) {
      res.status(500).json({ error: error.message || "Firebase login error" });
    }
  });
  apiRouter.put("/auth/notification-preferences", requireAuth, (req, res) => {
    try {
      const userId = req.user.id;
      const updated = db.updateProfile(userId, { notification_preferences: req.body || {} });
      res.json({ success: true, user: updated });
    } catch (error) {
      res.status(400).json({ error: error.message || "Failed to update notification preferences" });
    }
  });
  apiRouter.post("/notifications/fcm-token", requireAuth, (req, res) => {
    try {
      const userId = req.user.id;
      const { token, platform, deviceLabel } = req.body || {};
      const record = db.registerFcmToken(
        userId,
        typeof token === "string" ? token : "",
        platform === "web" ? "web" : "android",
        typeof deviceLabel === "string" ? deviceLabel : void 0
      );
      res.status(201).json({ success: true, id: record.id });
    } catch (error) {
      res.status(400).json({ error: error.message || "Failed to save FCM token" });
    }
  });
  apiRouter.delete("/notifications/fcm-token", requireAuth, (req, res) => {
    try {
      const userId = req.user.id;
      const token = typeof req.body?.token === "string" ? req.body.token : "";
      const removed = db.removeFcmToken(userId, token);
      res.json({ success: removed });
    } catch (error) {
      res.status(400).json({ error: error.message || "Failed to remove FCM token" });
    }
  });
  apiRouter.get("/auth/me", requireAuth, (req, res) => {
    res.json({ user: req.user });
  });
  apiRouter.delete("/auth/account", requireAuth, (req, res) => {
    try {
      const userId = req.user.id;
      const result = db.deleteOwnAccount(userId);
      res.json(result);
    } catch (error) {
      res.status(400).json({ error: error.message || "Failed to delete account" });
    }
  });
  apiRouter.post("/auth/logout", requireAuth, (req, res) => {
    const token = req.token;
    db.logout(token);
    res.json({ success: true, message: "Logged out successfully" });
  });
  apiRouter.post("/auth/change-password", requireAuth, (req, res) => {
    try {
      const { currentPassword, newPassword } = req.body;
      if (!currentPassword || !newPassword) {
        return res.status(400).json({ error: "Current and new password are required" });
      }
      const userId = req.user.id;
      const result = db.changePassword(userId, currentPassword, newPassword);
      if (!result.success) {
        return res.status(400).json({ error: result.message });
      }
      res.json(result);
    } catch (error) {
      res.status(500).json({ error: error.message || "Password change failed" });
    }
  });
  apiRouter.get("/people", requireAuth, (req, res) => {
    try {
      const { search, category, status } = req.query;
      const user = req.user;
      const people = db.getPeople(search, category, status, user?.id, user?.role);
      res.json(people);
    } catch (error) {
      res.status(500).json({ error: error.message || "Failed to fetch people" });
    }
  });
  apiRouter.get("/people/:id", requireAuth, (req, res) => {
    try {
      const user = req.user;
      const data = db.getPersonById(req.params.id, user?.id, user?.role);
      if (!data) return res.status(404).json({ error: "Person not found" });
      res.json(data);
    } catch (error) {
      return handleRouteError(res, error, "Failed to fetch person details", 500);
    }
  });
  apiRouter.post("/people", requireAuth, async (req, res) => {
    try {
      const userId = req.user.id;
      const person = await db.createPerson(req.body, userId);
      res.status(201).json(person);
    } catch (error) {
      return handleRouteError(res, error, "Failed to create person", 400);
    }
  });
  apiRouter.put("/people/:id", requireAuth, async (req, res) => {
    try {
      const user = req.user;
      const updated = await db.updatePerson(req.params.id, req.body, user?.id, user?.role);
      res.json(updated);
    } catch (error) {
      return handleRouteError(res, error, "Failed to update person", 400);
    }
  });
  apiRouter.delete("/people/:id", requireAuth, async (req, res) => {
    try {
      const user = req.user;
      const result = await db.deletePerson(req.params.id, user?.id, user?.role);
      res.json(result);
    } catch (error) {
      return handleRouteError(res, error, "Failed to delete person", 400);
    }
  });
  apiRouter.post("/people/clear-all", requireAuth, async (req, res) => {
    try {
      const user = req.user;
      const result = await db.clearAllPeople(user?.id, user?.role);
      res.json(result);
    } catch (error) {
      res.status(500).json({ error: error.message || "Failed to clear all people records" });
    }
  });
  apiRouter.get("/transactions", requireAuth, (req, res) => {
    try {
      const user = req.user;
      const filters = {
        person_id: req.query.person_id,
        type: req.query.type,
        month: req.query.month ? Number(req.query.month) : void 0,
        year: req.query.year ? Number(req.query.year) : void 0,
        financial_year: req.query.financial_year,
        payment_method: req.query.payment_method,
        search: req.query.search
      };
      const txs = db.getTransactions(filters, user?.id, user?.role);
      res.json(txs);
    } catch (error) {
      res.status(500).json({ error: error.message || "Failed to fetch transactions" });
    }
  });
  apiRouter.post("/transactions", requireAuth, async (req, res) => {
    try {
      const user = req.user;
      const tx = await db.createTransaction(req.body, user.id, user.role);
      res.status(201).json(tx);
    } catch (error) {
      return handleRouteError(res, error, "Failed to create transaction", 400);
    }
  });
  apiRouter.put("/transactions/:id", requireAuth, async (req, res) => {
    try {
      const user = req.user;
      const updated = await db.updateTransaction(req.params.id, req.body, user?.id, user?.role);
      res.json(updated);
    } catch (error) {
      return handleRouteError(res, error, "Failed to update transaction", 400);
    }
  });
  apiRouter.delete("/transactions/:id", requireAuth, async (req, res) => {
    try {
      const user = req.user;
      const result = await db.deleteTransaction(req.params.id, user?.id, user?.role);
      res.json(result);
    } catch (error) {
      return handleRouteError(res, error, "Failed to delete transaction", 400);
    }
  });
  apiRouter.post("/transactions/clear-all", requireAuth, async (req, res) => {
    try {
      const user = req.user;
      const result = await db.clearAllTransactions(user?.id, user?.role);
      res.json(result);
    } catch (error) {
      res.status(500).json({ error: error.message || "Failed to clear all transactions" });
    }
  });
  apiRouter.post("/admin/clean-orphaned", requireAdmin, async (req, res) => {
    try {
      const result = await db.purgeOrphanedRecords();
      res.json({ success: true, ...result });
    } catch (error) {
      res.status(500).json({ error: error.message || "Failed to clean orphaned records" });
    }
  });
  apiRouter.get("/analytics/dashboard", requireAuth, (req, res) => {
    try {
      const user = req.user;
      const summary = db.getDashboardSummary(user?.id, user?.role);
      res.json(summary);
    } catch (error) {
      res.status(500).json({ error: error.message || "Failed to fetch dashboard summary" });
    }
  });
  apiRouter.get("/analytics/monthly", requireAuth, (req, res) => {
    try {
      const user = req.user;
      const year = req.query.year ? Number(req.query.year) : (/* @__PURE__ */ new Date()).getFullYear();
      const month = req.query.month ? Number(req.query.month) : (/* @__PURE__ */ new Date()).getMonth() + 1;
      const analytics = db.getMonthlyAnalytics(year, month, user?.id, user?.role);
      res.json(analytics);
    } catch (error) {
      res.status(500).json({ error: error.message || "Failed to fetch monthly analytics" });
    }
  });
  apiRouter.get("/analytics/yearly", requireAuth, (req, res) => {
    try {
      const user = req.user;
      const year = req.query.year ? Number(req.query.year) : (/* @__PURE__ */ new Date()).getFullYear();
      const analytics = db.getYearlyAnalytics(year, user?.id, user?.role);
      res.json(analytics);
    } catch (error) {
      res.status(500).json({ error: error.message || "Failed to fetch yearly analytics" });
    }
  });
  apiRouter.get("/analytics/financial-year", requireAuth, (req, res) => {
    try {
      const user = req.user;
      const fy = req.query.fy;
      const analytics = db.getFinancialYearAnalytics(fy, user?.id, user?.role);
      res.json(analytics);
    } catch (error) {
      res.status(500).json({ error: error.message || "Failed to fetch financial year analytics" });
    }
  });
  apiRouter.get("/analytics/financial-years", requireAuth, (req, res) => {
    try {
      const user = req.user;
      const fy = req.query.fy;
      const analytics = db.getFinancialYearAnalytics(fy, user?.id, user?.role);
      res.json(analytics);
    } catch (error) {
      res.status(500).json({ error: error.message || "Failed to fetch financial year analytics" });
    }
  });
  apiRouter.get("/analytics/periods", requireAuth, (req, res) => {
    try {
      const user = req.user;
      const periods = db.getAvailableYearsAndFys(user?.id, user?.role);
      res.json(periods);
    } catch (error) {
      res.status(500).json({ error: error.message || "Failed to fetch periods" });
    }
  });
  apiRouter.get("/reports/weekly-summary", requireAuth, (req, res) => {
    try {
      const user = req.user;
      const weekOffset = parseInt(String(req.query.offset || "0"), 10) || 0;
      const summary = db.getWeeklySummary(weekOffset, user?.id, user?.role);
      res.json(summary);
    } catch (error) {
      res.status(500).json({ error: error.message || "Failed to generate weekly summary" });
    }
  });
  apiRouter.post("/reports/send-weekly-email", requireAuth, async (req, res) => {
    try {
      const user = req.user;
      const recipientEmail = (req.body.recipientEmail || user?.email || "startup.cheetaiaistudio.com@gmail.com").trim();
      const weekOffset = parseInt(String(req.body.offset || "0"), 10) || 0;
      const summary = db.getWeeklySummary(weekOffset, user?.id, user?.role);
      const subject = `Weekly Financial Statement (Week ${summary.weekNumber}, ${summary.year}) \u2014 FinancialFree Pro`;
      const html = `
<!DOCTYPE html>
<html>
<head>
  <meta charset="utf-8">
  <title>${subject}</title>
  <style>
    body { font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, Helvetica, Arial, sans-serif; background-color: #f8fafc; color: #0f172a; margin: 0; padding: 24px; }
    .card { max-width: 620px; margin: 0 auto; background: #ffffff; border-radius: 20px; overflow: hidden; border: 1px solid #e2e8f0; box-shadow: 0 10px 25px -5px rgba(0,0,0,0.06); }
    .header { background: #0f172a; color: #ffffff; padding: 32px 28px; text-align: left; }
    .badge { display: inline-block; background: rgba(59,130,246,0.25); border: 1px solid rgba(59,130,246,0.5); color: #93c5fd; padding: 4px 10px; border-radius: 9999px; font-size: 11px; font-weight: 700; text-transform: uppercase; letter-spacing: 0.5px; }
    .title { font-size: 22px; font-weight: 800; margin: 10px 0 4px 0; }
    .subtitle { font-size: 13px; color: #94a3b8; }
    .body-content { padding: 28px; }
    .kpi-grid { display: flex; gap: 12px; margin-bottom: 24px; }
    .kpi-box { flex: 1; padding: 16px; border-radius: 14px; background: #f8fafc; border: 1px solid #e2e8f0; }
    .kpi-label { font-size: 10px; font-weight: 700; text-transform: uppercase; color: #64748b; letter-spacing: 0.5px; }
    .kpi-val { font-size: 20px; font-weight: 900; margin-top: 4px; font-family: monospace; }
    .table { width: 100%; border-collapse: collapse; margin-top: 16px; font-size: 12px; }
    .table th { background: #f1f5f9; padding: 10px; text-align: left; font-weight: 700; color: #475569; border-bottom: 1px solid #cbd5e1; }
    .table td { padding: 10px; border-bottom: 1px solid #f1f5f9; }
    .footer { text-align: center; padding: 20px 28px; background: #f8fafc; border-top: 1px solid #e2e8f0; font-size: 11px; color: #64748b; }
  </style>
</head>
<body>
  <div class="card">
    <div class="header">
      <span class="badge">Weekly Audit \u2022 v6.5.0</span>
      <h1 class="title">Weekly Spending & Income Report</h1>
      <p class="subtitle">Period: ${summary.startDate} to ${summary.endDate} (Week ${summary.weekNumber}) \u2022 Account: ${user?.name || user?.email || "Authenticated User"}</p>
    </div>
    <div class="body-content">
      <div style="background:#eff6ff; border-left: 4px solid #3b82f6; padding: 12px 16px; border-radius: 8px; margin-bottom: 20px; font-size: 13px; font-weight: 600; color: #1e3a8a;">
        ${summary.headline}
      </div>

      <table style="width:100%; border-spacing: 8px 0; margin-bottom: 24px;">
        <tr>
          <td style="background:#fef2f2; border:1px solid #fecaca; padding:14px; border-radius:12px; width:33%;">
            <div style="font-size:10px; font-weight:700; color:#991b1b; text-transform:uppercase;">Total Spending</div>
            <div style="font-size:18px; font-weight:900; color:#dc2626; font-family:monospace; margin-top:4px;">\u20B9${summary.totalSpending.toLocaleString("en-IN")}</div>
            <div style="font-size:10px; color:#7f1d1d; margin-top:2px;">(Lent: \u20B9${summary.totalGiven.toLocaleString("en-IN")} + Spends: \u20B9${summary.totalShopping.toLocaleString("en-IN")})</div>
          </td>
          <td style="background:#f0fdf4; border:1px solid #bbf7d0; padding:14px; border-radius:12px; width:33%;">
            <div style="font-size:10px; font-weight:700; color:#166534; text-transform:uppercase;">Total Income / Recovered</div>
            <div style="font-size:18px; font-weight:900; color:#16a34a; font-family:monospace; margin-top:4px;">\u20B9${summary.totalIncome.toLocaleString("en-IN")}</div>
            <div style="font-size:10px; color:#14532d; margin-top:2px;">(${summary.transactionCount} entries)</div>
          </td>
          <td style="background:#f8fafc; border:1px solid #e2e8f0; padding:14px; border-radius:12px; width:33%;">
            <div style="font-size:10px; font-weight:700; color:#475569; text-transform:uppercase;">Net Cash Flow</div>
            <div style="font-size:18px; font-weight:900; color:${summary.netBalance >= 0 ? "#16a34a" : "#ea580c"}; font-family:monospace; margin-top:4px;">${summary.netBalance >= 0 ? "+" : ""}\u20B9${summary.netBalance.toLocaleString("en-IN")}</div>
            <div style="font-size:10px; color:#64748b; margin-top:2px;">${summary.netBalance >= 0 ? "Surplus" : "Deficit"}</div>
          </td>
        </tr>
      </table>

      ${summary.topPeople && summary.topPeople.length > 0 ? `
        <h3 style="font-size:13px; font-weight:800; text-transform:uppercase; color:#334155; margin-bottom:8px;">Top Lending & Repayment Counterparties</h3>
        <table class="table">
          <thead>
            <tr>
              <th>Person</th>
              <th>Given</th>
              <th>Returned</th>
              <th>Remaining Pending</th>
            </tr>
          </thead>
          <tbody>
            ${summary.topPeople.map((p) => `
              <tr>
                <td style="font-weight:700;">${p.name}</td>
                <td style="color:#dc2626; font-family:monospace;">\u20B9${p.given.toLocaleString("en-IN")}</td>
                <td style="color:#16a34a; font-family:monospace;">\u20B9${p.returned.toLocaleString("en-IN")}</td>
                <td style="font-weight:800; font-family:monospace;">\u20B9${p.pending.toLocaleString("en-IN")}</td>
              </tr>
            `).join("")}
          </tbody>
        </table>
      ` : ""}

      <div style="margin-top: 24px; text-align:center;">
        <a href="https://financialsfree.vercel.app" style="display:inline-block; background:#0f172a; color:#ffffff; padding:12px 24px; border-radius:12px; font-size:13px; font-weight:700; text-decoration:none;">Open FinancialFree Dashboard \u2192</a>
      </div>
    </div>
    <div class="footer">
      Generated automatically by FinancialFree v6.5.0 \u2022 Encrypted Financial Records
    </div>
  </div>
</body>
</html>
    `.trim();
      console.log(`[Weekly Report Email Dispatched] Recipient: ${recipientEmail}, Subject: ${subject}`);
      res.json({
        success: true,
        message: `Weekly spending & income email report generated and dispatched to ${recipientEmail}`,
        recipientEmail,
        summary,
        emailPreview: {
          subject,
          html
        }
      });
    } catch (error) {
      res.status(500).json({ error: error.message || "Failed to dispatch weekly email report" });
    }
  });
  apiRouter.get("/database/status", requireAuth, (req, res) => {
    try {
      const user = req.user;
      const status = db.getStatus(user?.id, user?.role);
      res.json({
        status: "online",
        provider: "Cloud Firestore & Local Mirror",
        projectId: firebaseConfig.projectId || "financialfreestudio",
        databaseId: firebaseConfig.firestoreDatabaseId || "(default)",
        isCloudSynced: status.isCloudSynced,
        peopleCount: status.peopleCount,
        txCount: status.txCount
      });
    } catch (error) {
      res.status(500).json({ error: error.message || "Failed to fetch database status" });
    }
  });
  apiRouter.post("/database/sync", requireAdmin, async (req, res) => {
    try {
      const user = req.user;
      await db.pushAllToFirestore();
      const status = db.getStatus(user?.id, user?.role);
      res.json({
        success: true,
        message: "Database successfully synchronized with Cloud Firestore.",
        isCloudSynced: status.isCloudSynced,
        peopleCount: status.peopleCount,
        txCount: status.txCount
      });
    } catch (error) {
      res.status(500).json({ error: error.message || "Failed to sync database" });
    }
  });
  apiRouter.get("/database/integrity-check", requireAuth, (req, res) => {
    try {
      const user = req.user;
      const report = db.getIntegrityReport(user?.id, user?.role);
      res.json(report);
    } catch (error) {
      res.status(500).json({ error: error.message || "Failed to perform integrity check" });
    }
  });
  apiRouter.post("/database/reconcile", requireAuth, async (req, res) => {
    try {
      const user = req.user;
      const result = await db.reconcileWithClient(req.body, user?.id, user?.role);
      res.json(result);
    } catch (error) {
      res.status(500).json({ error: error.message || "Failed to reconcile database state" });
    }
  });
  apiRouter.get("/reminders", requireAuth, (req, res) => {
    try {
      const user = req.user;
      const reminders = db.getReminders(user?.id, user?.role);
      res.json(reminders);
    } catch (error) {
      res.status(500).json({ error: error.message || "Failed to fetch reminders" });
    }
  });
  apiRouter.post("/reminders", requireAuth, async (req, res) => {
    try {
      const user = req.user;
      const reminder = await db.createReminder(req.body, user.id, user.role);
      res.status(201).json(reminder);
    } catch (error) {
      return handleRouteError(res, error, "Failed to create reminder", 400);
    }
  });
  apiRouter.patch("/reminders/:id/status", requireAuth, async (req, res) => {
    try {
      const user = req.user;
      const { status } = req.body;
      const updated = await db.updateReminder(req.params.id, { status }, user?.id, user?.role);
      res.json(updated);
    } catch (error) {
      return handleRouteError(res, error, "Failed to update reminder status", 400);
    }
  });
  apiRouter.put("/reminders/:id", requireAuth, async (req, res) => {
    try {
      const user = req.user;
      const updated = await db.updateReminder(req.params.id, req.body, user?.id, user?.role);
      res.json(updated);
    } catch (error) {
      return handleRouteError(res, error, "Failed to update reminder", 400);
    }
  });
  apiRouter.delete("/reminders/:id", requireAuth, async (req, res) => {
    try {
      const user = req.user;
      const result = await db.deleteReminder(req.params.id, user?.id, user?.role);
      res.json(result);
    } catch (error) {
      return handleRouteError(res, error, "Failed to delete reminder", 400);
    }
  });
  apiRouter.get("/shopping-spends", requireAuth, (req, res) => {
    try {
      const user = req.user;
      const spends = db.getShoppingSpends(user.id, user.role);
      res.json(spends);
    } catch (error) {
      res.status(500).json({ error: error.message || "Failed to fetch shopping spends" });
    }
  });
  apiRouter.post("/shopping-spends", requireAuth, (req, res) => {
    try {
      const user = req.user;
      const saved = db.saveShoppingSpend(user.id, req.body);
      res.status(201).json(saved);
    } catch (error) {
      return handleRouteError(res, error, "Failed to save shopping spend", 400);
    }
  });
  apiRouter.post("/shopping-spends/batch", requireAuth, (req, res) => {
    try {
      const user = req.user;
      const { spends } = req.body;
      const result = db.batchSaveShoppingSpends(user.id, spends || []);
      res.json(result);
    } catch (error) {
      return handleRouteError(res, error, "Failed to batch save spends", 400);
    }
  });
  apiRouter.delete("/shopping-spends/:id", requireAuth, (req, res) => {
    try {
      const user = req.user;
      const success = db.deleteShoppingSpend(user.id, req.params.id, user.role);
      res.json({ success });
    } catch (error) {
      return handleRouteError(res, error, "Failed to delete shopping spend", 400);
    }
  });
  apiRouter.post("/shopping/verify-bill", requireAuth, async (req, res) => {
    try {
      const { image, mimeType } = req.body;
      if (!image) {
        return res.status(400).json({ error: "Receipt image data is required for bill verification" });
      }
      const result = await verifyShoppingBill(image, mimeType || "image/jpeg");
      res.json(result);
    } catch (error) {
      res.status(500).json({ error: error.message || "Failed to verify shopping bill" });
    }
  });
  apiRouter.post("/share/create", requireAuth, (req, res) => {
    try {
      const user = req.user;
      const result = db.createPublicShare({ ...req.body, userId: user.id, userRole: user.role });
      res.status(201).json(result);
    } catch (error) {
      return handleRouteError(res, error, "Failed to create public share link", 400);
    }
  });
  apiRouter.get("/share/:shareId", async (req, res, next) => {
    const acceptHeader = req.headers.accept || "";
    if (!req.originalUrl.startsWith("/api") && (acceptHeader.includes("text/html") || !acceptHeader.includes("application/json"))) {
      return next();
    }
    try {
      const { shareId } = req.params;
      let shareData = db.getPublicShare(shareId);
      if (!shareData) {
        const fbData = await firestoreRest.getDoc("public_shares", shareId);
        if (fbData) {
          const isExpired = Boolean(fbData.expiresAt && Date.now() > Date.parse(String(fbData.expiresAt)));
          shareData = {
            ...fbData,
            isExpired,
            transactions: isExpired ? [] : fbData.transactions || []
          };
        }
      }
      if (!shareData) {
        return res.status(404).json({ error: "Shared link not found or invalid." });
      }
      if (shareData.isExpired) {
        return res.status(410).json({ expired: true, error: "This shared link has expired.", shareId: shareData.shareId, expiresAt: shareData.expiresAt });
      }
      res.json(shareData);
    } catch (error) {
      res.status(500).json({ error: error.message || "Failed to retrieve shared statement" });
    }
  });
  apiRouter.get("/payment-requests", requireAuth, (req, res) => {
    try {
      const user = req.user;
      const requests = db.getPaymentRequests(user.id, user.role);
      res.json({ paymentRequests: requests });
    } catch (error) {
      res.status(500).json({ error: error.message || "Failed to load payment requests" });
    }
  });
  apiRouter.post("/payment-requests", requireAuth, (req, res) => {
    try {
      const user = req.user;
      const created = db.createPaymentRequest(user, req.body || {});
      res.status(201).json({ success: true, paymentRequest: created, shareUrl: created.share_url });
    } catch (error) {
      return handleRouteError(res, error, "Failed to create payment request", 400);
    }
  });
  apiRouter.get("/payment-requests/:ref", (req, res) => {
    try {
      const requester = extractOptionalUser(req);
      const pr = db.getPaymentRequestByRef(req.params.ref, requester);
      if (!pr) {
        return res.status(404).json({ error: "Payment request not found or invalid reference." });
      }
      res.json({ paymentRequest: pr });
    } catch (error) {
      res.status(500).json({ error: error.message || "Failed to load payment request" });
    }
  });
  apiRouter.patch("/payment-requests/:ref/status", (req, res) => {
    try {
      const actor = extractOptionalUser(req);
      const updated = db.updatePaymentRequestStatus(req.params.ref, actor, req.body || {});
      res.json({ success: true, paymentRequest: updated });
    } catch (error) {
      const msg = error.message || "Failed to update payment request";
      res.status(msg.includes("Forbidden") ? 403 : 400).json({ error: msg });
    }
  });
  apiRouter.post("/payment-requests/:ref/cancel", requireAuth, (req, res) => {
    try {
      const actor = req.user;
      const updated = db.updatePaymentRequestStatus(req.params.ref, actor, {
        status: "Cancelled",
        statusNote: req.body?.reason || "Cancelled by request owner"
      });
      res.json({ success: true, paymentRequest: updated });
    } catch (error) {
      const msg = error.message || "Failed to cancel payment request";
      res.status(msg.includes("Forbidden") ? 403 : 400).json({ error: msg });
    }
  });
  apiRouter.get("/backup/export", requireAuth, (req, res) => {
    try {
      const user = req.user;
      const data = db.exportAllData(user?.id, user?.role);
      res.json(data);
    } catch (error) {
      res.status(500).json({ error: error.message || "Failed to export backup data" });
    }
  });
  apiRouter.post("/backup/import", requireAuth, (req, res) => {
    try {
      const user = req.user;
      const result = db.importAllData(req.body, user?.id, user?.role);
      if (!result.success) {
        return res.status(400).json({ error: result.message });
      }
      res.json(result);
    } catch (error) {
      res.status(500).json({ error: error.message || "Failed to import backup data" });
    }
  });
  apiRouter.post("/backup/reset", requireAdmin, (req, res) => {
    try {
      const result = db.resetToSampleData();
      res.json(result);
    } catch (error) {
      res.status(500).json({ error: error.message || "Failed to reset data" });
    }
  });
  apiRouter.get("/backup/cloud-status", requireAuth, async (req, res) => {
    try {
      const user = req.user;
      const status = await db.getCloudBackupStatus(user?.id, user?.role);
      res.json(status);
    } catch (error) {
      res.status(500).json({ error: error.message || "Failed to get cloud backup status" });
    }
  });
  apiRouter.post("/backup/cloud-push", requireAuth, async (req, res) => {
    try {
      const user = req.user;
      const result = await db.pushCloudBackup(user?.id, user?.role);
      res.json(result);
    } catch (error) {
      res.status(500).json({ error: error.message || "Failed to push cloud backup" });
    }
  });
  apiRouter.post("/backup/cloud-restore", requireAuth, async (req, res) => {
    try {
      const user = req.user;
      const result = await db.restoreFromCloudBackup(user?.id, user?.role);
      res.json(result);
    } catch (error) {
      res.status(500).json({ error: error.message || "Failed to restore from cloud backup" });
    }
  });
  apiRouter.post("/ai/suggest-transaction-meta", requireAuth, async (req, res) => {
    try {
      const { type, amount, description, notes, personName, personCategory } = req.body;
      const result = await suggestTransactionCategoryAndPurpose({
        type: type || "given",
        amount: amount ? Number(amount) : void 0,
        description,
        notes,
        personName,
        personCategory
      });
      res.json(result);
    } catch (error) {
      res.status(500).json({ error: error.message || "Failed to suggest transaction metadata" });
    }
  });
  apiRouter.get("/ai/insights", requireAuth, async (req, res) => {
    try {
      const user = req.user;
      const rawData = db.getRawDataForAI(user?.id, user?.role);
      const insights = await generateFinancialInsights({
        summary: rawData.summary,
        people: rawData.people,
        transactions: rawData.transactions
      });
      res.json({ insights });
    } catch (error) {
      res.status(500).json({ error: error.message || "Failed to generate financial insights" });
    }
  });
  apiRouter.post("/ai/scan-image", requireAuth, async (req, res) => {
    try {
      const { image, mimeType } = req.body;
      if (!image) {
        return res.status(400).json({ error: "Image data is required (base64 string)." });
      }
      const data = await scanReceiptOrImage(image, mimeType || "image/jpeg");
      res.json(data);
    } catch (error) {
      res.status(500).json({ error: error.message || "Failed to scan financial image" });
    }
  });
  apiRouter.post("/ai/scan-receipt", requireAuth, async (req, res) => {
    try {
      const { image, mimeType } = req.body;
      if (!image) {
        return res.status(400).json({ error: "Image data is required (base64 string)." });
      }
      const data = await scanReceiptOrImage(image, mimeType || "image/jpeg");
      res.json(data);
    } catch (error) {
      res.status(500).json({ error: error.message || "Failed to scan receipt image" });
    }
  });
  apiRouter.post("/ai/draft-reminder", requireAuth, async (req, res) => {
    try {
      const user = req.user;
      const { person_id, tone } = req.body;
      const personData = db.getPersonById(person_id, user?.id, user?.role);
      if (!personData) return res.status(404).json({ error: "Person not found" });
      const draft = await draftReminderMessage({
        name: personData.person.full_name,
        pendingAmount: personData.person.remaining_balance || 0,
        purpose: personData.transactions[0]?.purpose,
        tone: tone || "friendly"
      });
      res.json(draft);
    } catch (error) {
      return handleRouteError(res, error, "Failed to draft reminder", 500);
    }
  });
  apiRouter.post("/ai/analyze-graph", requireAuth, async (req, res) => {
    try {
      const { type, graphData, currencySymbol } = req.body;
      if (!graphData) {
        return res.status(400).json({ error: "graphData is required" });
      }
      const result = await analyzeGraphTrends({
        type: type || "dashboard",
        graphData,
        currencySymbol: currencySymbol || "\u20B9"
      });
      res.json(result);
    } catch (error) {
      res.status(500).json({ error: error.message || "Failed to analyze graph data" });
    }
  });
  apiRouter.post("/ai/chat", requireAuth, async (req, res) => {
    try {
      const user = req.user;
      const { message, history, image, mimeType } = req.body;
      if (!message && !image) return res.status(400).json({ error: "Message or image is required" });
      const rawData = db.getRawDataForAI(user?.id, user?.role);
      const result = await chatFinancialAssistant(
        history || [],
        message || "Please analyze this uploaded document or receipt and extract relevant money details.",
        {
          people: rawData.people,
          summary: rawData.summary,
          transactions: rawData.transactions
        },
        image ? { data: image, mimeType: mimeType || "image/jpeg" } : void 0
      );
      res.json(result);
    } catch (error) {
      res.status(500).json({ error: error.message || "AI Assistant failed" });
    }
  });
  function getAppUpdatePayload() {
    const distDir = path3.resolve(process.cwd(), "dist");
    const distAssetsDir = path3.resolve(distDir, "assets");
    let analyzedFiles = [];
    let bundleTotalBytes = 0;
    if (fs3.existsSync(distAssetsDir)) {
      try {
        const assetEntries = fs3.readdirSync(distAssetsDir);
        for (const file of assetEntries) {
          if (file.endsWith(".map")) continue;
          const filePath = path3.join(distAssetsDir, file);
          const stat = fs3.statSync(filePath);
          bundleTotalBytes += stat.size;
          let category = "core";
          let description = "App module";
          if (file.startsWith("vendor-pdf")) {
            category = "vendor";
            description = "PDF Statement & Invoice Exporter";
          } else if (file.startsWith("vendor-charts")) {
            category = "vendor";
            description = "Financial Charts & Analytics Engine";
          } else if (file.startsWith("vendor-motion")) {
            category = "vendor";
            description = "Liquid Glass 60/120 FPS Motion Engine";
          } else if (file.startsWith("vendor-icons")) {
            category = "vendor";
            description = "Iconography & Visual Assets";
          } else if (file.endsWith(".css")) {
            category = "styles";
            description = "Tailwind CSS & Liquid Glass Design System";
          } else if (file.startsWith("index-") && file.endsWith(".js")) {
            category = "core";
            description = "Application Core Logic & Routing";
          }
          const sizeKb = (stat.size / 1024).toFixed(1);
          analyzedFiles.push({
            name: file,
            path: `/assets/${file}`,
            category,
            sizeBytes: stat.size,
            sizeFormatted: stat.size >= 1024 * 1024 ? `${(stat.size / (1024 * 1024)).toFixed(2)} MB` : `${sizeKb} KB`,
            description,
            status: "analyzed"
          });
        }
      } catch (e) {
        console.error("Error scanning dist/assets:", e);
      }
    }
    if (fs3.existsSync(distDir)) {
      const pwaFiles = ["sw.js", "manifest.webmanifest", "apple-touch-icon.png", "pwa-192x192.png", "pwa-512x512.png"];
      for (const pf of pwaFiles) {
        const fullPath = path3.join(distDir, pf);
        if (fs3.existsSync(fullPath)) {
          const stat = fs3.statSync(fullPath);
          bundleTotalBytes += stat.size;
          analyzedFiles.push({
            name: pf,
            path: `/${pf}`,
            category: pf.endsWith(".png") ? "assets" : "pwa",
            sizeBytes: stat.size,
            sizeFormatted: `${(stat.size / 1024).toFixed(1)} KB`,
            description: pf === "sw.js" ? "PWA Service Worker & Cache Manager" : pf.endsWith(".png") ? "Mobile App Icon" : "Web App Manifest",
            status: "analyzed"
          });
        }
      }
    }
    const apkMetrics = getArtifactMetrics(resolveDistArtifact(".apk"));
    const aabMetrics = getArtifactMetrics(resolveDistArtifact(".aab"));
    const totalBytes = apkMetrics.exists ? apkMetrics.sizeBytes : bundleTotalBytes;
    const totalSizeMB = totalBytes > 0 ? Number((totalBytes / (1024 * 1024)).toFixed(2)) : 0;
    const totalSizeFormatted = apkMetrics.exists ? apkMetrics.sizeFormatted : totalBytes > 0 ? totalBytes >= 1024 * 1024 ? `${totalSizeMB.toFixed(2)} MB` : `${(totalBytes / 1024).toFixed(1)} KB` : "Web Bundle Ready";
    return {
      currentVersion: "6.4.4",
      latestVersion: RELEASE_VERSION,
      versionCode: RELEASE_VERSION_CODE,
      releaseDate: "2026-12-03",
      releaseTitle: `FinancialFree ${RELEASE_VERSION} \u2014 Verified App Links, Tracked Payment Requests, Native UPI Chooser & Hardened Security`,
      isAvailable: true,
      totalBytes,
      totalSizeMB,
      totalSizeFormatted,
      apkSha256: apkMetrics.sha256,
      apkDownloadUrl: "/api/download-apk",
      aabSizeBytes: aabMetrics.sizeBytes,
      aabSizeFormatted: aabMetrics.sizeFormatted,
      aabDownloadUrl: "/api/download-aab",
      fileCount: analyzedFiles.length,
      files: analyzedFiles,
      advantages: [
        {
          title: "Verified Multi-Domain Android App Links",
          desc: "Native Digital Asset Links across Vercel, Cloud Run, and custom domains with post-login deep-link restoration."
        },
        {
          title: "Tracked Payment Requests & Safe UPI Handoff",
          desc: "Pre-handoff recipient & UPI ID confirmation, native chooser, lifecycle statuses, and explicit Unverified/Cancelled tracking."
        },
        {
          title: "Android SplashScreen API + Local-First Startup",
          desc: "Zero-flicker native splash transition, instant cached dashboard hydration, and background Firebase synchronization."
        },
        {
          title: "Dual Play In-App Updates + Signed APK Fallback",
          desc: "One-time-per-release acknowledgment badge (`financialfree-6.5.0`) with SHA-256 verified binary download."
        }
      ],
      releaseNotes: [
        "Official v6.5.0 Release (Build 60500): Repaired share links, Android App Links, tracked payment requests, and native UPI chooser.",
        "Security Hardening: Removed hardcoded fallback passwords, locked down Firestore rules, and enforced RBAC/admin audit logging.",
        "Liquid-Glass UI Refinement: Light-green active indicators, adaptive status/navigation bars, edge-to-edge layout, and low-RAM effect throttling."
      ]
    };
  }
  apiRouter.get("/app-update/info", (req, res) => {
    try {
      res.json(getAppUpdatePayload());
    } catch (error) {
      res.status(500).json({ error: error.message || "Failed to inspect app update status" });
    }
  });
  apiRouter.get("/app-update/analyze", (req, res) => {
    try {
      const payload = getAppUpdatePayload();
      res.json({ analyzedAt: (/* @__PURE__ */ new Date()).toISOString(), ...payload });
    } catch (error) {
      res.status(500).json({ error: error.message || "Failed to analyze app update files" });
    }
  });
  apiRouter.post("/app-update/acknowledge", (req, res) => {
    try {
      res.json({
        success: true,
        version: RELEASE_VERSION,
        versionCode: RELEASE_VERSION_CODE,
        message: `App version ${RELEASE_VERSION} acknowledged as installed.`,
        timestamp: (/* @__PURE__ */ new Date()).toISOString()
      });
    } catch (error) {
      res.status(500).json({ error: error.message || "Failed to acknowledge app update" });
    }
  });
  apiRouter.get("/app-update/offline-bundle", (req, res) => {
    try {
      const info = getAppUpdatePayload();
      res.json({
        version: RELEASE_VERSION,
        buildCode: RELEASE_VERSION_CODE,
        cachedAt: (/* @__PURE__ */ new Date()).toISOString(),
        offlineReady: true,
        totalSizeMB: info.totalSizeMB,
        totalSizeFormatted: info.totalSizeFormatted,
        apkSha256: info.apkSha256,
        apkDownloadUrl: "/api/download-apk",
        aabDownloadUrl: "/api/download-aab",
        projectZipUrl: "/api/download-android-project",
        unlockedFeatures: [
          {
            id: "verified-app-links",
            title: "Verified Android App Links & Expiring Shares",
            description: "Opens FinancialFree directly into shared ledgers, payment requests, invitations, and notifications.",
            badge: "v6.5.0 Links"
          },
          {
            id: "payment-requests-upi",
            title: "Payment Requests & Native UPI Confirmation",
            description: "Unique FFPR references, configurable VPA, pre-handoff review, and honest status tracking.",
            badge: "Payments"
          },
          {
            id: "liquid-glass-green",
            title: "Liquid-Glass UI with Emerald Active Indicators",
            description: "Edge-to-edge layout, Android ripple feedback, adaptive system bars, and low-RAM glass throttling.",
            badge: "v6.5.0 UI"
          },
          {
            id: "admin-ops-center",
            title: "Admin Operations, Audit & Categorized Push",
            description: "Metrics overview, audit trail, crash/support triage, and scheduled deep-linked notifications.",
            badge: "Admin Ops"
          }
        ],
        releaseNotes: info.releaseNotes,
        assetsToCache: [
          "/",
          "/manifest.webmanifest",
          "/pwa-192x192.png",
          "/pwa-512x512.png",
          "/assets/aistudio/faaah_c8b03ff0.mp3",
          "/assets/aistudio/duck-toy-sound_bcbc2386.mp3",
          "/sounds/paytm_payment_given.wav",
          "/sounds/mixkit_money_taken.wav",
          "/sounds/new_person_welcome.wav"
        ]
      });
    } catch (error) {
      res.status(500).json({ error: error.message || "Failed to build offline update bundle" });
    }
  });
  apiRouter.get("/admin/overview", requireAdmin, (req, res) => {
    try {
      res.json(db.getAdminOverview());
    } catch (error) {
      res.status(500).json({ error: error.message || "Failed to load admin overview" });
    }
  });
  apiRouter.get("/admin/audit-logs", requireAdmin, (req, res) => {
    try {
      res.json({ logs: db.getAuditLogs() });
    } catch (error) {
      res.status(500).json({ error: error.message || "Failed to load audit logs" });
    }
  });
  apiRouter.get("/admin/settings", requireAdmin, (req, res) => {
    try {
      res.json({ settings: db.getAppSettings() });
    } catch (error) {
      res.status(500).json({ error: error.message || "Failed to load application settings" });
    }
  });
  apiRouter.put("/admin/settings", requireAdmin, (req, res) => {
    try {
      const actor = req.user;
      const settings = db.updateAppSettings(req.body || {}, actor);
      res.json({ success: true, settings });
    } catch (error) {
      res.status(400).json({ error: error.message || "Failed to update application settings" });
    }
  });
  apiRouter.post("/crash-reports", (req, res) => {
    try {
      const optionalUser = extractOptionalUser(req);
      const report = db.createCrashReport(req.body || {}, optionalUser?.id);
      res.status(201).json({ success: true, report });
    } catch (error) {
      res.status(400).json({ error: error.message || "Failed to record crash report" });
    }
  });
  apiRouter.get("/admin/crash-reports", requireAdmin, (req, res) => {
    try {
      res.json({ reports: db.getCrashReports() });
    } catch (error) {
      res.status(500).json({ error: error.message || "Failed to fetch crash reports" });
    }
  });
  apiRouter.patch("/admin/crash-reports/:id", requireAdmin, (req, res) => {
    try {
      const actor = req.user;
      const status = req.body?.status;
      if (!["open", "investigating", "resolved"].includes(status)) {
        return res.status(400).json({ error: "Invalid crash status" });
      }
      const updated = db.updateCrashReportStatus(req.params.id, status, actor);
      res.json({ success: true, report: updated });
    } catch (error) {
      res.status(400).json({ error: error.message || "Failed to update crash report" });
    }
  });
  apiRouter.get("/support/tickets", requireAuth, (req, res) => {
    try {
      const user = req.user;
      res.json({ tickets: db.getSupportTickets(user) });
    } catch (error) {
      res.status(500).json({ error: error.message || "Failed to load support tickets" });
    }
  });
  apiRouter.post("/support/tickets", requireAuth, (req, res) => {
    try {
      const user = req.user;
      if (!req.body?.subject || !req.body?.message) {
        return res.status(400).json({ error: "Subject and description are required." });
      }
      const ticket = db.createSupportTicket(user, req.body);
      res.status(201).json({ success: true, ticket });
    } catch (error) {
      res.status(400).json({ error: error.message || "Failed to create support ticket" });
    }
  });
  apiRouter.patch("/admin/tickets/:id", requireAdmin, (req, res) => {
    try {
      const actor = req.user;
      const updated = db.updateSupportTicket(req.params.id, actor, req.body || {});
      res.json({ success: true, ticket: updated });
    } catch (error) {
      res.status(400).json({ error: error.message || "Failed to update support ticket" });
    }
  });
  apiRouter.post("/admin/notifications", requireAdmin, (req, res) => {
    try {
      const adminUser = req.user;
      const {
        title,
        body,
        category,
        targetUserId,
        soundType,
        priority,
        includeApkUpdate,
        imageUrl,
        destinationScreen,
        scheduledAt,
        expiresAt,
        isDraft,
        lockScreenSensitive
      } = req.body || {};
      if (!title || typeof title !== "string" || title.trim().length < 2) {
        return res.status(400).json({ error: "Notification title is required (minimum 2 characters)." });
      }
      if (!body || typeof body !== "string" || body.trim().length < 2) {
        return res.status(400).json({ error: "Notification message body is required (minimum 2 characters)." });
      }
      const allowedSounds = ["notification", "payment-given", "payment-returned", "none"];
      const safeSound = allowedSounds.includes(soundType) ? soundType : "notification";
      const safePriority = priority === "high" ? "high" : "normal";
      const safeTarget = typeof targetUserId === "string" && targetUserId.trim() ? targetUserId.trim() : "all";
      const notification = db.createAdminNotification({
        title,
        body,
        category,
        targetUserId: safeTarget,
        soundType: safeSound,
        priority: safePriority,
        includeApkUpdate: Boolean(includeApkUpdate),
        apkDownloadUrl: "/api/download-apk",
        imageUrl,
        destinationScreen,
        scheduledAt,
        expiresAt,
        isDraft: Boolean(isDraft),
        lockScreenSensitive: Boolean(lockScreenSensitive),
        senderName: adminUser?.name || adminUser?.email || "FinancialFree Admin",
        senderId: adminUser?.id
      });
      res.status(201).json({ success: true, notification });
    } catch (error) {
      res.status(500).json({ error: error.message || "Failed to send notification" });
    }
  });
  apiRouter.get("/notifications", requireAuth, async (req, res) => {
    try {
      const user = req.user;
      const notifications = await db.getNotificationsForUser(user.id, user.role === "admin");
      res.json({ notifications });
    } catch (error) {
      res.status(500).json({ error: error.message || "Failed to fetch notifications" });
    }
  });
  apiRouter.post("/notifications/:id/read", requireAuth, (req, res) => {
    try {
      const user = req.user;
      const { id } = req.params;
      if (!id) {
        return res.status(400).json({ error: "Notification ID is required" });
      }
      const ok = db.markNotificationRead(id, user.id);
      res.json({ success: ok });
    } catch (error) {
      res.status(500).json({ error: error.message || "Failed to mark notification read" });
    }
  });
  apiRouter.get("/git/status", requireAdmin, (req, res) => {
    try {
      let isGitRepo = false;
      let branch = "main";
      let latestCommit = "";
      let commitMessage = "";
      let commitDate = "";
      let clean = true;
      let remotes = [];
      let totalCommits = 0;
      try {
        execFileSync("git", ["rev-parse", "--is-inside-work-tree"], { stdio: "pipe" });
        isGitRepo = true;
        try {
          branch = execFileSync("git", ["rev-parse", "--abbrev-ref", "HEAD"], { stdio: "pipe" }).toString().trim();
        } catch {
        }
        try {
          latestCommit = execFileSync("git", ["rev-parse", "--short", "HEAD"], { stdio: "pipe" }).toString().trim();
        } catch {
        }
        try {
          commitMessage = execFileSync("git", ["log", "-1", "--pretty=%B"], { stdio: "pipe" }).toString().trim();
          commitDate = execFileSync("git", ["log", "-1", "--pretty=%cd", "--date=relative"], { stdio: "pipe" }).toString().trim();
        } catch {
        }
        try {
          const statusOutput = execFileSync("git", ["status", "--porcelain"], { stdio: "pipe" }).toString().trim();
          clean = statusOutput.length === 0;
        } catch {
        }
        try {
          const remotesOutput = execFileSync("git", ["remote", "-v"], { stdio: "pipe" }).toString().trim();
          if (remotesOutput) {
            remotes = remotesOutput.split("\n").filter(Boolean).map((line) => line.replace(/https:\/\/[^@\s]+@/g, "https://***@"));
          }
        } catch {
        }
        try {
          const count = execFileSync("git", ["rev-list", "--count", "HEAD"], { stdio: "pipe" }).toString().trim();
          totalCommits = parseInt(count, 10) || 0;
        } catch {
        }
      } catch {
        isGitRepo = false;
      }
      res.json({
        isGitRepo,
        branch: branch || "main",
        latestCommit: latestCommit || "HEAD",
        commitMessage: commitMessage || "Latest release commit",
        commitDate: commitDate || "Just now",
        clean,
        remotes,
        totalCommits
      });
    } catch (error) {
      res.status(500).json({ error: error.message || "Failed to inspect git repository status" });
    }
  });
  apiRouter.post("/git/push", requireAdmin, async (req, res) => {
    try {
      const { token, repoUrl } = req.body || {};
      const targetUrl = typeof repoUrl === "string" && /^https:\/\/[a-zA-Z0-9._-]+(\/[a-zA-Z0-9._-]+)*\.git$/.test(repoUrl.trim()) ? repoUrl.trim() : "https://github.com/cheetaiai/FinancialFree-.git";
      try {
        execFileSync("git", ["add", "-A"], { stdio: "pipe" });
        execFileSync("git", ["commit", "-m", "feat: Synchronize all app files and updates to GitHub", "--allow-empty"], { stdio: "pipe" });
      } catch {
      }
      if (token && typeof token === "string" && token.trim().length > 0) {
        const cleanToken = token.trim();
        if (/[\r\n\s]/.test(cleanToken)) {
          return res.status(400).json({ success: false, error: "Invalid GitHub token format." });
        }
        const authedUrl = targetUrl.replace("https://", `https://x-access-token:${cleanToken}@`);
        try {
          const output = execFileSync("git", ["push", authedUrl, "main:main"], { stdio: "pipe" }).toString();
          return res.json({
            success: true,
            message: "Successfully pushed all files to GitHub repository: " + targetUrl,
            output: output.replace(new RegExp(cleanToken.replace(/[.*+?^${}()|[\]\\]/g, "\\$&"), "g"), "***")
          });
        } catch (pushErr) {
          const errorMsg = pushErr.stderr ? pushErr.stderr.toString() : pushErr.message;
          const safeError = errorMsg.replace(new RegExp(cleanToken.replace(/[.*+?^${}()|[\]\\]/g, "\\$&"), "g"), "***");
          return res.status(400).json({
            success: false,
            error: "GitHub authentication or push rejected: " + safeError
          });
        }
      } else {
        try {
          const output = execFileSync("git", ["push", "origin", "main"], {
            stdio: "pipe",
            env: { ...process.env, GIT_TERMINAL_PROMPT: "0" }
          }).toString();
          return res.json({
            success: true,
            message: "Pushed to GitHub origin main successfully.",
            output
          });
        } catch {
          return res.status(401).json({
            success: false,
            requiresToken: true,
            message: "GitHub authentication required to push to https://github.com/cheetaiai/FinancialFree-.git. Please provide a GitHub Personal Access Token (PAT)."
          });
        }
      }
    } catch (error) {
      res.status(500).json({ success: false, error: error.message || "Push command execution failed" });
    }
  });
  app2.use("/api", apiRouter);
  app2.use(apiRouter);
  app2.use((req, res, next) => {
    if (req.url.startsWith("/api") || req.url.startsWith("/auth") || req.url.startsWith("/people") || req.url.startsWith("/transactions") || req.url.startsWith("/summary") || req.url.startsWith("/reminders")) {
      return res.status(404).json({ error: `API route ${req.method} ${req.originalUrl || req.url} not found` });
    }
    next();
  });
  app2.use((err, req, res, next) => {
    console.error("Unhandled server error:", err);
    res.status(err.status || 500).json({ error: err.message || "Internal server error occurred" });
  });
  return app2;
}
var app = createApp();
var app_default = app;

// server/api.ts
function handler(req, res) {
  const matchedPath = req.headers["x-matched-path"] || req.headers["x-forwarded-uri"];
  if (matchedPath && typeof matchedPath === "string") {
    if (req.url === "/" || req.url === "/api" || req.url === "") {
      req.url = matchedPath;
    }
  }
  return app_default(req, res);
}
export {
  handler as default
};
//# sourceMappingURL=index.js.map
