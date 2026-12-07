/**
 * Zaff-It's social presence — the handles, in one file.
 *
 * ## Why this file exists before the accounts do
 *
 * The URLs are not known yet. That is the point: the *places* are decided and
 * built, so the day the handles exist it is a five-line edit here and nothing
 * else in the app changes.
 *
 * Scattering social URLs — one hardcoded in the splash footer, another in the
 * account screen, a third in a share sheet — is how a product ends up with a
 * dead Instagram link on one screen and a live one on another. One file, one
 * truth.
 *
 * ## The `null` contract (this is the important part)
 *
 * A channel whose `url` is `null` is **not rendered**. Not greyed out, not
 * disabled, not "coming soon" — simply absent. A social row that leads nowhere
 * is worse than no row: it teaches a customer that buttons in this app do not
 * work, and that lesson leaks onto the buttons that do.
 *
 * So the empty state of this file produces a completely normal-looking app with
 * no social block at all. Filling in one URL turns on exactly one icon.
 *
 * ## Where the links appear (three places, each for a different reason)
 *
 * 1. **Welcome screen footer** — the "Follow Zaff-It" row under the tagline.
 *    This is the only place a *guest* ever sees, so it is the only chance to
 *    turn a browser into a follower before they have any reason to sign up.
 * 2. **Account → Legal & Safety → Follow Zaff-It** — the settings home. A
 *    customer who wants to reach you looks here, next to Privacy and Terms,
 *    not in a footer they have already scrolled past.
 * 3. **Share Zaff-It** — a plain `Share.share()` on the *app's* own store link.
 *    Deliberately NOT a social icon: sharing is what a happy customer does, and
 *    it should send a friend to the app, not to an Instagram profile.
 *
 * ## What is deliberately absent
 *
 * - **No floating follow button.** It would cover content on a 320px screen.
 * - **No modal on open.** Asking for a follow before a first order is a dark
 *   pattern, and this pilot's whole argument is that it is not that kind of app.
 * - **No "follow us to get a discount".** We have no mechanism to honour it, so
 *   promising it would be a lie of the same kind as a fake ZaffID.
 */

/**
 * A channel we may or may not have an account on.
 *
 * `handle` is display-only ("@zaffit"). `url` is what actually opens. Both are
 * null until the account exists.
 */
export interface SocialChannel {
  /** Stable key — used for analytics and as the React key. Never shown. */
  key: 'instagram' | 'facebook' | 'x' | 'youtube' | 'linkedin' | 'whatsapp';
  /** Shown on the row. */
  label: string;
  /** Ionicons glyph. Chosen to match the real brand mark as closely as possible. */
  icon: string;
  /** Full URL. `null` = the channel is not live yet and must not render. */
  url: string | null;
  /** Optional @handle, shown under the label once the account exists. */
  handle: string | null;
}

/**
 * The channels, in the order they will render.
 *
 * Order is by what this market actually uses, not by what a Western SaaS
 * template lists first:
 *
 *   Instagram — the default shopfront for a D2C brand in India
 *   WhatsApp  — where a Makrana customer actually asks a question
 *   Facebook  — still the discovery surface for the 30+ buyer
 *   YouTube   — the product-demo / unboxing surface
 *   X         — lowest priority here; present so the row is complete
 *   LinkedIn  — only matters for hiring and B2B; last on purpose
 *
 * Delete a row entirely rather than leaving `url: null` forever — a channel
 * that is permanently null is a decision nobody made.
 */
export const SOCIAL_CHANNELS: SocialChannel[] = [
  { key: 'instagram', label: 'Instagram', icon: 'logo-instagram', url: null, handle: null },
  { key: 'whatsapp', label: 'WhatsApp', icon: 'logo-whatsapp', url: null, handle: null },
  { key: 'facebook', label: 'Facebook', icon: 'logo-facebook', url: null, handle: null },
  { key: 'youtube', label: 'YouTube', icon: 'logo-youtube', url: null, handle: null },
  { key: 'x', label: 'X', icon: 'logo-twitter', url: null, handle: null },
  { key: 'linkedin', label: 'LinkedIn', icon: 'logo-linkedin', url: null, handle: null },
];

/**
 * Channels that are actually live, in render order.
 *
 * Every component calls this, never `SOCIAL_CHANNELS` directly. That is what
 * makes "fill in a URL and it appears everywhere" true, and it means the empty
 * case is one `.length === 0` check at each call site rather than six.
 */
export const liveSocialChannels = (): SocialChannel[] =>
  SOCIAL_CHANNELS.filter((c) => c.url !== null);

/** True when at least one channel is live — the cheap guard for a whole block. */
export const hasSocialPresence = (): boolean => liveSocialChannels().length > 0;

/**
 * The app's canonical share target.
 *
 * Play Store listing for Zaff-It (customer build). `null` until the listing is
 * public — a share sheet that sends a friend to a 404 is worse than no share
 * button, and this constant is the only place that URL should ever be written.
 */
export const APP_SHARE_URL: string | null = null;

/** Copy for the share sheet. Hindi-first because that is who shares it. */
export const APP_SHARE_MESSAGE =
  'Zaff-It — Makrana ka apna delivery app. 25-30 minute me ghar par.';
