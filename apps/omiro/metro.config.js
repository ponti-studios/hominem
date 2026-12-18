const { getDefaultConfig } = require("expo/metro-config");
const path = require("node:path");

const config = getDefaultConfig(__dirname);
const authSource = path.resolve(__dirname, "../../packages/auth/src");

if (!config.resolver.assetExts.includes("wasm")) {
  config.resolver.assetExts.push("wasm");
}
const isDevelopment = process.env.APP_ENV === "development";

config.resolver.resolveRequest = (context, moduleName, platform) => {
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
