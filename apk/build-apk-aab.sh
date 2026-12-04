#!/usr/bin/env bash
set -euo pipefail

cd "$(dirname "$0")"

export ANDROID_HOME="${ANDROID_HOME:-/opt/android-sdk}"
export ANDROID_SDK_ROOT="${ANDROID_SDK_ROOT:-$ANDROID_HOME}"
export PATH="$ANDROID_HOME/cmdline-tools/latest/bin:$ANDROID_HOME/platform-tools:/opt/gradle/gradle-8.9/bin:$PATH"

if ! command -v gradle >/dev/null 2>&1 && [ ! -x "./gradlew" ]; then
  echo "Error: Gradle or ./gradlew is required alongside Android SDK (compileSdk 35) and JDK 17."
  exit 1
fi

GRADLE_CMD="gradle"
if [ -x "./gradlew" ]; then
  GRADLE_CMD="./gradlew"
fi

echo "Building FinancialFree v6.5.0 Debug & Release APK + Play Store AAB..."
GRADLE_FLAGS="--no-daemon --max-workers=1 --project-cache-dir /tmp/apk-gradle-cache"
$GRADLE_CMD assembleDebug $GRADLE_FLAGS
$GRADLE_CMD assembleRelease $GRADLE_FLAGS
$GRADLE_CMD bundleRelease $GRADLE_FLAGS

rm -rf dist .gradle
mkdir -p dist
cp -f app/build/outputs/apk/debug/*.apk dist/FinancialFree-v6.5.0-debug.apk 2>/dev/null || true
cp -f app/build/outputs/apk/release/*.apk dist/FinancialFree-v6.5.0-release.apk 2>/dev/null || true
for aab in app/build/outputs/bundle/release/*.aab; do
  if [ -f "$aab" ]; then
    cp -f "$aab" "dist/FinancialFree-v6.5.0-release.aab"
    cp -f "$aab" "FinancialFree-v6.5.0-release.aab"
  fi
done
cp -f dist/FinancialFree-v6.5.0-debug.apk FinancialFree-v6.5.0-debug.apk 2>/dev/null || true
cp -f dist/FinancialFree-v6.5.0-release.apk FinancialFree-v6.5.0-release.apk 2>/dev/null || true

(cd dist && sha256sum *.apk *.aab > ../SHA256SUMS.txt)

echo "Build artifacts copied to apk/dist/ and apk/:"
ls -lh dist/
