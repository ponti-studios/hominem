const { defineModulePlugin } = require('../../plugins/defineModulePlugin');

// On-device chat answers questions about the user's schedule from their calendar.
module.exports = defineModulePlugin({
  name: 'on-device-ai',
  infoPlist: {
    NSCalendarsFullAccessUsageDescription:
      'Allow Omiro to read your calendar so on-device chat can answer questions about your schedule.',
  },
});
