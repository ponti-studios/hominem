const { withEntitlementsPlist, withInfoPlist } = require('expo/config-plugins');
const { withSwiftPackage } = require('./withSwiftPackage');

// A local module owns its whole native footprint, declared next to the code that needs it:
// entitlements, Info.plist keys and the App ID capabilities the Apple side must have. Adding or
// removing a module then changes exactly one place, and the app config no longer collects keys that
// nobody can trace back to a feature.
//
// Array entitlements (app groups, keychain groups) are unioned across modules so two modules can
// share one key without the later one overwriting the earlier.
function mergeEntitlements(current, added) {
  const merged = { ...current };
  for (const [key, value] of Object.entries(added)) {
    merged[key] =
      Array.isArray(value) && Array.isArray(current[key])
        ? [...new Set([...current[key], ...value])]
        : value;
  }
  return merged;
}

/**
 * @param {object} module
 * @param {string} module.name
 * @param {Record<string, unknown>} [module.entitlements]
 * @param {Record<string, unknown>} [module.infoPlist]
 * @param {Array<{pod: string, product: string, url?: string, version?: string, revision?: string, localPath?: string}>} [module.swiftPackages]
 *   Swift packages attached to the module's own pod target.
 * @param {string[]} [module.appIdCapabilities] App Store Connect capability types, for example
 *   HEALTHKIT or APP_GROUPS. Not applied to the build; read by scripts/app-id-capabilities.js.
 */
function defineModulePlugin({
  name,
  entitlements = {},
  infoPlist = {},
  appIdCapabilities = [],
  swiftPackages = [],
}) {
  const plugin = (config) => {
    config = withEntitlementsPlist(config, (mod) => {
      mod.modResults = mergeEntitlements(mod.modResults, entitlements);
      return mod;
    });
    config = withInfoPlist(config, (mod) => {
      mod.modResults = { ...mod.modResults, ...infoPlist };
      return mod;
    });
    return swiftPackages.reduce((next, pkg) => withSwiftPackage(next, pkg), config);
  };
  plugin.moduleName = name;
  plugin.appIdCapabilities = appIdCapabilities;
  plugin.infoPlist = infoPlist;
  return plugin;
}

module.exports = { defineModulePlugin };
