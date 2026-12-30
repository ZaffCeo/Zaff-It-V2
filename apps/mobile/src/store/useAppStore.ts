import AsyncStorage from '@react-native-async-storage/async-storage';
import type { ReuseRadius } from '@/core/reuse/reuseModel';
import { create } from 'zustand';
import { deliveryFeePaise as deliveryFeePaiseFor } from '@zaff-it/shared/pricing/deliveryFee';
import { createJSONStorage, persist } from 'zustand/middleware';
import type { ColorSchemeMode } from '@zaff-it/shared/tokens';
import type { AppLanguage } from '@/i18n';
import { detectDeviceLanguage } from '@/i18n/detect';
import { resetCartQuote } from '@/core/cart/quote/cartQuoteStore';
import { recordRecentlyViewed, type ViewedProduct } from '@/features/recentlyViewed/recentlyViewed';
import { removalAfterDelta, withRestored } from '@/features/cart/undo';

export type UserRole = 'customer' | 'merchant' | 'rider' | 'admin';

/**
 * Personas a person can *look like*.
 *
 * Narrower than `UserRole` on purpose: `admin` is missing. The admin console is
 * a web app and must not become a phone persona by accident — a persona has to
 * have a whole navigation tree this app can render, and the phone will never
 * render the admin tree. If that changes, it changes here, in one place.
 */
export type PersonaRole = 'customer' | 'merchant' | 'rider';

/**
 * Personas implied by the roles a user holds.
 *
 * Always includes `customer`: see the note on `roles` — being signed in *is* the
 * customer role (no policy uses `has_role('customer')`), so a merchant shopping
 * for himself is not a special case, he is simply a signed-in person.
 */
export const personasFor = (roles: UserRole[]): PersonaRole[] => {
  const out: PersonaRole[] = ['customer'];
  if (roles.includes('merchant')) out.push('merchant');
  if (roles.includes('rider')) out.push('rider');
  return out;
};

/**
 * UUID guard: Postgres uuid columns reject any non-uuid string. Older dev
 * builds persisted placeholder ids like "dev-customer-makrana" under the same
 * storage key; hydrating those into today's store makes PostgREST fail with
 * `invalid input syntax for type uuid`. Sanitize on rehydrate AND on set.
 */
const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
export const isUuid = (v: unknown): v is string => typeof v === 'string' && UUID_RE.test(v);
/** Null out any persisted value that is non-null and not a uuid. */
const uuidOrNull = (v: unknown): string | null => (isUuid(v) ? v : null);

export type OrderStatus =
  'pending' | 'accepted' | 'packing' | 'dispatched' | 'delivered' | 'cancelled';

export interface CartItem {
  productId: string;
  storeId: string;
  storeName: string;
  name: string;
  unitLabel: string;
  unitPricePaise: number; // Strictly integer paise
  mrpPaise: number; // Strictly integer paise
  quantity: number;
  imageUrl?: string | null;
}

export interface CartTotalsPaise {
  subtotalPaise: number;
  deliveryFeePaise: number;
  handlingFeePaise: number;
  discountPaise: number;
  grandTotalPaise: number;
}

export interface MakranaZoneInfo {
  id: string;
  name: string;
  city: string;
  serviceable: boolean;
  minOrderPaise: number;
  baseDeliveryFeePaise: number;
  freeDeliveryThresholdPaise: number;
  formattedAddress: string;
}

export interface AppState {
  // Session & Preferences
  userId: string | null;
  phone: string | null;
  /**
   * The role this session was *signed in with* — one value, from the JWT.
   *
   * Kept because half a dozen screens branch on it (`ProScreen`, the merchant
   * registration flow), but it is **not** the authority for what the user may
   * do: that is `roles` below, read from `user_roles` through `my_roles()`, and
   * enforced by RLS.
   *
   * The gap this leaves is the bug the persona layer exists to close: a merchant
   * approved by an admin gets a row in `user_roles`, and nothing ever puts it in
   * the JWT, so `role` stays `'customer'` forever and the seller console is
   * unreachable. See `roles` and `activePersona`.
   */
  role: UserRole;
  /**
   * Every role this user actually holds, from `public.my_roles()`.
   *
   * Server-authoritative in the sense that matters: the client never adds to
   * this array, it only writes what the RPC returned. A role removed in the
   * database disappears from the app on the next refresh, and a role the user
   * does not hold cannot be conjured by editing the persisted store — the
   * screens behind it are gated by RLS regardless.
   *
   * Always contains `'customer'` for a signed-in user, because customer is not
   * a granted role: `has_role('customer')` is never used by any policy. Being
   * signed in *is* the customer role (31 policies key off `auth.uid()`).
   */
  roles: UserRole[];
  /**
   * Which persona the user is looking at right now.
   *
   * A **preference**, not a permission. It survives a restart, but every login
   * re-validates it against `roles`; if the role is gone, it falls back to
   * `customer`. Instagram's personal/professional switch works the same way.
   */
  activePersona: PersonaRole;
  language: AppLanguage;
  /** False until the customer picks a language themselves (or rehydrates one). */
  languageChosen: boolean;
  colorScheme: ColorSchemeMode;
  hasCompletedOnboarding: boolean;

  // Zone, Address & Location
  zone: MakranaZoneInfo;
  selectedAddressId: string | null;
  selectedAddressLabel: string;

  /**
   * Zaff ReUse: how far the customer will travel for a second-hand thing.
   * `null` = anywhere in the zone. A preference, so it is persisted with the
   * language rather than living in one screen's state — reopening the hub to
   * find the radius reset to 3 km is the app forgetting an answer it was given.
   */
  reuseRadiusKm: ReuseRadius;

  // Runtime notification badge (not persisted intentionally via partialize)
  unreadNotificationCount: number;

  // Offline-persisted single-store Cart (integer paise)
  cartStoreId: string | null;
  cartStoreName: string | null;
  cartItems: CartItem[];
  /** The line the last quantity change emptied, so the UI can offer Undo.
   *  Runtime-only: excluded from partialize, because a reload must not
   *  resurrect an undo for a basket the customer is no longer looking at. */
  lastCartRemoval: CartItem | null;
  /** Product-view history, persisted; newest first (see features/recentlyViewed). */
  recentlyViewed: ViewedProduct[];
  couponCode: string | null;
  promoCode: string | null;
  /** bump to make Home open the Parchi list modal (cross-screen trigger) */
  parchiRequestTick: number;
  activeOrderId: string | null;
  /** Temporary admin preview toggle for browsing as a customer on web without signing out. */
  adminPreviewCustomer: boolean;

  // Actions
  setSession: (
    userId: string | null,
    phone: string | null,
    role?: UserRole,
    opts?: { allowNonUuid?: boolean },
  ) => void;
  setRole: (role: UserRole) => void;
  /** Replace the held-role list with exactly what `my_roles()` returned. */
  setRoles: (roles: UserRole[]) => void;
  /** Switch persona. Ignored unless the role is actually held. */
  setActivePersona: (persona: PersonaRole) => void;
  setAdminPreviewCustomer: (preview: boolean) => void;
  setLanguage: (language: AppLanguage) => void;
  setColorScheme: (mode: ColorSchemeMode) => void;
  completeOnboarding: () => void;
  setZone: (zone: MakranaZoneInfo) => void;
  setSelectedAddressId: (addressId: string | null) => void;
  setSelectedAddressLabel: (label: string) => void;
  setSelectedAddress: (addressId: string | null, label: string) => void;
  setActiveOrderId: (orderId: string | null) => void;
  setCouponCode: (code: string | null) => void;
  setPromoCode: (code: string | null) => void;
  setParchiRequestTick: (tick: number) => void;
  setUnreadNotificationCount: (count: number) => void;
  setReuseRadiusKm: (km: ReuseRadius) => void;

  addToCart: (item: Omit<CartItem, 'quantity'>) => void;
  updateItemQuantity: (productId: string, delta: number, storeId?: string | null) => void;
  /** Put back the line `updateItemQuantity` just emptied — the Undo action. */
  undoLastRemoval: () => void;
  /** Hide the Undo affordance after its timeout, leaving the cart untouched. */
  dismissLastRemoval: () => void;
  clearCart: () => void;
  /** Drop one shop's lines — what "this part of the basket is now an order" means. */
  removeCartStore: (storeId: string) => void;
  /** Record a product the customer opened; dedupes and caps (see recentlyViewed). */
  recordProductView: (item: Omit<ViewedProduct, 'viewedAt'>) => void;
  signOutReset: () => void;
}

const DEFAULT_MAKRANA_ZONE: MakranaZoneInfo = {
  id: 'zone_makrana_central',
  name: 'Makrana Central',
  city: 'Makrana',
  serviceable: true,
  minOrderPaise: 9900,
  // MKN-CENTRAL row in public.service_zones (server is authoritative at checkout).
  baseDeliveryFeePaise: 2000,
  freeDeliveryThresholdPaise: 19900,
  formattedAddress: 'Station Road, Makrana, Rajasthan 341505',
};

/**
 * Strictly integer paise math. Never uses floating-point arithmetic.
 */
export function computeLocalCartTotalsPaise(
  items: CartItem[],
  /* Kept in the signature on purpose: every caller passes the delivery zone, and
   * it is still what decides serviceability and the minimum order. It no longer
   * decides the fee — the fee is the shared ladder, see the note below the
   * subtotal. */
  _zone: MakranaZoneInfo,
): CartTotalsPaise {
  const subtotalPaise = items.reduce((sum, item) => {
    const unit = Math.trunc(item.unitPricePaise);
    const qty = Math.max(0, Math.trunc(item.quantity));
    return sum + unit * qty;
  }, 0);

  if (subtotalPaise === 0) {
    return {
      subtotalPaise: 0,
      deliveryFeePaise: 0,
      handlingFeePaise: 0,
      discountPaise: 0,
      grandTotalPaise: 0,
    };
  }

  /*
   * Delivery comes from the shared ladder, the same table the meter above the bill
   * reads. This used to price off `zone.baseDeliveryFeePaise` and the zone's own
   * free threshold, which is a *different* rule from the one the meter renders —
   * so before the server preview arrived the cart showed "₹20 · free at ₹199" in
   * the bill and "₹30 · free at ₹299" eight pixels above it.
   *
   * `zone` still decides serviceability and the minimum order; it no longer
   * decides the fee. The server preview (and the charging RPC) remain the
   * authority on what is actually collected; see docs/design/delivery-fees.md for
   * the distance-slab legacy path that still charges today.
   */
  const deliveryFeePaise = deliveryFeePaiseFor(subtotalPaise);
  // Handling fee — doc §6: ₹5 (cart < ₹199) · ₹10 (cart >= ₹199). Offline fallback estimate;
  // server cart-preview / create_checkout_order are authoritative.
  const handlingFeePaise = subtotalPaise < 19900 ? 500 : 1000;
  const discountPaise = 0; // Server-authoritative promos applied via cart-preview
  const grandTotalPaise = Math.max(
    0,
    subtotalPaise + deliveryFeePaise + handlingFeePaise - discountPaise,
  );

  return {
    subtotalPaise,
    deliveryFeePaise,
    handlingFeePaise,
    discountPaise,
    grandTotalPaise,
  };
}

/**
 * Integer paise → ₹ string, without floating-point precision errors.
 *
 * Re-exported rather than implemented here: the store is imported by nearly every
 * screen, so keeping a formatter on it invited this exact file to become the
 * "third" money implementation. The shared module owns the rule now.
 */
export { formatPaise } from '@zaff-it/shared/money';
import { isLanguageLoaded, loadLanguage } from '@/i18n';

export const useAppStore = create<AppState>()(
  persist(
    (set, get) => ({
      userId: null,
      phone: null,
      role: 'customer',
      roles: [],
      activePersona: 'customer',
      /* First paint follows the device; a stored choice overrides it on hydrate. */
      language: detectDeviceLanguage(),
      languageChosen: false,
      colorScheme: 'light',
      hasCompletedOnboarding: false,
      unreadNotificationCount: 0,
      /* Three kilometres is the default the hub's chip shows: the town, not the
       * district. Widening is one tap away in the header. */
      reuseRadiusKm: 3,
      zone: DEFAULT_MAKRANA_ZONE,
      selectedAddressId: null,
      selectedAddressLabel: '',
      cartStoreId: null,
      cartStoreName: null,
      cartItems: [],
      lastCartRemoval: null,
      recentlyViewed: [],
      couponCode: null,
      promoCode: null,
      activeOrderId: null,
      parchiRequestTick: 0,
      adminPreviewCustomer: false,

      setSession: (userId, phone, role, opts) =>
        set((state) => ({
          // Never let a non-uuid session id leak into uuid-filtered queries —
          // except an explicit dev-mode session (backend NOT configured, so no
          // uuid query can ever run). Real logins always pass auth.uuid().
          userId:
            userId === null
              ? null
              : (uuidOrNull(userId) ?? (opts?.allowNonUuid === true ? userId : null)),
          phone,
          role: role ?? state.role,
        })),

      setRole: (role) => set({ role }),
      setAdminPreviewCustomer: (preview) => set({ adminPreviewCustomer: preview }),

      setRoles: (roles) =>
        set((state) => {
          const allowed = personasFor(roles);
          /*
           * Keep the persona if it is still held, else fall back to customer.
           * This re-validation is what makes `activePersona` a preference and
           * not a permission: revoking the merchant role removes the persona on
           * the next `my_roles()` refresh even though the choice was persisted.
           */
          const activePersona = allowed.includes(state.activePersona)
            ? state.activePersona
            : 'customer';
          return { roles, activePersona };
        }),

      setActivePersona: (persona) =>
        set((state) =>
          personasFor(state.roles).includes(persona) ? { activePersona: persona } : state,
        ),
      /*
       * Switch language — but never before its chunks are in memory.
       *
       * A locale dictionary and its phrase bundle are separate chunks
       * (`i18n/index.ts`). Writing `language` first would render one frame of the
       * new language with the old phrases — or worse, English, because that is the
       * fallback for a dictionary that has not arrived. So the switch is deferred
       * until the load resolves: the screen stays readable in the language the
       * customer already understands, then swaps once, whole.
       *
       * Every picker (splash, login, account) gets this for free, and no call site
       * has to remember the rule. `loadLanguage` never rejects, so a failed chunk
       * still lands on the fallback rather than leaving the switch half-done.
       */
      setLanguage: (language) => {
        if (isLanguageLoaded(language)) {
          set({ language, languageChosen: true });
          return;
        }
        void loadLanguage(language).then(() => set({ language, languageChosen: true }));
      },
      setColorScheme: (colorScheme) => set({ colorScheme }),
      completeOnboarding: () => set({ hasCompletedOnboarding: true }),
      setUnreadNotificationCount: (count: number) =>
        set({ unreadNotificationCount: Math.max(0, Math.trunc(count)) }),
      setReuseRadiusKm: (km) => set({ reuseRadiusKm: km }),
      setZone: (zone) => set({ zone }),
      setSelectedAddressId: (selectedAddressId) => set({ selectedAddressId }),
      setSelectedAddressLabel: (selectedAddressLabel) => set({ selectedAddressLabel }),
      setSelectedAddress: (selectedAddressId, selectedAddressLabel) =>
        set({ selectedAddressId, selectedAddressLabel }),
      setActiveOrderId: (activeOrderId) => set({ activeOrderId }),
      setCouponCode: (couponCode) => set({ couponCode, promoCode: couponCode }),
      setPromoCode: (promoCode) => set({ promoCode, couponCode: promoCode }),

      setParchiRequestTick: (tick) => set({ parchiRequestTick: tick }),

      /*
       * One basket. No shop owns it.
       *
       * This used to refuse an item from a second shop and hand the screen a
       * `switchedStore` flag so it could ask "Replace Basket?" — a question that
       * only existed because `carts.store_id` was singular. The customer does not
       * shop by shop, so the question is gone: items land, the basket grows across
       * shops, and fulfillment (which shop packs what, in which order a rider
       * collects) is the platform's problem, not the shopper's.
       *
       * `cartStoreId`/`cartStoreName` survive as *derived* conveniences for the
       * screens that still price against one store; they are `null` the moment the
       * basket spans shops, and nothing in the customer UI prints them.
       */
      addToCart: (incoming) => {
        const state = get();
        const safeItem: Omit<CartItem, 'quantity'> = {
          ...incoming,
          unitPricePaise: Math.trunc(incoming.unitPricePaise),
          mrpPaise: Math.trunc(incoming.mrpPaise),
        };

        // Row 32: a cart line is (product, shop). Matching product alone merged
        // the same catalogue product from a second shop into the first shop's
        // line (its price, its store) instead of adding a second line.
        const existingIndex = state.cartItems.findIndex(
          (i) => i.productId === safeItem.productId && i.storeId === safeItem.storeId,
        );
        const nextItems = [...state.cartItems];
        if (existingIndex >= 0) {
          const existing = nextItems[existingIndex];
          nextItems[existingIndex] = {
            ...existing,
            quantity: existing.quantity + 1,
          };
        } else {
          nextItems.push({ ...safeItem, quantity: 1 });
        }

        const storeIds = new Set(nextItems.map((i) => i.storeId));
        const single = storeIds.size === 1 ? nextItems[0] : null;

        set({
          cartItems: nextItems,
          cartStoreId: single?.storeId ?? null,
          cartStoreName: single?.storeName ?? null,
        });
      },

      updateItemQuantity: (productId, delta, storeId) => {
        const state = get();
        // Row 32: adjust ONE line — the (product, shop) line. The old map hit
        // every line sharing the productId, and the derived cartStoreId was
        // carried over stale: after the minus button emptied one shop's last
        // line, cartStoreId still named that shop (or stayed null forever),
        // which stopped the price preview. Recompute it from what remains.
        const targetIndex = state.cartItems.findIndex(
          (item) =>
            item.productId === productId &&
            (storeId === undefined || storeId === null || item.storeId === storeId),
        );
        if (targetIndex < 0) return;
        const removed = removalAfterDelta(state.cartItems, productId, delta, storeId);
        const nextItems = state.cartItems
          .map((item, idx) =>
            idx === targetIndex ? { ...item, quantity: Math.trunc(item.quantity + delta) } : item,
          )
          .filter((item) => item.quantity > 0);

        const storeIds = new Set(nextItems.map((i) => i.storeId));
        const single = storeIds.size === 1 ? nextItems[0] : null;

        set({
          cartItems: nextItems,
          cartStoreId: single?.storeId ?? null,
          cartStoreName: single?.storeName ?? null,
          // Basket khali hui to coupon/promo bhi clear — warna stale code
          // agli cart me galat discount laga dega (clearCart parity).
          couponCode: nextItems.length > 0 ? state.couponCode : null,
          promoCode: nextItems.length > 0 ? state.promoCode : null,
          lastCartRemoval: removed ?? state.lastCartRemoval,
        });
      },

      undoLastRemoval: () => {
        const state = get();
        const removed = state.lastCartRemoval;
        if (!removed) return;
        const nextItems = withRestored(state.cartItems, removed);
        const storeIds = new Set(nextItems.map((item) => item.storeId));
        const single = storeIds.size === 1 ? nextItems[0] : null;
        set({
          cartItems: nextItems,
          cartStoreId: single?.storeId ?? null,
          cartStoreName: single?.storeName ?? null,
          lastCartRemoval: null,
        });
      },

      dismissLastRemoval: () => set({ lastCartRemoval: null }),

      /*
       * Emptying the basket also drops its price.
       *
       * The quote is a module store outside Redux (see `cartQuoteStore`), so it
       * does not rehydrate, reset or get wiped by anything the persist middleware
       * does. If it survived an empty basket, the next basket's pill could be
       * handed the previous basket's confirmed total — the exact "a number nobody
       * checked" failure the pill's `≈` mark exists to prevent.
       */
      clearCart: () => {
        resetCartQuote();
        set({
          cartItems: [],
          cartStoreId: null,
          cartStoreName: null,
          couponCode: null,
          promoCode: null,
          lastCartRemoval: null,
        });
      },

      recordProductView: (item) =>
        set({ recentlyViewed: recordRecentlyViewed(get().recentlyViewed, item, Date.now()) }),

      /*
       * A basket can be placed in parts when it spans shops (the platform turns
       * it into one order per shop). When one part is ordered, only that shop's
       * lines leave the basket; everything else the customer chose is untouched.
       */
      removeCartStore: (storeId) => {
        const state = get();
        const nextItems = state.cartItems.filter((item) => item.storeId !== storeId);
        if (nextItems.length === 0) {
          resetCartQuote();
          set({
            cartItems: [],
            cartStoreId: null,
            cartStoreName: null,
            couponCode: null,
            promoCode: null,
            lastCartRemoval: null,
          });
          return;
        }
        const singleStore = new Set(nextItems.map((i) => i.storeId)).size === 1;
        set({
          cartItems: nextItems,
          cartStoreId: singleStore ? nextItems[0].storeId : null,
          cartStoreName: singleStore ? nextItems[0].storeName : null,
          lastCartRemoval: null,
        });
      },

      signOutReset: () =>
        set({
          userId: null,
          phone: null,
          role: 'customer',
          /*
           * Personas die with the session. A sign-out is the one moment where
           * a leftover `activePersona: 'merchant'` would be visible to the next
           * person on the device — `roles: []` already hides the console, but
           * leaving the *choice* behind would render a customer persona flash.
           */
          roles: [],
          activePersona: 'customer',
          adminPreviewCustomer: false,
          activeOrderId: null,
          selectedAddressId: null,
          selectedAddressLabel: '',
          // AUDIT H4: the next user on this device must never inherit the
          // previous user's basket, coupon or promo code.
          cartItems: [],
          cartStoreId: null,
          cartStoreName: null,
          couponCode: null,
          promoCode: null,
        }),
    }),
    {
      name: 'zaff-it-app-storage-v1',
      /*
       * v3: the Marwari language key was `mr`, which in BCP-47 means Marathi.
       * It is `mwr` now (ISO 639-3). A customer who picked मारवाड़ी on an older
       * build has the literal string "mr" in storage, and without this line
       * `getTranslation('mr')` would miss and quietly return English — they
       * would open the app one day and find their language gone.
       */
      version: 3,
      migrate: (persisted) => {
        const p = (persisted ?? {}) as Record<string, unknown>;
        return {
          ...p,
          // v2: session ids are intentionally not persisted — stale or fake ids
          // from older builds must never reach uuid-filtered queries.
          userId: null,
          phone: null,
          activeOrderId: uuidOrNull(p.activeOrderId),
          selectedAddressId: uuidOrNull(p.selectedAddressId),
          cartStoreId: uuidOrNull(p.cartStoreId),
          // v3: `mr` → `mwr`. Applied on every migration rather than only for
          // older versions, because the value can also arrive from a hand-edited
          // dev build or a restored backup, and a no-op is cheap.
          language: p.language === 'mr' ? 'mwr' : (p.language as string | undefined),
        };
      },
      storage: createJSONStorage(() => AsyncStorage),
      /*
       * A stored language is a *decision* and always wins. Only a first install
       * (nothing persisted) adopts the device language — otherwise a customer who
       * picked मारवाड़ी on a phone whose OS is English would be flipped back to
       * English on every launch, which is exactly the bug the picker exists to
       * prevent.
       */
      onRehydrateStorage: () => (state) => {
        if (!state) return;
        /*
         * `setLanguage` flips `languageChosen`; a fresh install has the default
         * `false`, so only a never-chosen install adopts the device language.
         */
        if (!state.languageChosen) state.setLanguage(detectDeviceLanguage());
      },
      partialize: (state) => ({
        language: state.language,
        languageChosen: state.languageChosen,
        colorScheme: state.colorScheme,
        hasCompletedOnboarding: state.hasCompletedOnboarding,
        /* A distance the customer chose. Persisted: it is their answer about
         * their own legs, and it stays true on the next launch. */
        reuseRadiusKm: state.reuseRadiusKm,
        /*
         * `activePersona` only. `roles` is deliberately NOT persisted — it is a
         * server answer, and a stale disk copy would let a revoked merchant
         * reopen the console offline. Every launch re-asks `my_roles()`.
         */
        activePersona: state.activePersona,
        cartStoreId: state.cartStoreId,
        cartStoreName: state.cartStoreName,
        cartItems: state.cartItems,
        recentlyViewed: state.recentlyViewed,
        couponCode: state.couponCode,
        promoCode: state.promoCode,
        zone: state.zone,
        selectedAddressId: state.selectedAddressId,
        selectedAddressLabel: state.selectedAddressLabel,
        activeOrderId: state.activeOrderId,
      }),
    },
  ),
);
