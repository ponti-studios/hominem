const { defineModulePlugin } = require('../../plugins/defineModulePlugin');

// Read-only body weight and workouts from Apple Health. Omiro never writes to Health.
module.exports = defineModulePlugin({
  name: 'omiro-health',
  appIdCapabilities: ['HEALTHKIT'],
  entitlements: {
    'com.apple.developer.healthkit': true,
    'com.apple.developer.healthkit.access': [],
  },
  infoPlist: {
    NSHealthShareUsageDescription:
      'Allow Omiro to read your weight and workouts from Apple Health so they appear with your other health records. Omiro never writes to Health.',
  },
});
