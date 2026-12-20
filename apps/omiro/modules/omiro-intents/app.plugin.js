const { defineModulePlugin } = require('../../plugins/defineModulePlugin');

// Siri and Shortcuts actions that open Omiro.
module.exports = defineModulePlugin({
  name: 'omiro-intents',
  appIdCapabilities: ['SIRI'],
  entitlements: {
    'com.apple.developer.siri': true,
  },
});
