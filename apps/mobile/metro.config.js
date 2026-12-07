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

/*
 * ── VARIANT ROOT RESOLUTION ─────────────────────────────────────────────────
 *
 * `App.tsx` imports the bare specifier `variant-root`. Metro maps it here, at
 * *resolution* time, to one module path chosen by `APP_VARIANT`. That is the
 * whole mechanism that keeps a customer APK from containing merchant or rider
 * screens: the other two trees are never walked, so they cannot be included by
 * a forgotten branch or a stray re-export.
 *
 * An earlier version selected the root inside `App.tsx` with a ternary on
 * `APP_VARIANT` and imported all three. It looked equivalent and was not — the
 * bundler resolves every import before it folds branches, so all three trees
 * shipped. A probe found 3 of 3 foreign-role markers in the customer bundle.
 *
 * `throw` on an unknown variant, for the same reason `variant.ts` throws: a typo
 * must fail the build, not silently produce a customer app under the seller's
 * package name.
 */
const VARIANT_ROOTS = {
  customer: './src/variants/customer',
  seller: './src/variants/seller',
  rider: './src/variants/rider',
  web: './src/variants/web',
};

function resolveVariantRoot() {
  const raw = (process.env.APP_VARIANT ?? '').trim().toLowerCase() || 'customer';
  const variant = raw === 'merchant' ? 'seller' : raw;
  const root = VARIANT_ROOTS[variant];
  if (!root) {
    throw new Error(
      `Unknown APP_VARIANT '${raw}'. Expected 'customer', 'seller', 'rider' or 'web' ` +
        `(metro.config.js resolves variant-root).`,
    );
  }
  return path.resolve(projectRoot, root);
}

const variantRootPath = resolveVariantRoot();
config.resolver.extraNodeModules = {
  ...(config.resolver.extraNodeModules ?? {}),
  'variant-root': variantRootPath,
};
// `disableHierarchicalLookup` is on above, so the alias must be authoritative —
// this resolver runs first and answers for `variant-root` alone.
const previousResolver = config.resolver.resolveRequest;
config.resolver.resolveRequest = (context, moduleName, platform) => {
  if (moduleName === 'variant-root') {
    /*
     * Find the real file: the three APK roots are `index.ts`, the web root is
     * `index.tsx` (it renders JSX). Hard-coding `index.ts` here made Metro
     * resolve a path that does not exist on web and fail with a misleading
     * "Failed to get the SHA-1" / "file is not watched" error.
     */
    const candidate = ['index.ts', 'index.tsx', 'index.js', 'index.jsx']
      .map((f) => `${variantRootPath}/${f}`)
      .find((f) => require('fs').existsSync(f));
    if (!candidate) {
      throw new Error(`variant-root has no index file for APP_VARIANT (looked in ${variantRootPath}).`);
    }
    return { type: 'sourceFile', filePath: candidate };
  }
  if (previousResolver) return previousResolver(context, moduleName, platform);
  return context.resolveRequest(context, moduleName, platform);
};
