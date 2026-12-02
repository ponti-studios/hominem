const { withXcodeProject } = require('expo/config-plugins');
const { distributionCertificateSha1 } = require('../config/ios-signing.json');

// Pin the EAS-managed distribution certificate. The Mac can have another
// Apple Distribution identity for the same team; Xcode otherwise picks that one.
module.exports = function withDistributionIdentity(config) {
  return withXcodeProject(config, (result) => {
    const configurations = result.modResults.pbxXCBuildConfigurationSection();
    for (const value of Object.values(configurations)) {
      if (value && typeof value === 'object' && value.name === 'Release' && value.buildSettings) {
        value.buildSettings['"CODE_SIGN_IDENTITY[sdk=iphoneos*]"'] = distributionCertificateSha1;
      }
    }
    return result;
  });
};
