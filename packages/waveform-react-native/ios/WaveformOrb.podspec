Pod::Spec.new do |s|
  s.name           = 'WaveformOrb'
  s.version        = '0.1.0'
  s.summary        = 'React Native binding for the Waveform voice orb'
  s.description    = 'An Expo module that exposes WaveformUI SpectrumOrbView and WaveformCore audio analysis to React Native.'
  s.author         = 'Charles Ponti'
  s.homepage       = 'https://github.com/ponti-studios/hominem'
  s.license        = { :type => 'MIT' }
  s.platforms      = { :ios => '18.0' }
  s.source         = { :git => 'https://github.com/ponti-studios/hominem.git', :tag => s.version.to_s }
  s.static_framework = true

  s.dependency 'ExpoModulesCore'

  s.pod_target_xcconfig = {
    'DEFINES_MODULE' => 'YES',
    'SWIFT_INCLUDE_PATHS' => '$(inherited) $(PODS_CONFIGURATION_BUILD_DIR)',
  }

  s.source_files = "**/*.{h,m,mm,swift}"
  s.swift_version = '5.0'
end
