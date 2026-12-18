/**
 * The deny-list for `zaffy-content.test.ts`.
 *
 * These literals exist **only so a test can forbid them**. They are the one place in
 * this repository where another company's name is written down on purpose: Zaffy's
 * jokes are generated and cached, and a joke that names a real business, model or
 * person is a legal and a taste problem, so the test greps the copy for these words
 * and fails the build if one gets through.
 *
 * Removing them does not remove the word from the product — it removes the only
 * mechanism that keeps the word out. If this list ever needs to grow, add the term
 * here and nowhere else; no screen, doc or comment should carry it.
 */
export const FORBIDDEN_NAMES =
  /\b(blinkit|zepto|swiggy|instamart|bigbasket|jiomart|amazon|flipkart|gpt|gemini|claude|openai)\b/i;
