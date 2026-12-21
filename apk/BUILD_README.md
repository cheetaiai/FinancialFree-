# FinancialFree 6.6.0 Android Build & Deploy Guide

- **Package ID:** `com.financialfree.app` (matches normalized `apk/app/google-services.json`)
- **Production URL:** `https://financialsfree.vercel.app/`
- **Version:** `6.6.0` (`versionCode 60600`, incremented from `6.5.0` / `60500`)
- **Firebase BoM:** `35.3.0` (`com.google.gms.google-services:4.6.0`, AGP `8.7.3`, Gradle `8.9`, JDK `17`, SDK `35`)

## Important: Release Signing Compatibility

To allow existing **6.5.0** users to upgrade in place to **6.6.0** without uninstalling, you **must** supply the same release keystore used to sign 6.5.0.
Setting `REQUIRE_RELEASE_SIGNING=true` causes Gradle to **fail fast** if keystore environment variables are missing or invalid, preventing accidental debug-signed production releases.

## 1. Build Signed APK & AAB Locally (or in Android Studio)

```bash
# Sync latest web assets first (optional if already synced)
npm run build
rm -rf apk/app/src/main/assets/www && mkdir -p apk/app/src/main/assets/www
cp -r dist/* apk/app/src/main/assets/www/
rm -rf apk/app/src/main/assets/www/server.cjs apk/app/src/main/assets/www/server.cjs.map apk/app/src/main/assets/www/downloads

cd apk
export REQUIRE_RELEASE_SIGNING=true
export RELEASE_KEYSTORE_PATH=/path/to/your-release.jks
export RELEASE_STORE_PASSWORD=***
export RELEASE_KEY_ALIAS=***
export RELEASE_KEY_PASSWORD=***
bash build-apk-aab.sh
```

Outputs:
- `apk/FinancialFree-6.6.0.apk` (and `apk/FinancialFree-v6.6.0-release.apk` for `/api/download-apk`)
- `apk/FinancialFree-6.6.0-release.aab` (and `apk/FinancialFree-v6.6.0-release.aab` for `/api/download-aab`)
- `apk/SHA256SUMS.txt`

## 2. GitHub Actions Release Workflow

Save this as `.github/workflows/build-android-release.yml` in your repository:

```yaml
name: Build Android Release (APK & AAB)

on:
  workflow_dispatch:
  push:
    branches: [main]
    paths:
      - 'apk/**'
      - '.github/workflows/build-android-release.yml'

jobs:
  build-android:
    runs-on: ubuntu-latest
    steps:
      - uses: actions/checkout@v4
      - uses: actions/setup-java@v4
        with:
          distribution: 'temurin'
          java-version: '17'
      - uses: android-actions/setup-android@v3
      - run: sdkmanager "platforms;android-35" "build-tools;35.0.0"
      - uses: gradle/actions/setup-gradle@v4
        with:
          gradle-version: '8.9'
      - name: Decode release keystore from secrets
        env:
          RELEASE_KEYSTORE_BASE64: ${{ secrets.RELEASE_KEYSTORE_BASE64 }}
        run: |
          if [ -n "$RELEASE_KEYSTORE_BASE64" ]; then
            echo "$RELEASE_KEYSTORE_BASE64" | base64 -d > "$RUNNER_TEMP/release.jks"
            echo "RELEASE_KEYSTORE_PATH=$RUNNER_TEMP/release.jks" >> "$GITHUB_ENV"
          fi
      - name: Build Release APK & AAB
        env:
          REQUIRE_RELEASE_SIGNING: 'true'
          RELEASE_STORE_PASSWORD: ${{ secrets.RELEASE_STORE_PASSWORD }}
          RELEASE_KEY_ALIAS: ${{ secrets.RELEASE_KEY_ALIAS }}
          RELEASE_KEY_PASSWORD: ${{ secrets.RELEASE_KEY_PASSWORD }}
        run: bash apk/build-apk-aab.sh
      - uses: actions/upload-artifact@v4
        with:
          name: financialfree-6.6.0-android
          path: |
            apk/dist/*.apk
            apk/dist/*.aab
            apk/SHA256SUMS.txt
```

## 3. Native Google Sign-In Setup

`apk/app/google-services.json` currently has `"oauth_client": []`. To enable native Google Sign-In on Android:

1. Generate your debug and release SHA-1 and SHA-256 fingerprints (`keytool -list -v -keystore <keystore>`).
2. Add both fingerprints to Firebase Console (`financialfreestudio`) under **Project Settings → Android app (`com.financialfree.app`)**.
3. Re-download `google-services.json` and replace `apk/app/google-services.json` before building the release APK/AAB.

## 4. Deploy Firestore & Storage Rules

Authenticate with your Firebase account that owns `financialfreestudio` and deploy both rule sets:

```bash
firebase login
firebase deploy --only firestore:rules,storage --project financialfreestudio
```
