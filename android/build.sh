#!/usr/bin/env bash
# Builds the Android app with the Android SDK alone: no Gradle, no dependencies. Prints where the .apk is.
#   android/build.sh             to try: can be inspected, and pointed at a dev server
#                                (another app than the release, dev.twenty3p.itqaan.debug, so that a phone can have both)
#   android/build.sh release     to give to others: signed with ~/keys/itqaan-upload.jks, whose password it asks for
# Every build has a higher number than the one before, and says which commit it is of.
set -euo pipefail
cd "$(dirname "$0")"
SDK=${ANDROID_HOME:-$HOME/Android/Sdk}
B=$SDK/build-tools/36.0.0
JAR=$SDK/platforms/android-36/android.jar
OUT=dist # git-ignored
MODE=${1:-debug}
[ "$MODE" = debug ] || [ "$MODE" = release ] || { echo "debug or release?" >&2; exit 1; }
VERSION=0.3
CODE=$(($(date +%s) / 60))
NAME="$VERSION ($CODE, $(git rev-parse --short HEAD)$([ -z "$(git status --porcelain .)" ] || echo +))" # +: with changes not committed
if [ "$MODE" = release ]; then
	KEYSTORE=${KEYSTORE:-$HOME/keys/itqaan-upload.jks}
	[ -f "$KEYSTORE" ] || { echo "No keystore at $KEYSTORE" >&2; exit 1; }
else
	KEYSTORE=${KEYSTORE:-$HOME/.android/itqaan-debug.keystore}
	export KEYPASS=${KEYPASS:-android}
fi
mkdir -p "$OUT"
find "$OUT" -mindepth 1 -maxdepth 1 ! -name 'itqaan-*.apk' -exec rm -r {} + # what a failed build left
mkdir -p "$OUT/res/drawable-nodpi" "$OUT/classes" "$(dirname "$KEYSTORE")"
cp ../public/icons/icon-maskable-512.png "$OUT/res/drawable-nodpi/front.png"
"$B/aapt2" compile --dir res -o "$OUT/a.zip"
"$B/aapt2" compile --dir "$OUT/res" -o "$OUT/b.zip"
cp AndroidManifest.xml "$OUT/AndroidManifest.xml"
ID=()
[ ! -d assets ] || ID+=(-A assets) # git-ignored: the file Google may ask for, to prove whose app this is
if [ "$MODE" = debug ]; then
	ID+=(--debug-mode --rename-manifest-package dev.twenty3p.itqaan.debug)
	sed -i 's/usesCleartextTraffic="false"/usesCleartextTraffic="true"/; s|android:label="@string/name"|android:label="Itqaan debug"|' "$OUT/AndroidManifest.xml"
fi
"$B/aapt2" link -o "$OUT/a.apk" -I "$JAR" --manifest "$OUT/AndroidManifest.xml" --java "$OUT/gen" --version-code "$CODE" --version-name "$NAME" "${ID[@]}" "$OUT/a.zip" "$OUT/b.zip"
javac -Xlint:-options -source 17 -target 17 -classpath "$JAR" -d "$OUT/classes" $(find src "$OUT/gen" -name '*.java') 2> >(grep -v 'bootstrap\|deprecat\|Recompile\|^1 warning\|system modules' >&2)
java -cp "$B/lib/d8.jar" com.android.tools.r8.D8 --min-api 29 --lib "$JAR" --output "$OUT" $(find "$OUT/classes" -name '*.class')
(cd "$OUT" && python3 -c "import zipfile; zipfile.ZipFile('a.apk', 'a', zipfile.ZIP_DEFLATED).write('classes.dex')")
"$B/zipalign" -f 4 "$OUT/a.apk" "$OUT/b.apk"
if [ ! -f "$KEYSTORE" ]; then
	keytool -genkeypair -keystore "$KEYSTORE" -storepass:env KEYPASS -alias itqaan -keyalg RSA -validity 10000 -dname CN=itqaan
fi
java -jar "$B/lib/apksigner.jar" sign --ks "$KEYSTORE" $([ -z "${KEYPASS:-}" ] || echo --ks-pass env:KEYPASS) --out "$OUT/itqaan-$MODE.apk" "$OUT/b.apk"
find "$OUT" -mindepth 1 -maxdepth 1 ! -name 'itqaan-*.apk' -exec rm -r {} +
realpath "$OUT/itqaan-$MODE.apk"
