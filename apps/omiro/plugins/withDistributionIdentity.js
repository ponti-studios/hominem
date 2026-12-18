const { withXcodeProject } = require('expo/config-plugins');
const { distributionCertificateSha1 } = require('../config/ios-signing.json');

// Pin the EAS-managed Apple Distribution identity so Xcode cannot pick another one.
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
