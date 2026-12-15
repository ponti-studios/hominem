Pod::Spec.new do |s|
  s.name           = 'OmiroHealth'
  s.version        = '1.0.0'
  s.summary        = 'Read-only Apple Health access for Omiro: body weight and workouts'
  s.description    = 'Local Expo module that asks for read access to body weight and workouts in HealthKit and returns samples newer than a given date. It never writes to Health.'
  s.author         = 'chase bridges'
  s.homepage       = 'https://github.com/hackefeller/hominem'
  s.license        = { :type => 'ISC' }
  s.platforms      = {
    :ios => '26.0'
  }
  s.source         = { :git => 'https://github.com/hackefeller/hominem.git', :tag => s.version.to_s }
  s.static_framework = true

  s.dependency 'ExpoModulesCore'
  s.frameworks = 'HealthKit'

  s.pod_target_xcconfig = {
    'DEFINES_MODULE' => 'YES',
  }

  s.source_files = "**/*.{h,m,mm,swift,hpp,cpp}"
end
