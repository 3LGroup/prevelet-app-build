#!/usr/bin/env bash
#
# Put IWOWN's iOS SDK (BLEMidAutumn.framework, for the B9 band) into the local Expo module so
# the iOS build links it. Run from the repository root, after `expo prebuild` and before
# `pod install` (codemagic.yaml, .github/workflows/testflight.yml).
#
# The framework is IWOWN's, shared with 3Lines for integration (Iwown V WhatsApp, 19 Oct 2026,
# iwown_ble_demo_ios_260622). It is kept in vendor/iwown in the PRIVATE repository only:
# vendor/ is not in scripts/release-ios.mjs APP_PATHS, so it never reaches the public build
# copy. A build without it still succeeds: modules/iwown-band compiles a stub and the B9 is
# switched off in that build.
#
# The binary was checked when added (29 Nov 2026): static archive, arm64 only, no bitcode,
# minimum iOS 15.0 / 15.6 — none of the App Store problems the Veepoo SDK had.
set -euo pipefail

SRC="vendor/iwown"
DEST="modules/iwown-band/ios/Frameworks"

if [ "${EAS_BUILD_PLATFORM:-ios}" = "android" ]; then
  echo "[iwown-sdk] android build — nothing to copy."
  exit 0
fi

if ! ls "$SRC"/*.framework >/dev/null 2>&1; then
  echo "[iwown-sdk] $SRC not present (public build copy?) — the B9 is switched off in this build."
  exit 0
fi

mkdir -p "$DEST"
rm -rf "$DEST"/*.framework
cp -R "$SRC"/*.framework "$DEST"/
echo "[iwown-sdk] copied: $(ls "$DEST")"
