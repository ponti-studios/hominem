const { defineModulePlugin } = require('../../plugins/defineModulePlugin');

// HominemAuth lives in this repo as a standalone Swift package (no Expo dependency, reusable by other
// apps). This module is only the Expo adapter, so it owns attaching that package to its pod.
module.exports = defineModulePlugin({
  name: 'hominem-auth-bridge',
  swiftPackages: [
    {
      pod: 'HominemAuthBridge',
      product: 'HominemAuth',
      localPath: '../../../../packages/hominem-auth',
    },
  ],
});
