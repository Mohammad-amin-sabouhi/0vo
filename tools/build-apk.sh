#!/usr/bin/env bash
# Build the 0vo APK without Gradle: aapt2 + javac + d8 + zipalign + apksigner.
set -euo pipefail

ROOT="$(cd "$(dirname "$0")/.." && pwd)"
SDK="${ANDROID_SDK_ROOT:-/tmp/tc/sdk}"
BT="$SDK/build-tools/35.0.0"
PLATFORM="$SDK/platforms/android-35/android.jar"
if [ -n "${JAVA_HOME:-}" ]; then export PATH="$JAVA_HOME/bin:$PATH"; fi
JAVAC="javac"; KEYTOOL="keytool"
VERSION="1.5.0"
OUT="$ROOT/build"
DIST="$ROOT/dist"

rm -rf "$OUT"
mkdir -p "$OUT/gen" "$OUT/classes" "$OUT/assets/www" "$OUT/res" "$DIST"
cp -r "$ROOT/web/." "$OUT/assets/www/"

echo "==> Compiling resources"
"$BT/aapt2" compile --dir "$ROOT/android/res" -o "$OUT/res.zip"

echo "==> Linking resources and assets"
"$BT/aapt2" link \
  -o "$OUT/base.apk" \
  -I "$PLATFORM" \
  --manifest "$ROOT/android/AndroidManifest.xml" \
  -A "$OUT/assets" \
  --java "$OUT/gen" \
  --min-sdk-version 26 \
  --target-sdk-version 35 \
  --version-code 6 --version-name "$VERSION" \
  "$OUT/res.zip" --auto-add-overlay

echo "==> Compiling Java"
find "$OUT/gen" "$ROOT/android/java" -name '*.java' > "$OUT/sources.txt"
"$JAVAC" -source 8 -target 8 -Xlint:-options -cp "$PLATFORM" -d "$OUT/classes" @"$OUT/sources.txt"

echo "==> Dexing"
"$BT/d8" --release --lib "$PLATFORM" --min-api 26 --output "$OUT" $(find "$OUT/classes" -name '*.class')

echo "==> Packaging dex"
python3 - "$OUT/base.apk" "$OUT/classes.dex" <<'PY'
import sys, zipfile
apk, dex = sys.argv[1], sys.argv[2]
with zipfile.ZipFile(apk, 'a', zipfile.ZIP_DEFLATED) as z:
    z.write(dex, 'classes.dex')
PY

echo "==> Aligning and signing"
"$BT/zipalign" -f 4 "$OUT/base.apk" "$OUT/aligned.apk"
KS="$ROOT/android/ovo-release.keystore"
if [ ! -f "$KS" ]; then
  "$KEYTOOL" -genkeypair -v -keystore "$KS" -alias ovo -keyalg RSA -keysize 2048 -validity 10000 \
    -storepass android -keypass android -dname "CN=0vo, OU=0vo, O=0vo, L=, S=, C=US" >/dev/null 2>&1
fi
"$BT/apksigner" sign --ks "$KS" --ks-key-alias ovo --ks-pass pass:android --key-pass pass:android \
  --out "$DIST/0vo-$VERSION.apk" "$OUT/aligned.apk"
"$BT/apksigner" verify --print-certs "$DIST/0vo-$VERSION.apk" | head -5

echo "==> APK: $DIST/0vo-$VERSION.apk ($(du -h "$DIST/0vo-$VERSION.apk" | cut -f1))"
