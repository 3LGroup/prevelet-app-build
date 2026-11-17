# Switch the app target (only) to manual signing with the CI distribution
# identity and App Store profile. Used by .github/workflows/testflight.yml after
# `pod install`.
#
# Passing these as global xcodebuild settings would also hit the Pods targets,
# which cannot take a provisioning profile — so they go on the app target here.
#
# Usage: ruby manual-signing.rb <path/to/App.xcodeproj>
# Env:   APPLE_TEAM_ID, SIGN_IDENTITY, PROFILE_NAME

require 'xcodeproj'

project_path = ARGV.fetch(0)
team = ENV.fetch('APPLE_TEAM_ID')
identity = ENV.fetch('SIGN_IDENTITY')
profile = ENV.fetch('PROFILE_NAME')

project = Xcodeproj::Project.open(project_path)
apps = project.native_targets.select { |t| t.product_type == 'com.apple.product-type.application' }
abort "No application target in #{project_path}" if apps.empty?

apps.each do |target|
  target.build_configurations.each do |config|
    s = config.build_settings
    s['CODE_SIGN_STYLE'] = 'Manual'
    s['DEVELOPMENT_TEAM'] = team
    s['CODE_SIGN_IDENTITY'] = identity
    s['CODE_SIGN_IDENTITY[sdk=iphoneos*]'] = identity
    s['PROVISIONING_PROFILE_SPECIFIER'] = profile
    s['PROVISIONING_PROFILE_SPECIFIER[sdk=iphoneos*]'] = profile
    s.delete('PROVISIONING_PROFILE')
  end
  puts "#{target.name}: manual signing, \"#{identity}\", profile \"#{profile}\""
end

# A project-level conditional identity ("iPhone Developer") must not win either.
project.build_configurations.each do |config|
  config.build_settings.delete('CODE_SIGN_IDENTITY[sdk=iphoneos*]')
end

project.save
