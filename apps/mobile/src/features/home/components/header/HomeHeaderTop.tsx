/**
 * The top of the home screen — brand row and delivery bar, in one system.
 *
 * ```text
 *  ╭ champagne ambient wash ──────────────────────────────────────╮
 *  │  ∞ Zaff-It                        (coin) 240      (avatar)   │  row 1
 *  │  ┌──────────────────────────────────────────────────────┐    │
 *  │  │ 📍 Deliver to            ⚡ 25-30 MIN                │    │  row 2
 *  │  │    Home • Station Road, N… ▾                         │    │
 *  │  └──────────────────────────────────────────────────────┘    │
 *  │        ┌ saved addresses / GPS / add new ──────────────┐      │  on tap
 *  ╰───────┴───────────────────────────────────────────────┴──────╯
 *     ↓ the search capsule and its pills start here, untouched
 * ```
 *
 * ## Scope, stated in the code
 *
 * This component replaces exactly two things that used to be inline in
 * `HomeHeader`: the `topHeader` view and the `locationPill` pressable. The search
 * bar that follows them is not imported here and cannot be affected by anything in
 * this folder — it is a separate system (`features/search`) rendered by the parent.
 *
 * ## One owner for each fact
 *
 *   coin balance      `useCoinBalance`   → `get_z_coin_summary()`
 *   addresses         `useSavedAddresses`→ `addresses` table, uuid-guarded
 *   selected address  the store          → `select()` writes it, this only reads
 *   ETA               `deriveDeliveryEta`→ the catalogue's own minutes
 *   colours           `headerTheme`      → light and dark palettes
 *
 * Nothing on this screen invents a number. The remembered 240 belongs to the
 * reference's account; a guest here sees the token alone.
 */
import React, { useCallback, useMemo, useState } from 'react';
import { Image, Pressable, StyleSheet, useWindowDimensions, View } from 'react-native';
import AnimatedWordmark from '@/components/AnimatedWordmark';
import Ionicons from '@expo/vector-icons/Ionicons';
import { Text } from '@/components/LocalizedText';
import { LinearGradient } from 'expo-linear-gradient';
import type { NativeStackNavigationProp } from '@react-navigation/native-stack';
import type { BottomTabNavigationProp } from '@react-navigation/bottom-tabs';
import type { TranslationDictionary } from '@/i18n';
import type { CustomerStackParamList, CustomerTabParamList } from '@/navigation/types';
import { BRAND_COLORS, RADII, SURFACE_DARK } from '@zaff-it/shared/tokens';
import { useAppStore } from '@/store/useAppStore';
import { formatAddressLabel, shortAddressLabel } from '@/features/address/addressLabel';
import { useSavedAddresses, type SavedAddressSummary } from '@/features/address/useSavedAddresses';
import { useCoinBalance } from '@/features/wallet/useCoinBalance';
import type { EtaBearingProduct } from './eta';
import { deriveDeliveryEta, formatEtaLabel } from './eta';
import { AddressBar } from './AddressBar';
import { AddressMenu } from './AddressMenu';
import { DeliveryPromiseMenu, type HomeTier } from './DeliveryPromiseMenu';
import { MenuReveal } from './MenuReveal';
import { ZaffCoinPill } from './ZaffCoinPill';
import { useUnreadNotifications } from '@/core/notifications/useUnreadNotifications';
import { HEADER_DARK, HEADER_LIGHT, HEADER_METRICS, type HeaderPalette } from './headerTheme';

type Nav = NativeStackNavigationProp<CustomerStackParamList> &
  BottomTabNavigationProp<CustomerTabParamList>;

export interface HomeHeaderTopProps {
  navigation: Nav;
  t: TranslationDictionary;
  /** The store's zone — its `serviceable` flag drives the amber state. */
  zone: { city: string; serviceable: boolean };
  /** The store's selected address label, or null when none is chosen. */
  selectedAddressLabel: string | null;
  /** The catalogue, for the delivery estimate. */
  products: readonly EtaBearingProduct[];
  /**
   * The surface family the header is drawn on.
   *
   * The palette follows the *page*, not a global theme flag: the customer home is
   * cream today, and a header that switched to obsidian on its own would put a
   * black band above a white feed. When the customer app gains a dark theme it
   * will pass `SURFACE_DARK` and the dark palette is already written and tested —
   * but the flip has to be the screen's decision, made once, not the header's.
   */
  surface: { background: string };
  /** Toast surface, already owned by the home screen. */
  onNotice: (message: string) => void;
  /**
   * The delivery speed the customer chose.
   *
   * Owned by the screen, not the header: it filters the feed (Same Day shows what can
   * travel slowly) and the screen already had this state. The header only *states* it,
   * in the promise chip, and opens the menu that changes it.
   */
  tier: HomeTier;
  onSelectTier: (tier: HomeTier) => void;
}

export function HomeHeaderTop({
  navigation,
  t,
  zone,
  selectedAddressLabel,
  products,
  surface,
  onNotice,
  tier,
  onSelectTier,
}: HomeHeaderTopProps): React.ReactElement {
  const dark = surface.background === SURFACE_DARK.background;
  const palette: HeaderPalette = dark ? HEADER_DARK : HEADER_LIGHT;

  /**
   * One menu at a time.
   *
   * Both cards drop out of the same bar and are anchored to the same edge, so two of
   * them open would stack. A single union (`null | 'address' | 'promise'`) makes the
   * mutual exclusion structural instead of two booleans that have to remember to
   * clear each other.
   */
  const [openMenu, setOpenMenu] = useState<'address' | 'promise' | null>(null);
  const menuOpen = openMenu === 'address';
  const promiseOpen = openMenu === 'promise';
  const { width } = useWindowDimensions();
  const { balance } = useCoinBalance();
  const selectedAddressId = useAppStore((state) => state.selectedAddressId);

  const notice = useCallback(
    (code: string) => {
      if (code === 'LOCATION_DENIED') onNotice(t.headerLocationDenied);
      else if (code === 'LOCATION_OUTSIDE') onNotice(t.headerLocationOutside);
      else if (code === 'LOCATION_FAILED') onNotice(t.headerLocationFailed);
      else onNotice(code);
    },
    [onNotice, t],
  );

  const addresses = useSavedAddresses(notice);

  const etaLabel = useMemo(
    () => formatEtaLabel(deriveDeliveryEta(products), t.headerEtaUnit),
    [products, t.headerEtaUnit],
  );

  /*
   * What the bar prints, in order of what we actually know:
   *
   *   1. the address the customer chose (the store's label),
   *   2. the default saved address, when they have never chosen one — the default
   *      *is* where the order goes, so printing it is not a guess,
   *   3. a prompt. Never a made-up "Home • Makrana": that reads as a saved address
   *      and sends a first-time customer to checkout with an address that does not
   *      exist.
   */
  const defaultAddress = addresses.addresses.find((address) => address.isDefault);
  /* `??` is not enough: a stored label can be an empty string, which is neither null
   * nor an address — it shadowed the default address in the header *and* produced an
   * a11y label that read "Delivery location:" with nothing after the colon. */
  const resolvedAddress =
    selectedAddressLabel?.trim() || (defaultAddress ? formatAddressLabel(defaultAddress) : null);
  /* Only a real address is truncated — the prompt is already written to fit, and
     running `shortAddressLabel` over it produced "Select delivery a…". */
  const barAddress = resolvedAddress
    ? shortAddressLabel({
        label: resolvedAddress.split(' • ')[0] ?? t.headerSelectAddress,
        line1: resolvedAddress.split(' • ').slice(1).join(' • ') || resolvedAddress,
        city: zone.city,
      })
    : null;

  /*
   * The promise the chip makes.
   *
   * Kwick prints the catalogue's own estimate (`deriveDeliveryEta`) and falls back to
   * the tier's nominal window only when there is no estimate to print; Same Day prints
   * its published window, because a same-day order has no minute-level estimate to
   * derive. Never a number we cannot keep — that was the rule the badge already
   * followed, and merging the two controls must not be the moment it loosens.
   */
  const promiseLabel = tier === 'kwick' ? (etaLabel ?? t.tierKwickBadge) : t.tierSameDayBadge;
  const promiseA11y =
    tier === 'kwick'
      ? t.headerPromiseA11y.replace('{tier}', t.tierKwick).replace('{window}', promiseLabel)
      : t.headerPromiseA11y.replace('{tier}', t.tierSameDay).replace('{window}', promiseLabel);

  const pick = (address: SavedAddressSummary) => {
    addresses.select(address);
    setOpenMenu(null);
  };

  const unread = useUnreadNotifications();

  const goToAddressBook = () => {
    setOpenMenu(null);
    navigation.navigate('AddressBook');
  };

  return (
    <View style={styles.wrap}>
      {/* Ambient wash. Not a background colour on the page: it has to *fade out*
          before the search capsule, which is why it is a gradient inside a fixed
          height rather than the screen's own background. */}
      <LinearGradient
        colors={[...palette.ambient]}
        locations={[0, 0.55, 1]}
        start={{ x: 0.5, y: 0 }}
        end={{ x: 0.5, y: 1 }}
        style={styles.ambient}
        pointerEvents="none"
      />
      {/* A warm pool behind the brand row's right side, where the coin sits. */}
      <View style={[styles.glow, { backgroundColor: palette.glow }]} pointerEvents="none" />

      <View style={styles.row}>
        <BrandMark t={t} />

        <View style={styles.actions}>
          <ZaffCoinPill
            palette={palette}
            balance={balance}
            onPress={() => navigation.navigate('Wallet')}
            a11yLabel={
              balance === null
                ? t.headerWalletA11y
                : t.headerCoinsA11y.replace('{n}', String(Number(balance).toLocaleString('en-IN')))
            }
          />
          {/* The bell, and its number.
              The founder's mock put a bell beside the avatar, and it is also the only door
              to `NotificationCenter` in the whole app — the screen has been registered
              since round 40 and unreachable, so ReUse messages (migration 195) had nowhere
              to announce themselves. 40dp disc, 2dp hitSlop → 44dp target. */}
          <Pressable
            onPress={() => navigation.navigate('NotificationCenter')}
            accessibilityRole="button"
            accessibilityLabel={unread > 0 ? `${t.headerBellA11y}, ${unread}` : t.headerBellA11y}
            hitSlop={2}
            style={({ pressed }) => [
              styles.avatar,
              {
                backgroundColor: pressed ? palette.pressed : palette.glass,
                borderColor: palette.hairline,
              },
            ]}
          >
            <Ionicons name="notifications-outline" size={19} color={palette.ink} />
            {unread > 0 ? (
              <View style={styles.bellDot}>
                <Text style={styles.bellDotText}>{unread > 9 ? '9+' : unread}</Text>
              </View>
            ) : null}
          </Pressable>

          <Pressable
            onPress={() => navigation.navigate('AccountTab')}
            accessibilityRole="button"
            accessibilityLabel={t.headerProfileA11y}
            /* 40dp disc → 44dp target, without changing the disc. */
            hitSlop={2}
            style={({ pressed }) => [
              styles.avatar,
              {
                backgroundColor: pressed ? palette.pressed : palette.glass,
                borderColor: palette.hairline,
              },
            ]}
          >
            <Ionicons name="person" size={19} color={palette.ink} />
          </Pressable>
        </View>
      </View>

      <View style={styles.barWrap}>
        <AddressBar
          palette={palette}
          label={t.deliveringTo}
          address={barAddress}
          fallbackLabel={zone.serviceable ? t.headerSelectAddress : t.outsideServiceArea}
          serviceable={zone.serviceable}
          // An unserviceable address and an ETA contradict each other; the bar
          // says the warning instead of printing a promise it cannot keep.
          promiseLabel={zone.serviceable ? promiseLabel : null}
          promiseIcon={tier === 'kwick' ? 'flash' : 'calendar'}
          onPromisePress={
            zone.serviceable ? () => setOpenMenu(promiseOpen ? null : 'promise') : null
          }
          promiseA11y={promiseA11y}
          promiseOpen={promiseOpen}
          open={menuOpen}
          compact={width < 360}
          onPress={() => setOpenMenu(menuOpen ? null : 'address')}
          a11yLabel={t.headerAddressA11y.replace('{a}', resolvedAddress || t.headerSelectAddress)}
        />

        {openMenu ? (
          <>
            {/* Tap anywhere on the header to dismiss. It sits under the menu and
                over the bar so the bar itself still toggles. */}
            {/* A scrim, not a control: `accessible={false}` keeps it out of the
                screen reader's order (the menu's own rows are the navigation), and
                the label is there so an automated a11y audit sees an explained
                element rather than an anonymous one. */}
            <Pressable
              style={styles.backdrop}
              onPress={() => setOpenMenu(null)}
              accessible={false}
              accessibilityLabel={t.headerDismissMenu}
            />
            <View style={styles.menuAnchor}>
              {menuOpen ? (
                <MenuReveal>
                  <AddressMenu
                    palette={palette}
                    addresses={addresses.addresses}
                    selectedId={selectedAddressId}
                    labels={{
                      section: t.headerYourAddresses,
                      gps: t.headerUseGps,
                      add: t.headerAddAddress,
                      empty: t.headerNoAddresses,
                    }}
                    loading={addresses.loading}
                    usingGps={addresses.usingGps}
                    onSelect={pick}
                    onUseGps={() => {
                      setOpenMenu(null);
                      void addresses.useGps();
                    }}
                    onAddNew={goToAddressBook}
                  />
                </MenuReveal>
              ) : (
                <MenuReveal>
                  <DeliveryPromiseMenu
                    palette={palette}
                    section={t.headerDeliverySpeed}
                    options={[
                      { id: 'kwick', label: t.tierKwick, window: etaLabel ?? t.tierKwickBadge },
                      { id: 'same-day', label: t.tierSameDay, window: t.tierSameDayBadge },
                    ]}
                    selected={tier}
                    onSelect={(next) => {
                      onSelectTier(next);
                      setOpenMenu(null);
                    }}
                  />
                </MenuReveal>
              )}
            </View>
          </>
        ) : null}
      </View>
    </View>
  );
}

/**
 * The brand: the infinity-Z mark and the founder's sliced wordmark.
 *
 * Both are artwork, not type — the wordmark is five transparent slices that
 * assemble on mount (`AnimatedWordmark`), and its gold hyphen is part of the
 * lettering. Sizing lives here so the pair keeps its optical ratio.
 */
function BrandMark({ t }: { t: TranslationDictionary }): React.ReactElement {
  return (
    <View style={styles.brand} accessibilityRole="header" accessibilityLabel={t.headerBrandA11y}>
      <Image
        source={require('../../../../../assets/zaff-logo-mark.webp')}
        style={styles.logo}
        resizeMode="contain"
        accessibilityIgnoresInvertColors
      />
      <AnimatedWordmark height={21} />
    </View>
  );
}

const styles = StyleSheet.create({
  /* The badge is a dot with a number, not a number in a circle the size of a coin: on a
   * 40dp bell it has to read at arm's length and stay out of the icon's way. */
  bellDot: {
    position: 'absolute',
    top: -2,
    right: -2,
    minWidth: 16,
    height: 16,
    paddingHorizontal: 3,
    borderRadius: RADII.full,
    /* Gold, not red: the palette has no red fill and does not need one — a badge is the
     * brand colour at badge size, and ink on gold is the same pair every chip uses. */
    backgroundColor: BRAND_COLORS.goldenYellow,
    alignItems: 'center',
    justifyContent: 'center',
  },
  bellDotText: { color: SURFACE_DARK.background, fontSize: 11, fontWeight: '800' },
  wrap: {
    paddingTop: HEADER_METRICS.topPad,
    /*
     * No horizontal padding: the feed container this header renders into already
     * applies the page gutter. Adding it again put the brand row and the address bar
     * at x=32 while the search capsule directly below them began at x=16 — measured
     * at 385 dp in the committed export: logo 32, avatar right edge 353, search
     * 16..369. Two gutters 30 dp apart on the first screen is the one alignment
     * error a customer sees before reading a single word.
     *
     * The ambient wash still reaches the screen edges because `ambient` and `glow`
     * are offset by `-HEADER_METRICS.inset` from this box, not from the content.
     */
    paddingHorizontal: 0,
    /* `zIndex` so the menu floats above the rails that follow the header. */
    zIndex: 20,
  },
  ambient: {
    position: 'absolute',
    left: -HEADER_METRICS.inset,
    right: -HEADER_METRICS.inset,
    top: 0,
    height: HEADER_METRICS.ambientHeight,
  },
  /* A pool, not a disc: 280dp and pushed mostly off-canvas so the only thing on
     screen is its glow. At 200dp/0.5 it read as a cropped circle (measured). */
  glow: {
    position: 'absolute',
    right: -90,
    top: -120,
    width: 280,
    height: 280,
    borderRadius: RADII.full,
    opacity: 0.26,
  },
  row: {
    height: HEADER_METRICS.brandRowHeight,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  brand: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  logo: {
    width: 38,
    height: 38,
  },
  actions: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: HEADER_METRICS.itemGap,
  },
  avatar: {
    width: HEADER_METRICS.avatar,
    height: HEADER_METRICS.avatar,
    borderRadius: HEADER_METRICS.avatar / 2,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  barWrap: {
    marginTop: HEADER_METRICS.rowGap,
    /* Relative so the menu can anchor to the bar's bottom edge. */
    position: 'relative',
    zIndex: 30,
  },
  backdrop: {
    position: 'absolute',
    left: -HEADER_METRICS.inset,
    right: -HEADER_METRICS.inset,
    top: HEADER_METRICS.barHeight + 6,
    height: 480,
  },
  menuAnchor: {
    position: 'absolute',
    top: HEADER_METRICS.barHeight + 6,
    left: 0,
    right: 0,
    zIndex: 40,
  },
});

export default HomeHeaderTop;
