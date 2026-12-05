# FinancialFree v6.5.0 — Feature Test Report

| Feature Area | Test Method | Result | Notes |
|---|---|---|---|
| Health & Digital Asset Links | `bun test` + live `curl` (`/api/health`, `/.well-known/assetlinks.json`) | **PASS** | Reports `6.5.0` (`60500`) and `com.financialfree.app` fingerprints |
| Admin First-Time Claim | `bun test` (`GET /api/auth/admin-setup-status`, `POST /api/auth/claim-admin`) | **PASS** | Issues session on first claim (`201`), blocks duplicate claim (`409`) |
| User Registration & Approval Queue | `bun test` (`POST /api/auth/register`, `/api/auth/login`, `/api/auth/fast-track-approval`) | **PASS** | Unapproved user denied (`403`), approved user granted session (`200`) |
| Email OTP Verification | `bun test` (`/api/auth/send-verification-code`, `/api/auth/verify-email`) | **PASS** | Rejects guessed code `"123456"` (`400`), accepts generated code (`200`) |
| Multi-Tenant Ledger & Analytics | `bun test` (`/api/people`, `/api/transactions`, `/api/reminders`, `/api/shopping-spends`, `/api/analytics/dashboard`) | **PASS** | Accurate `total_given`, `total_returned`, `total_pending`, strict owner isolation |
| Expiring Public Share Links | `bun test` (`POST /api/share/create`, `GET /api/share/:shareId`) | **PASS** | Sanitizes shared payload and respects expiry state |
| Tracked Payment Requests | `bun test` (`/api/payment-requests`, idempotency, `PATCH .../status`, `POST .../cancel`) | **PASS** | Stays `Pending` on public open, enforces `Processing`/`Unverified`/`Cancelled` rules |
| Notification & Update Center | Code audit (`NotificationCenterDrawer.tsx`, `/api/app-update/info`) + `curl` | **PASS** | Duplicate APK toast eliminated; `ff_acknowledged_release_ids` persists acknowledgment |
| Google Sign-In OAuth Consent | Browser interactive Google OAuth popup | **BLOCKED** | Requires live browser OAuth interaction against authorized origin |
| Native Android Share Sheet & UPI Chooser | Android device intent dispatch (`GPay`, `PhonePe`, `Paytm`, `BHIM`) | **BLOCKED** | Requires physical Android 7.0+ (`minSdk 24`) device with UPI apps |
