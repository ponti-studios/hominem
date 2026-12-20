#!/usr/bin/env node
// The App ID capabilities Apple must have for the local modules in this app, as JSON. This is the
// input a sync against the App Store Connect API compares with the live App ID, so a module that
// needs a capability can never ship before the portal has it.
const { localModulePlugins } = require('../plugins/withLocalModules');

const byModule = Object.fromEntries(
  localModulePlugins().map((plugin) => [plugin.moduleName, plugin.appIdCapabilities]),
);
const all = [...new Set(Object.values(byModule).flat())].sort();
process.stdout.write(`${JSON.stringify({ capabilities: all, byModule }, null, 2)}\n`);
