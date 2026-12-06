# FinancialFree v6.5.0 — Verification & Test Report

## 1. Static Analysis, Unit & Build Verification
- **Automated API & Security Suite (`NODE_ENV=test bun test tests/api-and-security.test.ts`)**: **PASS** (`14 pass, 0 fail, 146 expect() calls`)
- **TypeScript (`npm run lint` / `tsc --noEmit`)**: **PASS** (`0 errors`)
- **Applet Compilation (`compile_applet` & `lint_applet`)**: **PASS**
- **Production Vite + ESBuild (`npm run build`)**: **PASS** (`3251 modules transformed`, `dist/server.cjs` `259.0 kb` & `api/index.js` `254.3 kb` built cleanly and synced to `apk/app/src/main/assets/www/`)
- **Android Gradle Recompile (`assembleDebug`, `assembleRelease`, `bundleRelease`)**: **PASS** (Built cleanly with JDK `17.0.21.1`, Gradle `8.9`, Android SDK `35`)
- **APK/AAB Checksums & Signatures (`cd apk && sha256sum -c SHA256SUMS.txt`, `apksigner`, `jarsigner`)**: **PASS** (`3/3 OK`, release cert `D8:FA:AF:F1:...`, debug cert `2E:2A:25:CC:...`)

---

## 2. Live Server Smoke Tests (`http://127.0.0.1:3000`)

| Endpoint | Expected Behavior | Observed HTTP Status | Result |
|---|---|---:|---|
| `GET /.well-known/assetlinks.json` | Valid Digital Asset Links JSON with release + debug SHA-256 | `200 OK` | **PASS** |
| `GET /api/health` | JSON returning `status: "ok"`, `version: "6.5.0"`, `versionCode: 60500` | `200 OK` | **PASS** |
| `OPTIONS /api/health` (`Origin: https://appassets.androidplatform.net`) | CORS preflight returns `Access-Control-Allow-Origin` for Android WebView assets origin | `204 No Content` | **PASS** |
| `140x GET /src/App.tsx` (Vite module burst) | No `HTTP 429` throttling on frontend module loads | `140 x 200 OK` | **PASS** |
| `GET /api/auth/admin-setup-status` | JSON exposing `requiresAdminClaim` / `hasConfiguredAdmin` | `200 OK` | **PASS** |
| `GET /api/app-update/info` | Dynamic update manifest matching `18,997,725` B APK & `8,165,240` B AAB | `200 OK` | **PASS** |
| `GET /` | SPA shell served on port 3000 | `200 OK` | **PASS** |

---

## 3. Native Android Runtime Scope
- Automated container testing verified backend auth, multi-tenant IDOR protection, RBAC, OTP validation, CORS, rate limiting, share links, tracked payment request state transitions, and signed APK/AAB compilation.
- Physical-device interactive checks (live UPI intent handoff to GPay/PhonePe/Paytm, Android Share Sheet dispatch, cold-launch Play App Links resolution against an HTTPS domain, and live Google Sign-In OAuth consent on Android WebView) are **NOT TESTED / BLOCKED** in this headless Linux container and require an Android 7.0+ (`minSdk 24`) device with active Play Services and UPI apps.
