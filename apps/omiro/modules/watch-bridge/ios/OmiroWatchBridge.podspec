Pod::Spec.new do |s|
  s.name           = 'OmiroWatchBridge'
  s.version        = '1.0.0'
  s.summary        = 'Apple Watch connectivity bridge for Omiro'
  s.description    = 'Local Expo module that owns the phone side of WatchConnectivity: commands, status snapshots, live sends and durable Watch recording delivery.'
  s.author         = 'chase bridges'
  s.homepage       = 'https://github.com/hackefeller/hominem'
  s.license        = { :type => 'ISC' }
  s.platforms      = {
    :ios => '18.0'
  }
  s.source         = { :git => 'https://github.com/hackefeller/hominem.git', :tag => s.version.to_s }
  s.static_framework = true

  s.dependency 'ExpoModulesCore'
  s.frameworks = 'WatchConnectivity'

  s.pod_target_xcconfig = {
    'DEFINES_MODULE' => 'YES',
  }

  s.source_files = "**/*.{h,m,mm,swift,hpp,cpp}"
end
