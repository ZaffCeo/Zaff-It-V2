import React, { useEffect } from 'react';
import { Image, Platform, Pressable, StyleSheet, Switch, View, type ViewStyle } from 'react-native';
import Ionicons from '@expo/vector-icons/Ionicons';

import { Text } from '@/components/LocalizedText';
import { translateTemplate } from '@/i18n/phrases';
import { getTranslation } from '@/i18n';
import { useAppStore } from '@/store/useAppStore';
import {
  BRAND_COLORS,
  RADII,
  SPACING,
  SURFACE_CREAM,
  TOUCH_TARGETS,
  TYPOGRAPHY,
  pickProductArt,
} from '@zaff-it/shared/tokens';
import { CARD_EDGE_TOKENS, CARD_RADIUS, CARD_SHADOW, TABULAR, WARM } from '@zaff-it/shared/warm';

import { CartSponsoredTile } from '@/features/cart/sponsored/CartSponsoredTile';

import type { PriceDrift } from './priceDrift';
import { PriceDriftLineMeta } from './PriceDriftBanner';

export interface CartItemRowData {
  productId: string;
  storeId?: string;
  name: string;
  unitLabel: string;
  unitPricePaise: number;
  quantity: number;
  imageUrl?: string | null;
}

export interface CartItemsCardProps {
  items: ReadonlyArray<CartItemRowData>;
  priceDrift: PriceDrift | null;
  onUpdateQty: (productId: string, delta: number, storeId?: string | null) => void;
  sendSimilar: boolean;
  onToggleSendSimilar: (next: boolean) => void;
  showSubstitutionToggle?: boolean;
  formatPaise: (paise: number) => string;
  t: ReturnType<typeof getTranslation>;
  surface: typeof SURFACE_CREAM;
}

export const CartItemsCard: React.FC<CartItemsCardProps> = ({
  items,
  priceDrift,
  onUpdateQty,
  sendSimilar,
  onToggleSendSimilar,
  showSubstitutionToggle = true,
  formatPaise,
  t,
  surface,
}) => {
  const language = useAppStore((s) => s.language);
  const lastCartRemoval = useAppStore((s) => s.lastCartRemoval);
  const undoLastRemoval = useAppStore((s) => s.undoLastRemoval);
  const dismissLastRemoval = useAppStore((s) => s.dismissLastRemoval);

  useEffect(() => {
    if (!lastCartRemoval) return;
    const timer = setTimeout(dismissLastRemoval, 6000);
    return () => clearTimeout(timer);
  }, [lastCartRemoval, dismissLastRemoval]);

  return (
    <View style={styles.card}>
      {lastCartRemoval ? (
        <View style={styles.undoBar} accessibilityLiveRegion="polite">
          <Text style={styles.undoText} numberOfLines={1}>
            {t.cartUndoRemoved}
          </Text>
          <Pressable
            onPress={undoLastRemoval}
            accessibilityRole="button"
            accessibilityLabel={t.cartUndoAction}
            hitSlop={TOUCH_TARGETS.hitSlopDefault}
            style={({ pressed }) => [styles.undoBtn, pressed ? styles.btnPressed : null]}
          >
            <Text style={styles.undoAction}>{t.cartUndoAction}</Text>
          </Pressable>
        </View>
      ) : null}
      {items.map((item, idx) => (
        <View
          key={`${item.storeId ?? 's'}:${item.productId}`}
          style={[styles.itemRow, idx > 0 ? styles.itemDivider : null]}
        >
          {item.imageUrl ? (
            <View style={styles.thumbFrame}>
              <Image
                source={{ uri: item.imageUrl }}
                style={styles.thumbImg}
                resizeMode="contain"
                accessibilityLabel={item.name}
              />
            </View>
          ) : (
            <View style={styles.thumbFrame}>
              <Text style={styles.thumbEmoji}>{pickProductArt(item.name)}</Text>
            </View>
          )}

          <View style={styles.itemBody}>
            <Text style={styles.itemName} numberOfLines={2}>
              {item.name}
            </Text>
            <PriceDriftLineMeta
              drift={priceDrift}
              productId={item.productId}
              snapshotUnitPricePaise={item.unitPricePaise}
              unitLabel={item.unitLabel}
              formatPaise={formatPaise}
              mutedColor={surface.textMuted}
            />
          </View>

          <View style={styles.rightCol}>
            <View style={styles.stepperPill}>
              <Pressable
                onPress={() => onUpdateQty(item.productId, -1, item.storeId)}
                accessibilityRole="button"
                accessibilityLabel={translateTemplate('Decrease {x0}', language, { x0: item.name })}
                hitSlop={TOUCH_TARGETS.hitSlopDefault}
                style={({ pressed }) => [styles.stepperBtn, pressed ? styles.btnPressed : null]}
              >
                <Ionicons name="remove" size={14} color={WARM.gold} />
              </Pressable>
              <Text style={styles.stepperQty}>{item.quantity}</Text>
              <Pressable
                onPress={() => onUpdateQty(item.productId, 1, item.storeId)}
                accessibilityRole="button"
                accessibilityLabel={translateTemplate('Increase {x0}', language, { x0: item.name })}
                hitSlop={TOUCH_TARGETS.hitSlopDefault}
                style={({ pressed }) => [styles.stepperBtn, pressed ? styles.btnPressed : null]}
              >
                <Ionicons name="add" size={14} color={WARM.gold} />
              </Pressable>
            </View>
            <Text style={styles.lineTotal}>{formatPaise(item.unitPricePaise * item.quantity)}</Text>
          </View>
        </View>
      ))}

      {showSubstitutionToggle ? (
        <View style={styles.subRow}>
          <Ionicons name="swap-horizontal-outline" size={18} color={WARM.muted} />
          <View style={styles.subCopyWrap}>
            <Text style={styles.subPrefix}>{t.cartIfUnavailable}</Text>
            <Text style={styles.subLabel} numberOfLines={1}>
              {t.cartSendSimilar}
            </Text>
          </View>
          <Switch
            value={sendSimilar}
            onValueChange={onToggleSendSimilar}
            trackColor={{ false: surface.borderStrong, true: BRAND_COLORS.goldenYellow }}
            thumbColor={WARM.surface}
            accessibilityLabel={t.cartSubToggleA11y}
          />
        </View>
      ) : null}

      <View style={styles.sponsoredDivider}>
        <CartSponsoredTile />
      </View>
    </View>
  );
};

const styles = StyleSheet.create({
  card: {
    backgroundColor: WARM.surface,
    borderRadius: CARD_RADIUS,
    borderWidth: 1,
    borderColor: CARD_EDGE_TOKENS.border,
    paddingHorizontal: SPACING.lg,
    paddingVertical: SPACING.sm,
    ...CARD_SHADOW,
    ...(Platform.OS === 'web'
      ? ({ boxShadow: CARD_EDGE_TOKENS.webShadow } as unknown as ViewStyle)
      : null),
  },
  undoBar: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: SPACING.sm,
    backgroundColor: WARM.sandTint,
    borderRadius: RADII.md,
    paddingHorizontal: SPACING.sm + 2,
    paddingVertical: SPACING.xs + 2,
    marginBottom: SPACING.xs,
  },
  undoText: {
    flex: 1,
    fontSize: TYPOGRAPHY.bodySm.fontSize,
    color: WARM.ink,
  },
  undoBtn: {
    paddingHorizontal: SPACING.sm,
    paddingVertical: 2,
    borderRadius: RADII.sm,
  },
  undoAction: {
    fontSize: TYPOGRAPHY.bodySm.fontSize,
    fontWeight: '800',
    color: WARM.leaf,
  },
  itemRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: SPACING.md,
    paddingVertical: SPACING.md,
  },
  itemDivider: {
    borderTopWidth: StyleSheet.hairlineWidth,
    borderTopColor: WARM.sandBorder,
  },
  thumbFrame: {
    width: 56,
    height: 56,
    borderRadius: RADII.md,
    backgroundColor: WARM.canvas,
    borderWidth: 1,
    borderColor: WARM.sandBorder,
    alignItems: 'center',
    justifyContent: 'center',
    overflow: 'hidden',
  },
  thumbImg: {
    width: 48,
    height: 48,
  },
  thumbEmoji: {
    fontSize: 26,
  },
  itemBody: {
    flex: 1,
    minWidth: 0,
    gap: 2,
  },
  itemName: {
    fontFamily: TYPOGRAPHY.titleMd.fontFamily,
    fontSize: 14,
    lineHeight: 19,
    fontWeight: '700',
    color: WARM.ink,
  },
  rightCol: {
    alignItems: 'flex-end',
    gap: 6,
  },
  stepperPill: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: WARM.ink,
    borderRadius: RADII.full,
    paddingHorizontal: 6,
    paddingVertical: 4,
    gap: 6,
  },
  stepperBtn: {
    width: 28,
    height: 28,
    borderRadius: RADII.full,
    alignItems: 'center',
    justifyContent: 'center',
  },
  btnPressed: {
    opacity: 0.72,
  },
  stepperQty: {
    minWidth: 18,
    textAlign: 'center',
    fontSize: 13,
    fontWeight: '800',
    color: WARM.surface,
    ...TABULAR,
  },
  lineTotal: {
    fontSize: 14,
    fontWeight: '800',
    color: WARM.ink,
    ...TABULAR,
  },
  subRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: SPACING.sm,
    paddingTop: SPACING.md,
    paddingBottom: SPACING.xs,
    borderTopWidth: 1,
    borderTopColor: WARM.sandBorder,
  },
  /* A paid block gets its own hairline so it never reads as a cart line. */
  sponsoredDivider: {
    marginTop: SPACING.sm,
    paddingTop: SPACING.sm,
    borderTopWidth: 1,
    borderTopColor: WARM.sandBorder,
  },
  subCopyWrap: {
    flex: 1,
    flexDirection: 'row',
    flexWrap: 'wrap',
    alignItems: 'center',
    gap: 4,
  },
  subPrefix: {
    fontSize: 12,
    lineHeight: 17,
    color: WARM.muted,
    fontWeight: '500',
  },
  subLabel: {
    fontSize: 12,
    lineHeight: 17,
    color: WARM.ink,
    fontWeight: '700',
  },
});
