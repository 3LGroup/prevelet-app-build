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

# Make the vendor binaries acceptable to App Store processing (build 261 uploaded but was
# never processed):
#   - bitcode out (ITMS-90482; GRDFUSDK ships with it);
#   - only the arm64 slice: five frameworks still carry 32-bit armv7/armv7s and DFUnits an
#     arm64e slice, which App Store processing refuses;
#   - MinimumOSVersion raised to the app's own (15.1); some say 6.0 or 8.0.
if command -v xcrun >/dev/null 2>&1; then
  for fw in "$DEST"/*.framework; do
    name="$(basename "$fw" .framework)"
    bin="$fw/$name"
    [ -f "$bin" ] || continue
    if lipo -info "$bin" 2>/dev/null | grep -q "Architectures in the fat file"; then
      lipo "$bin" -thin arm64 -output "$bin.arm64"
      mv "$bin.arm64" "$bin"
    fi
    # bitcode_strip fails on a binary with no bitcode in it (DFUnits, JL_BLEKit): nothing to strip.
    if xcrun bitcode_strip -r "$bin" -o "$bin.nobc" 2>/dev/null; then mv "$bin.nobc" "$bin"; else rm -f "$bin.nobc"; fi
    /usr/libexec/PlistBuddy -c "Set :MinimumOSVersion 15.1" "$fw/Info.plist" 2>/dev/null       || /usr/libexec/PlistBuddy -c "Add :MinimumOSVersion string 15.1" "$fw/Info.plist"
    rm -rf "$fw/_CodeSignature"
    echo "[veepoo-sdk] $name: $(lipo -archs "$bin" 2>/dev/null || echo static), min iOS 15.1, no bitcode"
  done
fi

echo "[veepoo-sdk] done:"
ls -d "$DEST"/*.framework
