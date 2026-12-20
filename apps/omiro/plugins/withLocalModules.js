const fs = require('node:fs');
const path = require('node:path');

const MODULES_DIR = path.join(__dirname, '..', 'modules');

// Every module that ships an app.plugin.js is applied, with no list to keep in step.
function localModulePlugins() {
  return fs
    .readdirSync(MODULES_DIR, { withFileTypes: true })
    .filter((entry) => entry.isDirectory())
    .map((entry) => path.join(MODULES_DIR, entry.name, 'app.plugin.js'))
    .filter((file) => fs.existsSync(file))
    .sort()
    .map((file) => require(file));
}

function withLocalModules(config) {
  return localModulePlugins().reduce((next, plugin) => plugin(next), config);
}

module.exports = withLocalModules;
module.exports.localModulePlugins = localModulePlugins;
