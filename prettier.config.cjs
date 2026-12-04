/**
 * Formatting baseline.
 *
 * Chosen to match the code that already exists rather than to reformat the
 * repo: 100 columns, single quotes, semicolons, trailing commas. Running
 * `prettier --check` on the current tree reports a large diff, so this is
 * introduced as a *baseline for new code* first (see the note in ci.yml) and
 * the existing tree is formatted in a dedicated commit — not mixed into a
 * refactor, where it would hide the real change.
 */
module.exports = {
  printWidth: 100,
  singleQuote: true,
  semi: true,
  trailingComma: 'all',
  arrowParens: 'always',
  bracketSpacing: true,
  endOfLine: 'lf',
  overrides: [
    {
      // Generated/3rd-party-shaped files keep their own formatting.
      files: ['*.md', '*.json', '*.jsonc'],
      options: { printWidth: 100 },
    },
  ],
};
