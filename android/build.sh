#!/usr/bin/env bash
# Builds the Android app with the Android SDK alone: no Gradle, no dependencies. Prints where the .apk is.
#   android/build.sh             to try: can be inspected, and pointed at a dev server
#   KEYSTORE=… KEYPASS=… android/build.sh release
set -euo pipefail
cd "$(dirname "$0")"
SDK=${ANDROID_HOME:-$HOME/Android/Sdk}
B=$SDK/build-tools/36.0.0
JAR=$SDK/platforms/android-36/android.jar
OUT=dist # git-ignored
MODE=${1:-debug}
KEYSTORE=${KEYSTORE:-$HOME/.android/itqaan-debug.keystore}
export KEYPASS=${KEYPASS:-android}
rm -rf "$OUT"
mkdir -p "$OUT/res/drawable-nodpi" "$OUT/classes" "$(dirname "$KEYSTORE")"
cp ../public/icons/icon-maskable-512.png "$OUT/res/drawable-nodpi/front.png"
"$B/aapt2" compile --dir res -o "$OUT/a.zip"
"$B/aapt2" compile --dir "$OUT/res" -o "$OUT/b.zip"
"$B/aapt2" link -o "$OUT/a.apk" -I "$JAR" --manifest AndroidManifest.xml --java "$OUT/gen" $([ "$MODE" = release ] || echo --debug-mode) "$OUT/a.zip" "$OUT/b.zip"
javac -Xlint:-options -source 17 -target 17 -classpath "$JAR" -d "$OUT/classes" $(find src "$OUT/gen" -name '*.java') 2> >(grep -v 'bootstrap\|deprecat\|Recompile\|^1 warning\|system modules' >&2)
java -cp "$B/lib/d8.jar" com.android.tools.r8.D8 --min-api 29 --lib "$JAR" --output "$OUT" $(find "$OUT/classes" -name '*.class')
(cd "$OUT" && python3 -c "import zipfile; zipfile.ZipFile('a.apk', 'a', zipfile.ZIP_DEFLATED).write('classes.dex')")
"$B/zipalign" -f 4 "$OUT/a.apk" "$OUT/b.apk"
if [ ! -f "$KEYSTORE" ]; then
	[ "$MODE" = debug ] || { echo "No keystore at $KEYSTORE" >&2; exit 1; }
	keytool -genkeypair -keystore "$KEYSTORE" -storepass:env KEYPASS -alias itqaan -keyalg RSA -validity 10000 -dname CN=itqaan
fi
java -jar "$B/lib/apksigner.jar" sign --ks "$KEYSTORE" --ks-pass env:KEYPASS --out "$OUT/itqaan-$MODE.apk" "$OUT/b.apk"
find "$OUT" -mindepth 1 -maxdepth 1 ! -name 'itqaan-*.apk' -exec rm -r {} +
realpath "$OUT/itqaan-$MODE.apk"
