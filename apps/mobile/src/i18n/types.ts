/**
 * i18n contract — one dictionary shape, four locales.
 *
 * Locale files: en.ts · hi.ts · mr.ts (Marwari) · hi-Latn.ts (Hinglish).
 * Every key is required in every locale (TypeScript enforces it), so a new
 * string can never ship in only one language.
 *
 * Copy rule: short, professional, no marketing fluff. English is the master;
 * the other three are natural translations — never word-by-word transliterations.
 */
/**
 * `mwr` is **मारवाड़ी (Marwari)**.
 *
 * The key is the ISO 639-3 code, not `mr`. `mr` in BCP-47 means *Marathi* — it
 * was only ever Marwari in this codebase by our own convention, which nobody
 * outside it knows, and it caused two rounds of real confusion (Pass 8 shipped a
 * detector that refused to match it; Pass 10 "fixed" that by documenting the
 * collision). A language key that looks like a different language is a bug
 * waiting for the next reader, so the key is now the correct code.
 *
 * Devices still report `mr` for Marwari — that mapping lives in `detect.ts`.
 */
export type AppLanguage = 'en' | 'hi' | 'mwr' | 'hi-Latn';

/**
 * Display order in every language picker (splash + account).
 *
 * Kept literal rather than imported from `languages.ts` because this file is
 * loaded directly by `node --test`, which resolves ESM imports only with an
 * explicit extension. `i18n-parity.test.ts` asserts the two lists match, so
 * they cannot drift apart silently.
 */
export const LANGUAGE_ORDER: AppLanguage[] = ['en', 'hi', 'mwr', 'hi-Latn'];

export const LANGUAGE_LABELS: Record<AppLanguage, { label: string; native: string }> = {
  en: { label: 'English', native: 'English' },
  hi: { label: 'Hindi', native: 'हिन्दी' },
  mwr: { label: 'Marwari', native: 'मारवाड़ी' },
  'hi-Latn': { label: 'Hinglish', native: 'Hinglish' },
};

export interface TranslationDictionary {
  // Common
  appName: string;
  /** The founder's tagline for this language — brand copy, not a translation. */
  brandTagline: string;
  /** Product photo affordances. */
  pdTapToZoom: string;
  pdClosePhoto: string;
  /** `{n}` minutes since the shelf was last read successfully. */
  pdStockRemembered: string;
  /* Biometric app lock — see core/security/AppLockGate.tsx. */
  appLockTitle: string;
  appLockBody: string;
  appLockUnlockBtn: string;
  retryBtn: string;
  /** A4 — the offline banner. Must say what WORKS offline, not just what does not. */
  offlineTitle: string;
  offlineBody: string;
  cancelBtn: string;
  confirmBtn: string;
  loadingText: string;
  errorGeneric: string;
  a11yCloseWithoutDeleting: string;
  a11yCancelDeleteAccount: string;
  a11yConfirmDeleteAccount: string;
  a11yCloseWithoutSaving: string;
  a11yCancelNameChange: string;
  a11ySaveName: string;
  /** The scrim of any bottom sheet: the only control a screen-reader user can reach to close it. */
  a11yCloseSheet: string;
  a11yClosePolicy: string;
  a11yRetryVault: string;
  a11yRetryZones: string;
  a11yRetryMerchants: string;
  a11yReadyClosedOrders: string;
  a11yBackToOrders: string;
  a11yGoBackRegistration: string;
  a11ySubmitRegistration: string;
  a11yClearRecents: string;
  a11ySearchAgain: string;
  /*
   * The crash screen (components/ErrorBoundary.tsx). Its own keys rather than
   * reusing errorGeneric: a render failure means the app is in an unknown state,
   * so the copy says the data is safe and offers one action, which is not what a
   * generic inline error should say.
   */
  crashTitle: string;
  crashBody: string;
  crashRetry: string;

  // Onboarding / Splash
  onboardingCta: string;
  dynamicEtaBadge: string;
  trustDelivery: string;
  trustCod: string;
  trustSecure: string;

  // Auth / Login OTP
  loginHeroOtpA: string;
  loginSignInMakrana: string;
  loginEnterEmail: string;
  loginHeroSubPhone: string;
  phoneLabel: string;
  phonePlaceholder: string;
  sendOtpBtn: string;
  otpLabel: string;
  verifyOtpBtn: string;
  resendOtpBtn: string;
  changePhoneBtn: string;
  invalidPhoneError: string;
  invalidOtpError: string;
  invalidEmailOtpError: string;
  loginHintPrivacy: string;

  authTagline: string;
  authChangeLanguage: string;
  authContinueOtp: string;
  authOtpSub: string;
  authRecommended: string;
  authContinuePasskey: string;
  authPasskeyOpening: string;
  authPasskeySub: string;
  authOr: string;
  authMobileOtp: string;
  authEmailOtp: string;
  authEmailLabel: string;
  authEmailA11y: string;

  // Home
  selectDeliveryAddress: string;
  filterAll: string;
  filterProducts: string;
  filterShops: string;
  filterServices: string;
  /*
   * ── Smart search bar & Ask Zaffy v2 ─────────────────────────────────────────
   * The search system is now four languages deep: every string the capsule, the
   * pill row and the suggestion panel can print is a key, so the bar cannot ship
   * English inside a Hindi screen. The Ask Zaffy banner's greeting and hints live
   * here for the same reason — its copy is the point of the card.
   */
  /*
   * No trailing ellipsis on purpose: at 390dp the dots were the two characters
   * that fell off the end of the capsule, and a clipped "…" reads as a layout
   * fault while a complete sentence reads as a prompt.
   */
  searchA11yField: string;
  searchA11yClear: string;
  searchA11yVoice: string;
  searchA11yScan: string;
  searchA11yZaffy: string;
  searchSectionSuggestions: string;
  searchSectionRecent: string;
  searchSectionPopular: string;
  searchClearHistory: string;
  searchNoMatches: string;
  /** Contains `{q}`. */
  searchSeeAll: string;
  searchUnavailable: string;
  searchLoading: string;
  /** Contains `{n}`. */
  searchResultsCount: string;
  askZaffyV2Greeting: string;
  askZaffyV2Hint: string;
  askZaffyV2BudgetChip: string;
  askZaffyV2CompareChip: string;

  /*
   * ── Home header: the address selector and the coin pill ─────────────────────
   * Row 1 and row 2 of the header print these. `{n}` and `{a}` are interpolated
   * by the container, not by the dictionary — a translation must keep the token.
   */
  headerYourAddresses: string;
  headerUseGps: string;
  headerAddAddress: string;
  headerNoAddresses: string;
  headerLocationDenied: string;
  headerLocationOutside: string;
  headerLocationFailed: string;
  /** Contains `{n}`. */
  headerCoinsA11y: string;
  /** Contains `{a}`. */
  headerAddressA11y: string;
  headerEtaUnit: string;
  /** "Delivery speed, Kwick, 25-30 Min" — the promise chip's accessible name. */
  headerPromiseA11y: string;
  /** Section label above the two speed rows. */
  headerDeliverySpeed: string;
  headerWalletA11y: string;
  headerProfileA11y: string;
  headerBellA11y: string;
  headerBrandA11y: string;
  headerDismissMenu: string;
  headerSelectAddress: string;
  /* Address form (round 156). */
  addrAddTitle: string;
  addrDetails: string;
  addrCloseA11y: string;
  addrSearchOsm: string;
  addrRecipient: string;
  addrPhone: string;
  addrErrSearchShort: string;
  addrErrNoMatch: string;
  addrErrLookupDown: string;
  addrErrLine1: string;
  addrErrPhone: string;
  addrErrPincode: string;
  addrErrSave: string;
  addrHouse: string;
  addrLandmark: string;
  addrInstructions: string;
  deliveringTo: string;
  outsideServiceArea: string;
  askZaffyTitle: string;
  askZaffySubtitle: string;
  /**
   * "Opening {screen}…" — shown when Zaffy routes the user to a screen.
   * `{screen}` is replaced with the translated screen label, so the sentence
   * stays grammatical in all four languages instead of concatenating.
   */
  zaffyOpeningScreen: string;
  /* ── Zaffy chat ──────────────────────────────────────────────────────────
   * Chrome, prompts and the names of the actions its confirmation card can carry.
   * These were English-only inside `ZaffyChatScreen`, which is the one screen a
   * Marwari-speaking customer reaches *because* they cannot find what they want —
   * an English-only help screen is the worst place in the app to leave untranslated.
   */
  zaffyChatGreeting: string;
  zaffyChatHistory: string;
  zaffyChatHistoryEmpty: string;
  zaffySuggestionChip: string;
  zaffyNewChat: string;
  zaffyOpenChat: string;
  a11yApproveMemory: string;
  zaffyMemoryClearAll: string;
  zaffyMemoryClearAllConfirm: string;
  shoppingListTitle: string;
  shoppingListEmpty: string;
  shoppingListEmptyHint: string;
  shoppingListAddPlaceholder: string;
  shoppingListAdd: string;
  shoppingListRemove: string;
  shoppingListClearAll: string;
  shoppingListClearAllConfirm: string;
  shoppingListClear: string;
  shoppingListLeft: string;
  shoppingListError: string;
  shoppingListMakeCart: string;
  shoppingListFilling: string;
  shoppingListCartDone: string;
  shoppingListNothingAdded: string;
  shoppingListSeeCart: string;
  shoppingListDismiss: string;
  shoppingListReasonNotFound: string;
  shoppingListReasonOutOfStock: string;
  shoppingListReasonOtherStore: string;
  zaffyChatSettings: string;
  zaffyChatRetryA11y: string;
  zaffyChatConfirmA11y: string;
  zaffyChatRejectA11y: string;
  zaffyChatSendA11y: string;
  zaffyChatDeleteA11y: string;
  zaffyChatPlaceholder: string;
  /** The "Zaffy is thinking" label, shown with the indicator while a reply is in flight. */
  zaffyThinking: string;
  zaffyChatHelp: string;
  zaffyGuestMode: string;
  zaffyModeShopping: string;
  zaffyModeCare: string;
  zaffyModePayments: string;
  zaffyModeMerchant: string;
  zaffyModeChat: string;
  zaffySuggestion1: string;
  zaffySuggestion2: string;
  zaffySuggestion3: string;
  zaffySuggestion4: string;
  zaffyRetryBtn: string;
  zaffyConfirmBtn: string;
  zaffyRejectBtn: string;
  zaffyProposalExpiry: string;
  zaffyOrderConfirmed: string;
  zaffyDone: string;
  zaffyHelpTitle: string;
  zaffyHelpShoppingTitle: string;
  zaffyHelpShoppingBody: string;
  zaffyHelpOrdersTitle: string;
  zaffyHelpOrdersBody: string;
  zaffyHelpPermissionsTitle: string;
  zaffyHelpPermissionsBody: string;
  zaffyHelpPrivacyTitle: string;
  zaffyHelpPrivacyBody: string;
  zaffyFeedbackHelpful: string;
  zaffyFeedbackNotHelpful: string;
  zaffyFeedbackThanks: string;
  zaffyWaitlistPrompt: string;
  zaffyWaitlistBtn: string;
  zaffyWaitlistJoined: string;
  zaffyMemoryPromptTitle: string;
  zaffyMemoryApprove: string;
  zaffyMemoryDelete: string;
  zaffyMemoryApproved: string;
  zaffyMemoryDeleted: string;
  zaffyActionConfirm: string;
  zaffyActionPlaceOnline: string;
  zaffyActionPlaceCod: string;
  zaffyActionProductPrice: string;
  zaffyActionStock: string;
  zaffyActionShopOpen: string;
  zaffyActionStockBulk: string;
  /* Rider-only Zaffy entry (`RiderZaffyScreen`): its own small transcript. */
  rzTitle: string;
  rzSubtitle: string;
  rzGreeting: string;
  rzHint: string;
  rzPlaceholder: string;
  rzSendA11y: string;
  rzBackA11y: string;
  rzEntryLabel: string;
  rzEntryA11y: string;
  a11yDismissSheet: string;
  a11yPartnerRole: string;
  a11yPartnerSubmit: string;
  rlnEntryLabel: string;
  rlnEntryA11y: string;
  rlnTitle: string;
  rlnMine: string;
  rlnClaimable: string;
  rlnEmpty: string;
  rlnEmptyBody: string;
  rlnClaim: string;
  rlnPickedUp: string;
  rlnDelivered: string;
  rlnItems: string;
  rlnSlotToday: string;
  rlnSlotTomorrowMorning: string;
  rlnSlotTomorrowEvening: string;
  rlnError: string;
  rlnClaimedByOther: string;
  rlnStPendingPickup: string;
  rlnStPickedUp: string;
  rlnStInWash: string;
  rlnStOutForDelivery: string;
  rzSuggestionTasks: string;
  rzSuggestionPayout: string;
  rzErrorNetwork: string;
  rzErrorBusy: string;
  rzErrorGeneric: string;
  rzErrorSignIn: string;
  inviteTitle: string;
  inviteCoinsEarned: string;
  inviteYourCode: string;
  inviteSendToFriends: string;
  inviteShareWhatsApp: string;
  inviteRecentRewards: string;
  inviteShareA11y: string;
  inviteSmsA11y: string;
  inviteCopyA11y: string;
  invoiceTaxTitle: string;
  invoiceOlderOrder: string;
  invoicePromoDiscount: string;
  invoiceCloseA11y: string;
  invoiceRetryShareA11y: string;
  invoiceDismissShareA11y: string;
  parchiCloseA11y: string;
  parchiScanA11y: string;
  parchiGalleryA11y: string;
  parchiSpeakA11y: string;
  parchiMatch: string;
  parchiAddMatched: string;
  searchRecent: string;
  searchPrompt: string;
  searchVoiceA11y: string;
  /** Tells the customer to use the phone keyboard's own mic (native has no SpeechRecognition). */
  voiceKeyboardHint: string;
  searchNeedIt: string;
  /** Dismiss verb for sheets and modals that only need a label. */
  closeLabel: string;
  /**
   * The OTA offer row in Account. It appears only when a bundle has finished
   * downloading: "restart to update" is a promise the app can keep at that moment and
   * cannot keep while the download is still running.
   */
  updateReadyTitle: string;
  updateReadySubtitle: string;
  /** Razorpay checkout chrome. Payment failure is the worst moment to switch languages. */
  paymentSecureTitle: string;
  paymentTestModeA11y: string;
  paymentOffTitle: string;
  paymentOffBody: string;
  paymentViewOrder: string;
  paymentFailedTitle: string;
  paymentClosedTitle: string;
  paymentSavedBody: string;
  paymentTrackingA11y: string;
  /**
   * What the payment screen says when it knows *why* the bank said no.
   *
   * One class of refusal was being reported as another: a UPI daily limit — where
   * the money was never taken and another method works immediately — read exactly
   * like a hard decline. `core/errors/paymentErrors.ts` classifies, these say it.
   * The heading for every decline is `paymentFailedTitle` (never the bare word
   * "failed") and the body always states whether money moved.
   */
  payUnconfirmedTitle: string;
  payUpiLimitBody: string;
  payInsufficientBody: string;
  payCancelledBody: string;
  payUnconfirmedBody: string;
  payTryAnother: string;
  payTryAgain: string;
  payCheckStatus: string;
  /**
   * The Makrana control tower. Admin copy, but admin is a person in this office, not a
   * machine: the words a supervisor reads while an order is stuck are the words they act
   * on. Product nouns (Control Tower, ops board, geofence, surge) stay recognisable in
   * transliteration because the team says them in English.
   */
  opsSyncErrorTitle: string;
  opsSyncErrorBody: string;
  opsRetrySync: string;
  opsNotInitTitle: string;
  opsNotInitBody: string;
  opsReloadTower: string;
  opsCustomerMode: string;
  opsExitConsoleA11y: string;
  opsBoardTitle: string;
  opsToggleDarkStoreA11y: string;
  opsToggleP1A11y: string;
  adminFunnelTitle: string;
  adminFunnelWindow: string;
  adminFunnelDaysWithData: string;
  adminFunnelEmpty: string;
  adminFunnelLoading: string;
  adminFunnelError: string;
  adminFunnelRetry: string;
  adminFunnelViewed: string;
  adminFunnelAdded: string;
  adminFunnelCheckout: string;
  adminFunnelOrdered: string;
  adminFunnelMisses: string;
  adminFunnelPayFailures: string;
  opsNoExceptions: string;
  opsReassignRider: string;
  opsMarkResolved: string;
  opsGeofenceTitle: string;
  opsZoneName: string;
  opsCenterLat: string;
  opsCenterLng: string;
  opsSurgeMultiplier: string;
  opsSaveZoneRules: string;
  opsSeverityAll: string;
  opsSeverityCritical: string;
  opsSeverityWarning: string;
  opsCancel: string;
  opsEnableFlag: string;
  /**
   * Rider SOS. A rider taps this with one hand, in the street, possibly hurt — the four
   * type labels are already the words riders use ("Chot / Accident", "Gaadi kharab"), so
   * the English column keeps them and the others transliterate rather than translate.
   */
  sosTitle: string;
  sosCloseA11y: string;
  sosCall112A11y: string;
  sosWhatIsEmergency: string;
  sosCallFirst: string;
  sosCloseResultA11y: string;
  sosSendNowA11y: string;
  sosCancelA11y: string;
  sosTypeA11yPrefix: string;
  sosTypeAccident: string;
  sosTypeBreakdown: string;
  sosTypeHealth: string;
  sosTypeThreat: string;
  sosTypeFallback: string;
  /** Approvals queue: one admin reviews sellers, riders and service pros all day. */
  apvTitle: string;
  apvVerifyQueue: string;
  apvVerifyQueueA11y: string;
  apvReturnsQueueA11y: string;
  apvRefreshA11y: string;
  apvNoOpenReturns: string;
  apvReturnsEmptyBody: string;
  apvNewApplicationsBody: string;
  apvReasonPlaceholder: string;
  apvKindSeller: string;
  apvKindRider: string;
  apvKindServicePro: string;
  /** Request-It (reverse bidding). */
  reqReceivedTitle: string;
  reqContinueShopping: string;
  reqDeliveryArea: string;
  reqSend: string;
  reqSubmitA11y: string;
  reqSignInBody: string;
  /** Services marketplace: the provider's job list and the customer's post-a-job form. */
  svcProviderJobs: string;
  svcNoOpenJobs: string;
  svcSendQuote: string;
  svcCloseQuoteA11y: string;
  svcSubmitQuoteA11y: string;
  jobPostTitle: string;
  jobWhatIsIt: string;
  jobPostCta: string;
  jobCloseA11y: string;
  jobSubmitA11y: string;
  /** Returns, service categories and the provider application. */
  retReqTitle: string;
  retCloseA11y: string;
  retSubmitA11y: string;
  retDetailsPlaceholder: string;
  svcMarkSatisfiedA11y: string;
  svcReportNoShowA11y: string;
  svcTradeElectrician: string;
  svcTradePlumber: string;
  svcTradeCarpenter: string;
  svcTradeAcRepair: string;
  svcTradeInternet: string;
  svcTradeCleaning: string;
  svcTradeTuition: string;
  svcTradeBeauty: string;
  proApplyYourName: string;
  proApplyYourServices: string;
  proApplyCloseA11y: string;
  proApplySubmitA11y: string;
  retReasonSection: string;
  retReasonDamaged: string;
  retReasonWrongItem: string;
  retReasonMissing: string;
  retReasonQuality: string;
  retReasonNotAsDescribed: string;
  retReasonLate: string;
  retReasonOther: string;
  /** Promo code entry, the wallet's booster missions, and the Pro plan cards. */
  promoCardTitle: string;
  /**
   * 209: the live launch coupon (LAUNCH15) while `cart-preview` reports its
   * window open — free delivery, tap to fill the code in the input.
   */
  promoLaunchOffer: string;
  promoRemoveA11y: string;
  promoApplyA11y: string;
  promoPlaceholder: string;
  wlMissionRateTitle: string;
  wlMissionRateSub: string;
  wlMissionReferSub: string;
  wlMissionParchiSub: string;
  proReferralsJoined: string;
  proBuyA11y: string;
  /** Product names — "Zaff Pro" stays as written; only the role word follows the locale. */
  proPlanSeller: string;
  proPlanRider: string;
  proPlanCustomer: string;
  /** Admin: the rejection dialog, the coin funding console, the campaign composer. */
  rjCloseA11y: string;
  rjCancelA11y: string;
  rjConfirmA11y: string;
  rjConfirmBtn: string;
  cvTitle: string;
  cvSubtitle: string;
  cvRecordFunding: string;
  cvReloadA11y: string;
  ccNewCampaign: string;
  ccCreateDraft: string;
  ccCreateDraftA11y: string;
  ccHintShop: string;
  ccHintZaff: string;
  ccHintReferral: string;
  ccHintGoodwill: string;
  /**
   * Email-OTP failures. The login screen used to print Supabase's raw message
   * ("Email address not authorized"), which reads as the customer's fault; these are the
   * sentences that replace it, one per reason the mapper can return.
   */
  authOtpErrNotAuthorized: string;
  authOtpErrRateLimited: string;
  authOtpErrSendFailed: string;
  authOtpErrBadAddress: string;
  authOtpErrOffline: string;
  authOtpErrUnknown: string;
  /** The order card's secondary buttons, the login hero's images, the orders header. */
  ocOrderAgain: string;
  ocReturnState: string;
  ocReturnUnavailableA11y: string;
  lhPalaceA11y: string;
  lhMascotA11y: string;
  lhLogoA11y: string;
  ordTitle: string;
  ordSubtitle: string;
  ordCreateTicketA11y: string;
  qtyDecreaseA11y: string;
  qtyIncreaseA11y: string;
  pgLoading: string;
  pgLoadingA11y: string;
  pgRetryA11y: string;
  celeOrderPlaced: string;
  reorderBuyAgain: string;
  reorderRhythm: string;
  stateLoading: string;
  reqItHint: string;
  reqItTitle: string;
  reqItChip: string;
  homeClearFilter: string;
  amNoMerchants: string;
  amNoStores: string;
  crTitle: string;
  crLoadFailed: string;
  pkNoneRegistered: string;
  pkRemoveA11y: string;
  abTitle: string;
  /* 200 — the customer's handover choice. Three values, because a rider can act
   * on three values; the note beside them is free text and stays data. */
  handoverTitle: string;
  handoverHandToMe: string;
  handoverLeaveAtGate: string;
  handoverCallOnArrival: string;
  handoverOtpHint: string;
  abAddNew: string;
  nmTitle: string;
  nmField: string;
  notifTitle: string;
  notifMarkAll: string;
  pbRetryA11y: string;
  pbLoading: string;
  streakTitle: string;
  authLegalEntity: string;
  authTrustFooter: string;
  ccMrpSavings: string;
  sdStockOut: string;
  sdSearchStore: string;
  mrKycNote: string;
  mrRegisterCta: string;
  cartPreviewCloseA11y: string;
  pdFallbackDesc: string;
  osOnTheWay: string;
  webCoinVault: string;
  wlFilterAll: string;
  wlSoon: string;
  wlPerkCoinsNeeded: string;
  wlPerkSpendAtCheckout: string;
  wlPerkBwLabel: string;
  wlPerkBwSub: string;
  wlPerkBwTag: string;
  wlPerkBwReason: string;
  wlPerkR10Label: string;
  wlPerkR10Sub: string;
  wlPerkR10Tag: string;
  wlPerkFdelLabel: string;
  wlPerkFdelSub: string;
  wlPerkFdelTag: string;
  wlPerkFdelReason: string;
  wlPerkGdayLabel: string;
  wlPerkGdaySub: string;
  wlPerkGdayTag: string;
  wlPerkGdayReason: string;
  wlPerkR50Label: string;
  wlPerkR50Sub: string;
  wlPerkR50Tag: string;
  wlPerkLabelVip: string;
  wlPerkVipSub: string;
  wlPerkVipTag: string;
  wlPerkVipReason: string;
  wlFilterFree: string;
  wlFilterFlat: string;
  wlFilterVip: string;
  /** Screen label for Request-It, used in Zaffy's "opening …" line. */
  zaffyScreenRequestIt: string;
  zaffyScreenReuse: string;
  addBtn: string;
  outOfStock: string;
  viewCartBtn: string;
  itemsInCart: string;
  /** Singular form, used by the cart pill when exactly one item is in the basket. */
  itemsInCartOne: string;
  /**
   * Sticky basket pill: the server has priced this exact basket.
   *
   * The pill's second line is a trust statement, not decoration — see
   * `core/cart/pill/pillCopy.ts`. Four states, four strings, so the pill can never
   * imply a confirmed price it does not have.
   */
  cartPillVerified: string;
  /** The checkout CTA: "Proceed to Pay". */
  payProceedCta: string;
  /** Same button while the payment page is opening. */
  /** "Free delivery unlocked" — shown once the basket clears the zone threshold. */
  cartPillFreeDelivery: string;
  /** Contains `{amount}`: "Add ₹40 for free delivery". */
  cartPillAddForFree: string;
  cartPillMinShort: string;
  cartPillReview: string;
  /** Sticky basket pill: the basket changed and a quote is in flight. */
  cartPillSyncing: string;
  /** Sticky basket pill: no connection; the total is the last saved one. */
  cartPillOffline: string;
  /** Sticky basket pill: `{n}` lines cannot be bought as they stand. */
  cartPillUnavailable: string;
  /** Accessibility name for the pill's CTA (the visible label is one word). */
  a11yOpenBasket: string;

  // Cart & Checkout
  cartTitle: string;
  /** The single delivery promise on the basket — one line, one basket. */
  cartDeliveryPromise: string;
  /** One line explaining why a multi-shop basket pays on delivery. */
  cartSplitPayNote: string;
  /** Empty address-tile hint under "Select delivery address". */
  cartPickAddressHint: string;
  cartNeedAddress: string;
  /**
   * The wrong-address nudge on checkout. It appears only when the device's own fix is
   * more than 300 m from the chosen address and only when the customer has already
   * granted location — `{km}` is the only interpolation, and it is a rounded number.
   */
  checkoutDriftFar: string;
  checkoutDriftWrongPlace: string;
  checkoutDriftChange: string;
  checkoutDriftCorrect: string;
  cartVerifyingPrices: string;
  cartAddressSelect: string;
  cartAddressA11y: string;
  /** Shown instead of naming a shop when fulfilment is paused. */
  cartPausedTitle: string;
  /** Heading over results that came from outside the catalogue (never buyable). */
  searchWebHeading: string;
  searchWebRequest: string;
  storeIssueClosedNote: string;
  storeIssueZoneNote: string;
  storeIssueBrowse: string;
  emptyCartTitle: string;
  emptyCartSubtitle: string;
  /* Home grid has nothing to show: distinct from an empty cart. */
  emptyCatalogueTitle: string;
  emptyCatalogueSubtitle: string;
  emptyCatalogueCta: string;
  /* A filter or search is active and matched nothing — different fix. */
  noResultsTitle: string;
  noResultsSubtitle: string;
  browseCategoriesBtn: string;
  exploreCategoriesBtn: string;
  areaComingSoon: string;
  browseStoresBtn: string;
  billSummaryTitle: string;
  subtotalLabel: string;
  deliveryFeeLabel: string;
  handlingFeeLabel: string;
  discountLabel: string;
  grandTotalLabel: string;
  freeLabel: string;
  paymentMethodTitle: string;
  razorpayTitle: string;
  razorpaySubtitle: string;
  codTitle: string;
  codSubtitle: string;
  swipeToPayConfirmed: string;
  /**
   * The checkout quote refused to charge (migration 139). "Price updated" and the
   * two sentences beside it are the only thing standing between a customer and a
   * silently larger bill, so they are translated, not English-only.
   */
  checkoutPriceUpdatedTitle: string;
  checkoutPriceUpdatedBody: string;
  checkoutPriceUpdatedWalletBody: string;
  checkoutQuoteStale: string;
  /** Online rail could not start; nothing was charged and cash still works. */
  checkoutRailDown: string;
  checkoutPriceChangedUnreadable: string;
  /** Shown when Razorpay's confirmation is still with the bank/webhook. */
  checkoutPaymentConfirming: string;
  serverValidatedBadge: string;

  // Order Tracking
  trackingTitle: string;
  orderNumberLabel: string;
  statusDelivered: string;
  statusCancelled: string;
  deliveryOtpLabel: string;
  trackPinHint: string;
  trackNoRider: string;
  trackWait10: string;
  trackWait10A11y: string;
  trackSameDayShift: string;
  trackRequestSameDayA11y: string;
  trackFreeCancel: string;
  trackFreeCancelA11y: string;
  trackRateA11y: string;
  stTitle: string;
  stCloseA11y: string;
  stIssueCategory: string;
  stSubjectPlaceholder: string;
  stDescribePlaceholder: string;
  stSubmit: string;
  stCatOrderIssue: string;
  stCatMissingItem: string;
  stCatPaymentRefund: string;
  stCatDeliveryDelay: string;
  stCatOther: string;

  // Account & Compliance
  accountTitle: string;
  languageTitle: string;
  privacyPolicyTitle: string;
  termsOfServiceTitle: string;
  deleteAccountTitle: string;
  deleteAccountConfirmBtn: string;
  deleteAccountSuccess: string;
  logoutBtn: string;

  // Guest mode (browsing without an account)
  guestModeLabel: string;
  guestSignInTitle: string;
  guestSignInSubtitle: string;
  guestSignInCta: string;
  /** The guest checkout bar's method line: "Continue / Sign in" — same slot as
   * "Cash on Delivery" for the other payment modes, so it must stay a short
   * noun-ish label. "Sign in or create account" needed 156dp of a 150dp column. */
  cartGuestMethod: string;
  guestWalletTitle: string;
  guestWalletSubtitle: string;
  guestWalletCta: string;
  guestWalletTileLabel: string;
  zaffidIssuedExplainer: string;
  zaffidStatusActive: string;
  zaffidStatusDeactivated: string;
  zaffidStatusComingSoon: string;
  zaffidIssuedTitle: string;
  zaffidHeaderTitle: string;
  zaffidHeaderBy: string;
  zaffidHeroTitle: string;
  zaffidHeroSub: string;
  zaffidPill: string;
  zaffidPillLive: string;
  zaffidIntactTitle: string;
  zaffidIntactBody: string;
  zaffidNoActionTitle: string;
  zaffidNoActionBody: string;
  zaffidAcrossHeading: string;
  zaffidAcrossFoot: string;
  zaffidHowHeading: string;
  zaffidStep1Title: string;
  zaffidStep1Body: string;
  zaffidStep2Title: string;
  zaffidStep2Body: string;
  zaffidStep3Title: string;
  zaffidStep3Body: string;
  zaffidStep4Title: string;
  zaffidStep4Body: string;
  zaffidAskZaffyBadge: string;
  zaffidCtaLaunch: string;
  zaffidLaunchTitle: string;
  zaffidLaunchBody: string;
  zaffidCtaFoot: string;
  zaffidStateComingSoon: string;
  zaffidStateConnected: string;
  zaffidEmblemA11y: string;
  shareAppA11y: string;
  shareAppLabel: string;
  /** The maker line under the share button: who built Zaff-It, not which build. */
  brandFooterMaker: string;
  zaffidCopyLabel: string;
  zaffidCopyShort: string;
  zaffidCopied: string;
  guestInviteTileLabel: string;
  guestProfileTileLabel: string;
  guestOrdersEmptyTitle: string;
  guestOrdersEmptySubtitle: string;
  guestOrdersEmptyCta: string;
  ordEmptyTitle: string;
  ordEmptySubtitle: string;
  ordEmptyCta: string;
  pbEmptyAll: string;
  pbEmptyFiltered: string;
  pbEmptyAllBody: string;
  pbEmptyFilteredBody: string;
  storeSearchNoMatch: string;
  storeEmptySoon: string;
  storeClearSearch: string;
  storeEmptyBack: string;
  storeNoResultsFor: string;
  storeEmptyTitle: string;
  storeSelect: string;
  storeSelected: string;
  storeCityLocal: string;
  storeBrowseA11y: string;
  storeSelectA11y: string;
  stockInStock: string;
  guestCoinsTitle: string;

  // ── Home feed: section titles, badges, service cards ──
  homeZaffFreshTitle: string;
  homeZaffFreshSubtitle: string;
  /** Buy Again — the recency rail above the hero banner. */
  homeBuyAgainTitle: string;
  /** "Aapke liye" — server recommendations rail, shown only when non-empty. */
  homeForYouTitle: string;
  homeForYouSubtitle: string;
  /** "Price drops" — get_price_drops rail, shown only when non-empty. */
  homePriceDropsTitle: string;
  homePriceDropsSubtitle: string;
  /** "{amount} less" chip on a price-drop card; replace {amount} with formatPaise output. */
  homePriceDropLess: string;
  /** Morning Essentials — only ever rendered between 06:00 and 11:00 IST. */
  homeMorningTitle: string;
  homeUnder99Title: string;
  homeUnder99Badge: string;
  homeDailyEssentialsTitle: string;
  /** Recently viewed — the customer's own view history, resolved live. */
  homeRecentlyViewedTitle: string;
  /** The one Add label shared by both rails. */
  homeAddLabel: string;
  /** The quiet "till 11 am" chip on the morning rail. */
  homeMorningTill11: string;
  /** The rail's name after 11:00 — same items, honest label. */
  homeBreakfastTitle: string;
  /** Chip on the rail when no store can deliver right now. */
  homeRailClosed: string;
  /** Under the header when closed — when it comes back. */
  homeRailClosedNote: string;
  /** Empty breakfast shelf: what it means, and the door to asking for the item. */
  homeBreakfastEmptyBody: string;
  homeBreakfastEmptyCta: string;
  homeStoresNearYou: string;
  /** The open/closed chip on a store card — a label, not a sentence. */
  homeStoreOpenNow: string;
  homeStoreClosedNow: string;
  /** The card's call to action. */
  homeStoreViewCatalogue: string;
  /** Toast after tapping a store: "{store} catalogue is shown below". */
  homeStoreCatalogueShown: string;
  homeMoreServices: string;
  homeTrendingNow: string;
  homeMedicineTitle: string;
  /** Assurance strip under the promo carousel. */
  /** Rotating search-field placeholders, in rotation order. */
  searchPlaceholder1: string;
  searchPlaceholder2: string;
  searchPlaceholder3: string;
  searchPlaceholder4: string;
  searchPlaceholder5: string;
  searchPlaceholder6: string;
  searchPlaceholder7: string;
  searchPlaceholder8: string;
  homeMedicineNote: string;
  homeMedicineSubtitle: string;
  homeLaundryTitle: string;
  homeLaundrySubtitle: string;
  homeLaundryNote: string;
  homeMoveSubtitle: string;
  homeMoveNote: string;
  foodComboAdded: string;
  homeServiceTitle: string;
  homeServiceSubtitle: string;
  homeServiceNote: string;
  homeEmptySection: string;

  // ── Home feed: parchi flow, headings ──
  /* Wallet */
  wlHowToEarn: string;
  wlTapToComplete: string;
  wlReferFriend: string;
  wlOrderThreeStores: string;
  wlUploadList: string;

  // Medicine delivery — Pass 19. Named as a block rather than sprinkled through the
  // file so the next vertical (laundry) has an obvious place to follow.
  medTitle: string;
  medLicensed: string;
  medHowItWorks: string;
  medYourMedicines: string;
  medAddAnother: string;
  medChooseAddress: string;
  medTapToChange: string;
  medRequiredFirst: string;
  medGenericSub: string;
  medScheduleH: string;
  medSendOrder: string;
  medSignInToOrder: string;
  medCancelOrder: string;
  medNightOrder: string;
  medRxNeeded: string;
  medPrescription: string;
  medAnythingElse: string;
  medMedicines: string;
  medYourOrders: string;
  medNoOrders: string;
  medDecrease: string;
  medIncrease: string;
  medNamePlaceholder: string;
  medPricePerUnit: string;
  medNotePlaceholder: string;
  medPlaced: string;
  medConfirmed: string;
  medPickedUp: string;
  medOnTheWay: string;
  medDelivered: string;
  medRejected: string;

  // Zaff Service — Pass 20.
  svcTitle: string;
  svcPostJob: string;
  svcNoJobs: string;
  svcNoQuotes: string;
  svcHowItWorks: string;
  svcPostNewJob: string;
  svcBecomeProvider: string;
  svcOpenInbox: string;
  svcCatRepair: string;
  svcCatRepairHint: string;
  svcCatCleaning: string;
  svcCatCleaningHint: string;
  svcCatAppliance: string;
  svcCatApplianceHint: string;
  svcCatTutoring: string;
  svcCatTutoringHint: string;
  svcCatBeauty: string;
  svcCatBeautyHint: string;
  svcCatOther: string;
  svcCatOtherHint: string;
  svcStatusOpen: string;
  svcStatusAccepted: string;
  svcStatusClosed: string;
  svcStatusCancelled: string;

  // Product detail — Pass 21.
  pdChoosePack: string;
  /** A3 — replaces the substitution radios that read nothing. */
  pdProductInfoLabel: string;
  pdEasyReturns: string;
  pdEta: string;
  pdQualityAssured: string;
  /** '{amount} less than on {date}' — {amount} is formatINR's own output. */
  pdPriceDrop: string;
  pdFoodSafety: string;
  pdBoughtTogether: string;
  subConsentTitle: string;
  subOptionAsk: string;
  subOptionAskHint: string;
  subOptionAllow: string;
  subOptionAllowHint: string;
  subOptionNever: string;
  subOptionNeverHint: string;
  moConsentAsk: string;
  moConsentAllow: string;
  moConsentNever: string;
  pdReviewsTitle: string;
  /** Says why there is nothing, not just that there is nothing. */
  pdReviewsEmpty: string;
  pdReviewsVerified: string;
  pdReviewsCount: string;
  pdReviewsCountOne: string;
  rvRateItems: string;
  rvTitle: string;
  rvSubtitle: string;
  rvNotePlaceholder: string;
  rvSubmit: string;
  rvSaved: string;
  rvNeedStars: string;
  rvSignIn: string;
  rvOffline: string;
  rvFailed: string;
  rvAlready: string;
  pdSimilarPicks: string;
  pdRecentlyViewed: string;
  pdAdd: string;
  pdAddToBasket: string;
  pdNotifyMe: string;
  pdAlertOn: string;
  pdBackInStock: string;
  pdOnlyLeft: string;
  pdBrandLabel: string;
  pdPackLabel: string;
  pdCategoryLabel: string;
  pdFactShelfLife: string;
  pdFactShelfLifeValue: string;
  pdFactOrigin: string;
  pdFactStorage: string;
  pdFactGrade: string;
  pdFactType: string;
  pdFactAllergens: string;
  pdFactsChecked: string;
  pdNutritionNote: string;
  pdNutritionMore: string;

  // Laundry — Pass 22.
  ldSignInToBook: string;
  ldPreferredPickup: string;
  ldFinalPriceNote: string;
  ldBookPickup: string;
  ldMyLaundry: string;
  ldTodayEvening: string;
  ldTomorrowMorning: string;
  ldTomorrowEvening: string;
  ldStatusPending: string;
  ldStatusPickedUp: string;
  ldStatusReturning: string;
  ldStatusDelivered: string;

  // VIP concierge — Pass 24.
  vipTitle: string;
  vipPrivileges: string;
  vipInstantConcierge: string;
  vipDispatchRunner: string;
  vipCuratedRuns: string;
  vipJoin: string;
  vipRequestLabel: string;
  vipOrderPlaceholder: string;
  vipRunMeds: string;
  vipRunMedsSub: string;
  vipRunMedsPreset: string;
  vipRunHardware: string;
  vipRunHardwareSub: string;
  vipRunHardwarePreset: string;
  vipRunMandi: string;
  vipRunMandiSub: string;
  vipRunMandiPreset: string;
  vipPerkDelivery: string;
  vipPerkDeliverySub: string;
  vipPerkWallet: string;
  vipPerkWalletSub: string;
  vipPerkMandi: string;
  vipPerkMandiSub: string;
  vipPerkRunner: string;
  vipPerkRunnerSub: string;
  vipPerkRefund: string;
  vipPerkRefundSub: string;
  vipCoinLabel: string;
  vipRunnerLabel: string;

  // Persona workspace — Pass 27.
  /* Short tab labels for the workspace switch (round 43). */
  perCustomer: string;
  perMerchant: string;
  perRider: string;

  // Merchant khata — Pass 28.
  khLedgerNotLinked: string;
  khLast7Days: string;
  khSettlementLedger: string;
  khLatestOrders: string;
  khNoOrders: string;
  khRefreshA11y: string;

  // Merchant orders queue — Pass 29.
  moFeedDisconnected: string;
  moFeedDisconnectedBody: string;
  moRetryConnection: string;
  moLiveOrdersTitle: string;
  moIncomingPacking: string;
  moNoOrdersTitle: string;
  moReadyClosed: string;
  moNoOrdersBody: string;
  moAcceptOrder: string;
  moAwaitingPayment: string;
  moStartPacking: string;
  moMarkReady: string;
  moSelectRejection: string;
  moRejectOutOfStock: string;
  moRejectClosing: string;
  moRejectRush: string;
  moRejectUnreachable: string;
  moConfirmReject: string;
  moRejectNotePlaceholder: string;

  // Rider surface — Pass 31.
  rdHandoverFailed: string;
  rdHandoverFailedBody: string;
  rdRetryHandover: string;
  rdNoActiveDelivery: string;
  rdNoActiveDeliveryBody: string;
  rdVerifyOtpTitle: string;
  rdDeliveryCompleted: string;
  rdEarningsSummary: string;
  rdBaseDeliveryFee: string;
  rdCustomerTip: string;
  rdOrderPayout: string;
  rdBackToRadar: string;
  rdOtpPlaceholder: string;
  rdOtpInvalid: string;
  rdOtpMissing: string;
  rtRadarOffline: string;
  rtRadarOfflineBody: string;
  rtRetryDispatch: string;
  rtYouAreOffline: string;
  rtOfflineBody: string;
  rtWaitingNextOrder: string;
  rtWaitingBody: string;
  rtRefreshRadar: string;
  rtAcceptOffer: string;
  rtDeclineOffer: string;
  rtNavigate: string;
  rtToStore: string;
  rtToCustomer: string;
  rtArrivedHandover: string;
  rtTipAmount: string;
  rtPopular: string;
  rtTagLightning: string;
  rtTagPolite: string;
  rtTagPackaging: string;
  rtTagCommunication: string;
  rtTagAddress: string;
  ldCancelOrder: string;
  ldPieceCount: string;
  mAdsDraftToggle: string;
  miAutoFill: string;
  rkOnlineReady: string;
  rkGoOnlineShift: string;
  rkLockedSelfie: string;
  wlPassAll: string;
  wlPassEarned: string;
  wlPassSpent: string;
  rtConfirmPickup: string;
  /** Shown in the rider map box when the order carries no usable coordinates. */
  rtMapUnavailable: string;
  rtSosA11y: string;
  rtToggleDutyA11y: string;
  rtSosRecorded: string;
  rkRetryVerification: string;
  rkKycUnavailableTitle: string;
  rkKycUnavailableBody: string;
  rkNoKycDocs: string;
  rkNoKycDocsBody: string;
  rkRefreshKyc: string;
  rkKycUnlockBody: string;
  rkCaptureSelfie: string;
  // Rider earnings — the screen the rider app was missing.
  reTitle: string;
  reSubtitle: string;
  reTodayLabel: string;
  reDeliveriesToday: string;
  reWeekLabel: string;
  reLifetimeLabel: string;
  rePerDeliveryLabel: string;
  reCodTitle: string;
  reCodOwed: string;
  reCodEmpty: string;
  reCodOverdue: string;
  reCodOrdersTitle: string;
  adminVerticalOrders: string;
  vaultReviewsTitle: string;
  vaultReviewsBody: string;
  vaultReviewLift: string;
  vaultReviewUphold: string;
  vaultReviewNoAction: string;
  vaultReviewOther: string;
  vaultReviewLoadFailed: string;
  vaultReviewA11y: string;
  vaultReviewWaited: string;
  vaultBlockedTitle: string;
  vaultBlockedBody: string;
  vaultBlockedUntil: string;
  vaultBlockedLift: string;
  vaultBlockedLoadFailed: string;
  vaultBlockedA11y: string;
  vaultShortfallTitle: string;
  vaultShortfallBody: string;
  vaultShortfallWaive: string;
  vaultShortfallRecovered: string;
  vaultShortfallLoadFailed: string;
  vaultShortfallWaited: string;
  vaultShortfallA11y: string;
  reShortfallTitle: string;
  reShortfallBody: string;
  reDepositTotal: string;
  reDepositCta: string;
  reDepositConfirmTitle: string;
  reDepositConfirmBody: string;
  reDepositConfirmCta: string;
  reDepositSubmitted: string;
  reDepositNoneSelected: string;
  reDepositsTitle: string;
  reDepositsEmpty: string;
  reStatusPending: string;
  reStatusVerified: string;
  reStatusRejected: string;
  reWaitingDays: string;
  reErrorTitle: string;
  reErrorBody: string;
  reRetry: string;
  reEmptyTitle: string;
  reEmptyBody: string;
  reRefreshA11y: string;
  rePayoutNote: string;
  // Referral code entry — the referee half of the invite loop.
  invHaveCodeTitle: string;
  invHaveCodeBody: string;
  invCodePlaceholder: string;
  invApplyCta: string;
  invApplied: string;
  invAppliedBody: string;
  invErrInvalid: string;
  invErrSelf: string;
  invErrAlready: string;
  invErrDevice: string;
  invErrGeneric: string;
  rtSosFail: string;
  rtSosCallNow: string;
  rtSosTransferred: string;
  rtSosReleasedPool: string;
  rtSosGoodsWithYou: string;
  rtSosRecordedForRoom: string;
  rhNoBackend: string;
  rhOtpFormat: string;
  rhSessionExpired: string;
  rhNetworkError: string;

  // Rider COD cash entry + failure reporting — round 16 (Shield).
  // A rider states the cash they actually took, and can report a failed attempt
  // instead of abandoning the order. Both were English-only before.
  rdCashLabel: string;
  rdCashExactBtn: string;
  rdCashAmountA11y: string;
  rdCashInvalid: string;
  rdCashTooHigh: string;
  rdShortfallPrefix: string;
  rdShortfallSuffix: string;
  rdShortfallWhyLabel: string;
  rdShortfallCustomerLess: string;
  rdShortfallCustomerRefused: string;
  rdShortfallRiderAccepted: string;
  rdShortfallOther: string;
  rdCannotComplete: string;
  rdCannotCompleteA11y: string;
  rdFailureTitle: string;
  rdFailureHint: string;
  rdFailureDetailPlaceholder: string;

  /* Rider application — the door a signed-in non-rider used to be missing. */
  raAppTitle: string;
  raIntro: string;
  raPhoneLabel: string;
  raPhoneMissing: string;
  raPhoneHint: string;
  raCheckingStatus: string;
  raStatusTitle: string;
  raStatusBody: string;
  raStatusBodyOffline: string;
  raRecheck: string;
  raPendingTitle: string;
  raPendingBody: string;
  raSubmittedOn: string;
  raCheckStatus: string;
  raChecking: string;
  raRejectedTitle: string;
  raRejectedBody: string;
  raFormTitle: string;
  raNameLabel: string;
  raNamePlaceholder: string;
  raVehicleLabel: string;
  raVehiclePlaceholder: string;
  raDlLabel: string;
  raDlPlaceholder: string;
  raDlHint: string;
  raApply: string;
  raApplying: string;
  raSubmitted: string;
  raRefreshed: string;
  raAreaTitle: string;
  raAreaBody: string;
  raStepsTitle: string;
  raStep1: string;
  raStep2: string;
  raStep3: string;
  raSignOut: string;
  raSignOutFailed: string;
  raErrName: string;
  raErrPhone: string;
  raErrPending: string;
  raErrAuth: string;
  raErrOffline: string;
  raErrGeneric: string;
  raA11yRecheck: string;
  raA11yCheckStatus: string;
  raA11yName: string;
  raA11yVehicle: string;
  raA11yDl: string;
  raA11yApply: string;
  raA11ySignOut: string;
  rdFailureDetailA11y: string;
  rdFailureSubmit: string;
  rdFailureCancel: string;
  rdFailureReported: string;
  rdReasonUnreachable: string;
  rdReasonRefused: string;
  rdReasonWrongAddress: string;
  rdReasonReschedule: string;
  rdReasonOutOfStock: string;
  rdReasonPrepFailed: string;
  rdReasonOwnAttempt: string;
  rdReasonVehicle: string;
  rdReasonTechnical: string;
  rdReasonOther: string;

  // Customer COD appeal — round 16 (Shield).
  ccaAppealLink: string;
  ccaModalTitle: string;
  ccaModalBody: string;
  ccaPlaceholder: string;
  ccaSubmit: string;
  ccaSending: string;
  ccaClose: string;
  ccaA11y: string;
  ccaMessageTooShort: string;
  ccaNoBackend: string;
  ccaAppealReceived: string;
  ccaAppealDuplicate: string;
  ccaSendFailed: string;
  ccaConfirmationHint: string;
  ccaUnavailable: string;

  // Merchant ads manager — Pass 33.
  maTitle: string;
  maCampaigns: string;
  maImpressions: string;
  maApprovedLive: string;
  maSubmitForReview: string;
  maPaymentHistory: string;
  maNewCampaign: string;
  maSearchKeyword: string;
  maBannerSlot: string;
  maCreateNewA11y: string;
  maSubmitA11y: string;
  maCreateA11y: string;
  maStorePlaceholder: string;
  maFmtSearchLabel: string;
  maFmtSearchHint: string;
  maFmtStoreLabel: string;
  maFmtStoreHint: string;
  maFmtHomeLabel: string;
  maFmtHomeHint: string;
  maFmtCategoryLabel: string;
  maFmtCategoryHint: string;
  mdUnavailable: string;
  mdSyncErrorBadge: string;
  mdEmptyBadge: string;
  mdEmptyTitle: string;
  mdEmptyBody: string;
  mdRetrySync: string;
  mdReviewInventory: string;
  mdCashOnDelivery: string;
  mdDispatched: string;
  mdDelivered: string;
  mdQuickStock: string;
  mdCloseStoreTitle: string;
  mdKeepOpen: string;
  mdCloseStore: string;
  mdRetryA11y: string;
  mdCheckInvA11y: string;
  mdPartnerLogoA11y: string;
  mdToggleStoreA11y: string;
  mdOpenOrdersA11y: string;
  mdUpdateStockA11y: string;
  miSyncFailed: string;
  miSyncFailedBody: string;
  miRetryCatalog: string;
  miStoreInventory: string;
  miAddProduct: string;
  lsTitle: string;
  lsBody: string;
  lsCta: string;
  lsLinking: string;
  lsErrNoShop: string;
  lsErrClaimed: string;
  lsErrPhone: string;
  lsSignOut: string;
  lsForCustomers: string;
  apHint: string;
  apName: string;
  apNamePlaceholder: string;
  apUnitPlaceholder: string;
  apUnit: string;
  apMrp: string;
  apPrice: string;
  apStock: string;
  apCategory: string;
  apOther: string;
  apSave: string;
  apSaving: string;
  apSaved: string;
  apNoStore: string;
  apErrName: string;
  apErrPrice: string;
  apErrAboveMrp: string;
  apErrExists: string;
  apErrOwner: string;
  apErrGeneric: string;
  apUnsavedTitle: string;
  apUnsavedBody: string;
  apDiscard: string;
  /** The picked dish left the master catalogue before the save landed. */
  apErrDish: string;
  miNoProducts: string;
  miNoMatchBody: string;
  miNoProductsBody: string;
  miResetFilters: string;
  miAvailable: string;
  miSearchProductsA11y: string;
  miEanA11y: string;
  miSearchPlaceholder: string;
  miEanPlaceholder: string;
  miOutOfStock: string;
  miAllSkus: string;
  miLowStock: string;
  mInTodayIntel: string;
  mInTodayOrders: string;
  mInTodaySales: string;
  mInAvgOrder: string;
  mInNoSales: string;
  mInStockHealthy: string;
  mInNoSales7: string;
  mInAllMoving: string;
  mKhTodayLedger: string;
  mKhRefreshA11y: string;
  mStTitle: string;
  mStRefreshA11y: string;
  mStCommission: string;
  mStPaidPlan: string;
  mStMonthTitle: string;
  mStMonthOrders: string;
  mStMonthLine: string;
  mStGstLine: string;
  mStRule: string;
  mStStartsFrom: string;
  /* Seller plan & trial — SellerPlanCard / SellerPlanSheet (migration 137). */
  spTitle: string;
  spClose: string;
  spFree: string;
  spTrialLeft: string;
  spActiveUntil: string;
  spItems: string;
  spItemsUnlimited: string;
  spFivePercent: string;
  spZeroCommission: string;
  spStartTrial: string;
  spTrialNote: string;
  spTrialDone: string;
  spTrialStarted: string;
  spChooseTerm: string;
  spMonths: string;
  spRequest: string;
  spRequestNote: string;
  spRequested: string;
  spAlreadyRequested: string;
  spSkuLimit: string;
  spSkuUnlimited: string;
  spEta: string;
  spSameDay: string;
  spExGst: string;
  spCurrent: string;
  spWorking: string;
  spError: string;
  spSeePlans: string;
  spCardFree: string;
  spCardActive: string;
  spTrialPlanNote: string;
  msShoppingMode: string;
  msSwitchToCustomerHint: string;
  msOpenTime: string;
  msCloseTime: string;
  msRefreshStoresA11y: string;
  msSwitchA11y: string;
  msCancelEditA11y: string;
  msSaveSettingsA11y: string;
  wlExclusivePerks: string;
  wlPassbook: string;
  wlBackHome: string;
  wlClaimBonus: string;
  wlZaffCoin: string;
  wlRedeemCoins: string;
  wlHowToEarnCoins: string;
  wlCardsLater: string;
  wlCardsNotInLaunch: string;
  wlRetryTier: string;
  wlContinue: string;

  /* Rating & tip */
  rtDeliveryExperience: string;
  rtTryAgain: string;
  rtThankYou: string;
  rtGoHome: string;
  rtAlreadyRated: string;
  rtAlreadyRatedBody: string;
  rtOrderDelivered: string;
  rtRateHero: string;
  rtWhatMadeItAwesome: string;
  rtSayThanksTip: string;
  rtStoreExperience: string;
  rtStoreLiked: string;
  rtStoreDisliked: string;
  rtSubmit: string;
  rtAnythingToAdd: string;
  rtCustomAmount: string;

  homeShopByCategory: string;
  /**
   * The floating "back to top" control on the home feed. Doubles as its accessible
   * name, so it has to work as a label read aloud, not just as a caption.
   */
  homeBackToTop: string;
  homeTierKwickTitle: string;
  homeTierSameDayTitle: string;
  homeExploreAll: string;
  homeSeeAll: string;
  homePhotoOrList: string;
  homeParchiIntro: string;
  homeParchiOcrNote: string;
  /**
   * What happens to the parchi photo. One line, shown before anything is uploaded,
   * naming the two vision services that do the reading. Guarded by a test that reads
   * the edge function: the copy is only allowed to stay while the code keeps it true.
   */
  homeParchiPhonePrivacy: string;
  homeNoMatches: string;
  homeErrImageRead: string;
  homeErrNoItemsOcr: string;
  homeErrPasteFirst: string;
  homeErrCatalogueUnreachable: string;
  homeErrNotInCatalogue: string;
  homeErrMatchFirst: string;

  // ── Home feed: concierge, parchi tabs ──
  homeParchiInputHint: string;
  homeParchiTabText: string;
  homeParchiTabPhoto: string;

  // ── Home: basket switch, Zaffy copy ──
  homeVerifiedPartnersOne: string;
  homeVerifiedPartnersMany: string;

  /* ── Shop by Category ────────────────────────────────────────────────────
   * Category names and the tier promises. These live in the dictionary, not in
   * `categoryMeta.ts`, so a translator can change a name without touching data:
   * the meta owns the id and the catalogue mapping, the dictionary owns the words.
   */
  catFruitsVeg: string;
  catDairyMilk: string;
  catGroceryAtta: string;
  catSnacks: string;
  catDrinksChai: string;
  catPharmacy: string;
  catBeautyCare: string;
  catHomeCleaning: string;
  catModestWear: string;
  catMensFashion: string;
  catTech: string;
  catKitchen: string;
  catHardware: string;
  catStudy: string;
  catGifts: string;
  catToys: string;
  tierKwick: string;
  tierSameDay: string;
  tierKwickBlurb: string;
  tierSameDayBlurb: string;
  woRules: string;
  woRulesA11y: string;
  woCloseRules: string;
  woClose: string;
  woSheetTitle: string;
  woBasket: string;
  woAvailable: string;
  woAddMore: string;
  woGotIt: string;
  woRule1: string;
  woRule2: string;
  woRule3: string;
  woRule4: string;
  woRule5: string;
  woRule6: string;
  navHome: string;
  navExplore: string;
  navBasket: string;
  navOrders: string;
  navAccount: string;
  shopTitleLead: string;
  shopTitleAccent: string;
  shopSubtitle: string;
  tierKwickBadge: string;
  tierSameDayBadge: string;
  shopSearchA11y: string;
  shopBackA11y: string;
  shopRequestTitle: string;
  shopRequestSub: string;
  shopRequestA11y: string;
  shopBrowseAll: string;
  shopBrowseAllA11y: string;
  shopComingSoonNote: string;
  /** The word on the gold pill that marks a category tile with no stock yet. */
  shopSoonChip: string;
  shopTierJumpA11y: string;

  /* Legal & Safety documents (see legalCopy.ts). Explicit so a
     missing translation in any language is a compile error. */
  // ── Legal & Safety (copy lives in i18n/legalCopy.ts) ──────────────────
  sponsoredToast: string;
  homeCategoriesTitle: string;
  askZaffyCta: string;
  askZaffyPrompt: string;
  feedEndMessage: string;
  feedLoadingMore: string;
  exploreTitle: string;
  exploreSearchPlaceholder: string;
  a11yBack: string;
  exploreClearSearch: string;
  exploreAisleChip: string;
  exploreEndOfStreet: string;
  exploreOffline: string;
  exploreErrorTitle: string;
  exploreEmptyTitle: string;
  exploreEmptySub: string;
  exploreNoResults: string;
  exploreNoResultsSub: string;
  feedEndCta: string;
  /* A2 — search paging. `{n}` is substituted by the caller, not by the engine. */
  searchAllStores: string;
  searchShowMore: string;
  searchAllResultsShown: string;
  /* ─── Explore v2 — the hub, Move, Pros and Meds (2026-12-10) ───────────────
   * `{n}`, `{min}`, `{max}`, `{vehicle}` and `{what}` are interpolated at the call
   * site. A key that names a *place* (Station Rd, Borawar) is translated anyway: a
   * Hindi speaker in Makrana still says "मार्बल मंडी", but the label is theirs to
   * change, not the data layer's to hardcode.
   */
  explore2Title: string;
  explore2Sub: string;
  explore2SearchHint: string;
  explore2Ecosystem: string;
  explore2Services: string;
  explore2NearYou: string;
  explore2SeeAll: string;
  explore2NoKarigar: string;
  explore2NoBusiness: string;
  explore2SampleNote: string;
  explore2SampleWhatKarigars: string;
  explore2SampleWhatPharmacies: string;
  explore2SampleWhatExplore: string;
  a11yOpenAccountChip: string;
  a11yScanParchi: string;
  explore2A11ySeeAllKarigars: string;
  explore2A11yOpenMeds: string;
  explore2A11yRequestService: string;
  /** Icon-only trash on a Zaffy memory row; the row may hold two buttons. */
  a11yRemoveMemory: string;
  a11yRemoveRxPhoto: string;
  a11yChooseRxGallery: string;
  a11ySwapTrip: string;
  a11yClearFilters: string;
  explore2OpenNow: string;
  explore2Stores: string;
  explore2VisitFee: string;
  explore2VisitOnly: string;
  explore2RequestService: string;
  explore2RequestTitle: string;
  explore2RequestBody: string;
  explore2ZoneAll: string;
  explore2ZoneStation: string;
  explore2ZoneMandi: string;
  explore2ZoneGunawati: string;
  explore2ZoneBorawar: string;

  // Zaff Move
  explore2MoveTitle: string;
  explore2MovePickup: string;
  explore2MoveDrop: string;
  explore2MoveSwap: string;
  explore2MoveChoose: string;
  explore2MoveEstimate: string;
  explore2MoveNeedsQuote: string;
  explore2MoveRfqBody: string;
  explore2MoveRfqCta: string;
  explore2MoveConfirm: string;
  explore2MoveFeeNote: string;
  explore2MoveSameZone: string;
  explore2MoveSeedDistance: string;
  explore2MoveBasisBase: string;
  explore2MoveBasisFull: string;
  /** The crane's one-line refusal to price the job. */
  explore2MoveRfqBasis: string;
  explore2MoveSwapNote: string;
  a11yOpenWalletChip: string;
  explore2VerifiedPartner: string;
  explore2Insured: string;
  explore2Listings: string;
  explore2ZoneA11y: string;
  /** "se" / "से" — the word after a starting price. */
  explore2FromSuffix: string;

  // Zaff Pros
  explore2ProsTitle: string;
  explore2ProsScheduleA11y: string;
  explore2ProsTradeA11y: string;
  explore2ProsSub: string;
  explore2ProsInsured: string;
  explore2ProsSearch: string;
  explore2ProsAll: string;
  explore2ProsSchedule: string;
  explore2ProsEmpty: string;
  explore2ProsClear: string;

  // Zaff Meds
  explore2MedsTitle: string;
  explore2MedsSub: string;
  explore2MedsCameraDenied: string;
  explore2MedsCameraFailed: string;
  explore2MedsRxRequest: string;
  explore2MedsSending: string;
  explore2MedsRxTitle: string;
  explore2MedsRxSub: string;
  explore2MedsStep1: string;
  explore2MedsStep2: string;
  explore2MedsStep3: string;
  explore2MedsRxReady: string;
  explore2MedsSend: string;
  explore2MedsCamera: string;
  explore2MedsGallery: string;
  explore2MedsStores: string;
  explore2MedsEmpty: string;
  explore2MedsSelectStore: string;
  explore2MedsPharmacistNote: string;

  // Explore v2 — seed-data copy
  explore2MoveCityBike: string;
  explore2MoveCityBikeSub: string;
  explore2MoveAuto: string;
  explore2MoveAutoSub: string;
  explore2MoveChhotaHathi: string;
  explore2MoveChhotaHathiSub: string;
  explore2MoveParcel: string;
  explore2MoveParcelSub: string;
  explore2MoveCrane: string;
  explore2MoveCraneSub: string;
  explore2ProsAc: string;
  explore2ProsElectrician: string;
  explore2ProsPlumber: string;
  explore2ProsWifi: string;
  explore2ProsRo: string;
  explore2ProsCarpenter: string;
  explore2ProsMachine: string;
  explore2ProsFeeAc: string;
  explore2ProsFeeElectrician: string;
  explore2ProsFeePlumber: string;
  explore2ProsFeeWifi: string;
  explore2ProsFeeRo: string;
  explore2ProsFeeCarpenter: string;
  explore2ProsFeeMachine: string;
  explore2KarAcName: string;
  explore2KarAcRole: string;
  explore2KarAcHandles: string;
  explore2KarElecName: string;
  explore2KarElecRole: string;
  explore2KarElecHandles: string;
  explore2KarPlumbName: string;
  explore2KarPlumbRole: string;
  explore2KarPlumbHandles: string;
  explore2KarMachineName: string;
  explore2KarMachineRole: string;
  explore2KarMachineHandles: string;
  explore2KarRoName: string;
  explore2KarRoRole: string;
  explore2KarRoHandles: string;
  explore2KarCarpenterName: string;
  explore2KarCarpenterRole: string;
  explore2KarCarpenterHandles: string;
  explore2EtaSameDay: string;
  explore2Eta20to30: string;
  explore2Eta25to30: string;
  explore2SampleWhatMove: string;
  explore2EtaToday: string;
  explore2EtaTomorrow: string;
  explore2OpenToday: string;
  explore2AvailableNowShort: string;
  explore2BusyNow: string;
  explore2ClosedToday: string;
  explore2OpenNowShort: string;
  explore2ClosedNow: string;
  explore2Reopens4: string;
  explore2ReopensTomorrow: string;
  explore2PhStationName: string;
  explore2PhBorawarName: string;
  explore2PhMandiName: string;
  explore2EcoMoveSub: string;
  explore2EcoMoveState: string;
  explore2EcoProsSub: string;
  explore2EcoProsState: string;
  explore2EcoMedsSub: string;
  explore2EcoMedsState: string;
  explore2UtilParcel: string;
  explore2UtilParcelSub: string;
  explore2UtilPrint: string;
  explore2UtilPrintSub: string;
  explore2UtilRequest: string;
  explore2UtilRequestSub: string;
  explore2BizHardwareName: string;
  explore2BizHardwareCat: string;
  explore2BizHardwareHours: string;
  explore2BizPrintName: string;
  explore2BizPrintCat: string;
  explore2BizPrintHours: string;
  explore2BizPumpName: string;
  explore2BizPumpCat: string;
  explore2BizPumpHours: string;
  explore2BizElecName: string;
  explore2BizElecCat: string;
  explore2BizElecHours: string;

  // Shared badges
  explore2Licensed: string;
  explore2RxUpload: string;
  explore2ColdChain: string;
  legalLastUpdated: string;
  legalContactFootnote: string;
  accGroupAccount: string;
  accGroupLegal: string;
  /* Round 43 — Account screen restructure. */
  accEditName: string;
  accPhoneHidden: string;
  accGroupOrders: string;
  accOrdersSub: string;
  accAddressSub: string;
  accHelpTitle: string;
  accHelpSub: string;
  accPasskeysGuest: string;
  accPasskeysSub: string;
  accZaffIdSub: string;
  accPartnerTitle: string;
  accPartnerOpen: string;
  accPartnerJoin: string;
  accPartnerTagline: string;
  accPrivacyPill: string;
  accSwitchWorkspace: string;
  accProActive: string;
  accProJoin: string;
  accActionActivate: string;
  accActionInvite: string;
  accOrdersTitle: string;
  accAddressTitle: string;
  accPasskeysTitle: string;
  accPasskeyAdding: string;
  accVipSub: string;
  accOpenVip: string;
  legalPrivacySubtitle: string;
  legalTermsSubtitle: string;
  legalDataSubtitle: string;
  legalPrivacyPromise: string;
  legalPriv1Head: string;
  legalPriv1Body: string;
  legalPriv2Head: string;
  legalPriv2Body: string;
  legalPriv3Head: string;
  legalPriv3Body: string;
  legalPriv4Head: string;
  legalPriv4Body: string;
  legalPriv5Head: string;
  legalPriv5Body: string;
  legalTermsPromise: string;
  legalTerms1Head: string;
  legalTerms1Body: string;
  legalTerms2Head: string;
  legalTerms2Body: string;
  legalTerms3Head: string;
  legalTerms3Body: string;
  legalTerms4Head: string;
  legalTerms4Body: string;
  legalTerms5Head: string;
  legalTerms5Body: string;
  legalDataSafetyTitle: string;
  legalDataPromise: string;
  legalData1Head: string;
  legalData1Body: string;
  legalData2Head: string;
  legalData2Body: string;
  legalData3Head: string;
  legalData3Body: string;
  legalData4Head: string;
  legalData4Body: string;
  legalData5Head: string;
  legalData5Body: string;
  killSwitchTitle: string;
  killSwitchBody: string;
  killSwitchZonePicker: string;
  killSwitchInherit: string;
  killSwitchOn: string;
  killSwitchOff: string;
  killSwitchReason: string;
  killSwitchFailed: string;
  killSwitchPlatformOn: string;
  killSwitchPlatformOff: string;
  killSwitchCodTitle: string;
  killSwitchCodBody: string;
  killSwitchChatTitle: string;
  killSwitchChatBody: string;
  killSwitchSubsTitle: string;
  killSwitchSubsBody: string;
  killSwitchFlashTitle: string;
  killSwitchFlashBody: string;
  walletExpiryNotice: string;
  walletExpiryHint: string; // Zaff ReUse — buy, rent, sell between neighbours.
  reuseTitle: string;
  reuseTabBuy: string;
  reuseTabRent: string;
  reuseTabWishlist: string;
  reuseTabChats: string;
  reuseSaveItem: string;
  reuseSavedItem: string;
  reuseWishlistEmptyTitle: string;
  reuseWishlistEmptyBody: string;
  reuseChatsEmptyTitle: string;
  reuseChatsEmptyBody: string;
  reuseChatStart: string;
  /** The deal strip in a ReUse conversation (round 127). */
  reuseDealAccept: string;
  reuseDealWaiting: string;
  reuseDealLive: string;
  /** Says what actually happens to the money — nothing is charged in-app yet. */
  reuseDealNote: string;
  reuseDealFailed: string;
  reuseSellerOthers: string;
  reuseChatHint: string;
  reuseChatEmpty: string;
  reuseChatSending: string;
  reuseChatFailed: string;
  reuseChatPlaceholder: string;
  reuseChatSend: string;
  reuseChatOwnListing: string;
  reuseEmpty: string;
  reuseCashNote: string;
  reusePerDay: string;
  reuseDeposit: string;
  reuseConditionNew: string;
  reuseConditionLikeNew: string;
  reuseConditionGood: string;
  reuseConditionFair: string;
  reusePost: string;
  reuseClose: string;
  reuseSignIn: string;
  reusePostedOk: string;
  reuseCouldNotPost: string;
  reuseFormTitle: string;
  reuseFormNamePlaceholder: string;
  reuseFormCategory: string;
  reuseFormDeal: string;
  reuseDealSell: string;
  reuseDealRent: string;
  reuseDealBoth: string;
  reuseFormPrice: string;
  reuseFormRent: string;
  reuseFormDeposit: string;
  reuseFormCondition: string;
  reuseFormArea: string;
  reuseFormAreaPlaceholder: string;
  reusePublish: string;
  reuseErrTitle: string;
  reuseErrPrice: string;
  reuseErrRent: string;
  reuseErrDeposit: string;
  reuseErrDescription: string;
  reuseCategoryAll: string;
  reuseCat_furniture: string;
  reuseCat_appliances: string;
  reuseCat_electronics: string;
  reuseCat_books: string;
  reuseCat_clothing: string;
  reuseCat_kitchen: string;
  reuseCat_kids: string;
  reuseCat_tools: string;
  reuseCat_sports: string;
  reuseCat_other: string;
  reuseBannerLabel: string;
  reuseExplore: string;
  reuseChipForSale: string;
  reuseChipForRent: string;
  reuseViewAllLabel: string;
  reuseMetres: string;
  reuseKilometres: string;
  reuseBadgeVerified: string;
  reuseBadgeDoorstep: string;
  reuseBadgeRent: string;
  reuseSearchPlaceholder: string;
  reuseFilterVerified: string;
  reuseFilterDoorstep: string;
  reuseFilterUnder5000: string;
  reuseFilterDailyRent: string;
  reuseWithin: string;
  reuseBack: string;
  reuseRadiusSheetTitle: string;
  reuseRadiusAny: string;
  reuseRadiusChange: string;
  reuseRadiusSheetNote: string;
  reuseResultOne: string;
  reuseResultCount: string;
  reuseClearFilters: string;
  reuseSortNearest: string;
  reuseSortNewest: string;
  reuseSortPrice: string;
  reuseSortA11y: string;
  reuseRadiusEmpty: string;
  reuseRadiusWiden: string;
  reusePostedToday: string;
  reusePostedYesterday: string;
  reusePostedDaysAgo: string;
  reuseHandover: string;
  reuseEmptyFiltered: string;
  /** A listings request that never answered — not an empty hub. */
  reuseLoadFailed: string;

  reuseClearSearch: string;
  reuseDismiss: string;
  reuseErrFloor: string;
  reuseFormFloor: string;
  reuseFormFloorHint: string;
  reuseFormFloorPlaceholder: string;
  reuseFormDelivery: string;
  reuseDeliveryDoorstep: string;
  reuseDeliveryPickup: string;
  reuseDeliveryLoader: string;
  reuseOfferPrompt: string;
  reuseOfferAt: string;
  reuseBuyNow: string;
  reuseReserve: string;
  reuseReserved: string;
  reuseOfferSent: string;
  reuseOfferFailed: string;
  dietFilterAll: string;
  dietFilterVeg: string;
  dietFilterNonVeg: string;
  dietMarkVeg: string;
  dietMarkNonVeg: string;

  /* ── Food (Ask 6) — the master dish catalogue, home block, food screen. */
  foodBannerA11y: string;
  foodBannerSub: string;
  foodRailTitle: string;
  comboRailTitle: string;
  foodMenuSection: string;
  foodScreenTitle: string;
  foodBrandSub: string;
  foodFromPrice: string;
  foodNotAvailable: string;
  foodEmptyMenu: string;
  foodComboAdd: string;
  foodComboChip: string;
  foodPhotoCredits: string;
  foodMealBreakfast: string;
  foodMealLunch: string;
  foodMealDinner: string;
  foodMealSnack: string;
  foodMealSweet: string;
  foodMealDrink: string;
  foodAddDish: string;
  foodKitchensTitle: string;
  foodKitchenDishes: string;
  foodKitchenFrom: string;
  foodKitchenPrepMin: string;
  foodKitchenTypeRestaurant: string;
  foodKitchenTypeCloud: string;
  foodKitchenTypeHome: string;
  foodKitchenTypeGeneric: string;
  foodKitchenMenuSearch: string;
  foodNotStocked: string;
  foodSearchPlaceholder: string;
  foodWhatOnMind: string;
  foodSearchEmpty: string;
  foodAddBtn: string;
  foodBannerCta: string;
  foodVegOnly: string;
  foodVegToggleA11y: string;
  foodZaffyPlaceholder: string;
  foodPartnerPill: string;
  foodPartnerBannerTitle: string;
  foodPartnerBannerSub: string;
  foodPartnerTypeHeading: string;
  foodPartnerTypeRestaurantSub: string;
  foodPartnerTypeCloudSub: string;
  foodPartnerTypeHomeSub: string;
  foodPartnerStepsTitle: string;
  foodPartnerStep1Title: string;
  foodPartnerStep1Sub: string;
  foodPartnerStep2Title: string;
  foodPartnerStep2Sub: string;
  foodPartnerStep3Title: string;
  foodPartnerStep3Sub: string;
  foodPartnerCharges: string;
  foodPartnerTerms: string;
  foodPartnerCta: string;
  propertyBadge: string;
  propertyTitle: string;
  propertySub: string;
  propertySearchPlaceholder: string;
  propertyClearSearch: string;
  propertyIntentAll: string;
  propertyIntentRent: string;
  propertyIntentSale: string;
  propertyIntentCommercial: string;
  propertyBhkAny: string;
  propertyBhkLabel: string;
  propertySqft: string;
  propertyFloor: string;
  propertyTypeFlat: string;
  propertyTypeHouse: string;
  propertyTypeRoom: string;
  propertyTypePg: string;
  propertyTypeShop: string;
  propertyTypeOffice: string;
  propertyTypeGodown: string;
  propertyTypePlot: string;
  propertyTypeWorkshop: string;
  propertyFurnishUnfurnished: string;
  propertyFurnishSemi: string;
  propertyFurnishFurnished: string;
  propertyRentSuffix: string;
  propertyDeposit: string;
  propertyBrokerage: string;
  propertyAvailableFrom: string;
  propertyAvailableNow: string;
  propertyEmpty: string;
  propertyEmptyBody: string;
  propertySampleTag: string;
  propertyReraClaimed: string;
  propertyReraVerified: string;
  propertyReraDisclaimer: string;
  propertyVisitAsk: string;
  propertyVisitSent: string;
  propertyVisitFailed: string;
  propertyServicesTitle: string;
  propertyServicesSub: string;
  propertyServiceBroker: string;
  propertyServiceLegal: string;
  propertyServiceTyping: string;
  propertyServiceStamp: string;
  propertyServiceCallback: string;
  propertyAskSub: string;
  propertyAskNotePlaceholder: string;
  propertyAskSubmit: string;
  propertyAskSent: string;
  propertyAskFailed: string;
  propertyNoMoneyNote: string;
  propertyClose: string;
  propertyHomeNote: string;
  crossLinkTitle: string;
  crossLinkMove: string;
  crossLinkReuseFurniture: string;
  crossLinkPropertyRent: string;
  crossLinkReuseParty: string;
  crossLinkPropertyKitchen: string;
  saveSearchCta: string;
  saveSearchSaved: string;
  saveSearchFailed: string;
  saveSearchLogin: string;
  savedSearchesTitle: string;
  savedSearchRemove: string;
  reportListing: string;
  reportRented: string;
  reportWrongPhoto: string;
  reportNoAnswer: string;
  reportSent: string;
  reportFailed: string;
  propertyComposeCta: string;
  propertyComposeTitle: string;
  propertyIntentLabel: string;
  propertyTypeLabel: string;
  propertyComposeTitleField: string;
  propertyComposeTitlePlaceholder: string;
  propertyComposeLocality: string;
  propertyComposeLocalityPlaceholder: string;
  propertyComposePriceRent: string;
  propertyComposePriceSale: string;
  propertyComposeDeposit: string;
  propertyComposeBrokerage: string;
  propertyComposeBrokerageHint: string;
  propertyComposePhoto: string;
  propertyComposePhotoCount: string;
  propertyComposePhotoFailed: string;
  propertyComposeSubmit: string;
  propertyComposePosted: string;
  propertyComposeLogin: string;
  propertyComposeFailed: string;
  propertyComposeErrTitle: string;
  propertyComposeErrLocality: string;
  propertyComposeErrPrice: string;
  propertyComposeErrPriceSale: string;
  propertyComposeErrPriceRent: string;
  propertyComposeErrMoney: string;
  propertyComposeErrBhk: string;
  homeFoodTitle: string;
  apFoodPick: string;
  /** Master-catalogue picker (the general shelf, not only food). */
  apMasterPick: string;
  apMasterSearch: string;
  apMasterEmpty: string;

  /* ── Top app switcher ── */
  appGrocery: string;
  appFood: string;
  appServices: string;
  appReuse: string;
  apFoodSearch: string;
  apFoodNone: string;

  /* ── Category Deep Dive (v2.0 Screen 2) ── */
  cdVegOnly: string;
  cdToggleVegA11y: string;
  cdToggleSearchA11y: string;
  cdSortPill: string;
  cdSortLowest: string;
  cdSortDiscount: string;
  cdPricePill: string;
  cdOffersPill: string;
  cdNearbyPill: string;
  cdTopRatedPill: string;
  cdChipUnder250: string;
  cdChip25Min: string;
  cdResetFilters: string;
  cdOfflineBanner: string;
  cdRemoveChipA11y: string;

  /* ── Product Detail (v2.0 Screen 3) ── */
  pdSaveAmount: string;
  pdCompareShops: string;
  pdVerifiedStore: string;
  pdTrustPakkaRate: string;
  pdTrustNoHiddenFees: string;
  pdFreshnessDetails: string;
  pdNutritionInfo: string;
  pdNutritionToggleA11y: string;
  pdQtyDecreaseA11y: string;
  pdQtyIncreaseA11y: string;
  pdViewBasket: string;
  pdNoPackSpecs: string;
  pdOffersSheetTitle: string;
  pdShareA11y: string;
  pdSaveWishlistA11y: string;
  pdRemoveWishlistA11y: string;

  /* ── Basket & Smart Checkout (v2.0 Screen 4) ── */
  cartItemEtaChip: string;
  cartItemsEtaChip: string;
  cartItemChip: string;
  cartItemsChip: string;
  cartFreeUnlockedSave: string;
  cartIfUnavailable: string;
  cartUndoRemoved: string;
  cartUndoAction: string;
  cartSendSimilar: string;
  cartSubToggleA11y: string;
  cartHaveCoupon: string;
  cartEditAddress: string;
  cartRecommended: string;
  cartSafeGuarantee: string;
  cartMorePayOptions: string;
  cartBackA11y: string;
  payPlaceCodCta: string;
  payProcessingCta: string;
  payOpeningSecure: string;
  paymentConfirmingTitle: string;
  paymentConfirmingBody: string;
  payTileInstant: string;
  payTileScan: string;
  payTileApp: string;
  payTileId: string;
  paySheetDismiss: string;
  payPageTag: string;
  payTotalToPay: string;
  paySecurePayments: string;
  payUseCoins: string;
  payAvailable: string;
  payCoinsSavingPrefix: string;
  payCoinsSavingTail: string;
  payUpdatingTotal: string;
  payUpiTitle: string;
  payUpiMeta: string;
  payUpiPopular: string;
  paySheetCod: string;
  paySheetCodMeta: string;
  paySheetCodOff: string;
  payMoreWays: string;
  paySheetWallets: string;
  payWalletsMeta: string;
  payCardEmi: string;
  payCardsMeta: string;
  payNetBanking: string;
  payBanksMeta: string;
  paySheetVpaLabel: string;
  paySheetVpaPlaceholder: string;
  payVerify: string;
  paySheetVpaBad: string;
  payTrustSecureTitle: string;
  payTrustFastTitle: string;
  payTrustFastMeta: string;
  payNowCta: string;
  payTrustLine: string;

  /* ── Live Order Tracking (v2.0 Screen 5) ── */
  otHelpBtn: string;
  otLiveTrackingBadge: string;
  otArrivingIn: string;
  otArrivingSoon: string;
  otOnWayFrom: string;
  otPreparingAt: string;
  otStepPlaced: string;
  otStepPacked: string;
  otStepOnTheWay: string;
  otStepNearYou: string;
  otStepDelivered: string;
  otMapEtaPill: string;
  otReassurance: string;
  otDefaultRider: string;
  otRiderVerified: string;
  otRatingLabel: string;
  otCallRiderA11y: string;
  otChatRiderA11y: string;
  otItemsPaidSummary: string;
  otSafePaymentBadge: string;
  otDeliveringToAddress: string;
  otViewReceipt: string;
  otCallUnavailableMsg: string;
  searchSortBestMatch: string;

  /* ── Seller & Rider Onboarding / KYC Completeness ── */
  lsOrNewShop: string;
  lsRegisterCta: string;
  lsRegisterHint: string;
  lsPhoneLabel: string;
  lsA11yClaim: string;
  lsA11yRegister: string;
  lsA11ySignOut: string;

  mrTitle: string;
  mrSubtitle: string;
  mrOwnerName: string;
  mrOwnerPlaceholder: string;
  mrBizName: string;
  mrBizPlaceholder: string;
  mrStoreName: string;
  mrStorePlaceholder: string;
  mrPhone: string;
  mrPhonePlaceholder: string;
  mrPhoneHint: string;
  mrZone: string;
  mrAddress: string;
  mrAddressPlaceholder: string;
  mrPincode: string;
  mrKycSection: string;
  mrKycSectionHint: string;
  mrGstin: string;
  mrFssai: string;
  mrPanLast4: string;
  mrUpi: string;
  mrUpiPlaceholder: string;
  mrSubmitting: string;
  mrDoneTitle: string;
  mrDoneBody: string;
  mrOpenDashboard: string;
  mrErrFields: string;
  mrErrPincode: string;
  mrErrZone: string;
  mrErrGeneric: string;

  soTitle: string;
  soKycVerified: string;
  soKycPending: string;
  soKycRejected: string;
  soKycNone: string;
  soStepProfile: string;
  soStepKyc: string;
  soStepPayout: string;
  soStepCatalog: string;
  soStepOpen: string;
  soPayoutVerified: string;
  soPayoutPending: string;
  soPayoutMissing: string;
  soCatalogCount: string;
  soAddProductsCta: string;
  soStoreLive: string;
  soStoreClosed: string;
  soResubmitCta: string;
  soUploadKycDoc: string;
  soKycDocUploaded: string;
  soUploadPendingHint: string;
  soSubmitKycBtn: string;
  soSubmittedOk: string;
  soSubmittedErr: string;
  soPendingLocked: string;
  soDashBannerPending: string;
  soDashBannerAction: string;

  msGstinLabel: string;
  msGstinHint: string;
  msSaveBtn: string;
  msSavingBtn: string;
  msSignOut: string;
  msSignOutHint: string;

  raVehicleTypeLabel: string;
  raVehicleBike: string;
  raVehicleEv: string;
  raVehicleAuto: string;
  raZoneLabel: string;
  raAadhaarLabel: string;
  raAadhaarPlaceholder: string;
  raUpiLabel: string;
  raUpiPlaceholder: string;
  raErrAadhaar: string;

  rkHeaderEyebrow: string;
  rkBadgeAllVerified: string;
  rkBadgeActionNeeded: string;
  rkSelfiePassed: string;
  rkSelfieRequired: string;
  rkRetakeSelfie: string;
  rkSelfieFailed: string;
  rkDocsTitle: string;
  rkEditKycBtn: string;
  rkSubmitKycBtn: string;
  rkKycUpdateSaved: string;
  rkKycUpdateErr: string;
  rkErrUpi: string;
  rkPendingUpdateNote: string;
  rkLabelDl: string;
  rkLabelRc: string;
  rkLabelAadhaar: string;
  rkLabelUpi: string;
  rkDetailMissing: string;
  rkDetailVerified: string;
  rkDetailUnderReview: string;
  rkSignOutTitle: string;
  reusePhotosLabel: string;
  reusePhotoAdd: string;
  reusePhotoRemove: string;
  reusePhotoUploading: string;
  reusePhotoFailed: string;
  reuseMyListings: string;
  reuseMyListingsN: string;
  reuseMyListingsEmpty: string;
  reuseMyListingsLoadFailed: string;
  reuseStillAvailable: string;
  reuseMarkSold: string;
  reuseStatusLive: string;
  reuseStatusPaused: string;
  reuseStatusSold: string;
  reuseStillAvailableOk: string;
  reuseMarkSoldOk: string;
  reuseMyListingFailed: string;
  reuseDealDone: string;
  reuseDealDoneNote: string;
  reuseHandoverShowPin: string;
  reuseHandoverPinNote: string;
  reuseHandoverReceived: string;
  reuseHandoverEnterPin: string;
  reuseHandoverPinPlaceholder: string;
  reuseHandoverConfirm: string;
  reuseHandoverCancel: string;
  reuseHandoverWaitingBuyer: string;
  reuseHandoverWaitingSeller: string;
  reuseHandoverFailed: string;
  reuseHandoverWorking: string;
  reusePinWrong: string;
  reusePinLocked: string;
  reusePinNoPin: string;
  reuseReportListing: string;
  reuseReportSold: string;
  reuseReportWrongPhoto: string;
  reuseReportNoAnswer: string;
  reuseReportScam: string;
  reuseReportSent: string;
  reuseReportFailed: string;
  apvReuseReportsQueue: string;
  apvReuseReportsQueueA11y: string;
  reuseReportsEmpty: string;
  reuseReportsFailed: string;
  reuseReportsKeep: string;
  reuseReportsRemove: string;
  reuseReportsKept: string;
  reuseReportsRemoved: string;
  reuseReportsActionFailed: string;
  reuseSellerView: string;
  reuseSellerSheetTitle: string;
  reuseSellerSince: string;
  reuseSellerDealsDone: string;
  reuseSellerReviewsTitle: string;
  reuseSellerNoReviews: string;
  reuseSellerRating: string;
  reuseSellerNoListings: string;
  reuseSellerLoadFailed: string;
  reuseReviewTitle: string;
  reuseReviewTagOnTime: string;
  reuseReviewTagAsDescribed: string;
  reuseReviewTagPolite: string;
  reuseReviewTagCareful: string;
  reuseReviewBodyPlaceholder: string;
  reuseReviewSubmit: string;
  reuseReviewSent: string;
  reuseReviewFailed: string;
  reuseReviewAlready: string;
  reuseReviewStarA11y: string;
  reuseRentPickStart: string;
  reuseRentStartToday: string;
  reuseRentStartTomorrow: string;
  reuseRentDaysLabel: string;
  reuseRentOneDay: string;
  reuseRentDays: string;
  reuseRentTotalLabel: string;
  reuseRentDealLine: string;
  authEmailSendBtn: string;
  authEmailHint: string;
  authChangeEmailBtn: string;
  authChangeEmailA11y: string;
  authChangePhoneA11y: string;
  authEnterEmailAgainErr: string;
  zaffyPausedTitle: string;
  zaffyPausedBody: string;
  zaffyMemoryConfirmTap: string;
  trackFreeCancelTitle: string;
  trackFreeCancelBody: string;
  rtDutySaveFailedTitle: string;
  rtDutySaveFailedBody: string;
  accPasskeyRemoveTitle: string;
  accPasskeyRemoveBody: string;
  accPasskeyRemoveBtn: string;
  adminCatApproveTitle: string;
  adminCatRejectTitle: string;
  adminCatApproveBody: string;
  adminCatRejectBody: string;
  adminCatApproveBtn: string;
  adminCatRejectBtn: string;
  adminCatLiveNotice: string;
  adminCatActionFailed: string;
  cdCompareNShops: string;
  wlCheckoutRuleTitle: string;
  wlCheckoutRuleSub: string;
  wlApplyHintOn: string;
  wlApplyHintOff: string;
  addrSaveNote: string;
  addrNoteSaved: string;
  proSuccessNotice: string;
  adsPaySentNotice: string;
  medRxAttached: string;
  medRxUploading: string;
  medRxRemoveA11y: string;
  medRxSignInHint: string;
  ldRateGuideBadge: string;
  ldRatePair: string;
  ldRateSingle: string;
  ldRatePress: string;
  ldRateSaree: string;
  ldRateBedsheet: string;
  ldRateBlanket: string;
  homeFlashSaleTitle: string;
  homeFlashSaleBadge: string;
  sdRecommendedTitle: string;
  sdOrderedAgainTag: string;
  promoValidCoins: string;
  promoValidFreeDelivery: string;
  promoValidDiscount: string;
  promoInvalidExpired: string;
  promoMinOrderReason: string;
  promoLimitReached: string;
  miRemovePhoto: string;
  miScanPackInfo: string;
  miPackScanning: string;
  miPackSaved: string;
  miPackUnreadable: string;
  apCatalogLookup: string;
  apCatalogNoHit: string;
  khPayoutBreakdownTitle: string;
  khHeldWindow: string;
  khEligibleNext: string;
  khProcessingBank: string;
  khTotalPaidBank: string;
  khClawbackPending: string;
  khRecentPayouts: string;
  khNoPayoutsYet: string;
  khTransferUtr: string;
  opsSaveFailed: string;
  opsReassignSuccess: string;
  opsReassignFailed: string;
  opsSnapshotTitle: string;
  opsSnapshotCash: string;
  opsSnapshotRevenue: string;
  opsSnapshotUnmatched: string;
  opsSnapshotBreaks: string;
  opsZoneSaveSuccess: string;
  opsZoneAddBtn: string;
  opsZoneEditBtn: string;
  vaultSellerPayoutsTitle: string;
  vaultMoneyReportTitle: string;
  vaultVerifyAcctBtn: string;
  vaultApproveBtn: string;
  vaultMarkPaidBtn: string;
  vaultFailBtn: string;
  crHsnAuditTitle: string;
  crBarcodeQueueTitle: string;
  crBulkApproveBtn: string;
  opsZoneCodeHint: string;
  opsZoneNameHint: string;
  opsZoneRadiusHint: string;
  opsZoneBaseFeeHint: string;
  opsZoneFreeHint: string;
  vaultUtrHint: string;
  crMasterSkuHint: string;
  crHsnGstFmt: string;
  vaultRevCashFmt: string;
  vaultPayableFmt: string;
  amPlanReqFmt: string;
  amCampaignMetaFmt: string;
  crApplyBarcodeBtn: string;
  crRejectBarcodeBtn: string;
  amAdsAndPlansTitle: string;
  amApproveAdBtn: string;
  amRejectAdBtn: string;
  amPauseAdBtn: string;
  amActivatePlanBtn: string;
  amUpdatePriceBtn: string;
  reuseCertBadge: string;
  reuseCertGet: string;
  reuseCertFeeLow: string;
  reuseCertFeeHigh: string;
  reuseCertApplyTitle: string;
  reuseCertApplyBody: string;
  reuseCertRequested: string;
  reuseCertFailed: string;
  reuseCertTested: string;
  reuseCertViewAudit: string;
  reuseCertAuditTitle: string;
  reuseCertAuditCondition: string;
  reuseCertAuditParts: string;
  reuseCertAuditVerdict: string;
  reuseCertAuditIssuedOn: string;
  reuseCertAuditValidUntil: string;
  reuseCertAuditNoReport: string;
  reuseCertExpert: string;
  reuseDraftRestored: string;
  reuseDraftDiscard: string;
  reuseHealthTitle: string;
  reuseHealthMissingCount: string;
  reuseHealthReady: string;
  trackNoActiveSub: string;
  opsExitPreview: string;

  // Zaff Hub & Partner Onboarding Sheet
  zaffHubTitle: string;
  zaffHubCity: string;
  zaffHubAccountChip: string;
  zaffHubAccountChipA11y: string;
  zaffHubCloseA11y: string;
  zaffHubAskEyebrow: string;
  zaffHubAskLive: string;
  zaffHubAskPlaceholder: string;
  zaffHubAskA11y: string;
  zaffHubChipPrint: string;
  zaffHubChipElectrician: string;
  zaffHubChipPlumber: string;
  zaffHubChipMilk: string;
  zaffHubChipAcRepair: string;
  zaffHubChipMedicine: string;
  zaffHubChipWaterCan: string;
  zaffHubChipGasKey: string;
  zaffHubServicesLabel: string;
  zaffHubSvcGrocery: string;
  zaffHubSvcGrocerySub: string;
  zaffHubSvcFood: string;
  zaffHubSvcFoodSub: string;
  zaffHubSvcMove: string;
  zaffHubSvcMoveSub: string;
  zaffHubSvcServices: string;
  zaffHubSvcServicesSub: string;
  zaffHubSvcReUse: string;
  zaffHubSvcReUseSub: string;
  zaffHubSvcProperty: string;
  zaffHubSvcPropertySub: string;
  zaffHubSvcResha: string;
  zaffHubSvcReshaSub: string;
  zaffHubSvcZaffCo: string;
  zaffHubSvcZaffCoSub: string;
  zaffHubSvcPartner: string;
  zaffHubSvcPartnerSub: string;
  zaffHubInviteTitle: string;
  zaffHubInviteSub: string;
  zaffHubInviteCta: string;
  partnerSheetPill: string;
  partnerSheetTitle: string;
  partnerSheetSub: string;
  partnerRoleShop: string;
  partnerRoleService: string;
  partnerRoleRider: string;
  partnerFieldShop: string;
  partnerFieldService: string;
  partnerFieldRider: string;
  partnerFieldName: string;
  partnerFieldNamePlaceholder: string;
  partnerFieldPhone: string;
  partnerFieldPhonePlaceholder: string;
  partnerSubmitCta: string;
  partnerFooterNote: string;
  partnerValidationError: string;

  // Explore Tab v3 Redesign
  explore3LiveBadge: string;
  explore3LensAll: string;
  explore3LensRides: string;
  explore3LensPros: string;
  explore3LensFood: string;
  explore3LensMarket: string;
  explore3ZaffyChip: string;
  explore3PulseMorning: string;
  explore3PulseMidday: string;
  explore3PulseEvening: string;
  explore3PulseNight: string;
  explore3ZoneSummary: string;
  explore3PulseOpenPill: string;
  explore3FoodTitle: string;
  explore3FoodSub: string;
  explore3FoodTag: string;
  explore3ReuseTitle: string;
  explore3ReuseSub: string;
  explore3PropertyTitle: string;
  explore3PropertySub: string;
  explore3LaundryTitle: string;
  explore3LaundrySub: string;
  explore3ServicesTitle: string;
  explore3ServicesSub: string;
  explore3MoveFrom: string;
  explore3VisitFeeLabel: string;
  explore3OutletsCount: string;
  explore3ViralBadge: string;
  explore3ViralTitle: string;
  explore3ViralSub: string;
  explore3ViralShareCta: string;
  explore3ViralRewardsCta: string;
  explore3ViralShareMsg: string;
  explore3ProBadge: string;
  explore3ProSub: string;
  explore3ProCta: string;
  explore3EmptyMatchTitle: string;
  explore3ZonesDrawerLabel: string;
  explore3TabKarigars: string;
  explore3TabPharmacies: string;
  explore3TabShops: string;
  explore3NoPharmacy: string;
  explore3SearchStoreCta: string;
  explore3ZaffyBridgeCta: string;
}

/**
 * One translated string, keyed by the language tags that have a translation.
 * `mwr` is **मारवाड़ी (Marwari)**, the pilot's market language — required like
 * the rest, since a missing entry falls back to Hindi rather than breaking the
 * screen but leaves the picker claiming a language it does not deliver.
 */
/**
 * One legacy phrase, in every language we ship.
 *
 * `mwr` used to be optional (as `mr`), and `translateText()` fell back `entry.mr ?? entry.hi`
 * — which meant a customer who picked मारवाड़ी silently got Hindi for all 229
 * legacy phrases while the picker said otherwise. Optional is what let that
 * happen, so it is required now: a missing Marwari string is a compile error.
 */

export type UiTranslation = { hi: string; 'hi-Latn': string; mwr: string };

export type TranslationKey = keyof TranslationDictionary;
