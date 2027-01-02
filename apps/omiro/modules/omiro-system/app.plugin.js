const { defineModulePlugin } = require('../../plugins/defineModulePlugin');

// Home-screen quick actions, and web links that open in the app (the web side is
// apps/web/app/routes/apple-app-site-association.ts). The quick action types must match the ones OmiroSystemAppDelegateSubscriber handles.
module.exports = defineModulePlugin({
  name: 'omiro-system',
  appIdCapabilities: ['ASSOCIATED_DOMAINS'],
  entitlements: {
    'com.apple.developer.associated-domains': ['applinks:omiro.ponti.io'],
  },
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
