/**
 * `lint-staged` handles the *staging* edge cases so the pre-commit hook does not
 * have to: a file that is staged with `git add -p` (only some hunks staged), a
 * renamed file, a deleted file. The hook then runs the real check on the whole
 * project.
 *
 * Keep the commands here free of `--fix`: a hook that rewrites the file while it
 * is staged leaves the staged copy and the working copy different, and the next
 * `git add -A` silently commits formatting nobody looked at. Formatting is a
 * deliberate command (`npm run format:write`), not a side effect of committing.
 */
module.exports = {
  '*.{ts,tsx}': ['eslint --no-warn-ignored'],
};
