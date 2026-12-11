/**
 * "Stores near you" — the verified partners in the customer's city.
 *
 * ## What was wrong with this section
 *
 * Three of its four strings were hard-coded English inside JSX: `OPEN NOW`, `CLOSED`,
 * `View catalogue`, plus a toast that read `"<store> catalogue is shown below"`. On a
 * Hindi, Hinglish or Marwari phone the rest of the screen switched language and this
 * row did not — and "OPEN NOW" is not a label a customer can translate for themselves
 * when they are deciding whether a shop will take their order tonight.
 *
 * The open/closed chip is now `homeStoreOpenNow` / `homeStoreClosedNow`, the CTA is
 * `homeStoreViewCatalogue`, and the toast is `homeStoreCatalogueShown` with the store
 * name interpolated. Colours are unchanged: green for open, the app's error red for
 * closed, because those two are semantics rather than copy.
 *
 * ## The layout carries two decisions worth keeping
 *
 * - The count line sits *under* the heading, not opposite it. In Hindi the heading is
 *   far longer than in English, and sharing the row wrapped both of them into each
 *   other.
 * - The heading row is a plain `View`, not the `space-between` header row used higher
 *   up the screen: with a single child, `space-between` pushes the count away from
 *   what it describes.
 */
import React from 'react';
import { Pressable, ScrollView, View } from 'react-native';
import Ionicons from '@expo/vector-icons/Ionicons';
import { Text } from '@/components/LocalizedText';
import { useAppStore } from '@/store/useAppStore';
import type { TranslationDictionary } from '@/i18n';
import { translateTemplate } from '@/i18n/phrases';
import { BRAND_COLORS, STATUS_COLORS } from '@zaff-it/shared/tokens';
import type { StoreInfo } from '@/features/home/homeData';
import { styles } from '@/features/home/homeStyles';

export interface StoresNearbySectionProps {
  t: TranslationDictionary;
  surface: {
    textPrimary: string;
    textMuted: string;
    surface1: string;
    border: string;
  };
  stores: readonly StoreInfo[];
  /** The zone's city, for "3 verified partners in Makrana". */
  city: string;
  /** Shows this store's catalogue in the product grid below. */
  onShowCatalogue: (store: StoreInfo) => void;
  /** "× min prep · min ₹49" — the screen owns the money formatter. */
  formatPaise: (paise: number) => string;
}

/**
 * The open/closed pill, in the app's status colours.
 *
 * These three were typed as hex here, which is the pattern that makes a palette drift:
 * the chip said `#16A34A` while every other success state in the app is whatever the
 * brand ramp derives. `STATUS_COLORS` already carries the pair — its light surface for
 * the fill, its base for the ink — so the store chip moves with the theme instead of
 * sitting beside it. The closed state already used `STATUS_COLORS.error`.
 */

export function StoresNearbySection({
  t,
  surface,
  stores,
  city,
  onShowCatalogue,
  formatPaise,
}: StoresNearbySectionProps): React.ReactElement {
  const language = useAppStore((s) => s.language);
  const countLine = (stores.length === 1 ? t.homeVerifiedPartnersOne : t.homeVerifiedPartnersMany)
    .replace('{count}', String(stores.length))
    .replace('{city}', city);

  return (
    <View style={styles.rowSection}>
      <View style={styles.rowTitleWrap}>
        <Ionicons name="storefront-outline" size={16} color={BRAND_COLORS.goldenYellowPressed} />
        <Text style={[styles.sectionTitle, { color: surface.textPrimary }]}>
          {t.homeStoresNearYou}
        </Text>
      </View>
      <Text style={[styles.storesCount, { color: surface.textMuted }]}>{countLine}</Text>

      <ScrollView
        horizontal
        showsHorizontalScrollIndicator={false}
        contentContainerStyle={styles.rowScroll}
      >
        {stores.map((store) => (
          <Pressable
            key={store.id}
            onPress={() => onShowCatalogue(store)}
            accessibilityRole="button"
            /* The row's own name alone was not enough: the chip and the CTA say what
               this does, and a screen reader only heard the shop. */
            accessibilityLabel={translateTemplate('{x0}. {x1}. {x2}', language, {
              x0: store.name,
              x1: store.is_open ? t.homeStoreOpenNow : t.homeStoreClosedNow,
              x2: t.homeStoreViewCatalogue,
            })}
            style={[
              styles.storeCard,
              { backgroundColor: surface.surface1, borderColor: surface.border },
            ]}
          >
            <View style={styles.storeCardTop}>
              <View
                style={[styles.storeAvatar, { backgroundColor: BRAND_COLORS.goldenYellowGlow }]}
              >
                <Ionicons name="storefront" size={18} color={BRAND_COLORS.goldenYellowPressed} />
              </View>
              <View
                style={[
                  styles.storeOpenChip,
                  {
                    backgroundColor: store.is_open
                      ? STATUS_COLORS.successBgLight
                      : STATUS_COLORS.errorBgLight,
                  },
                ]}
              >
                <Text
                  style={[
                    styles.storeOpenText,
                    {
                      color: store.is_open
                        ? STATUS_COLORS.successTextLight
                        : STATUS_COLORS.errorTextLight,
                    },
                  ]}
                >
                  {store.is_open ? t.homeStoreOpenNow : t.homeStoreClosedNow}
                </Text>
              </View>
            </View>
            <Text style={[styles.storeName, { color: surface.textPrimary }]} numberOfLines={2}>
              {store.name}
            </Text>
            <Text style={[styles.storeAddr, { color: surface.textMuted }]} numberOfLines={1}>
              {store.address_line1}
            </Text>
            <View style={styles.storeMetaRow}>
              <Ionicons name="time-outline" size={12} color={surface.textMuted} />
              <Text numberOfLines={1} style={[styles.storeMetaText, { color: surface.textMuted }]}>
                {translateTemplate('{prep} min prep · min {min}', language, {
                  prep: store.prep_time_minutes,
                  min: formatPaise(store.min_order_paise),
                })}
              </Text>
            </View>
            <View style={styles.storeCta}>
              <Text style={styles.storeCtaText}>{t.homeStoreViewCatalogue}</Text>
              <Ionicons name="arrow-forward" size={12} color={BRAND_COLORS.charcoalBlack} />
            </View>
          </Pressable>
        ))}
      </ScrollView>
    </View>
  );
}

export default StoresNearbySection;
