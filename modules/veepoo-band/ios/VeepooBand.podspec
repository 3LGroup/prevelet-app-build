Pod::Spec.new do |s|
  s.name           = 'VeepooBand'
  s.version        = '1.0.0'
  s.summary        = 'VB10 (MF91 PRO, Veepoo/HBand) BLE band native module for Prevelet'
  s.description    = 'Wraps the Veepoo iOS BLE SDK behind the VeepooBandModule Expo module.'
  s.author         = '3Lines'
  s.homepage       = 'https://github.com/HBandSDK/iOS_Ble_SDK'
  s.platforms      = { :ios => '15.1' }
  s.source         = { git: '' }
  s.static_framework = true

  s.dependency 'ExpoModulesCore'
  # VeepooBleSDK uses these internally (DB layer + JSON model mapping) — the SDK's own
  # demo Podfile declares them, so they must be provided or linking fails with undefined
  # symbols (FMDatabase, MJExtension categories).
  s.dependency 'FMDB'
  s.dependency 'MJExtension'
  # Nordic firmware path (the VB10 is an nRF54L15); the demo Podfile marks it
  # "NRF required".
  s.dependency 'iOSMcuManagerLibrary'

  # Compile ONLY this module's own source (top-level of ios/), never the vendored
  # frameworks' headers under Frameworks/.
  s.source_files = '*.{h,m,mm,swift}'

  # Veepoo SDK binaries. Fetched into ./Frameworks/ by scripts/ci/fetch-veepoo-ios-sdk.sh
  # (VeepooBleSDK, ABParTool, DFUnits, GRDFUSDK, JLDialUnit, JL_BLEKit, ZipZap).
  s.vendored_frameworks = 'Frameworks/*.framework'

  # System frameworks the Veepoo SDK + its bundled deps (DFU / media / telephony) link
  # against. Over-listing is harmless; missing one causes an "Undefined symbols" link error.
  s.frameworks = 'CoreBluetooth', 'Foundation', 'UIKit', 'Security',
                 'SystemConfiguration', 'CoreTelephony', 'AVFoundation',
                 'CoreLocation', 'ExternalAccessory', 'MediaPlayer',
                 'AudioToolbox', 'CoreAudio'
  s.libraries  = 'sqlite3', 'z', 'c++', 'iconv'

  s.pod_target_xcconfig = {
    'DEFINES_MODULE' => 'YES',
    'SWIFT_COMPILATION_MODE' => 'wholemodule'
  }
end
