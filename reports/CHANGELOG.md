# Changelog — FinancialFree

## [6.5.0] — Version Code 60500 (2026-12-04)

### Added
- **Verified Multi-Domain Android App Links**: Configured `autoVerify="true"` across Vercel, Cloud Run, and custom domains backed by `public/.well-known/assetlinks.json` (release + debug SHA-256 fingerprints) and native `MainActivity.java` deep-link intent forwarding with post-login destination restoration.
- **Tracked Payment Request Module**: End-to-end creation, sharing, cancellation, history, expiration checks, unique reference IDs, and lifecycle status tracking (`Pending`, `Processing`, `Completed`, `Cancelled`, `Expired`, `Failed`, `Unverified`).
- **Native Android UPI Chooser Handoff**: Added `<queries>` package visibility and `ActivityResultLauncher` handling for GPay, PhonePe, Paytm, BHIM, and Amazon Pay with pre-handoff recipient/amount confirmation, cancellation handling, and explicit `Unverified` reporting when third-party apps do not return cryptographic settlement proof.
- **Native Android SplashScreen & Edge-to-Edge**: Added `androidx.core:core-splashscreen:1.0.1`, adaptive `WindowCompat` status/navigation bars, native Android Share Sheet integration, and Play Core `AppUpdateManager` / `ReviewManager` bindings.
- **Play Store Graphics & Release Reports**: Added Store Icon, Feature Graphic, UI Showcase assets (`apk/store-assets/`), and full build, test, security, performance, and release documentation (`reports/`).

### Changed
- Upgraded release artifacts to `FinancialFree-v6.5.0-release.apk` (`18.12 MiB`), `FinancialFree-v6.5.0-release.aab` (`7.79 MiB`), and `FinancialFree-v6.5.0-debug.apk` (`20.18 MiB`) targeting Android 15 (API 35).
- Enhanced liquid-glass UI with light-green active navigation indicators, smooth page transitions, responsive tablet layouts, and adaptive throttling on low-memory devices.
- Unified Firebase Authentication flows (Email/Password, Google Sign-In, Email Verification, Reset Password, Account Deletion) with custom-claim Admin RBAC and audit logging.

### Security
- Removed hardcoded release signing credentials in `apk/app/build.gradle` (strictly environment-variable driven).
- Verified `401 Unauthorized` protection across admin and payment endpoints and strict Firestore ownership rules.
