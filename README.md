# FinancialFree v6.5.0

**FinancialFree** is a full-stack personal finance, budget tracking, payment request, and ledger platform for Web, PWA, and Android (`com.financialfree.app`, `versionCode 60500`).

---

## Key Capabilities in v6.5.0
- **Native Android App & Verified App Links**: Built with Android 15 SDK (`API 35`, `minSdk 24`), `androidx.core:core-splashscreen`, edge-to-edge `WindowCompat`, Digital Asset Links (`public/.well-known/assetlinks.json`), native Share Sheet, and Play Core In-App Update & Review integration.
- **Tracked Payment Requests & Safe UPI Handoff**: Create expiring payment requests with full lifecycle states (`Pending`, `Processing`, `Completed`, `Cancelled`, `Expired`, `Failed`, `Unverified`), recipient/amount confirmation, and native Android UPI app chooser (`GPay`, `PhonePe`, `Paytm`, `BHIM`, `Amazon Pay`). Never collects UPI PINs, banking passwords, or OTPs.
- **Shareable Links With Web Fallback**: Support for invitations, records, transactions, and payment requests—opening in FinancialFree when installed or falling back to a responsive web page with post-login destination restoration.
- **Unified Firebase Auth & Admin RBAC**: Email/Password, Google Sign-In, email verification, password reset, account deletion, server-verified admin roles, and audit logging.
- **Liquid-Glass Adaptive UI**: Frosted-glass panels, light-green active navigation highlights, dynamic light/dark themes, responsive tablet layouts, local-first dashboard caching, and Workbox PWA offline support.

---

## Android Release Artifacts (`apk/`)

| Artifact | Size | SHA-256 |
|---|---:|---|
| `apk/dist/FinancialFree-v6.5.0-release.apk` | `19,004,029` B (`18.12 MiB`) | `95449dd370802de091e2789b14b80e5927a00571aba71bd53ecc5afa36f1f5de` |
| `apk/dist/FinancialFree-v6.5.0-release.aab` | `8,164,303` B (`7.79 MiB`) | `813fc4db3de007772be597f88a3bdc315dad238d7241947169464c653c47062f` |
| `apk/dist/FinancialFree-v6.5.0-debug.apk` | `21,162,954` B (`20.18 MiB`) | `44e3ee80d8b956dafbcda3084b0addfaceb1db573396d5194b545054ed932268` |

Store graphic assets are located in `apk/store-assets/`, and detailed verification reports are available in `reports/`.

---

## Development & Build Commands

```bash
# Install dependencies
npm install

# Configure environment variables
cp .env.example .env

# Run development server (port 3000)
npm run dev

# Type-check & build production bundle
npm run lint && npm run build
```

See `apk/README.md` for signing and building Android APK/AAB packages locally.
