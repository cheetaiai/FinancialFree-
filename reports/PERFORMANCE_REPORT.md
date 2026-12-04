# FinancialFree v6.5.0 — Startup & Runtime Performance Report

## 1. Implemented Startup & Caching Optimizations
- **Native Android `SplashScreen` API (`androidx.core:core-splashscreen:1.0.1`)**: Configured via `Theme.FinancialFree.Splash` in `apk/app/src/main/res/values/styles.xml` and `SplashScreen.installSplashScreen(this)` in `MainActivity.java` to eliminate black/white pre-render frames without artificial timer delays.
- **Instant Local-First Hydration**: Persists authenticated user snapshot and ledger state in local storage so interactive dashboard UI renders immediately on launch, while Firestore/backend synchronization runs asynchronously in the background.
- **Lazy Code Splitting (`Vite 6.4.3`)**: Non-critical routes (`ReportsPage`, `SettingsPage`, `MonthlySummaryPage`, `YearlySummaryPage`, `RemindersPage`, `ShoppingGroceriesPage`) and heavy libraries (`vendor-charts`, `vendor-pdf`, `vendor-motion`, `vendor-icons`) are separated into on-demand chunks.
- **Low-Power / Low-Memory Effect Throttling**: CSS backdrop blur and heavy glass layers automatically downgrade on low-memory / reduced-motion environments to maintain responsive scrolling.
- **Service Worker & Asset Caching**: Workbox (`dist/sw.js`) precaches `39` static assets (`4917.27 KiB`) for rapid warm starts and resilient offline fallback.

---

## 2. Measured Artifact & Bundle Metrics
- **Web Entry HTML**: `4.01 kB`
- **Primary Stylesheet**: `250.20 kB` (`28.49 kB` gzipped)
- **Primary Application JS**: `2,411.01 kB` (`575.40 kB` gzipped)
- **Chart Engine Chunk**: `427.90 kB` (`124.64 kB` gzipped)
- **PDF Exporter Chunk**: `422.47 kB` (`138.72 kB` gzipped)
- **Release APK Size**: `19,004,029` bytes (`18.12 MiB`)
- **Play Store AAB Size**: `8,164,303` bytes (`7.79 MiB`)

---

## 3. Profiling Scope Note
No physical Android device or emulator trace (`adb shell am start -W` / Macrobenchmark / GPU Overdraw) was attached inside this headless Linux build environment. Targets (<2s cold start, <1s warm start, <200ms route transition, 60 FPS animations) should be measured on target hardware (e.g., Pixel / mid-range Android 11–15 devices) using Android Studio Profiler after sideloading `FinancialFree-v6.5.0-release.apk`.
