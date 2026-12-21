#!/usr/bin/env node
// Keeps Apple's App ID in step with the local modules, so a module that needs a capability can
// never ship before the portal has it.
//
//   node scripts/app-id-capabilities.js                 print what the modules declare, as JSON
//   node scripts/app-id-capabilities.js --check [--env development|production]
//                                                       compare with the live App ID, exit 1 on a gap
//   node scripts/app-id-capabilities.js --apply [--env ...]
//                                                       enable the missing ones, nothing is removed
//
// --check and --apply read ASC_KEY_ID, ASC_ISSUER_ID and ASC_KEY_PATH (the .p8 App Store Connect
// API key). Capabilities on the App ID that no module declares are only reported, never disabled.
const fs = require('node:fs');
const { localModulePlugins } = require('../plugins/withLocalModules');
const sync = require('./lib/app-id-sync');

const BUNDLE_IDS = {
  development: 'com.pontistudios.hakumi.dev',
  production: 'com.pontistudios.hakumi',
};

const byModule = Object.fromEntries(
  localModulePlugins().map((plugin) => [plugin.moduleName, plugin.appIdCapabilities]),
);
const declared = [...new Set(Object.values(byModule).flat())].sort();

function flag(name) {
  const at = process.argv.indexOf(name);
  return at === -1 ? undefined : (process.argv[at + 1] ?? true);
}

function credentials() {
  const missing = ['ASC_KEY_ID', 'ASC_ISSUER_ID', 'ASC_KEY_PATH'].filter((n) => !process.env[n]);
  if (missing.length) {
    throw new Error(`Set ${missing.join(', ')} (App Store Connect API key) to talk to Apple.`);
  }
  return {
    keyId: process.env.ASC_KEY_ID,
    issuerId: process.env.ASC_ISSUER_ID,
    privateKey: fs.readFileSync(process.env.ASC_KEY_PATH, 'utf8'),
  };
}

async function main() {
  const apply = process.argv.includes('--apply');
  if (!apply && !process.argv.includes('--check')) {
    process.stdout.write(`${JSON.stringify({ capabilities: declared, byModule }, null, 2)}\n`);
    return;
  }

  const env = flag('--env') === true ? undefined : (flag('--env') ?? 'development');
  const identifier = BUNDLE_IDS[env];
  if (!identifier) throw new Error('--env must be development or production.');

  const token = sync.signToken(credentials());
  const resource = await sync.findBundleId(token, identifier);
  const { missing, extra } = sync.planCapabilities(
    declared,
    await sync.liveCapabilities(token, resource),
  );

  console.log(`${identifier}: declared ${declared.join(', ') || 'none'}`);
  if (extra.length) console.log(`Not declared by any module (left alone): ${extra.join(', ')}`);
  if (!missing.length) {
    console.log('App ID is up to date.');
    return;
  }
  if (!apply) {
    console.log(`Missing on the App ID: ${missing.join(', ')}. Run with --apply to enable them.`);
    process.exitCode = 1;
    return;
  }
  for (const capability of missing) {
    await sync.enableCapability(token, resource, capability);
    console.log(`Enabled ${capability}`);
  }
  if (missing.includes('APP_GROUPS')) {
    console.log('APP_GROUPS is on, but assign the app group itself in the Apple developer portal.');
  }
}

main().catch((error) => {
  console.error(error.message);
  process.exitCode = 1;
});
