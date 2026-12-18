// ESLint 9 flat config — repo-wide (Expo React Native monorepo).
// Legacy setup was dead: eslint 9 defaults to flat config and no plugin
// configs were wired. `npm run lint` now actually runs.
const js = require('@eslint/js');
const tseslint = require('typescript-eslint');
const react = require('eslint-plugin-react');
const reactHooks = require('eslint-plugin-react-hooks');

module.exports = [
  {
    ignores: [
      'node_modules/**',
      '**/node_modules/**',
      'dist/**',
      'build/**',
      '**/dist/**',
      '**/build/**',
      // `dist-mock` is a second static export used for the live demo build.
      // It is the same 6.6 MB minified bundle as `dist`, and because the name
      // is not `dist` the pattern above missed it: `npm run lint` parsed the
      // whole bundle and died with a Node heap OOM instead of reporting lint.
      '**/dist-mock/**',
      '.expo/**',
      '**/.expo/**',
      'web-build/**',
      '**/web-build/**',
      'apps/mobile/tests/typing-harness/bundles/**',
      'apps/mobile/tests/typing-harness/bundle.js',
      'apps/mobile/tests/typing-harness/.gen/**',
      '.wrangler/**',
      'google_drive/**',
      // The ZISE v1.1 archive is verbatim third-party source kept as audit
      // evidence, not code we maintain. Linting it would report style in files
      // whose only job is to remain exactly what was received.
      'docs/zise-audit/**',
      'supabase/functions/**', // Deno runtime — separate toolchain, tsc-checked via deno.json
      'worker/**',
      '**/*.png',
      '**/*.zip',
      '**/*.docx',
    ],
  },
  js.configs.recommended,
  ...tseslint.configs.recommended,
  {
    files: [
      'apps/mobile/src/**/*.{ts,tsx}',
      'apps/mobile/App.tsx',
      'apps/mobile/tests/**/*.{ts,tsx}',
      'packages/shared/src/**/*.ts',
    ],
    plugins: {
      react,
      'react-hooks': reactHooks,
    },
    languageOptions: {
      parserOptions: { ecmaFeatures: { jsx: true } },
      globals: {
        __DEV__: 'readonly',
        process: 'readonly',
        require: 'readonly',
        console: 'readonly',
        setTimeout: 'readonly',
        clearTimeout: 'readonly',
        setInterval: 'readonly',
        clearInterval: 'readonly',
        fetch: 'readonly',
        FormData: 'readonly',
        WebSocket: 'readonly',
        Request: 'readonly',
        Response: 'readonly',
        AbortController: 'readonly',
        global: 'readonly',
        window: 'writable',
        document: 'readonly',
        navigator: 'readonly',
        crypto: 'readonly',
        TextEncoder: 'readonly',
      },
    },
    settings: { react: { version: 'detect' } },
    rules: {
      ...react.configs.flat.recommended.rules,
      ...reactHooks.configs['recommended-latest'].rules,
      /**
       * React Compiler ruleset, adopted 2026-11-26 in dependency form only.
       *
       * eslint-plugin-react-hooks 7.x's `recommended-latest` is not the old
       * "two rules about hook calls" preset — it enables the whole React
       * Compiler analysis (refs, set-state-in-effect, purity, immutability,
       * preserve-manual-memoization, …). Turning it on wholesale surfaced 300+
       * errors across 49 files on a tree that had zero, with two flavours:
       *
       *   1. Real latent bugs the compiler would rewrite anyway: state set
       *      inside an effect on every prop change, refs read during render.
       *   2. Idiomatic React Native that predates the compiler: mostly
       *      `useRef(new Animated.Value(x)).current`, which the refs rule reads
       *      as "accessing a ref during render" — it is the standard Reanimated/
       *      Animated idiom and works.
       *
       * Adopting the compiler is a product decision (it changes how every
       * component is compiled), so it does not belong in a dependency bump or
       * in a structural refactor. These stay at warn so the count is visible and
       * can be driven down deliberately; the classic rules above stay blocking.
       * When the compiler is actually adopted, flip these back to 'error'.
       */
      /*
       * `refs` is an error, not a warning.
       *
       * A ref read or written during render is invisible to the compiler's
       * memoisation: the render body can be skipped or replayed and the ref will
       * not follow, so the component renders a value it did not ask for. That is
       * a correctness bug, not a style preference.
       *
       * The tree was carrying 197 of these on 2026-12-09, all of them the same
       * shape: `useRef(new Animated.Value(0)).current` to keep an animation
       * handle stable. `useAnimatedValue` from react-native does exactly that and
       * is legal, so the fix was mechanical on 14 files; the remaining 4 were
       * genuine ref-during-render and each got a real fix (previous-value diff in
       * state, latest-ref synced in an effect). See the P4 commit.
       */
      'react-hooks/refs': 'error',
      'react-hooks/set-state-in-effect': 'warn',
      'react-hooks/purity': 'warn',
      'react-hooks/immutability': 'warn',
      'react-hooks/preserve-manual-memoization': 'warn',
      'react-hooks/static-components': 'warn',
      'react-hooks/use-memo': 'warn',
      'react-hooks/void-use-memo': 'warn',
      'react-hooks/globals': 'warn',
      'react-hooks/error-boundaries': 'warn',
      'react-hooks/set-state-in-render': 'warn',
      'react-hooks/config': 'warn',
      'react-hooks/gating': 'warn',
      'react/react-in-jsx-scope': 'off',
      'react/prop-types': 'off',
      'react/display-name': 'off',
      '@typescript-eslint/no-unused-vars': [
        'warn',
        { argsIgnorePattern: '^_', varsIgnorePattern: '^_' },
      ],
      // Metro asset requires (require('...png')) are idiomatic React Native.
      '@typescript-eslint/no-require-imports': 'off',
      // React Native JSX is not HTML — plain quotes in copy are fine.
      'react/no-unescaped-entities': 'off',
      '@typescript-eslint/no-explicit-any': 'off',
      'no-empty': ['error', { allowEmptyCatch: true }],
      'no-control-regex': 'off',
      /*
       * Money is formatted in exactly one place: @zaff-it/shared/money.
       *
       * Five hand-rolled formatters had drifted apart — ₹1234.50 next to
       * ₹1,234.50, and Math.round(paise/100) showing a ₹99.50 offer as ₹100.
       * The syntax selector catches the shape at write time; the
       * money-formatting test catches anything that slips past it (e.g. a
       * helper that hides the division a line above).
       */
      'no-restricted-syntax': [
        'error',
        /*
         * A ₹ anywhere inside a template literal followed by arithmetic on a
         * money-ish identifier. Narrow on purpose: an early version of this rule
         * fired on `commission_bps / 100` (basis points to percent) and on the
         * deliberate `Math.ceil(paise / 100) * 100` inside formatPaise's own
         * round-trip, and a lint rule that cries wolf gets disabled.
         */
        {
          selector:
            "TemplateLiteral:has(TemplateElement[value.raw=/₹/]) :matches(CallExpression[callee.property.name=/^(toFixed|toLocaleString)$/], BinaryExpression[operator='/'][right.value=100])",
          message:
            'Format money with formatINR()/formatPaise() from @zaff-it/shared/money — hand-built ₹ strings drift between screens.',
        },
        /*
         * The JSX-text form: `₹{(paise / 100).toFixed(2)}`. This is how six real
         * sites printed money, and the template-literal selector above cannot see
         * it because the ₹ is a JSXText node, not a template element.
         * `money-formatting.test.ts` checks the same shape as a backstop.
         */
        {
          selector:
            "JSXText[value=/₹/] ~ JSXExpressionContainer :matches(CallExpression[callee.property.name=/^(toFixed|toLocaleString)$/], BinaryExpression[operator='/'][right.value=100])",
          message:
            'Format money with formatINR() from @zaff-it/shared/money — this JSX shape was invisible to the lint rule and four real bugs hid in it.',
        },
      ],
    },
  },
  {
    // Config + harness driver scripts are plain node CJS/ESM
    files: [
      'eslint.config.js',
      '.dependency-cruiser.cjs',
      '.lintstagedrc.cjs',
      'prettier.config.cjs',
      'apps/mobile/metro.config.js',
      /*
       * Jest's config and setup are CJS and run inside Jest's own global scope
       * (`jest`, `describe`, `expect` are injected, not imported). Linting them
       * with the app's `no-undef` and `no-require-imports` rules reports every
       * legitimate line, so they belong with the other harness files.
       */
      'apps/mobile/jest.config.cjs',
      'apps/mobile/jest.setup.cjs',
      'scripts/**/*.mjs',
      // tools/visual is the screenshot harness: Node scripts, same globals as scripts/.
      'tools/**/*.mjs',
      'apps/mobile/tests/typing-harness/**/*.mjs',
      'apps/mobile/tests/typing-harness/stubs/**/*.js',
    ],
    languageOptions: {
      globals: {
        console: 'readonly',
        process: 'readonly',
        require: 'readonly',
        module: 'writable',
        __dirname: 'readonly',
        fetch: 'readonly',
        setTimeout: 'readonly',
        URL: 'readonly',
        jest: 'readonly',
        describe: 'readonly',
        it: 'readonly',
        expect: 'readonly',
        beforeEach: 'readonly',
        afterEach: 'readonly',
        beforeAll: 'readonly',
        afterAll: 'readonly',
      },
    },
    rules: {
      '@typescript-eslint/no-unused-vars': 'off',
      'no-unused-vars': ['warn', { argsIgnorePattern: '^_' }],
      '@typescript-eslint/no-require-imports': 'off',
      'no-undef': 'off',
    },
  },
];
