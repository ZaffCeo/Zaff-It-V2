/**
 * When the first-order slider may appear — pure, so it can be pinned by a test.
 *
 * It lives apart from `welcomeOffersConfig.ts` for one blunt reason: that module
 * `require()`s the banner images so Metro can bundle them, and Node's ESM loader
 * refuses `require`, so nothing in it can be imported by a unit test. The rule
 * that decides *who sees a discount* was therefore untestable while it sat
 * there, and untested while it sat inline in an 800-line screen.
 */
/**
 * Three conditions, all required, in one testable place.
 *
 * It used to be an inline expression in `CustomerHomeScreen`, where "did the
 * slider show" could only be answered by reading a 800-line component. The
 * middle condition is the one that matters commercially: without a configured
 * backend, eligibility is unknown, and a first-order discount shown to a
 * returning customer is a promise the checkout will refuse.
 */
export function shouldShowWelcomeOffers(input: {
  configured: boolean;
  isFirstTimeCustomer: boolean;
  offerCount: number;
}): boolean {
  return input.configured && input.isFirstTimeCustomer && input.offerCount > 0;
}
