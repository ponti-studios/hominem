Pod::Spec.new do |s|
  s.name           = 'OmiroMaps'
  s.version        = '1.0.0'
  s.summary        = 'Apple Maps search, snapshots and the Places map for Omiro'
  s.description    = 'Local Expo module using MapKit for place search, map previews and the Places map.'
  s.author         = 'chase bridges'
  s.homepage       = 'https://github.com/hackefeller/hominem'
  s.license        = { :type => 'ISC' }
  s.platforms      = {
    :ios => '26.0'
  }
  s.source         = { :git => 'https://github.com/hackefeller/hominem.git', :tag => s.version.to_s }
  s.static_framework = true

  s.dependency 'ExpoModulesCore'

  s.pod_target_xcconfig = {
    'DEFINES_MODULE' => 'YES',
  }

  s.source_files = "**/*.{h,m,mm,swift,hpp,cpp}"
end
