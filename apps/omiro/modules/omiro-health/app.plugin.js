const { defineModulePlugin } = require('../../plugins/defineModulePlugin');

// Body weight and workouts from Apple Health. Reads by default; writes only what the user chooses to save.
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
    NSHealthUpdateUsageDescription:
      'Allow Omiro to save health data you explicitly choose to add, such as a weight entry or workout. Omiro only writes to Health when you choose to save it.',
  },
});
