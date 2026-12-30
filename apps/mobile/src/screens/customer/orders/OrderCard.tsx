/**
 * One order, as a card.
 *
 * ## Why it moved out of the screen
 *
 * It was 172 lines inside `OrdersAndSupportScreen`'s render, which put the screen
 * over its line budget the moment paging was added. The budget is not decoration:
 * a screen that also carries a full card layout is two files wearing one name, and
 * the list's scroll structure is what a reader is looking for there.
 *
 * ## What it deliberately still does not do
 *
 * It takes callbacks rather than navigation, and it does not fetch. Every action —
 * track, invoice, reorder, support, return — is decided by the screen, which owns
 * the modals these buttons open. A card that opened its own modals would need the
 * same modals twice.
 */
import React from 'react';
import { Pressable, View } from 'react-native';
import Ionicons from '@expo/vector-icons/Ionicons';
import { Text } from '@/components/LocalizedText';
import { formatPaise, useAppStore } from '@/store/useAppStore';
import { getTranslation } from '@/i18n';
import { translateTemplate } from '@/i18n/phrases';
import {
  brandAlpha,
  BRAND_COLORS,
  BRAND_FAMILY,
  STATUS_COLORS,
  SURFACE_CREAM,
} from '@zaff-it/shared/tokens';
import { styles } from './styles';
import { getStatusPillStyle, RETURN_WINDOW_MS, type OrderRecord } from './orderStatus';

const surface = SURFACE_CREAM;

export interface OrderCardProps {
  order: OrderRecord;
  /** The reorder banner, when this is the order it refers to. */
  reorderNotice: { orderId: string; text: string; ok: boolean } | null;
  /** The return state for this order, when one is open. */
  openReturn: { status: string; createdAt: string } | null;
  /** True when the return lookup itself failed — not the same as "no return". */
  returnsUnavailable: boolean;
  onInvoice: () => void;
  onReorder: () => void;
  onSupport: () => void;
  onReturn: () => void;
  /** Opens live order tracking for active orders. */
  onTrack?: () => void;
  /** Opens the "rate what you got" sheet. Delivered orders only. */
  onRate: () => void;
}

export const OrderCard: React.FC<OrderCardProps> = ({
  order,
  reorderNotice,
  openReturn,
  returnsUnavailable,
  onInvoice,
  onReorder,
  onSupport,
  onReturn,
  onTrack,
  onRate,
}) => {
  const language = useAppStore((s) => s.language);
  const t = getTranslation(language);
  const pill = getStatusPillStyle(order.status, t);
  const isTrackable =
    onTrack !== undefined &&
    order.status !== 'delivered' &&
    order.status !== 'cancelled' &&
    order.status !== 'refunded';
  return (
    <View
      key={order.id}
      style={[
        styles.card,
        { backgroundColor: surface.surface1, borderColor: surface.borderStrong },
      ]}
    >
      <View style={styles.orderTopRow}>
        <View style={styles.orderTitleWrap}>
          <Text style={[styles.orderNum, { color: surface.textPrimary }]}>
            {order.order_number}
          </Text>
          <Text style={[styles.storeName, { color: surface.textMuted }]}>{order.store_name}</Text>
        </View>
        <View style={[styles.statusPill, { backgroundColor: pill.bg }]}>
          <Text style={[styles.statusPillText, { color: pill.fg }]}>{pill.label}</Text>
        </View>
      </View>

      {/*
       * One sentence through a template, not three text nodes: Hindi puts the
       * number and the payment mode in a different order, and gluing English
       * fragments around a number produced "3 item(s) • कैश ऑन डिलीवरी".
       */}
      <Text style={[styles.orderMeta, { color: surface.textSecondary }]}>
        {translateTemplate('{count} item(s) • {pay} • {total}', language, {
          count: order.items.length,
          pay: order.payment_method === 'cod' ? 'Cash on Delivery' : 'Paid online',
          total: formatPaise(order.total_paise),
        })}
      </Text>

      {reorderNotice !== null && reorderNotice.orderId === order.id ? (
        <Text
          style={[
            styles.orderMeta,
            {
              color: reorderNotice.ok ? STATUS_COLORS.success : STATUS_COLORS.warning,
            },
          ]}
        >
          {reorderNotice.text}
        </Text>
      ) : null}

      <View style={styles.actionRow}>
        {isTrackable ? (
          <Pressable
            onPress={onTrack}
            accessibilityRole="button"
            accessibilityLabel={translateTemplate('Track Live {x0}', language, {
              x0: order.order_number,
            })}
            style={({ pressed }) => [
              styles.secondaryBtn,
              {
                backgroundColor: BRAND_COLORS.charcoalBlack,
                borderColor: BRAND_COLORS.charcoalBlack,
                opacity: pressed ? 0.9 : 1,
              },
            ]}
          >
            <Ionicons name="navigate-outline" size={16} color={BRAND_COLORS.goldenYellow} />
            <Text style={[styles.secondaryBtnText, { color: BRAND_COLORS.goldenYellow }]}>
              {translateTemplate('Track Live', language, {})}
            </Text>
          </Pressable>
        ) : null}
        <Pressable
          onPress={onReorder}
          accessibilityRole="button"
          accessibilityLabel={translateTemplate('Order again from {x0}', language, {
            x0: order.order_number,
          })}
          style={({ pressed }) => [
            styles.secondaryBtn,
            {
              backgroundColor: BRAND_COLORS.goldenYellow,
              borderColor: BRAND_COLORS.goldenYellow,
              opacity: pressed ? 0.9 : 1,
            },
          ]}
        >
          <Ionicons name="repeat" size={16} color={BRAND_FAMILY.onBrand} />
          <Text style={[styles.secondaryBtnText, { color: BRAND_FAMILY.onBrand }]}>
            {t.ocOrderAgain}
          </Text>
        </Pressable>

        <Pressable
          onPress={onInvoice}
          accessibilityRole="button"
          accessibilityLabel={translateTemplate('View invoice for {x0}', language, {
            x0: order.order_number,
          })}
          style={[
            styles.secondaryBtn,
            {
              backgroundColor: surface.surface2,
              borderColor: surface.borderStrong,
            },
          ]}
        >
          <Ionicons name="document-text-outline" size={16} color={surface.textPrimary} />
          <Text style={[styles.secondaryBtnText, { color: surface.textPrimary }]}>Invoice</Text>
        </Pressable>

        <Pressable
          onPress={onSupport}
          accessibilityRole="button"
          accessibilityLabel={translateTemplate('Get help for {x0}', language, {
            x0: order.order_number,
          })}
          style={[
            styles.secondaryBtn,
            {
              backgroundColor: surface.surface2,
              borderColor: surface.borderStrong,
            },
          ]}
        >
          <Ionicons name="chatbubble-ellipses-outline" size={16} color={surface.textPrimary} />
          <Text style={[styles.secondaryBtnText, { color: surface.textPrimary }]}>Support</Text>
        </Pressable>

        {order.status === 'delivered' ? (
          <Pressable
            onPress={onRate}
            accessibilityRole="button"
            accessibilityLabel={t.rvRateItems}
            style={[
              styles.secondaryBtn,
              {
                backgroundColor: surface.surface2,
                borderColor: surface.borderStrong,
              },
            ]}
          >
            <Ionicons name="star-outline" size={16} color={surface.textPrimary} />
            <Text style={[styles.secondaryBtnText, { color: surface.textPrimary }]}>
              {t.rvRateItems}
            </Text>
          </Pressable>
        ) : null}

        {order.status === 'delivered' && returnsUnavailable ? (
          <View
            style={[
              styles.secondaryBtn,
              {
                backgroundColor: surface.surface2,
                borderColor: surface.borderStrong,
              },
            ]}
            accessibilityLabel={t.ocReturnUnavailableA11y}
          >
            <Ionicons name="cloud-offline-outline" size={16} color={surface.textMuted} />
            <Text style={[styles.secondaryBtnText, { color: surface.textMuted }]}>
              {t.ocReturnState}
            </Text>
          </View>
        ) : (order.status === 'delivered' || order.status === 'refunded') && openReturn ? (
          <View
            style={[
              styles.secondaryBtn,
              {
                backgroundColor: brandAlpha(0.14),
                borderColor: BRAND_COLORS.goldenYellow,
              },
            ]}
            accessibilityLabel={translateTemplate('Return {x0} for {x1}', language, {
              x0: openReturn.status,
              x1: order.order_number,
            })}
          >
            <Ionicons name="return-down-back" size={16} color={BRAND_COLORS.goldInkDeep} />
            <Text style={[styles.secondaryBtnText, { color: BRAND_COLORS.goldPressedText }]}>
              RETURN: {openReturn.status.toUpperCase()}
            </Text>
          </View>
        ) : order.status === 'delivered' &&
          order.delivered_at !== null &&
          Date.now() - new Date(order.delivered_at).getTime() < RETURN_WINDOW_MS ? (
          <Pressable
            onPress={onReturn}
            accessibilityRole="button"
            accessibilityLabel={translateTemplate('Request return for {x0}', language, {
              x0: order.order_number,
            })}
            style={[
              styles.secondaryBtn,
              {
                backgroundColor: brandAlpha(0.1),
                borderColor: BRAND_COLORS.goldenYellow,
              },
            ]}
          >
            <Ionicons name="return-down-back" size={16} color={BRAND_COLORS.goldInkDeep} />
            <Text style={[styles.secondaryBtnText, { color: BRAND_COLORS.goldPressedText }]}>
              Return
            </Text>
          </Pressable>
        ) : null}
      </View>
    </View>
  );
};
