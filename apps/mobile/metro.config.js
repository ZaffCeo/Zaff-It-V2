/**
 * Metro config — npm-workspaces aware.
 *
 * Dependencies are hoisted to the monorepo root (node_modules/), while the app
 * lives in apps/mobile. Without watchFolders/nodeModulesPaths Metro treats the
 * hoisted packages as outside the project and the dev asset server answers 500
 * for them (this is what broke the Ionicons font in the web preview).
 */
const { getDefaultConfig } = require('expo/metro-config');
const path = require('path');

const projectRoot = __dirname;
const workspaceRoot = path.resolve(projectRoot, '../..');

const config = getDefaultConfig(projectRoot);

config.watchFolders = [workspaceRoot];
config.resolver.nodeModulesPaths = [
  path.resolve(projectRoot, 'node_modules'),
  path.resolve(workspaceRoot, 'node_modules'),
];
// Resolve a package from the app first, then the hoisted copy — never from a
// nested duplicate, which would give React two copies.
config.resolver.disableHierarchicalLookup = true;

module.exports = config;
