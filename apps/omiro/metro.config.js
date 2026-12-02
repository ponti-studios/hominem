const { getDefaultConfig } = require("expo/metro-config");
const path = require("node:path");

/** @type {import('expo/metro-config').MetroConfig} */
const config = getDefaultConfig(__dirname);
const authSource = path.resolve(__dirname, "../../packages/auth/src");
const isDevelopment = process.env.APP_ENV === "development";
const kitRoot = process.env.PONTI_RNKIT_PATH && path.resolve(process.env.PONTI_RNKIT_PATH);

if (isDevelopment && kitRoot) {
  config.watchFolders = [...(config.watchFolders || []), kitRoot];
}

config.resolver.resolveRequest = (context, moduleName, platform) => {
  if (isDevelopment && context.dev && kitRoot && context.originModulePath.startsWith(kitRoot + path.sep) && /^(react|react-native|react-native-reanimated|@shopify\/react-native-skia|@babel\/runtime)(\/|$)/.test(moduleName)) {
    return context.resolveRequest({ ...context, originModulePath: path.join(__dirname, "index.js") }, moduleName, platform);
  }
  if (isDevelopment && context.dev && kitRoot && (moduleName === "@ponti-studios/rnkit" || moduleName === "@ponti-studios/rnkit/motion")) {
    moduleName = path.join(kitRoot, "src", moduleName.endsWith("/motion") ? "motion.ts" : "index.ts");
  }
  if (isDevelopment && moduleName === "@ponti-studios/auth") {
    moduleName = path.join(authSource, "index.ts");
  } else if (isDevelopment && moduleName.startsWith("@ponti-studios/auth/")) {
    moduleName = path.join(authSource, moduleName.slice("@ponti-studios/auth/".length));
  }

  if (moduleName.endsWith(".js")) {
    try {
      return context.resolveRequest(context, moduleName, platform);
    } catch {
      return context.resolveRequest(context, moduleName.slice(0, -3), platform);
    }
  }

  return context.resolveRequest(context, moduleName, platform);
};

module.exports = config;
