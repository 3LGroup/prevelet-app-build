#!/usr/bin/env bash
#
# Fetch Veepoo's Android SDK (HBandSDK/Android_Ble_SDK, public, Apache-2.0) into the local Expo
# module, so the Android build can compile and ship it. Vendor binaries are NOT committed.
# Pinned to one commit, so a later SDK release never changes a build by surprise.
#
# WHERE IT RUNS: .github/workflows/android.yml, before Gradle; or by hand before
# `npx expo run:android`. Run from the repository root. Idempotent.
set -euo pipefail

COMMIT="2ea6d1db48dd738e480157047fb4b10193948db0"   # master, 2 Dec 2026 (vpprotocol 2.3.98.15)
BASE="https://raw.githubusercontent.com/HBandSDK/Android_Ble_SDK/$COMMIT/android_sdk_source"
DEST="modules/veepoo-band/android/libs"
FILES=(
  jar_core/vpprotocol-2.3.98.15.aar
  jar_core/vpbluetooth-1.20.aar
  jar_core/JL_Watch_V1.13.1_11214-release.aar
  jar_core/jl_rcsp_V0.7.2_527-release.aar
  jar_core/jl_bt_ota_V1.10.0_10931-release.aar
  jar_core/BmpConvert_V1.6.0_10604-release.aar
  jar_core/abpartool-release.aar
  jar_base/gson-2.2.4.jar
  jar_base/libcomx-0.5.jar
)

mkdir -p "$DEST"
for f in "${FILES[@]}"; do
  out="$DEST/$(basename "$f")"
  if [ -s "$out" ]; then continue; fi
  echo "[veepoo-android] $f"
  curl -sfL --retry 3 "$BASE/$f" -o "$out"
done
ls -la "$DEST"
