/**
 * "Did you forget?" — the cross-sell rail on checkout.
 *
 * ── WHY THIS IS ITS OWN FILE ───────────────────────────────────────────────
 * It is one product card repeated horizontally: artwork (or an emoji fallback),
 * name, unit, price and a one-tap add. That is a complete, testable unit of UI
 * that was living inside a 1121-line screen, where the fallback rule ("no image →
 * pick an emoji from the product name") was invisible to anyone reading the
 * checkout logic around it.
 *
 * ── THE EMOJI FALLBACK IS NOT LAZY ─────────────────────────────────────────
 * Most catalogue rows have no uploaded image yet. A grey placeholder box in a
 * suggestion rail reads as "broken", so `pickProductArt` maps the name to a
 * category emoji instead. If you add artwork coverage, delete the fallback
 * deliberately — do not let it rot into dead code that still runs.
 */
import React from 'react';
import { useAppStore } from '@/store/useAppStore';
import { translateTemplate } from '@/i18n/phrases';
import { Image, Pressable, ScrollView, View } from 'react-native';
import { Text } from '@/components/LocalizedText';
import Ionicons from '@expo/vector-icons/Ionicons';
import { BRAND_COLORS, pickProductArt, SURFACE_CREAM, TOUCH_TARGETS } from '@zaff-it/shared/tokens';
import { formatPaise } from '@/store/useAppStore';
import { styles } from './styles';

export interface ForgotSuggestion {
  productId: string;
  name: string;
  unitLabel: string;
  unitPricePaise: number;
  mrpPaise: number;
  imageUrl: string | null;
}

export interface ForgotRailProps {
  items: ForgotSuggestion[];
  onAdd: (item: ForgotSuggestion) => void;
}

export const ForgotRail: React.FC<ForgotRailProps> = ({ items, onAdd }) => {
  const language = useAppStore((s) => s.language);
  const surface = SURFACE_CREAM;
  /* A rail with nothing in it is worse than no rail — the caller need not guard. */
  if (items.length === 0) return null;

  return (
    <View
      style={[
        styles.sectionCard,
        { backgroundColor: surface.surface1, borderColor: surface.border },
      ]}
    >
      <Text style={[styles.sectionTitle, { color: surface.textPrimary }]}>Did you forget? 🛒</Text>
      <Text style={[styles.forgotSub, { color: surface.textMuted }]}>
        From this store — add to cart in one tap
      </Text>
      <ScrollView
        horizontal
        showsHorizontalScrollIndicator={false}
        contentContainerStyle={styles.forgotScroll}
      >
        {items.map((item) => (
          <View
            key={item.productId}
            style={[
              styles.forgotCard,
              { backgroundColor: surface.surface2, borderColor: surface.border },
            ]}
          >
            {item.imageUrl ? (
              <Image
                source={{ uri: item.imageUrl }}
                style={styles.forgotThumb}
                resizeMode="contain"
                accessibilityLabel={item.name}
              />
            ) : (
              <Text style={styles.forgotThumbEmoji}>{pickProductArt(item.name)}</Text>
            )}
            <Text style={[styles.forgotName, { color: surface.textPrimary }]} numberOfLines={2}>
              {item.name}
            </Text>
            <Text style={[styles.forgotMeta, { color: surface.textMuted }]}>{item.unitLabel}</Text>
            <View style={styles.forgotBottomRow}>
              <Text style={[styles.forgotPrice, { color: surface.textPrimary }]}>
                {formatPaise(item.unitPricePaise)}
              </Text>
              <Pressable
                onPress={() => onAdd(item)}
                accessibilityRole="button"
                accessibilityLabel={translateTemplate('Add {x0}', language, { x0: item.name })}
                style={styles.forgotAddBtn}
                hitSlop={TOUCH_TARGETS.hitSlopDefault}
              >
                <Ionicons name="add" size={16} color={BRAND_COLORS.charcoalBlack} />
              </Pressable>
            </View>
          </View>
        ))}
      </ScrollView>
    </View>
  );
};
