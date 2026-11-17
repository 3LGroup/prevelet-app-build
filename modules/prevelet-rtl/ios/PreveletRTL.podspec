Pod::Spec.new do |s|
  s.name           = 'PreveletRTL'
  s.version        = '1.0.0'
  s.summary        = 'Mirrors UIKit and SwiftUI chrome (tab bar, native controls) for Arabic.'
  s.description    = s.summary
  s.author         = '3Lines'
  s.homepage       = 'https://github.com/3LGroup/vitala-mobile'
  s.license        = { :type => 'Proprietary' }
  s.platforms      = { :ios => '15.1' }
  s.source         = { git: '' }
  s.static_framework = true
  s.dependency 'ExpoModulesCore'
  s.pod_target_xcconfig = { 'DEFINES_MODULE' => 'YES' }
  s.source_files = '**/*.{h,m,mm,swift}'
end
