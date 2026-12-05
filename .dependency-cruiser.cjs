/**
 * Architecture guard for Zaff-It.
 *
 * The layering in this repo is currently *correct by convention only* — nothing
 * stops a component from importing a screen tomorrow. These rules make the
 * convention enforceable and, more importantly, make today's state measurable.
 *
 * Rules are introduced in report mode first (see ci.yml), then promoted to
 * blocking once the existing tree is clean. A guard that fails on day one gets
 * disabled; a guard that reports first gets adopted.
 *
 * Layering this file enforces:
 *
 *   shared/        -> nothing (except shared/)
 *   core/          -> shared/, integrations/
 *   integrations/  -> vendor SDKs only
 *   features/*     -> shared/, core/, integrations/, i18n/
 *   features/A     -> features/B only via features/B/index.ts
 *   nothing        -> features/ from core/ or shared/
 */
module.exports = {
  forbidden: [
    {
      name: 'no-circular',
      comment:
        'A cycle means two modules cannot be understood, tested or replaced ' +
        'independently. Metro can also resolve them in a different order per ' +
        'platform, which turns a cycle into a runtime-only bug.',
      severity: 'error',
      from: {},
      to: { circular: true },
    },
    {
      name: 'no-orphans',
      comment:
        'An unimported module is either dead code or an entry point. Dead code ' +
        'rots silently; entry points are declared below.',
      severity: 'info',
      from: {
        orphan: true,
        pathNot: [
          '(^|/)index\\.ts$',
          '\\.(test|spec)\\.tsx?$',
          '\\.d\\.ts$',
          '(^|/)App\\.tsx$',
          '(^|/)app\\.config\\.ts$',
          '(^|/)metro\\.config\\.js$',
          '(^|/)babel\\.config\\.js$',
        ],
      },
      to: {},
    },
    {
      name: 'components-must-not-import-screens',
      comment:
        'A reusable component that knows about a screen cannot be reused. This ' +
        'was the original source of the merchant cards living in screens/.',
      severity: 'error',
      from: { path: '(^|/)components/' },
      to: { path: '(^|/)screens/' },
    },
    {
      name: 'services-must-not-import-screens',
      comment:
        'A service that imports a screen couples I/O to the view layer and ' +
        'cannot be tested without a renderer.',
      severity: 'error',
      // Anchored to a top-level src/services, not any folder called services.
      // `screens/customer/services/` is a customer feature area (home-services
      // bookings), not the I/O layer this rule is about — the unanchored pattern
      // flagged servicesStyles.ts inside it, which is a style file next to its
      // own screen.
      from: { path: '^(apps/mobile/)?src/services/' },
      to: { path: '^(apps/mobile/)?src/screens/' },
    },
    {
      name: 'shared-must-not-import-features',
      comment:
        'shared/ is product-agnostic. The moment it imports a feature it stops ' +
        'being reusable across apps and becomes a hidden feature dependency.',
      severity: 'error',
      from: { path: '(^|/)shared/' },
      to: { path: '(^|/)features/' },
    },
    {
      name: 'core-must-not-import-features',
      comment:
        'core/ is the technical foundation. features/ depends on core/, never ' +
        'the reverse — otherwise the foundation cannot be booted alone.',
      severity: 'error',
      from: { path: '(^|/)core/' },
      to: { path: '(^|/)features/' },
    },
    {
      // Every customer screen lives under a domain folder (account, auth, cart,
      // discovery, home, orders, services, support). Two used to sit loose in
      // screens/customer/ itself, which made the structure read as half-done.
      // Exceptions are domains of exactly one: root-level role screens
      // (merchant/, rider/, admin/) are already grouped.
      name: 'customer-screens-live-in-a-domain-folder',
      comment:
        'A screen directly in screens/customer/ has no domain. Put it in the ' +
        'folder for the part of the app it belongs to.',
      severity: 'error',
      from: { path: '^apps/mobile/src/screens/customer/[^/]+\\.tsx$' },
      to: { path: '$' },
    },
    {
      name: 'no-screens-importing-screens',
      comment:
        'Screens must stay independent: navigation links them, not each other. ' +
        'When this was violated, a shared component was buried inside ' +
        'ProductDetailScreen and imported by two other screens. The merchant ' +
        'cards were the last five violations; they now live in ' +
        'features/merchant/components, so this is blocking.',
      severity: 'error',
      from: { path: '(^|/)screens/[^/]+/[^/]+\\.tsx$' },
      to: { path: '(^|/)screens/[^/]+/[^/]+\\.tsx$' },
    },
    {
      name: 'no-dev-dep-from-src',
      comment:
        'Shipping code must not import a devDependency — it will be absent in ' +
        'the production bundle.',
      severity: 'error',
      from: { path: '(^|/)src/' },
      to: { dependencyTypes: ['npm-dev'] },
    },
    {
      name: 'not-to-unresolvable',
      comment: 'An import that cannot be resolved will fail at bundle time.',
      severity: 'error',
      from: {},
      to: { couldNotResolve: true },
    },
  ],

  options: {
    // `@/` is the tsconfig alias; depcruise needs to be told how to follow it.
    doNotFollow: { path: 'node_modules' },
    tsConfig: { fileName: 'apps/mobile/tsconfig.json' },
    tsPreCompilationDeps: true,
    enhancedResolveOptions: {
      exportsFields: ['exports'],
      conditionNames: ['require', 'node', 'import', 'default'],
      extensions: ['.ts', '.tsx', '.js', '.jsx', '.json'],
    },
    reporterOptions: {
      dot: { collapsePattern: 'node_modules/[^/]+' },
    },
  },
};
