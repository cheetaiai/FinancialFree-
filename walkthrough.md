# FinancialFree v6.5.0 — QA, Security Hardening & Release Walkthrough

**Release**: `6.5.0` (`versionCode 60500`, `com.financialfree.app`)  
**Verification Date**: 2026-12-05

---

## 1. Summary of Engineering & QA Fixes

1. **Firebase Configuration & Client Sync Isolation**:
   - Unified `server/firestore.ts` and `src/lib/firebase.ts` onto the bundled `/firebase-applet-config.json` (`financialfreestudio`), rejecting revoked/stale API keys and adding `recoverFirebaseWithBundledConfig()`.
   - Removed automatic unauthenticated Firestore reads on module load in `src/lib/firebaseDatabase.ts` and enforced strict `user_id` filtering (`where('user_id', '==', userId)`) across People, Transactions, Reminders, Shopping Spends, and Payment Requests.
2. **Authentication, Admin Bootstrap & Offline Vault Isolation**:
   - Added atomic one-time `GET /api/auth/admin-setup-status` and `POST /api/auth/claim-admin` bootstrap flow in `server/db.ts`, `server/app.ts`, `src/context/AuthContext.tsx`, and `src/pages/LoginPage.tsx` so no default admin password is shipped in source or binaries.
   - Added 15-second `AbortController` request timeouts, single `429 Retry-After` backoff, and `401` `financialfree_auth_expired` session expiration handling in `src/lib/api.ts`, and removed hardcoded fallback user IDs (`getActiveUserId()` resolves from active cached session).
   - Guarded `SyncContext.tsx` background integrity checks, cloud backup probes, and 24-hour auto-backups strictly behind authenticated sessions.
3. **Share Links, Payment Requests, UPI Handoff & Android Native Bridge**:
   - Eliminated global offline 404 hijacking in `src/App.tsx` while keeping explicit error-screen previews intact.
   - Repaired `MainActivity.java` `canHandleUpiIntent()`, `launchUpiChooserInternal()`, and 1-arg / 2-arg `openUpiIntent()` alongside `UpiPreHandoffModal.tsx` (`stageRef` + case-insensitive `SUBMITTED`/`CANCELLED`/`FAILURE` handling + bridge error reason codes) so external UPI launches never falsely mark payments `Completed`.
   - Removed duplicate release update toast triggers in `NotificationCenterDrawer.tsx`, accelerated `AppSplashScreen.tsx` stage timings with reduced-motion awareness, and replaced static telemetry text in `SettingsPage.tsx` and `LiquidGlassVersionCard.tsx`.
4. **Dev Server & Production Asset Sync**:
   - Restored dependencies, verified live Express/Vite server startup on port `3000`, ran production `npm run build`, and synced `dist/` into `apk/app/src/main/assets/www/`.

---

## Security Summary

- **Authentication & Authorization**: Protected routes require valid HMAC-signed session tokens (`401 Unauthorized` otherwise). Admin routes (`/api/admin/*`, `/api/database/sync`, `/api/backup/reset`, `/api/git/*`, `/api/auth/fast-track-approval`) enforce `requireAdmin` (`403 Forbidden` for non-admin accounts).
- **Multi-Tenant Isolation (IDOR Prevention)**: `canAccessRecord()` enforces ownership checks across `people`, `transactions`, `reminders`, `shopping_spends`, `public_shares`, and `payment_requests`. Public payment request lookups sanitize `recipient_phone` and `idempotency_key`, and never accept unauthenticated transitions to `Completed`.
- **Rate Limiting, CORS & OTP Hardening**: Added strict origin allowlisting (Vercel, Cloud Run, localhost, Capacitor, custom domain), sliding-window IP rate limiting (`20 req/min` on auth endpoints returning `429` + `Retry-After`, `120 req/min` on general API routes), fail-closed OTP verification, `execFileSync` git command execution with PAT redaction, and temporary vault directory overrides (`FINANCIALFREE_DATA_DIR`) for isolated testing.
- **No Secrets Committed**: `.gitignore` excludes `.env*`, `*.jks`, `*.keystore`, `/data/`, `.aistudio/`, and Gradle caches; remote GitHub push uses transient HTTPS token authentication without persisting credentials in `.git/config`.

---

## PoC Verification

| Check | Command / Target | Measured Outcome | Status |
|---|---|---|---|
| Automated API & Security Suite | `NODE_ENV=test bun test tests/api-and-security.test.ts` | `10 pass, 0 fail, 90 expect() calls` (CORS, `429` rate limit, one-time admin claim + `409` lockout, `401` auth gate, OTP fail-closed `400`, cross-tenant IDOR isolation `403/404`, RBAC `403`, snake_case analytics, share + payment request lifecycle) | **PASS** |
| TypeScript Lint Check | `lint_applet` (`tsc --noEmit`) | Exit code `0`, 0 errors | **PASS** |
| Applet Compilation | `compile_applet` | Built cleanly without warnings or errors | **PASS** |
| Production Bundle & Server Build | `npm run build` | `dist/assets/index-DX_iXFlp.js` (`2,423.87 kB`), `dist/assets/index-BwSjawCf.css` (`240.04 kB`), `39` PWA precache entries (`4919.34 KiB`), `dist/server.cjs` (`258.0 kb`), `api/index.js` (`253.9 kb`); synced to `apk/app/src/main/assets/www/` | **PASS** |
| Live Dev Server Endpoints | `curl http://127.0.0.1:3000/...` | `GET /api/health` -> `200 OK` (`6.5.0` / `60500`); `GET /api/auth/admin-setup-status` -> `200 OK`; `GET /api/app-update/info` -> `200 OK`; `GET /.well-known/assetlinks.json` -> `200 OK`; `GET /` -> `200 OK` | **PASS** |
| Pre-Existing APK/AAB Integrity | `cd apk && sha256sum -c SHA256SUMS.txt` | `FinancialFree-v6.5.0-release.apk` (`19,004,029` B), `FinancialFree-v6.5.0-release.aab` (`8,164,303` B), `FinancialFree-v6.5.0-debug.apk` (`21,162,954` B) all `OK` | **PASS** |
| Android Gradle Recompile After Latest Edits | `./apk/build-apk-aab.sh` | No `javac`, Gradle, or `/opt/android-sdk` installed in this Linux container (`www/` and `MainActivity.java` synced and ready for SDK host/CI) | **BLOCKED** (Environment lacks JDK/Android SDK) |
| Physical Device UI, Google Sign-In & Play Core Checks | GPay/PhonePe/Paytm handoff, Share Sheet, Play In-App Updates, OAuth consent | Requires physical Android 7.0+ device with Play Services and UPI apps | **BLOCKED** (No physical device/emulator attached) |
