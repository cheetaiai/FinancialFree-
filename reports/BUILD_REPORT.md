# FinancialFree v6.5.0 — Android & Web Build Report

## Release Summary
- **Application Name**: FinancialFree
- **Package ID**: `com.financialfree.app`
- **Version Name**: `6.5.0`
- **Version Code**: `60500`
- **Target / Compile SDK**: Android 15 (API 35), `minSdkVersion 24` (Android 7.0+)
- **Build Tools**: Android SDK Build Tools `35.0.0`, Gradle `8.9`, OpenJDK `17`
- **Web Stack**: React 19, Vite `6.4.3`, TypeScript, Tailwind CSS, Express + Node.js (`server.ts`)

---

## Verified Build Artifacts

All binaries were compiled on Android SDK 35 and verified via `apksigner` / `aapt2` / `jarsigner`:

| Artifact | Path | Size (Bytes) | Size (MiB) | SHA-256 Digest |
|---|---|---:|---:|---|
| Release APK (Signed) | `apk/dist/FinancialFree-v6.5.0-release.apk` | `19,004,029` | `18.12 MiB` | `95449dd370802de091e2789b14b80e5927a00571aba71bd53ecc5afa36f1f5de` |
| Release AAB (Signed) | `apk/dist/FinancialFree-v6.5.0-release.aab` | `8,164,303` | `7.79 MiB` | `813fc4db3de007772be597f88a3bdc315dad238d7241947169464c653c47062f` |
| Debug APK | `apk/dist/FinancialFree-v6.5.0-debug.apk` | `21,162,954` | `20.18 MiB` | `44e3ee80d8b956dafbcda3084b0addfaceb1db573396d5194b545054ed932268` |
| Android Source Bundle | `public/downloads/financialfree-android-project.zip` | `3,759,974` | `3.59 MiB` | — |

Convenience root copies in `apk/`:
- `apk/FinancialFree-v6.5.0-release.apk`
- `apk/FinancialFree-v6.5.0-release.aab`
- `apk/FinancialFree-v6.5.0-debug.apk`
- `apk/SHA256SUMS.txt`

---

## Signing Verification (`apksigner` & `jarsigner`)

### Release Certificate (`CN=FinancialFree, OU=Engineering, O=FinancialFree, L=Vijayawada, ST=Andhra Pradesh, C=IN`)
- **SHA-256**: `88:77:25:F6:73:23:A6:76:26:42:1B:CE:ED:30:17:2C:9E:8F:89:47:C3:30:2B:E3:2C:50:A9:5C:60:3B:A8:74`
- **SHA-1**: `48:88:B5:B8:F3:5C:03:58:61:17:8C:71:79:0E:C2:9F:5E:E2:3D:90`
- `apksigner verify --print-certs apk/dist/FinancialFree-v6.5.0-release.apk`: **Verified**
- `jarsigner -verify apk/dist/FinancialFree-v6.5.0-release.aab`: **`jar verified.`**

### Debug Certificate (`CN=Android Debug, O=Android, C=US`)
- **SHA-256**: `BB:93:60:92:01:5B:0F:EF:75:BE:B4:3D:7C:18:24:8D:41:76:A7:2A:B2:C5:B9:B7:04:1D:9C:FC:B0:8F:C4:57`
- `apksigner verify --print-certs apk/dist/FinancialFree-v6.5.0-debug.apk`: **Verified**

Both release and debug SHA-256 fingerprints are published in `public/.well-known/assetlinks.json` for `com.financialfree.app` and `com.financialfree.app.debug`.

---

## Web & PWA Production Bundle (`npm run build`)
- `dist/index.html`: `4.01 kB`
- `dist/assets/index-CGMtEccM.css`: `250.20 kB` (`gzip: 28.49 kB`)
- `dist/assets/index-bAeHf0bG.js`: `2,411.01 kB` (`gzip: 575.40 kB`)
- Lazy-loaded feature & vendor chunks (`MonthlySummaryPage`, `YearlySummaryPage`, `ReportsPage`, `RemindersPage`, `ShoppingGroceriesPage`, `SettingsPage`, `vendor-charts`, `vendor-pdf`, `vendor-motion`, `vendor-icons`)
- PWA precache: `39 entries` (`4917.27 KiB`) via `dist/sw.js`
- Server bundles: `dist/server.cjs` (`235.4 kb`), `api/index.js` (`231.4 kb`)
