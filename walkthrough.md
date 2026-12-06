# FinancialFree v6.5.0 — QA, Security Hardening & Release Walkthrough

**Release**: `6.5.0` (`versionCode 60500`, `com.financialfree.app`)  
**Verification Date**: 2026-12-06

---

## 1. Summary of Engineering & QA Fixes

1. **Firebase Configuration & Client Sync Isolation**:
   - Unified `server/firestore.ts` and `src/lib/firebase.ts` onto the bundled `/firebase-applet-config.json` (`financialfreestudio`), rejecting revoked/stale API keys and adding `recoverFirebaseWithBundledConfig()`.
   - Removed automatic unauthenticated Firestore reads on module load in `src/lib/firebaseDatabase.ts` and enforced strict `user_id` filtering (`where('user_id', '==', userId)`) across People, Transactions, Reminders, Shopping Spends, and Payment Requests.
2. **Server Rate-Limiter Scoping, CORS & Vite Dev Preview**:
   - Scoped `apiRouter`'s sliding-window rate limiter in `server/app.ts` strictly to API endpoints so Vite ES module requests (`140+` modules on boot) never trigger `HTTP 429`. Raised general API window to `300 req/min` while retaining `20 req/min` on auth mutations, and added `https://appassets.androidplatform.net` to `isOriginAllowed()`.
   - Set `VitePWA` `devOptions.enabled = false` in `vite.config.ts` so `dev-sw.js` does not intercept development assets.
3. **Authentication, Sign-In Stability & Login Screen Cleanup**:
   - Removed Administrator role selector, bootstrap claim UI, and admin wording from `src/pages/LoginPage.tsx` (preserving API RBAC and `SettingsPage` admin console) and restored the Create Account password visibility toggle.
   - Removed `setIsLoading(true/false)` from interactive login/register/Google Sign-In methods in `src/context/AuthContext.tsx` so `<LoginPage />` never unmounts mid-sign-in, and extended the Google OAuth popup timeout to `45s`.
   - Retained atomic one-time `POST /api/auth/claim-admin` bootstrap protection in `server/db.ts` and `server/app.ts`, plus `15s` timeouts and `401` session expiration handling in `src/lib/api.ts`.
4. **Opening Splash Screen Choreography & Android WebView OAuth**:
   - Redesigned `src/components/common/AppSplashScreen.tsx` with a 3-stage opening animation (**1: Centered Logo -> 2: Logo Pulse -> 3: Logo slides left while `FinancialFree` reveals cleanly to the right**), stabilized via `useCallback` in `src/App.tsx` and ref-guarded timers with `pointer-events-none` on exit.
   - Updated `apk/app/src/main/java/com/financialfree/app/MainActivity.java` to strip `; wv)` / ` wv)` from WebView User-Agent and enable `CookieManager` third-party cookies for Google Sign-In, alongside `canHandleUpiIntent()` and safe 1-arg / 2-arg `openUpiIntent()` UPI handoffs.
5. **Production Asset Sync & Signed Android Binary Compilation**:
   - Built production web/server bundles (`npm run build`), updated `public/.well-known/assetlinks.json` with the active release & debug SHA-256 certificate fingerprints, synced `dist/` into `apk/app/src/main/assets/www/`, rebuilt `public/downloads/financialfree-android-project.zip`, and compiled/verified signed `apk/FinancialFree-v6.5.0-release.apk`, `apk/FinancialFree-v6.5.0-release.aab`, and `apk/FinancialFree-v6.5.0-debug.apk`.

---

## Security Summary

- **Authentication & Authorization**: Protected routes require valid HMAC-signed session tokens (`401 Unauthorized` otherwise). Admin routes (`/api/admin/*`, `/api/database/sync`, `/api/backup/reset`, `/api/git/*`, `/api/auth/fast-track-approval`) enforce `requireAdmin` (`403 Forbidden` for non-admin accounts).
- **Multi-Tenant Isolation (IDOR Prevention)**: `canAccessRecord()` enforces ownership checks across `people`, `transactions`, `reminders`, `shopping_spends`, `public_shares`, and `payment_requests`. Public payment request lookups sanitize `recipient_phone` and `idempotency_key`, and never accept unauthenticated transitions to `Completed`.
- **Rate Limiting, CORS & OTP Hardening**: Added strict origin allowlisting (Vercel, Cloud Run, localhost, Capacitor, `appassets.androidplatform.net`, custom domain), sliding-window IP rate limiting (`20 req/min` on auth endpoints returning `429` + `Retry-After`, `300 req/min` on general API routes), fail-closed OTP verification, `execFileSync` git command execution with PAT redaction, and temporary vault directory overrides (`FINANCIALFREE_DATA_DIR`) for isolated testing.
- **No Secrets Committed**: `.gitignore` excludes `.env*`, `*.jks`, `*.keystore`, `/data/`, `.aistudio/`, and Gradle caches; remote GitHub push uses transient HTTPS token authentication without persisting credentials in `.git/config`.

---

## PoC Verification

| Check | Command / Target | Measured Outcome | Status |
|---|---|---|---|
| Automated API & Security Suite | `NODE_ENV=test bun test tests/api-and-security.test.ts` | `14 pass, 0 fail, 146 expect() calls` (CORS, `429` auth limit, admin claim + `409` lockout, `401` auth gate, OTP `400`, IDOR `403/404`, RBAC `403`, analytics, shares, payment requests, edits, backup/import, audit logs, profile/password/deletion) | **PASS** |
| TypeScript Lint Check | `lint_applet` (`tsc --noEmit`) | Exit code `0`, 0 errors | **PASS** |
| Applet Compilation | `compile_applet` | Built cleanly without warnings or errors | **PASS** |
| Production Bundle & Server Build | `npm run build` | `dist/assets/index-CtvkroLi.js` (`2,413.33 kB`), `dist/assets/index-DCio9Ee8.css` (`241.72 kB`), `39` PWA precache entries (`4910.31 KiB`), `dist/server.cjs` (`259.0 kb`), `api/index.js` (`254.3 kb`); synced to `apk/app/src/main/assets/www/` | **PASS** |
| Live Dev Server Endpoints | `curl http://127.0.0.1:3000/...` | `GET /api/health` -> `200 OK` (`6.5.0` / `60500`); `OPTIONS /api/health` (`appassets.androidplatform.net`) -> `204`; `140x GET /src/App.tsx` -> `140 x 200 OK`; `GET /api/app-update/info` -> `200 OK`; `GET /.well-known/assetlinks.json` -> `200 OK`; `GET /` -> `200 OK` | **PASS** |
| Signed Android APK & AAB Builds | `assembleDebug`, `assembleRelease`, `bundleRelease`, `apksigner`, `jarsigner`, `sha256sum -c SHA256SUMS.txt` | `FinancialFree-v6.5.0-release.apk` (`18,997,725` B, `apksigner` OK), `FinancialFree-v6.5.0-release.aab` (`8,165,240` B, `jarsigner` OK), `FinancialFree-v6.5.0-debug.apk` (`21,156,946` B, `apksigner` OK) | **PASS** |
| Physical Device UI, Google Sign-In & Play Core Checks | GPay/PhonePe/Paytm handoff, Share Sheet, Play In-App Updates, OAuth consent | Requires physical Android 7.0+ device with Play Services and UPI apps | **BLOCKED** (No physical device/emulator attached) |
