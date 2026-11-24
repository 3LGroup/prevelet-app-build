#!/usr/bin/env bash
#
# Fetch the Veepoo (HBand) iOS SDK frameworks into the local Expo module so the iOS
# build can link them. The frameworks are large vendor binaries, so they are NOT
# committed to git — this script materializes them on the build machine instead.
#
# WHERE IT RUNS: the TestFlight workflow (.github/workflows/testflight.yml, step
# "Fetch Veepoo SDK", before pod install), or by hand on a Mac before opening Xcode.
# Run from the repository root.
#
# Idempotent: skips if the frameworks are already present.
set -euo pipefail

DEST="modules/veepoo-band/ios/Frameworks"
SDK_REPO="https://github.com/HBandSDK/iOS_Ble_SDK"   # public, Veepoo's own
# Frameworks the Veepoo demo app embeds (core + chip-vendor + open-source deps).
SRC_SUBDIR="iOS_sdk_source/Demo/VeepooBleSDKDemo/VeepooBleSDKDemo"

# Only needed for iOS builds. On EAS, EAS_BUILD_PLATFORM is "ios" or "android".
if [ "${EAS_BUILD_PLATFORM:-ios}" = "android" ]; then
  echo "[veepoo-sdk] android build — nothing to fetch."
  exit 0
fi

mkdir -p "$DEST"
if ls "$DEST"/*.framework >/dev/null 2>&1; then
  echo "[veepoo-sdk] frameworks already present in $DEST — skipping."
  exit 0
fi

TMP="$(mktemp -d)"
trap 'rm -rf "$TMP"' EXIT
echo "[veepoo-sdk] cloning $SDK_REPO …"
git clone --depth 1 "$SDK_REPO" "$TMP/veepoo"

echo "[veepoo-sdk] copying frameworks → $DEST"
cp -R "$TMP/veepoo/$SRC_SUBDIR"/*.framework "$DEST"/

# Apple refuses any binary that still carries bitcode (ITMS-90482; GRDFUSDK ships with it),
# so strip it from every framework binary. A binary without bitcode is left as it is.
if command -v xcrun >/dev/null 2>&1; then
  for fw in "$DEST"/*.framework; do
    bin="$fw/$(basename "$fw" .framework)"
    [ -f "$bin" ] || continue
    xcrun bitcode_strip -r "$bin" -o "$bin" && echo "[veepoo-sdk] bitcode stripped: $(basename "$fw")"
  done
fi

echo "[veepoo-sdk] done:"
ls -d "$DEST"/*.framework
