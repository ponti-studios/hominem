const { defineModulePlugin } = require('../../plugins/defineModulePlugin');

// Shared with Thames so the speech model is downloaded once. Must match `speechAppGroup` in
// ios/SpeechModel.swift. The microphone string stays in app.config.js: expo-audio records with it too.
module.exports = defineModulePlugin({
  name: 'voice-transcriber',
  appIdCapabilities: ['APP_GROUPS'],
  entitlements: {
    'com.apple.security.application-groups': ['group.io.ponti.speech'],
  },
  infoPlist: {
    NSSpeechRecognitionUsageDescription:
      'Allow Omiro to transcribe recorded voice notes into text on your device.',
  },
});
