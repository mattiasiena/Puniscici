#!/bin/sh
# Ubuntu: apt install android-sdk-platform-23 aapt apksigner zipalign dalvik-exchange openjdk-21-jdk
set -e
: "${CHIAVE_PASS:?Imposta CHIAVE_PASS con la password di chiave.jks}"
cd "$(dirname "$0")"; J=/usr/lib/android-sdk/platforms/android-23/android.jar
rm -rf build; mkdir -p build/classi build/assets
cp -r ../index.html ../style.css ../carte.js ../app.js ../fonts build/assets/
javac -nowarn -source 8 -target 8 -bootclasspath $J -d build/classi $(find src -name '*.java')
dalvik-exchange --dex --output=build/classes.dex build/classi
aapt package -f -0 arsc -M AndroidManifest.xml -S res -A build/assets -I $J -F build/a.apk
(cd build && aapt add a.apk classes.dex)
zipalign -f 4 build/a.apk build/b.apk
# chiave.jks non è nel repository. Va conservata: serve la stessa per aggiornare l'app già installata.
[ -f chiave.jks ] || keytool -genkeypair -keystore chiave.jks -storepass:env CHIAVE_PASS -alias gioco -keyalg RSA -keysize 2048 -validity 10000 -dname "CN=Puniscimi"
apksigner sign --ks chiave.jks --ks-pass env:CHIAVE_PASS --out ../Puniscimi.apk build/b.apk
rm -rf build ../Puniscimi.apk.idsig
