/**
 * The cart preview sheet you get by tapping the floating cart pill on Home.
 *
 * Extracted from `CustomerHomeScreen` in Pass 14 (structure rule 7 — a screen
 * renders one screen). It was the larger of the two modals living in that file.
 *
 * **What it does not own:** the cart, the totals and the free-delivery threshold
 * all belong to the home screen and the store. This component takes them as props
 * and renders — so there is exactly one place that decides what "free delivery
 * unlocked" means, and it is not a modal.
 *
 * The row markup mirrors what the Cart tab shows on purpose: a customer who taps
 * through from here should recognise the same product, unit and line total. If
 * those two ever drift, this is the file to compare against.
 */
import React from 'react';
import { Text } from '@/components/LocalizedText';
import { Modal, Pressable, ScrollView, View } from 'react-native';
import { Image } from 'expo-image';
import Ionicons from '@expo/vector-icons/Ionicons';
import { LinearGradient } from 'expo-linear-gradient';
import { BRAND_COLORS, BRAND_FAMILY, BRAND_GRADIENTS } from '@zaff-it/shared/tokens';
import { formatPaise, type CartItem } from '@/store/useAppStore';
import { styles } from '@/features/home/homeStyles';
import { useOverlayPresence } from '@/core/overlays/overlayPresence';
import { getTranslation } from '@/i18n';
import { useAppStore } from '@/store/useAppStore';

/**
 * The row shape this sheet renders, which is exactly the store's `CartItem`.
 *
 * It used to declare its own `id`, which the store does not have — the key is
 * `productId` (a cart holds one line per product per store). Re-declaring the
 * shape rather than importing it was the mistake; `Pick` keeps the sheet honest
 * about which five fields it actually reads while still failing if the store
 * renames one.
 */
export type CartPreviewItem = Pick<
  CartItem,
  'productId' | 'name' | 'imageUrl' | 'unitLabel' | 'unitPricePaise' | 'quantity'
>;

interface Props {
  visible: boolean;
  onClose: () => void;
  onViewCart: () => void;
  items: readonly CartPreviewItem[];
  /** Total units, not distinct lines — "3 items in cart", not "2 products". */
  totalCount: number;
  grandTotalPaise: number;
  /** 0 means delivery is already free, and the sheet says so instead of ₹0. */
  remainingForFreePaise: number;
  /**
   * 0..1 toward free delivery, from `deliveryGoal` — the same value object the
   * cart bills from. Optional so an older caller keeps working, but the home
   * screen always passes it: a sheet that nags and a bill that charges must not
   * disagree about how far away "free" is.
   */
  freeDeliveryProgress?: number;
  labels: { itemsInCart: string; viewCartBtn: string };
  surface: {
    canvasLowest: string;
    surface2: string;
    textPrimary: string;
    textMuted: string;
    border: string;
  };
}

export const CartPreviewSheet: React.FC<Props> = ({
  visible,
  onClose,
  onViewCart,
  items,
  totalCount,
  grandTotalPaise,
  remainingForFreePaise,
  freeDeliveryProgress = remainingForFreePaise > 0 ? 0 : 1,
  labels,
  surface,
}) => {
  const t = getTranslation(useAppStore((s) => s.language));
  useOverlayPresence(visible);
  return (
    <Modal visible={visible} transparent animationType="slide" onRequestClose={onClose}>
      <Pressable
        style={styles.modalOverlay}
        onPress={onClose}
        accessibilityRole="button"
        accessibilityLabel={t.cartPreviewCloseA11y}
      >
        <Pressable
          style={[styles.modalSheet, { backgroundColor: surface.canvasLowest }]}
          onPress={(e) => e.stopPropagation()}
          accessible={false}
          accessibilityElementsHidden
          importantForAccessibility="no"
        >
          <View style={styles.modalGrabber} />

          <View style={styles.cartPreviewHeader}>
            <View style={{ flex: 1 }}>
              <Text style={[styles.cartPreviewTitle, { color: surface.textPrimary }]}>
                {totalCount} {labels.itemsInCart}
              </Text>
              <Text style={[styles.cartPreviewSubtitle, { color: surface.textMuted }]}>
                {remainingForFreePaise > 0
                  ? `${formatPaise(remainingForFreePaise)} more for FREE delivery`
                  : 'FREE delivery unlocked'}
              </Text>
              {/*
               * Compact variant of the cart meter (reference: the one-line mobile
               * shipping bar). Static width on purpose: the sheet already slides
               * in, and a second animation inside a moving surface reads as lag.
               */}
              <View style={[styles.cartPreviewTrack, { backgroundColor: surface.surface2 }]}>
                <View
                  style={[
                    styles.cartPreviewTrackFill,
                    {
                      width: `${Math.round(Math.min(1, Math.max(0, freeDeliveryProgress)) * 100)}%`,
                      backgroundColor:
                        remainingForFreePaise > 0 ? BRAND_FAMILY.brand : BRAND_FAMILY.brandDeep,
                    },
                  ]}
                />
              </View>
            </View>
            <Text style={[styles.cartPreviewTotal, { color: surface.textPrimary }]}>
              {formatPaise(grandTotalPaise)}
            </Text>
          </View>

          <ScrollView style={styles.cartPreviewList} showsVerticalScrollIndicator={false}>
            {items.map((item) => (
              <View
                key={item.productId}
                style={[styles.cartPreviewRow, { borderBottomColor: surface.border }]}
              >
                <View style={[styles.cartPreviewThumb, { backgroundColor: surface.surface2 }]}>
                  {item.imageUrl ? (
                    <Image
                      source={{ uri: item.imageUrl }}
                      style={styles.cartPreviewThumbImg}
                      contentFit="cover"
                      cachePolicy="memory-disk"
                      transition={100}
                    />
                  ) : (
                    <Ionicons name="cube-outline" size={22} color={surface.textMuted} />
                  )}
                </View>
                <View style={{ flex: 1 }}>
                  <Text
                    style={[styles.cartPreviewItemName, { color: surface.textPrimary }]}
                    numberOfLines={2}
                  >
                    {item.name}
                  </Text>
                  <Text
                    style={[styles.cartPreviewItemMeta, { color: surface.textMuted }]}
                    numberOfLines={1}
                  >
                    {item.unitLabel} · {formatPaise(item.unitPricePaise)}
                  </Text>
                </View>
                <Text style={[styles.cartPreviewQty, { color: surface.textPrimary }]}>
                  ×{item.quantity}
                </Text>
                <Text style={[styles.cartPreviewLineTotal, { color: surface.textPrimary }]}>
                  {formatPaise(item.unitPricePaise * item.quantity)}
                </Text>
              </View>
            ))}
          </ScrollView>

          <Pressable
            onPress={onViewCart}
            accessibilityRole="button"
            accessibilityLabel={labels.viewCartBtn}
            style={({ pressed }) => [styles.cartPreviewCta, { opacity: pressed ? 0.92 : 1 }]}
          >
            <LinearGradient
              colors={BRAND_GRADIENTS.gold}
              start={{ x: 0, y: 0 }}
              end={{ x: 1, y: 1 }}
              style={styles.cartPreviewCtaGradient}
            >
              <Text style={styles.cartPreviewCtaText}>{labels.viewCartBtn}</Text>
              <Ionicons name="arrow-forward" size={18} color={BRAND_COLORS.charcoalBlack} />
            </LinearGradient>
          </Pressable>
        </Pressable>
      </Pressable>
    </Modal>
  );
};
