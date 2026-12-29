#!/usr/bin/env bash
set -euo pipefail

ROOT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
ANDROID_DIR="$ROOT_DIR/android"
SITE_URL="${SITE_URL:-https://espanol-b1.pages.dev}"

cd "$ROOT_DIR"

echo "==> 1/3 Building web export and staging APK assets (shell + 4,050 TTS clips)..."
npm run android:prepare

if [ ! -f "$ANDROID_DIR/local.properties" ]; then
  SDK_DIR="${ANDROID_HOME:-${ANDROID_SDK_ROOT:-/opt/android-sdk}}"
  echo "sdk.dir=$SDK_DIR" > "$ANDROID_DIR/local.properties"
fi

# Generate a local release signing keystore if none is configured yet so the release APK is directly installable.
if [ ! -f "$ANDROID_DIR/keystore.properties" ]; then
  KEYSTORE="$ANDROID_DIR/espanol-b1-release.jks"
  if [ ! -f "$KEYSTORE" ]; then
    echo "==> Generating local release signing keystore..."
    keytool -genkeypair -v \
      -keystore "$KEYSTORE" \
      -storetype PKCS12 \
      -keyalg RSA \
      -keysize 2048 \
      -validity 10000 \
      -alias espanol-b1 \
      -storepass espanolb1pass \
      -keypass espanolb1pass \
      -dname "CN=Espanol B1, OU=App, O=baraa404, L=Cairo, S=Cairo, C=EG" >/dev/null 2>&1
  fi
  cat > "$ANDROID_DIR/keystore.properties" <<EOF
storeFile=espanol-b1-release.jks
storePassword=espanolb1pass
keyAlias=espanol-b1
keyPassword=espanolb1pass
EOF
fi

echo "==> 2/3 Compiling signed release APK (SITE_URL=$SITE_URL)..."
cd "$ANDROID_DIR"
gradle assembleRelease -PSITE_URL="$SITE_URL" --no-daemon

APK_SRC="$ANDROID_DIR/app/build/outputs/apk/release/app-release.apk"
OUT_DIR="$ANDROID_DIR/release"
APK_OUT="$OUT_DIR/espanol-b1.apk"
mkdir -p "$OUT_DIR"
cp "$APK_SRC" "$APK_OUT"

echo "==> 3/3 Built signed APK:"
ls -lh "$APK_OUT"
