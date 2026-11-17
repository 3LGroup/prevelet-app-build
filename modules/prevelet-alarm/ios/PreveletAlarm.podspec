Pod::Spec.new do |s|
  s.name           = 'PreveletAlarm'
  s.version        = '1.0.0'
  s.summary        = 'Wake-up alarm for the Sleep screen through Apple AlarmKit (iOS 26+).'
  s.description    = s.summary
  s.author         = '3Lines'
  s.homepage       = 'https://github.com/3LGroup/vitala-mobile'
  s.license        = { :type => 'Proprietary' }
  s.platforms      = { :ios => '15.1' }
  s.source         = { git: '' }
  s.static_framework = true
  s.dependency 'ExpoModulesCore'
  # AlarmKit exists only on iOS 26+: link it weakly so older iPhones still launch.
  s.weak_frameworks = 'AlarmKit'
  s.pod_target_xcconfig = { 'DEFINES_MODULE' => 'YES' }
  s.source_files = '**/*.{h,m,mm,swift}'
end
