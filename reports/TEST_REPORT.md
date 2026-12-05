# FinancialFree v6.5.0 — Verification & Test Report

## 1. Static Analysis, Unit & Build Verification
- **Automated API & Security Suite (`NODE_ENV=test bun test tests/api-and-security.test.ts`)**: **PASS** (`10 pass, 0 fail, 90 expect() calls`)
- **TypeScript (`npm run lint` / `tsc --noEmit`)**: **PASS** (`0 errors`)
- **Applet Compilation (`compile_applet` & `lint_applet`)**: **PASS**
- **Production Vite + ESBuild (`npm run build`)**: **PASS** (`3251 modules transformed`, `dist/server.cjs` & `api/index.js` built cleanly)
- **Existing Binary Checksums (`cd apk && sha256sum -c SHA256SUMS.txt`)**: **PASS** (`3/3 OK`)
- **Gradle Recompile in This Container**: **BLOCKED** (`javac`, Gradle, and Android SDK are not installed in this Linux web runtime container; `www/` and `MainActivity.java` updates are synced on disk for SDK/CI build)

---

## 2. Live Server Smoke Tests (`http://127.0.0.1:3000`)

| Endpoint | Expected Behavior | Observed HTTP Status | Result |
|---|---|---:|---|
| `GET /.well-known/assetlinks.json` | Valid Digital Asset Links JSON with release + debug SHA-256 | `200 OK` | **PASS** |
| `GET /api/health` | JSON returning `status: "ok"`, `version: "6.5.0"`, `versionCode: 60500` | `200 OK` | **PASS** |
| `GET /api/auth/admin-setup-status` | JSON exposing `requiresAdminClaim` / `hasConfiguredAdmin` | `200 OK` | **PASS** |
| `GET /api/app-update/info` | Dynamic update manifest matching `19,004,029` B APK & `8,164,303` B AAB | `200 OK` | **PASS** |
| `GET /` | SPA shell served on port 3000 | `200 OK` | **PASS** |

---

## 3. Native Android Runtime Scope
- Automated container testing verified backend auth, multi-tenant IDOR protection, RBAC, OTP validation, CORS, rate limiting, share links, and tracked payment request state transitions.
- Physical-device interactive checks (live UPI intent handoff to GPay/PhonePe/Paytm, Android Share Sheet dispatch, cold-launch Play App Links resolution against an HTTPS domain, and Google Sign-In OAuth consent) are **BLOCKED** here and require an Android 7.0+ (`minSdk 24`) device with active Play Services and UPI apps.
