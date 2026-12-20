const { defineModulePlugin } = require('../../plugins/defineModulePlugin');

// Two-way sync with Apple Reminders. The query schemes let the app check for and open the Reminders app.
module.exports = defineModulePlugin({
  name: 'reminders',
  infoPlist: {
    NSRemindersFullAccessUsageDescription:
      'Allow Omiro to read and write your reminders so tasks stay in sync with Apple Reminders.',
    LSApplicationQueriesSchemes: ['x-apple-reminderkit', 'x-apple-reminder'],
  },
});
