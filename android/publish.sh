#!/usr/bin/env bash
# Puts the app that build.sh release made on GitHub, for anyone to download, and has the site's settings offer it.
# Then commit .env and deploy. Refuses an app that is not of what is committed and pushed.
set -euo pipefail
cd "$(dirname "$0")"
no() { echo "$1" >&2; exit 1; }
B=${ANDROID_HOME:-$HOME/Android/Sdk}/build-tools/36.0.0
APK=dist/itqaan-release.apk
CERT=9f0a51f0708f1fdd1232f091c5d235272859d855bf7760d14406c7fdb8b1f008 # of ~/keys/itqaan-upload.jks: phones refuse an update signed with another
[ -f "$APK" ] || no "Nothing at android/$APK: run android/build.sh release"
java -jar "$B/lib/apksigner.jar" verify --print-certs "$APK" | grep -q "SHA-256 digest: $CERT" || no "Not signed with the key of itqaan"
ABOUT=$("$B/aapt2" dump badging "$APK" | head -1)
[[ $ABOUT =~ name=\'dev\.twenty3p\.itqaan\'\ versionCode=\'([0-9]+)\'\ versionName=\'([0-9.]+)\ \([0-9]+,\ ([0-9a-f]+)(\+?)\)\' ]] || no "Not a release of itqaan: $ABOUT"
CODE=${BASH_REMATCH[1]} VERSION=${BASH_REMATCH[2]} COMMIT=${BASH_REMATCH[3]}
[ -z "${BASH_REMATCH[4]}" ] || no "Built with changes not committed: commit them, then build it again"
COMMIT=$(git rev-parse "$COMMIT^{commit}")
git diff --quiet "$COMMIT" -- src res AndroidManifest.xml build.sh ../public/icons/icon-maskable-512.png || no "The app has changed since this was built: run android/build.sh release"
git fetch -q origin master
git merge-base --is-ancestor "$COMMIT" origin/master || no "Built from a commit that is not on GitHub's master: push it first"
[ "${1:-}" != --check ] || { echo "Ready to publish: $VERSION, build $CODE"; exit; }
cp "$APK" dist/itqaan.apk
gh release create "android-$CODE" dist/itqaan.apk --repo bilalbox/itqaan --target "$COMMIT" --latest --title "Itqaan $VERSION for Android" \
	--notes "The Android app, for Android 10 or later: itqaan, with listening and reciting that go on while the phone is locked. Download itqaan.apk and open it. To update from 0.2, do the same; later versions update from their settings. Everything saved stays."
rm dist/itqaan.apk
sed -i "s/^VITE_ANDROID_BUILD=.*/VITE_ANDROID_BUILD=$CODE/" ../.env
echo "Published. To offer it in the settings, commit .env and run: pnpm run deploy"
