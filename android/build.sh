#!/usr/bin/env bash
# Builds deliverables/Dayfly.apk from app/dist with the Android SDK tools directly (no Gradle).
# OUT=path DEBUG=1 builds an inspectable version for the test script.
# Needs: Android SDK build-tools + a platform, and Android Studio's bundled JDK. Run from Git Bash.
set -euo pipefail
OUT="$(realpath -m "${OUT:-$(dirname "$0")/../deliverables/Dayfly.apk}")"
cd "$(dirname "$0")"
SDK="${ANDROID_HOME:-$(cygpath -u "$LOCALAPPDATA")/Android/Sdk}"
JDK="${DAYFLY_JDK:-/c/Program Files/Android/Android Studio/jbr}"
BT="$(ls -d "$SDK"/build-tools/* | sort -V | tail -1)"
JAR="$(ls "$SDK"/platforms/*/android.jar | sort -V | tail -1)"
[ -f ../app/dist/index.html ] || { echo "Run 'npm run build' first."; exit 1; }
rm -rf build && mkdir -p build/{classes,gen,assets,dex}
cp -r ../app/dist build/assets/www
for d in mdpi:48 hdpi:72 xhdpi:96 xxhdpi:144 xxxhdpi:192; do
  mkdir -p "build/res/mipmap-${d%%:*}"; cp "../brand/android/ic_launcher_${d##*:}.png" "build/res/mipmap-${d%%:*}/ic_launcher.png"
done
cp -r res/* build/res/
"$BT/aapt2.exe" compile --dir build/res -o build/res.zip
"$BT/aapt2.exe" link -o build/base.apk -I "$(cygpath -w "$JAR")" --manifest AndroidManifest.xml --java build/gen ${DEBUG:+--debug-mode} \
  build/res.zip
"$JDK/bin/javac.exe" -nowarn --release 17 -cp "$(cygpath -w "$JAR")" -d build/classes $(find src build/gen -name '*.java')
"$JDK/bin/java.exe" -Xmx512m -cp "$(cygpath -w "$BT/lib/d8.jar")" com.android.tools.r8.D8 --min-api 29 --release \
  --lib "$(cygpath -w "$JAR")" --output build/dex $(find build/classes -name '*.class')
# Assets are added with jar, stored uncompressed: aapt2 on Windows writes backslashes into asset paths, which Android cannot open.
"$JDK/bin/jar.exe" -uf0 build/base.apk -C build/dex classes.dex -C build assets
"$BT/zipalign.exe" -f -p 4 build/base.apk build/aligned.apk
# A local debug key: fine for installing on your own phone, not for the Play Store.
KS=debug.keystore
[ -f $KS ] || "$JDK/bin/keytool.exe" -genkeypair -keystore $KS -storepass android -keypass android -alias dayfly \
  -keyalg RSA -keysize 2048 -validity 10000 -dname "CN=Dayfly Debug" >/dev/null 2>&1
mkdir -p "$(dirname "$OUT")"
"$JDK/bin/java.exe" -Xmx512m -jar "$(cygpath -w "$BT/lib/apksigner.jar")" sign --ks $KS --ks-pass pass:android --out "$OUT" build/aligned.apk
"$JDK/bin/java.exe" -Xmx256m -jar "$(cygpath -w "$BT/lib/apksigner.jar")" verify --verbose "$OUT" | head -4
rm -f "$OUT.idsig"; ls -la "$OUT"
