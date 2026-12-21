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

echo "Building FinancialFree 6.6.0 (60600) Release APK & Play Store AAB..."
GRADLE_FLAGS="--no-daemon --max-workers=1 --project-cache-dir /tmp/apk-gradle-cache"
$GRADLE_CMD assembleRelease $GRADLE_FLAGS
$GRADLE_CMD bundleRelease $GRADLE_FLAGS

BUILD_OUT="/tmp/ff-android-build/app/outputs"
if [ ! -d "$BUILD_OUT" ]; then
  BUILD_OUT="app/build/outputs"
fi

rm -rf dist .gradle
mkdir -p dist
if [ -f "$BUILD_OUT/apk/release/FinancialFree-6.6.0.apk" ]; then
  cp -f "$BUILD_OUT/apk/release/FinancialFree-6.6.0.apk" dist/FinancialFree-v6.6.0-release.apk
  cp -f "$BUILD_OUT/apk/release/FinancialFree-6.6.0.apk" FinancialFree-v6.6.0-release.apk
  cp -f "$BUILD_OUT/apk/release/FinancialFree-6.6.0.apk" FinancialFree-6.6.0.apk
fi
if [ -f "$BUILD_OUT/apk/debug/FinancialFree-6.6.0-debug.apk" ]; then
  cp -f "$BUILD_OUT/apk/debug/FinancialFree-6.6.0-debug.apk" dist/FinancialFree-v6.6.0-debug.apk
  cp -f "$BUILD_OUT/apk/debug/FinancialFree-6.6.0-debug.apk" FinancialFree-v6.6.0-debug.apk
fi
for aab in "$BUILD_OUT"/bundle/release/*.aab; do
  if [ -f "$aab" ]; then
    cp -f "$aab" "dist/FinancialFree-v6.6.0-release.aab"
    cp -f "$aab" "FinancialFree-v6.6.0-release.aab"
    cp -f "$aab" "FinancialFree-6.6.0-release.aab"
  fi
done

(cd dist && sha256sum *.apk *.aab > ../SHA256SUMS.txt)

echo "Build artifacts copied to apk/dist/ and apk/:"
ls -lh dist/
