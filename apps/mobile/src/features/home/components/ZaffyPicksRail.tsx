/**
 * Zaffy Picks — the one rail on Home that is allowed to have a face.
 *
 * ```
 *   ╭───────────╮  Zaffy Picks              [See all →]
 *   │   mascot  │  Aaj ke liye chuna
 *   │  (fixed)  │  ┌────┐ ┌────┐ ┌────┐ ┌──
 *   ╰───────────╯  │milk│ │atta│ │chai│ │
 *   └──────────────┴────┴─────┴─────┴─────┴─
 * ```
 *
 * ## Why the mascot does not scroll
 *
 * A mascot that slides away with the cards is decoration; one that stays is a
 * host. So the animal is anchored outside the scroller and only the products move —
 * which also means the anchor costs one image load per screen, not one per card.
 *
 * ## Why it is art we already ship
 *
 * `banner-art-zaffy.webp` (12.5 KB) is the founder's own mascot. A new pose would be
 * a second Zaffy that matches nothing else in the app, so the crop does the posing.
 *
 * ## Why every string is a prop
 *
 * Four locales (en / hi / mwr / hi-Latn) live in the caller. A hardcoded label here
 * would be an English-only rail in a Hindi app — the exact thing the i18n gate exists
 * to stop.
 *
 * ## Cart
 *
 * `cartLine` / `onAdd` / `onChangeQuantity` are passed straight to
 * `CompactProductCard`: one cart, one source of truth, no local state.
 */
import React, { memo } from 'react';
import { Image, Pressable, ScrollView, StyleSheet, View } from 'react-native';

import { Text } from '@/components/LocalizedText';
import { RAIL_CARD_W, RAIL_GAP, styles as homeStyles } from '@/features/home/homeStyles';
import { SURFACE_CREAM, TOUCH_TARGETS } from '@zaff-it/shared/tokens';

import { CompactProductCard, type CompactProductCardProps } from './CompactProductCard';

const MASCOT = require('../../../../assets/banner-art-zaffy.webp');

type CardItem = CompactProductCardProps['item'];
type CardSurface = NonNullable<CompactProductCardProps['surface']>;

export interface ZaffyPicksRailProps {
  title: string;
  subtitle?: string;
  items: CardItem[];
  cartLine: (productId: string) => CompactProductCardProps['inCart'];
  onAdd: (item: CardItem) => void;
  onChangeQuantity: (productId: string, delta: number) => void;
  onOpenDetail: (item: CardItem) => void;
  surface?: CardSurface;
  onSeeAll?: () => void;
  seeAllLabel?: string;
  accent: string;
}

function ZaffyPicksRailImpl({
  title,
  subtitle,
  items,
  cartLine,
  onAdd,
  onChangeQuantity,
  onOpenDetail,
  surface,
  onSeeAll,
  seeAllLabel,
  accent,
}: ZaffyPicksRailProps) {
  if (items.length === 0) return null;
  /* Same default the card itself uses, so the rail cannot render a different paper. */
  const chrome = surface ?? SURFACE_CREAM;

  return (
    <View style={[styles.shell, { borderColor: accent }]}>
      <View style={styles.anchor}>
        {/* Fixed, not scrollable: see the header comment. */}
        <Image
          source={MASCOT}
          style={styles.mascot}
          resizeMode="contain"
          accessibilityIgnoresInvertColors
        />
      </View>

      <View style={styles.body}>
        <View style={styles.header}>
          <View style={styles.titleWrap}>
            <Text style={[styles.title, { color: chrome.textPrimary }]} numberOfLines={1}>
              {title}
            </Text>
            {subtitle ? (
              <Text style={[styles.subtitle, { color: chrome.textMuted }]} numberOfLines={1}>
                {subtitle}
              </Text>
            ) : null}
          </View>
          {onSeeAll && seeAllLabel ? (
            <Pressable
              onPress={onSeeAll}
              accessibilityRole="button"
              accessibilityLabel={seeAllLabel}
              hitSlop={TOUCH_TARGETS.hitSlopDefault}
            >
              <Text style={[styles.seeAll, { color: chrome.textPrimary }]}>{seeAllLabel}</Text>
            </Pressable>
          ) : null}
        </View>

        <ScrollView
          horizontal
          showsHorizontalScrollIndicator={false}
          contentContainerStyle={homeStyles.rowScroll}
          /* Same geometry as every other rail: card + gap, imported, never retyped. */
          snapToInterval={RAIL_CARD_W + RAIL_GAP}
          snapToAlignment="start"
          decelerationRate="fast"
        >
          {items.map((item) => (
            <View key={item.product_id} style={homeStyles.rowCardWrap}>
              <CompactProductCard
                item={item}
                inCart={cartLine(item.product_id)}
                onAdd={onAdd}
                onChangeQuantity={onChangeQuantity}
                onOpenDetail={onOpenDetail}
                surface={chrome}
              />
            </View>
          ))}
        </ScrollView>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  shell: {
    flexDirection: 'row',
    borderWidth: 1,
    borderRadius: 16,
    paddingVertical: 10,
    paddingLeft: 10,
    marginHorizontal: 16,
    marginBottom: 14,
  },
  anchor: { width: 72, justifyContent: 'flex-end' },
  mascot: { width: 72, height: 96 },
  body: { flex: 1 },
  header: { flexDirection: 'row', alignItems: 'flex-start', paddingRight: 10, marginBottom: 8 },
  titleWrap: { flex: 1, minWidth: 0 },
  title: { fontSize: 15, fontWeight: '700' },
  subtitle: { fontSize: 11, marginTop: 1 },
  seeAll: { fontSize: 12, fontWeight: '600' },
});

export const ZaffyPicksRail = memo(ZaffyPicksRailImpl);
export default ZaffyPicksRail;
