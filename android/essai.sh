#!/bin/bash
# Essai sur un téléphone virtuel : ouvre l'application, installe, lance puis désinstalle un vrai jeu.
P=be.tisombre.launcher; mkdir -p essai
adb install -r release/app-release.apk | tail -1 > essai/resultat.txt
adb shell am start -W -n $P/.MainActivity >> essai/resultat.txt; sleep 15; adb exec-out screencap -p > essai/1.png
adb uninstall $P; adb install -r debug/app-debug.apk | tail -1 >> essai/resultat.txt
adb shell appops set $P REQUEST_INSTALL_PACKAGES allow
adb logcat -c; adb shell am start -W -n $P/.MainActivity; sleep 15
adb forward tcp:9333 localabstract:webview_devtools_remote_$(adb shell pidof $P | tr -d '\r')
timeout 400 node android/essai.js >> essai/resultat.txt 2>&1
adb logcat -d | grep -iE " E AndroidRuntime|FATAL|tisombre.*(Exception|Error)|CONSOLE" | tail -60 > essai/journal.txt
exit 0
