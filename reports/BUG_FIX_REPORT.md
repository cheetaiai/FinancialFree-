# FinancialFree v6.5.0 — Bug Fix Report

1. **Undefined `getActiveUserId` in `src/lib/api.ts`**:
   - **Root Cause**: `createPerson` and `createTransaction` referenced `getActiveUserId()` after hardcoded `'usr_master_admin_01'` removal, causing `tsc --noEmit` to fail (`TS2304`).
   - **Fix**: Exported `getActiveUserId()` in `src/lib/api.ts` reading `'financialfree_auth_user_cache'` with a safe fallback (`'local_active_user'`).
2. **Stale / Revoked Firebase Project & Key Leakage**:
   - **Root Cause**: Fallback references to an older Firebase project (`financialfree-c171e`) caused `auth/api-key-not-valid` errors during recovery or offline initialization.
   - **Fix**: Updated `server/firestore.ts` and `src/lib/firebase.ts` to bind strictly to bundled `/firebase-applet-config.json` (`financialfreestudio`) and reject revoked/stale configuration values.
3. **Unauthenticated Background Sync & Cross-Tenant Firestore Queries**:
   - **Root Cause**: `SyncContext` and `firebaseDatabase.ts` ran module-load connectivity probes and broad collection queries even before login or without `user_id` filters.
   - **Fix**: Guarded `SyncContext` behind `isAuthenticated && getStoredToken()`, removed module-load probe, and added strict `where('user_id', '==', userId)` clauses.
4. **Native UPI Bridge Overload & Intent Availability Check**:
   - **Root Cause**: Calling `openUpiIntent(upiUrl)` from WebView without a 2nd argument or pre-flight package check risked unresolved chooser behavior on Android 11+ devices.
   - **Fix**: Updated `MainActivity.java` with `canHandleUpiIntent()`, both 1-arg and 2-arg `@JavascriptInterface` `openUpiIntent` overloads, and mapped `invalid_uri` / `no_upi_app` / `launch_failed` error reasons in `UpiPreHandoffModal.tsx`.
5. **Global Offline 404 Hijacking & Duplicate Update Toasts**:
   - **Root Cause**: Global offline click interception hijacked navigation during transient offline transitions; duplicate toast effect re-triggered update alerts.
   - **Fix**: Removed offline click hijacker in `src/App.tsx` (preserving explicit 404 preview) and removed duplicate toast effect in `NotificationCenterDrawer.tsx`.
6. **Static FPS / System Engine Banner Claims in `SettingsPage.tsx`**:
   - **Root Cause**: Unverified UI claims (`"120 FPS Liquid Glass"`, `"Verified Operational"`).
   - **Fix**: Replaced with factual product metadata (`FinancialFree v6.5.0 (60500)`, `com.financialfree.app`, `Web & Android`).
7. **Dev Server HTTP 429 Burst Blocking & Android WebView Origin CORS (`server/app.ts`)**:
   - **Root Cause**: `app.use(apiRouter)` mounted the sliding-window rate limiter on all paths including Vite dev ES module requests (`150+` module fetches on page load), triggering `HTTP 429` and breaking the opening/login UI. `https://appassets.androidplatform.net` was also missing from the CORS allowlist.
   - **Fix**: Scoped the API rate limiter strictly to API paths, raised the general API window limit to `300 req/min` (keeping `20 req/min` on auth mutations), and added `appassets.androidplatform.net` to `isOriginAllowed()`.
8. **Stale Dev Service Worker Cache Interception (`vite.config.ts`)**:
   - **Root Cause**: `VitePWA` `devOptions.enabled` caused `dev-sw.js` to serve stale module/API responses during development.
   - **Fix**: Disabled `devOptions.enabled` in `vite.config.ts` while retaining production Workbox PWA builds.
9. **Login Screen Unmounting Mid-Sign-In & Administrator UI Cleanup (`src/pages/LoginPage.tsx`, `src/context/AuthContext.tsx`)**:
   - **Root Cause**: Calling `setIsLoading(true)` inside `login`, `register`, and `loginWithGoogle` unmounted `<LoginPage />` in `MainApp` during active sign-in attempts; `LoginPage.tsx` also exposed an Administrator role picker/claim section and had a broken Create Account password toggle.
   - **Fix**: Scoped `isLoading` strictly to boot session restoration, extended Google Sign-In popup timeout to `45s`, removed all Administrator UI/wording from `LoginPage.tsx` (preserving backend `/api/auth/claim-admin` and `SettingsPage` admin panel), and restored the `showRegPassword` visibility toggle.
10. **Opening Splash Screen Choreography & Timer Reset (`src/components/common/AppSplashScreen.tsx`, `src/App.tsx`)**:
   - **Root Cause**: Inline `onComplete` arrow callback re-triggered the splash timer effect on re-renders, interrupting the opening transition.
   - **Fix**: Redesigned `AppSplashScreen.tsx` with a 3-stage opening sequence (1: centered logo entrance, 2: centered logo pulse, 3: logo slides left with `FinancialFree` revealing smoothly to its right) backed by `useCallback` + ref-stabilized completion timers and `pointer-events-none` on exit.
11. **Android WebView Google OAuth Compatibility (`apk/app/src/main/java/com/financialfree/app/MainActivity.java`)**:
   - **Root Cause**: Default WebView `; wv)` User-Agent token and unconfigured third-party cookie storage caused Google Sign-In consent pages inside the Android container to fail.
   - **Fix**: Stripped `; wv)` / ` wv)` from WebView User-Agent and enabled `CookieManager` first-party and third-party cookies for `WebView`.
