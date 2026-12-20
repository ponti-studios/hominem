const { defineModulePlugin } = require('../../plugins/defineModulePlugin');

// Home-screen quick actions. The types must match the ones OmiroSystemAppDelegateSubscriber handles.
module.exports = defineModulePlugin({
  name: 'omiro-system',
  infoPlist: {
    UIApplicationShortcutItems: [
      {
        UIApplicationShortcutItemType: 'omiro.new-chat',
        UIApplicationShortcutItemTitle: 'New Chat',
        UIApplicationShortcutItemIconSymbolName: 'bubble.left',
      },
      {
        UIApplicationShortcutItemType: 'omiro.new-note',
        UIApplicationShortcutItemTitle: 'New Note',
        UIApplicationShortcutItemIconSymbolName: 'note.text',
      },
      {
        UIApplicationShortcutItemType: 'omiro.new-task',
        UIApplicationShortcutItemTitle: 'New Task',
        UIApplicationShortcutItemIconSymbolName: 'checkmark.circle',
      },
    ],
  },
});
