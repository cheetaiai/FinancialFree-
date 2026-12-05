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
- `dist/assets/index-BwSjawCf.css`: `240.04 kB` (`gzip: 27.65 kB`)
- `dist/assets/index-DX_iXFlp.js`: `2,423.87 kB` (`gzip: 578.74 kB`)
- Lazy-loaded feature & vendor chunks (`MonthlySummaryPage`, `YearlySummaryPage`, `ReportsPage`, `RemindersPage`, `ShoppingGroceriesPage`, `SettingsPage`, `vendor-charts`, `vendor-pdf`, `vendor-motion`, `vendor-icons`)
- PWA precache: `39 entries` (`4919.34 KiB`) via `dist/sw.js`
- Server bundles: `dist/server.cjs` (`258.0 kb`), `api/index.js` (`253.9 kb`)

---

## Android APK & AAB Binaries in `apk/`

Existing signed binaries verified against `apk/SHA256SUMS.txt` (`sha256sum -c SHA256SUMS.txt` -> all `OK`):

| Artifact | Path | Size (Bytes) | Size (MiB) | SHA-256 Digest |
|---|---|---:|---:|---|
| Release APK (Signed) | `apk/FinancialFree-v6.5.0-release.apk` | `19,004,029` | `18.12 MiB` | `95449dd370802de091e2789b14b80e5927a00571aba71bd53ecc5afa36f1f5de` |
| Release AAB (Signed) | `apk/FinancialFree-v6.5.0-release.aab` | `8,164,303` | `7.79 MiB` | `813fc4db3de007772be597f88a3bdc315dad238d7241947169464c653c47062f` |
| Debug APK | `apk/FinancialFree-v6.5.0-debug.apk` | `21,162,954` | `20.18 MiB` | `44e3ee80d8b956dafbcda3084b0addfaceb1db573396d5194b545054ed932268` |

### Container Re-compilation Status
- **Android Gradle Re-compilation After Latest `www/` + `MainActivity.java` Edits**: **BLOCKED** in this Linux container because `javac` (JDK 17), Gradle, and `/opt/android-sdk` are not installed.
- Both `apk/app/src/main/assets/www/` and `apk/app/src/main/java/com/financialfree/app/MainActivity.java` have been updated and staged on disk so running `./apk/build-apk-aab.sh` on any JDK 17 + Android SDK 35 host or CI runner immediately packages the latest edits.
- Both release (`88:77:25:F6:...`) and debug (`BB:93:60:92:...`) SHA-256 fingerprints remain published in `public/.well-known/assetlinks.json`.
