#!/usr/bin/env bash
# Builds the test app with the Android SDK alone: no Gradle, no dependencies. Prints where the .apk is.
set -euo pipefail
cd "$(dirname "$0")"
SDK=${ANDROID_HOME:-$HOME/Android/Sdk}
B=$SDK/build-tools/36.0.0
JAR=$SDK/platforms/android-36/android.jar
OUT=dist # git-ignored
KEY=$HOME/.android/itqaan-pocket.keystore
rm -rf "$OUT"
mkdir -p "$OUT/classes" "$(dirname "$KEY")"
"$B/aapt2" link -o "$OUT/a.apk" -I "$JAR" --manifest AndroidManifest.xml
javac -nowarn -source 17 -target 17 -classpath "$JAR" -d "$OUT/classes" src/dev/itqaan/pocket/*.java 2> >(grep -v 'bootstrap\|system modules\|^1 warning\|deprecat\|Recompile' >&2)
java -cp "$B/lib/d8.jar" com.android.tools.r8.D8 --min-api 29 --lib "$JAR" --output "$OUT" $(find "$OUT/classes" -name '*.class')
(cd "$OUT" && python3 -c "import zipfile; zipfile.ZipFile('a.apk', 'a').write('classes.dex')")
"$B/zipalign" -f 4 "$OUT/a.apk" "$OUT/b.apk"
[ -f "$KEY" ] || keytool -genkeypair -keystore "$KEY" -storepass android -alias test -keyalg RSA -validity 10000 -dname CN=test
java -jar "$B/lib/apksigner.jar" sign --ks "$KEY" --ks-pass pass:android --out "$OUT/itqaan-pocket.apk" "$OUT/b.apk"
rm -r "$OUT/a.apk" "$OUT/b.apk" "$OUT/classes"
realpath "$OUT/itqaan-pocket.apk"
