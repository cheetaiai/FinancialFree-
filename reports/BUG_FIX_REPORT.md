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
