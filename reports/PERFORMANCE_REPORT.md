# FinancialFree v6.5.0 — Startup & Runtime Performance Report

## 1. Implemented Startup & Caching Optimizations
- **Native Android `SplashScreen` API (`androidx.core:core-splashscreen:1.0.1`)**: Configured via `Theme.FinancialFree.Splash` in `apk/app/src/main/res/values/styles.xml` and `SplashScreen.installSplashScreen(this)` in `MainActivity.java` with reduced stage delays (`120–200ms` / `260–550ms`) and reduced-motion awareness in `AppSplashScreen.tsx`.
- **Authenticated Local-First Hydration**: Hydrates cached dashboard state immediately for signed-in sessions while running background Firebase synchronization only when authenticated (`SyncContext.tsx`).
- **Lazy Code Splitting (`Vite 6.4.3`)**: Non-critical routes (`ReportsPage`, `SettingsPage`, `MonthlySummaryPage`, `YearlySummaryPage`, `RemindersPage`, `ShoppingGroceriesPage`) and heavy libraries (`vendor-charts`, `vendor-pdf`, `vendor-motion`, `vendor-icons`) are split into on-demand chunks.
- **Request Resilience**: `src/lib/api.ts` enforces 15-second `AbortController` timeouts and single `429 Retry-After` backoff to avoid hung startup requests.
- **Service Worker & Asset Caching**: Workbox (`dist/sw.js`) precaches `39` static assets (`4919.34 KiB`) for fast warm starts and offline fallback.

---

## 2. Measured Artifact & Bundle Metrics
- **Web Entry HTML**: `4.01 kB`
- **Primary Stylesheet**: `240.04 kB` (`27.65 kB` gzipped)
- **Primary Application JS**: `2,423.87 kB` (`578.74 kB` gzipped)
- **Chart Engine Chunk**: `427.90 kB` (`124.64 kB` gzipped)
- **PDF Exporter Chunk**: `422.47 kB` (`138.72 kB` gzipped)
- **Server Bundles**: `dist/server.cjs` (`258.0 kb`), `api/index.js` (`253.9 kb`)
- **Pre-Existing Signed Release APK Size**: `19,004,029` bytes (`18.12 MiB`)
- **Pre-Existing Signed Play Store AAB Size**: `8,164,303` bytes (`7.79 MiB`)

---

## 3. Profiling Scope Note
Physical Android hardware timing (`adb shell am start -W`, Macrobenchmark, GPU Overdraw) is **BLOCKED** in this headless container (no attached device/emulator or Android SDK). Device frame timing and startup latency should be measured via Android Studio Profiler after building and sideloading on target Android 7.0–15 hardware.
