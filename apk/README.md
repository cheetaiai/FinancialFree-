# Financial Free Android App (`v.6.4.4`)

Complete Gradle Android project configured to generate installable **APK** (`assembleDebug` / `assembleRelease`) and Google Play Store **AAB** (`bundleRelease`) packages (`financial-free-v6.4.4-*.apk` / `.aab`).

## Included Native Features
- **2-Stage Launch Animation**: Stage 1 springs in the Financial Free emblem; Stage 2 animates the `"Financial Free"` wordmark and tagline cleanly.
- **Online + Offline Cache & Memory Engine**: Live `ConnectivityManager` monitoring, `WebViewAssetLoader` bundled `assets/www/` offline fallback, `LruCache` native memory buffer, and cache management exposed to the web app via `FinancialFreeAndroid`.
- **Native Runtime Permissions**: Requests Camera (`CAMERA`), Microphone (`RECORD_AUDIO`), Notifications (`POST_NOTIFICATIONS` on Android 13+), and Receipt Media/File storage (`READ_MEDIA_IMAGES`, `READ_MEDIA_VIDEO`, `READ_MEDIA_VISUAL_USER_SELECTED`, `FileProvider`).

## Build `.apk` and `.aab` Locally
Requirements: JDK 17 + Android SDK (API 35) + Android Studio or Gradle 8.9+.

```bash
cd apk
chmod +x build-apk-aab.sh
./build-apk-aab.sh
```

Or open the `apk/` folder directly in **Android Studio** and select:
- **Build -> Build Bundle(s) / APK(s) -> Build APK(s)** (`app/build/outputs/apk/`)
- **Build -> Generate Signed App Bundle / APK -> Android App Bundle** (`app/build/outputs/bundle/`)
