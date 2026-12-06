# FinancialFree v6.5.0 — Android & Web Build Report

## Release Summary
- **Application Name**: FinancialFree
- **Package ID**: `com.financialfree.app`
- **Version Name**: `6.5.0`
- **Version Code**: `60500`
- **Target / Compile SDK**: Android 15 (API 35), `minSdkVersion 24` (Android 7.0+)
- **Web Stack**: React 19, Vite `6.4.3`, TypeScript, Tailwind CSS, Express + Node.js (`server.ts`)

---

## Web & PWA Production Build (`npm run build`)

Executed and verified cleanly (`3251 modules transformed`, synced into `apk/app/src/main/assets/www/`):
- `dist/index.html`: `4.01 kB`
- `dist/assets/index-DCio9Ee8.css`: `241.72 kB` (`gzip: 27.84 kB`)
- `dist/assets/index-CtvkroLi.js`: `2,413.33 kB` (`gzip: 577.17 kB`)
- Lazy-loaded feature & vendor chunks (`MonthlySummaryPage`, `YearlySummaryPage`, `ReportsPage`, `RemindersPage`, `ShoppingGroceriesPage`, `SettingsPage`, `vendor-charts`, `vendor-pdf`, `vendor-motion`, `vendor-icons`)
- PWA precache: `39 entries` (`4910.31 KiB`) via `dist/sw.js` (`devOptions.enabled = false` in Vite dev mode)
- Server bundles: `dist/server.cjs` (`259.0 kb`), `api/index.js` (`254.3 kb`)
- Android source bundle: `public/downloads/financialfree-android-project.zip` (`5,435,999` B)

---

## Android APK & AAB Binaries in `apk/`

Rebuilt cleanly with JDK `17.0.21.1`, Gradle `8.9`, and Android SDK `35` (`build-tools;35.0.0`), signed, and verified with `apksigner` / `jarsigner` and `apk/SHA256SUMS.txt` (`sha256sum -c SHA256SUMS.txt` -> all `OK`):

| Artifact | Path | Size (Bytes) | Size (MiB) | SHA-256 Digest |
|---|---|---:|---:|---|
| Release APK (Signed) | `apk/FinancialFree-v6.5.0-release.apk` | `18,997,725` | `18.12 MiB` | `fde4f277f666c84a6a367d3f849c570ac5c23c012250bc4b041a49d8081bd3ee` |
| Release AAB (Signed) | `apk/FinancialFree-v6.5.0-release.aab` | `8,165,240` | `7.79 MiB` | `3ecccec4df5ce3d5575c32be9e761b5ba3d6ac7d82627a2db3177cccd5af9c33` |
| Debug APK | `apk/FinancialFree-v6.5.0-debug.apk` | `21,156,946` | `20.18 MiB` | `2a36946dcba9d315fa54f2921c31f8c7612710b557309272f88af2514901c0e0` |

### Android Build & Signature Status
- **Android Gradle Re-compilation (`assembleDebug`, `assembleRelease`, `bundleRelease`)**: **PASSED** — Latest `apk/app/src/main/assets/www/` and `MainActivity.java` packaged into signed `apk/FinancialFree-v6.5.0-release.apk`, `apk/FinancialFree-v6.5.0-release.aab`, and `apk/FinancialFree-v6.5.0-debug.apk`.
- **Signature Verification**: `apksigner verify --print-certs` passed for release (`D8:FA:AF:F1:03:DB:10:36:F6:14:EC:D3:90:06:16:84:7E:43:03:74:98:D8:0B:D3:3C:7B:CC:3B:A0:4E:B7:99`) and debug (`2E:2A:25:CC:87:5F:94:66:7F:61:E4:B5:CE:A1:B4:8C:97:51:1B:9E:86:19:E5:81:D9:E2:03:03:26:30:FD:D7`); `jarsigner -verify -certs` passed for release AAB.
- **Digital Asset Links**: Updated `public/.well-known/assetlinks.json` (and `apk/app/src/main/assets/www/.well-known/assetlinks.json`) with the active release and debug SHA-256 certificate fingerprints.
