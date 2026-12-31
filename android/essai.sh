#!/bin/bash
# Essai sur un téléphone virtuel : ouvre l'application et garde des captures et le journal.
mkdir -p essai
adb install -r app-release.apk | tee essai/installation.txt
adb logcat -c
adb shell am start -W -n be.tisombre.launcher/.MainActivity | tee essai/ouverture.txt
sleep 25; adb exec-out screencap -p > essai/1.png
adb shell dumpsys package com.google.android.webview | grep -m1 versionName > essai/webview.txt
sleep 45; adb exec-out screencap -p > essai/2.png
adb shell input keyevent BACK; sleep 3; adb exec-out screencap -p > essai/3.png
adb shell input keyevent BACK; sleep 3; adb exec-out screencap -p > essai/4.png
adb logcat -d | grep -iE "tisombre|chromium|AndroidRuntime" | tail -150 > essai/journal.txt
exit 0
