/**
 * CoreKit (W29, PR #85) — the reusable core components of the Zaff-It design
 * system, in the founder's premium cream language (Product Details reference).
 *
 * Rules baked in:
 *   - Honest data only: badges/chips render what callers pass — no invented
 *     ratings, stock, discounts or certifications.
 *   - Integer paise everywhere (formatting at the edge).
 *   - dp sizing, >=44dp touch targets, WCAG-AA contrast on the cream family.
 *   - Subtle press feedback (scale) — no decorative animation.
 */
import React, { useRef } from 'react';
import {
  Animated,
  Image,
  Pressable,
  StyleSheet,
  type StyleProp,
  type TextProps,
  type ViewStyle,
  View,
} from 'react-native';
import { useAnimatedValue } from '@/core/navigation/useAnimatedValue';
import { getTranslation } from '@/i18n';
import { translateTemplate } from '@/i18n/phrases';
import { useAppStore } from '@/store/useAppStore';
import { Text } from '@/components/LocalizedText';
import Ionicons from '@expo/vector-icons/Ionicons';

import {
  BRAND_COLORS,
  MOTION,
  RADII,
  SEMANTIC_RAMPS,
  SPACING,
  SURFACE_CREAM,
  TYPOGRAPHY,
} from '@zaff-it/shared/tokens';
import { CARD_SHADOW, WARM } from '@zaff-it/shared/warm';

import { formatPaise } from '@zaff-it/shared/money';

/**
 * Integer-paise → ₹ string.
 *
 * Kept as a re-export because ~20 screens import it from here, but the
 * implementation moved to `@zaff-it/shared/money` — a formatting helper has no
 * business living inside a component kit, and the copy here had already drifted
 * from the one in `useAppStore` (this one grouped digits, that one did not).
 * One implementation, plain TypeScript, no React: it is now testable without a
 * renderer, which is why the money tests no longer need one.
 */
export const formatRupees = formatPaise;

/**
 * One press interaction for the whole app.
 *
 * This used to be a second implementation — Animated.spring + useNativeDriver
 * here, Reanimated + haptics in PremiumKit — so the same button felt different
 * depending on which kit a screen happened to import. PremiumKit's version is a
 * superset (configurable pressScale, optional haptic, container style) and is
 * what every screen already uses. Nothing imports PressableScale from CoreKit,
 * but the buttons below are built on it, so the export stays as a re-export
 * rather than a breaking removal.
 */
import { PressableScale } from './PremiumKit';
export { PressableScale };

/** Primary gold button — h56, charcoal ink on cyber-gold. */
export const PrimaryButton: React.FC<{
  label: string;
  onPress: () => void;
  disabled?: boolean;
  icon?: keyof typeof Ionicons.glyphMap;
  height?: number;
  fullWidth?: boolean;
  style?: StyleProp<ViewStyle>;
  testID?: string;
}> = ({ label, onPress, disabled, icon, height = 56, fullWidth = true, style, testID }) => (
  <PressableScale
    onPress={onPress}
    disabled={disabled}
    accessibilityRole="button"
    accessibilityLabel={label}
    accessibilityState={{ disabled: disabled ?? false }}
    testID={testID}
    style={[fullWidth && styles.fullWidth, style]}
  >
    <View
      style={[
        styles.primaryBtn,
        { height, opacity: disabled ? 0.4 : 1 },
        !fullWidth && { alignSelf: 'flex-start', paddingHorizontal: SPACING.xl },
      ]}
    >
      {icon ? <Ionicons name={icon} size={19} color={BRAND_COLORS.charcoalBlack} /> : null}
      <Text style={styles.primaryBtnText}>{label}</Text>
    </View>
  </PressableScale>
);

/** Secondary button — white surface, cream border, ink text. */
export const SecondaryButton: React.FC<{
  label: string;
  onPress: () => void;
  disabled?: boolean;
  icon?: keyof typeof Ionicons.glyphMap;
  height?: number;
  fullWidth?: boolean;
  style?: StyleProp<ViewStyle>;
}> = ({ label, onPress, disabled, icon, height = 48, fullWidth = true, style }) => (
  <PressableScale
    onPress={onPress}
    disabled={disabled}
    accessibilityState={{ disabled: disabled }}
    accessibilityRole="button"
    accessibilityLabel={label}
    style={[fullWidth && styles.fullWidth, style]}
  >
    <View
      style={[
        styles.secondaryBtn,
        { height, opacity: disabled ? 0.4 : 1 },
        !fullWidth && { alignSelf: 'flex-start', paddingHorizontal: SPACING.lg },
      ]}
    >
      {icon ? <Ionicons name={icon} size={17} color={SURFACE_CREAM.textPrimary} /> : null}
      <Text style={styles.secondaryBtnText}>{label}</Text>
    </View>
  </PressableScale>
);

/** Price display — integer-paise safe, optional MRP strike-through. */
export const PriceText: React.FC<{
  paise: number;
  mrpPaise?: number;
  size?: 'lg' | 'md' | 'sm';
  strikeMrp?: boolean;
  style?: StyleProp<ViewStyle>;
  textProps?: TextProps;
}> = ({ paise, mrpPaise, size = 'md', strikeMrp = true, style, textProps }) => {
  const fontSize = size === 'lg' ? 30 : size === 'sm' ? 13 : 18;
  return (
    <View style={[styles.priceRow, style]}>
      <Text
        style={{
          fontSize,
          fontWeight: '900',
          color: SURFACE_CREAM.textPrimary,
          letterSpacing: -0.3,
          fontVariant: ['tabular-nums'],
        }}
        {...textProps}
      >
        {formatRupees(paise)}
      </Text>
      {strikeMrp && mrpPaise !== undefined && mrpPaise > paise ? (
        <Text style={styles.priceMrp}>{formatRupees(mrpPaise)}</Text>
      ) : null}
    </View>
  );
};

/** Discount badge — terracotta pill ("17% OFF") — renders only real math. */
export const OffBadge: React.FC<{ pct: number; small?: boolean }> = ({ pct, small }) =>
  pct > 0 ? (
    <View style={[styles.offBadge, small && { paddingHorizontal: 7, paddingVertical: 2 }]}>
      <Text style={[styles.offBadgeText, small && { fontSize: 11 }]}>{pct}% OFF</Text>
    </View>
  ) : null;

/** Soft status chip — tone-driven, honest label from caller. */
export const StatusChip: React.FC<{
  label: string;
  tone?: 'success' | 'gold' | 'muted' | 'danger' | 'cream';
  icon?: keyof typeof Ionicons.glyphMap;
  small?: boolean;
}> = ({ label, tone = 'muted', icon, small }) => {
  const bg =
    tone === 'success'
      ? SURFACE_CREAM.greenChipBg
      : tone === 'gold'
        ? BRAND_COLORS.goldSoft
        : tone === 'danger'
          ? SEMANTIC_RAMPS.danger.surface
          : tone === 'cream'
            ? SURFACE_CREAM.cream
            : SURFACE_CREAM.surface2;
  const fg =
    tone === 'success'
      ? SURFACE_CREAM.greenChipText
      : tone === 'gold'
        ? BRAND_COLORS.goldInkDeep
        : tone === 'danger'
          ? SURFACE_CREAM.dangerText
          : tone === 'cream'
            ? SURFACE_CREAM.textPrimary
            : SURFACE_CREAM.stockGreyText;
  return (
    <View
      style={[
        styles.statusChip,
        { backgroundColor: bg },
        small && { paddingHorizontal: 7, paddingVertical: 2 },
      ]}
    >
      {icon ? <Ionicons name={icon} size={12} color={fg} /> : null}
      <Text style={[styles.statusChipText, { color: fg }, small && { fontSize: 11 }]}>{label}</Text>
    </View>
  );
};

/** Animated quantity stepper — minus / qty / plus, gold plus. */
export const QuantityStepper: React.FC<{
  qty: number;
  onIncrement: () => void;
  onDecrement: () => void;
  height?: number;
}> = ({ qty, onIncrement, onDecrement, height = 44 }) => {
  const t = getTranslation(useAppStore((s) => s.language));
  const bump = useAnimatedValue(1);
  const lastQty = useRef(qty);
  React.useEffect(() => {
    if (qty !== lastQty.current) {
      lastQty.current = qty;
      Animated.sequence([
        Animated.spring(bump, { toValue: 1.18, useNativeDriver: true, speed: 30, bounciness: 4 }),
        Animated.spring(bump, { toValue: 1, useNativeDriver: true, speed: 26, bounciness: 5 }),
      ]).start();
    }
  }, [qty, bump]);
  return (
    <View style={[styles.stepper, { height }]}>
      <Pressable
        onPress={onDecrement}
        accessibilityRole="button"
        accessibilityLabel={t.qtyDecreaseA11y}
        style={[styles.stepperBtn, { backgroundColor: SURFACE_CREAM.creamDeep }]}
      >
        <Ionicons name="remove" size={18} color={SURFACE_CREAM.textPrimary} />
      </Pressable>
      <Animated.Text style={[styles.stepperQty, { transform: [{ scale: bump }] }]}>
        {qty}
      </Animated.Text>
      <Pressable
        onPress={onIncrement}
        accessibilityRole="button"
        accessibilityLabel={t.qtyIncreaseA11y}
        style={[styles.stepperBtn, { backgroundColor: BRAND_COLORS.goldenYellow }]}
      >
        <Ionicons name="add" size={18} color={SURFACE_CREAM.onPrimary} />
      </Pressable>
    </View>
  );
};

/** Local-shop row — "Available from Local Shops" list item. The store name
 * is tappable when `onOpenStore` is provided (browse that dukan's catalog). */
export const ShopRow: React.FC<{
  name: string;
  city: string | null;
  pricePaise: number;
  inStock: boolean;
  selected: boolean;
  onSelect: () => void;
  stockLabel?: string;
  onOpenStore?: () => void;
}> = ({ name, city, pricePaise, inStock, selected, onSelect, stockLabel, onOpenStore }) => {
  const language = useAppStore((s) => s.language);
  const t = getTranslation(language);
  return (
    <View
      style={[
        styles.shopRow,
        selected && { borderColor: SURFACE_CREAM.selectedBorder, borderWidth: 1.5 },
      ]}
    >
      <View style={styles.shopIcon}>
        <Ionicons name="storefront-outline" size={18} color={SURFACE_CREAM.textPrimary} />
      </View>
      <View style={styles.shopInfo}>
        <Text
          onPress={onOpenStore}
          accessibilityRole={onOpenStore ? 'button' : undefined}
          accessibilityLabel={
            onOpenStore ? translateTemplate(t.storeBrowseA11y, language, { x0: name }) : undefined
          }
          style={[styles.shopName, onOpenStore && { textDecorationLine: 'underline' }]}
          numberOfLines={1}
        >
          {name}
        </Text>
        <View style={styles.shopMeta}>
          <Ionicons name="location-outline" size={11} color={SURFACE_CREAM.faint} />
          <Text style={styles.shopMetaText}>{city ?? t.storeCityLocal}</Text>
          <StatusChip
            label={inStock ? t.stockInStock : (stockLabel ?? t.outOfStock)}
            tone={inStock ? 'success' : 'muted'}
            small
          />
        </View>
      </View>
      <Text style={styles.shopPrice}>{formatRupees(pricePaise)}</Text>
      <PressableScale
        onPress={onSelect}
        disabled={!inStock}
        accessibilityRole="button"
        accessibilityLabel={translateTemplate(t.storeSelectA11y, language, { x0: name })}
        accessibilityState={{ disabled: !inStock, selected }}
      >
        <View
          style={[
            styles.shopSelect,
            selected && { backgroundColor: SURFACE_CREAM.selectedBorder },
            !inStock && { opacity: 0.4 },
          ]}
        >
          <Text
            style={[
              styles.shopSelectText,
              { color: selected ? SURFACE_CREAM.onPrimary : SURFACE_CREAM.selectText },
            ]}
          >
            {selected ? t.storeSelected : t.storeSelect}
          </Text>
        </View>
      </PressableScale>
    </View>
  );
};

/** Trust strip — 3-up honest platform-backed claims. */
export const TrustStrip: React.FC<{
  items: Array<{ icon: keyof typeof Ionicons.glyphMap; label: string; color: string }>;
}> = ({ items }) => (
  <View style={styles.trustRow}>
    {items.map((it) => (
      <View key={it.label} style={styles.trustCard}>
        <Ionicons name={it.icon} size={16} color={it.color} />
        <Text style={styles.trustText}>{it.label}</Text>
      </View>
    ))}
  </View>
);

/** Circle icon button — hero floating actions (44dp). */
export const CircleIconButton: React.FC<{
  icon: keyof typeof Ionicons.glyphMap;
  onPress: () => void;
  label: string;
  activeColor?: string;
  active?: boolean;
}> = ({ icon, onPress, label, activeColor, active }) => (
  <PressableScale onPress={onPress} accessibilityRole="button" accessibilityLabel={label}>
    <View style={styles.circleBtn}>
      <Ionicons
        name={icon}
        size={20}
        color={active && activeColor ? activeColor : SURFACE_CREAM.textPrimary}
      />
    </View>
  </PressableScale>
);

/** Product image with graceful fallback — fixed dims, contain, cream halo. */
export const ProductImage: React.FC<{
  uri: string | null | undefined;
  size: number;
  fallbackIcon?: keyof typeof Ionicons.glyphMap;
}> = ({ uri, size, fallbackIcon = 'basket-outline' }) =>
  uri ? (
    <Image
      source={{ uri }}
      style={{ width: size, height: size }}
      resizeMode="contain"
      fadeDuration={MOTION.fast}
    />
  ) : (
    <View style={{ width: size, height: size, alignItems: 'center', justifyContent: 'center' }}>
      <Ionicons
        name={fallbackIcon}
        size={Math.min(72, size * 0.4)}
        color={BRAND_COLORS.charcoalBlack}
      />
    </View>
  );

const styles = StyleSheet.create({
  fullWidth: { width: '100%' },
  primaryBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
    backgroundColor: BRAND_COLORS.goldenYellow,
    borderRadius: RADII.lg,
    paddingHorizontal: SPACING.lg,
  },
  primaryBtnText: {
    color: SURFACE_CREAM.onPrimary,
    fontSize: TYPOGRAPHY.titleMd.fontSize,
    fontWeight: '900',
    letterSpacing: 0.2,
  },
  secondaryBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 7,
    backgroundColor: SURFACE_CREAM.surface1,
    borderWidth: 1,
    borderColor: SURFACE_CREAM.border,
    borderRadius: RADII.lg,
    paddingHorizontal: SPACING.md,
  },
  secondaryBtnText: {
    color: SURFACE_CREAM.textPrimary,
    fontSize: TYPOGRAPHY.bodyMd.fontSize,
    fontWeight: '800',
  },
  priceRow: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  priceMrp: {
    fontSize: TYPOGRAPHY.bodySm.fontSize,
    color: SURFACE_CREAM.faint,
    textDecorationLine: 'line-through',
  },
  offBadge: {
    // A discount is an offer, not an action: terracotta, always.
    backgroundColor: WARM.offer,
    paddingHorizontal: 9,
    paddingVertical: 3,
    borderRadius: RADII.sm,
  },
  offBadgeText: {
    fontSize: 11,
    fontWeight: '900',
    color: BRAND_COLORS.pureWhite,
    fontVariant: ['tabular-nums'],
  },
  statusChip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    paddingHorizontal: 9,
    paddingVertical: 3,
    borderRadius: RADII.sm,
  },
  statusChipText: { fontSize: 11, fontWeight: '800' },
  stepper: { flexDirection: 'row', alignItems: 'center', gap: 4 },
  stepperBtn: {
    width: 44,
    height: 44,
    borderRadius: RADII.md,
    alignItems: 'center',
    justifyContent: 'center',
  },
  stepperQty: {
    minWidth: 30,
    textAlign: 'center',
    fontSize: TYPOGRAPHY.titleMd.fontSize,
    fontWeight: '900',
    color: SURFACE_CREAM.textPrimary,
    fontVariant: ['tabular-nums'],
  },
  shopRow: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: SURFACE_CREAM.surface1,
    borderWidth: 1,
    borderColor: SURFACE_CREAM.border,
    borderRadius: RADII.md,
    padding: SPACING.sm,
    marginBottom: SPACING.sm,
    gap: 10,
    ...CARD_SHADOW,
  },
  shopIcon: {
    width: 40,
    height: 40,
    borderRadius: RADII.full,
    backgroundColor: SURFACE_CREAM.creamDeep,
    alignItems: 'center',
    justifyContent: 'center',
  },
  shopInfo: { flex: 1, gap: 3 },
  shopName: {
    fontSize: TYPOGRAPHY.bodyMd.fontSize,
    fontWeight: '800',
    color: SURFACE_CREAM.textPrimary,
  },
  shopMeta: { flexDirection: 'row', alignItems: 'center', gap: 5 },
  shopMetaText: { fontSize: TYPOGRAPHY.captionMin.fontSize, color: SURFACE_CREAM.textMuted },
  shopPrice: {
    fontSize: TYPOGRAPHY.titleMd.fontSize,
    fontWeight: '900',
    color: SURFACE_CREAM.textPrimary,
    fontVariant: ['tabular-nums'],
  },
  shopSelect: {
    minHeight: 44,
    justifyContent: 'center',
    borderWidth: 1,
    borderColor: SURFACE_CREAM.selectBorder,
    borderRadius: RADII.full,
    paddingHorizontal: 16,
    paddingVertical: 8,
    backgroundColor: SURFACE_CREAM.surface1,
  },
  shopSelectText: { fontSize: TYPOGRAPHY.bodySm.fontSize, fontWeight: '800' },
  trustRow: {
    flexDirection: 'row',
    gap: SPACING.sm,
  },
  trustCard: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    backgroundColor: SURFACE_CREAM.creamDeep,
    borderRadius: RADII.md,
    paddingVertical: 10,
    paddingHorizontal: 6,
  },
  trustText: {
    fontSize: 11,
    fontWeight: '800',
    color: SURFACE_CREAM.textPrimary,
    textAlign: 'center',
  },
  circleBtn: {
    width: 44,
    height: 44,
    borderRadius: RADII.full,
    backgroundColor: SURFACE_CREAM.surface1,
    borderWidth: 1,
    borderColor: SURFACE_CREAM.border,
    alignItems: 'center',
    justifyContent: 'center',
    ...CARD_SHADOW,
  },
});
