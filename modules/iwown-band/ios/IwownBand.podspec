Pod::Spec.new do |s|
  s.name           = 'IwownBand'
  s.version        = '1.0.0'
  s.summary        = 'IWOWN B9 BLE band native module for Prevelet'
  s.description    = 'Wraps the IWOWN iOS BLE SDK (BLEMidAutumn) behind the IwownBandModule Expo module.'
  s.author         = '3Lines'
  s.homepage       = 'https://www.iwownfit.com'
  s.platforms      = { :ios => '15.1' }
  s.source         = { git: '' }
  s.static_framework = true

  s.dependency 'ExpoModulesCore'
  # BLEMidAutumn is built against Protobuf 3.21.12 (IWOWN's demo Podfile pins it); its
  # generated messages need that runtime. Nothing else in the app uses Protobuf.
  s.dependency 'Protobuf', '3.21.12'

  # This module's own sources only (the Swift module and the Objective-C bridge), never the
  # vendored framework's headers under Frameworks/.
  s.source_files = '*.{h,m,swift}'

  # IWOWN's SDK: a static, arm64-only, bitcode-free framework (min iOS 15.0). NOT in git under
  # modules/ (that folder is published with the public build copy): it lives in vendor/iwown and
  # scripts/ci/fetch-iwown-ios-sdk.sh copies it here before pod install. Without it the bridge
  # compiles its stub and the B9 stays switched off.
  s.vendored_frameworks = 'Frameworks/*.framework'

  s.frameworks = 'CoreBluetooth', 'Foundation', 'UIKit', 'Security', 'SystemConfiguration',
                 'CoreLocation', 'AVFoundation', 'AudioToolbox', 'CoreTelephony'
  s.libraries  = 'c++', 'z', 'sqlite3'

  s.pod_target_xcconfig = {
    'DEFINES_MODULE' => 'YES',
    'SWIFT_COMPILATION_MODE' => 'wholemodule'
  }
end
