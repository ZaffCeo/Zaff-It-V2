/**
 * Itemized invoice / receipt modal — extracted from OrdersAndSupportScreen.
 *
 * That file was 1379 lines and carried three modals; this one alone was 276 of
 * them. It is self-contained: it needs an order, the customer's billing details
 * and a close callback, and owns everything else — including the two-step share
 * (PDF, then a plain-text fallback that tells the user what actually happened
 * rather than failing silently).
 *
 * See docs/CODE_STRUCTURE.md — "a file that renders three screens is three
 * files wearing one coat".
 */
import React, { useCallback, useState } from 'react';
import { Modal, Platform, Pressable, ScrollView, Share as RNShare, View } from 'react-native';
import * as Print from 'expo-print';
import * as Sharing from 'expo-sharing';
import { SafeAreaView } from 'react-native-safe-area-context';
import Ionicons from '@expo/vector-icons/Ionicons';
import { Text } from '@/components/LocalizedText';
import { getTranslation } from '@/i18n';
import { PrimaryButton } from '@/components/StateViews';
import { useAppStore } from '@/store/useAppStore';
import { translateText } from '@/i18n/phrases';
import { formatPaise } from '@/store/useAppStore';
import {
  brandAlpha,
  BRAND_COLORS,
  RADII,
  STATUS_COLORS,
  SURFACE_CREAM,
} from '@zaff-it/shared/tokens';
import { styles } from './styles';
import {
  buildInvoiceHtml,
  buildInvoiceText,
  fmtBillDate,
  type BillCustomer,
  type InvoiceOrder,
} from './invoiceBill';

export interface InvoiceModalProps {
  /**
   * Structural type from invoiceBill — the modal only reads the fields the bill
   * renders, so it does not need the screen's full OrderRecord.
   */
  order: InvoiceOrder | null;
  billCustomer: BillCustomer;
  onClose: () => void;
  /**
   * Rendered under the bill. The screen owns order lifecycle (cancel / refund),
   * so it passes those actions in rather than the bill modal importing hooks it
   * has no business knowing about.
   */
  footer?: React.ReactNode;
}

export const InvoiceModal: React.FC<InvoiceModalProps> = ({
  order,
  billCustomer,
  onClose,
  footer,
}) => {
  const language = useAppStore((s) => s.language);
  const t = getTranslation(language);
  const surface = SURFACE_CREAM;
  const [billErr, setBillErr] = useState<string | null>(null);

  const close = useCallback(() => {
    setBillErr(null);
    onClose();
  }, [onClose]);

  const shareInvoicePdf = useCallback(async () => {
    if (!order) return;
    setBillErr(null);
    try {
      if (Platform.OS === 'web') {
        const w = window.open('', '_blank');
        if (!w) throw new Error('Popup blocked');
        w.document.write(
          buildInvoiceHtml(order, billCustomer, (text: string) => translateText(text, language)),
        );
        w.document.close();
        w.focus();
        w.print();
        return;
      }
      const { uri } = await Print.printToFileAsync({
        html: buildInvoiceHtml(order, billCustomer, (text: string) =>
          translateText(text, language),
        ),
      });
      if (!(await Sharing.isAvailableAsync())) {
        throw new Error('Sharing is not available on this device');
      }
      await Sharing.shareAsync(uri, {
        mimeType: 'application/pdf',
        dialogTitle: `Invoice ${order.order_number}`,
        UTI: 'com.adobe.pdf',
      });
    } catch (e) {
      // honest fallback: plain-text bill share (native) / clipboard (web)
      const text = buildInvoiceText(order, billCustomer, (text: string) =>
        translateText(text, language),
      );
      try {
        if (Platform.OS === 'web') {
          await navigator.clipboard.writeText(text);
          setBillErr(
            'PDF failed — the bill text was copied to your clipboard. Retry or paste it directly.',
          );
        } else {
          await RNShare.share({ message: text });
        }
      } catch {
        setBillErr(
          `Could not share the PDF: ${e instanceof Error ? e.message : 'unknown'} . The bill text was not shared either.`,
        );
      }
    }
  }, [order, billCustomer, language]);

  if (!order) return null;

  return (
    <Modal visible animationType="slide" onRequestClose={close}>
      <SafeAreaView
        style={[styles.safe, { backgroundColor: surface.background }]}
        edges={['top', 'bottom', 'left', 'right']}
      >
        <View style={[styles.header, { borderBottomColor: surface.border }]}>
          <View style={styles.headerRow}>
            <Text style={[styles.headerTitle, { color: surface.textPrimary, flex: 1 }]}>
              {t.invoiceTaxTitle}
            </Text>
            <Pressable
              onPress={close}
              accessibilityRole="button"
              accessibilityLabel={t.invoiceCloseA11y}
              style={[styles.iconBtn, { borderColor: surface.border }]}
            >
              <Ionicons name="close" size={22} color={surface.textPrimary} />
            </Pressable>
          </View>
        </View>

        {order !== null ? (
          <ScrollView contentContainerStyle={styles.scrollContent}>
            <View
              style={[
                styles.card,
                { backgroundColor: BRAND_COLORS.pureWhite, borderColor: surface.border },
              ]}
            >
              {/* invoice band */}
              <View style={[styles.billBand, { backgroundColor: BRAND_COLORS.goldenYellow }]}>
                <View style={{ flex: 1 }}>
                  <Text style={styles.billBandTitle}>TAX INVOICE</Text>
                  <Text style={styles.billBandSub}>Zaff-It · Digital bill</Text>
                </View>
                <Ionicons name="receipt" size={22} color={BRAND_COLORS.charcoalBlack} />
              </View>

              {/* seller block */}
              <View style={styles.billBlock}>
                <Text style={[styles.billStoreName, { color: surface.textPrimary }]}>
                  {order.store_name}
                </Text>
                {!!order.store_address && (
                  <Text style={[styles.billStoreAddr, { color: surface.textMuted }]}>
                    {order.store_address}
                  </Text>
                )}
              </View>

              {/* invoice meta grid */}
              <View style={styles.billMetaGrid}>
                {(
                  [
                    ['Invoice No', order.order_number],
                    ['Order Date', fmtBillDate(order.created_at)],
                    ['Delivered', order.delivered_at ? fmtBillDate(order.delivered_at) : '—'],
                    [
                      'Payment',
                      order.payment_method === 'cod' ? 'Cash on Delivery' : 'Prepaid · Online',
                    ],
                  ] as Array<[string, string]>
                ).map(([label, value]) => (
                  <View key={label} style={styles.billMetaCell}>
                    <Text style={[styles.billMetaLabel, { color: surface.textMuted }]}>
                      {label}
                    </Text>
                    <Text
                      style={[styles.billMetaValue, { color: surface.textPrimary }]}
                      numberOfLines={2}
                    >
                      {value}
                    </Text>
                  </View>
                ))}
              </View>
              {!!order.payment_id && (
                <Text style={[styles.billStoreAddr, { color: surface.textMuted }]}>
                  Payment Ref: {order.payment_id}
                </Text>
              )}

              <View style={[styles.divider, { backgroundColor: surface.border }]} />

              {/* items table */}
              <View style={[styles.billTableHead, { backgroundColor: surface.surface2 }]}>
                <Text style={[styles.billTableHeadCell, { color: surface.textMuted, flex: 1 }]}>
                  ITEM
                </Text>
                <Text style={[styles.billTableHeadCell, { color: surface.textMuted }]}>QTY</Text>
                <Text style={[styles.billTableHeadCell, { color: surface.textMuted }]}>RATE</Text>
                <Text style={[styles.billTableHeadCell, { color: surface.textMuted }]}>AMOUNT</Text>
              </View>
              {order.items.map((item, idx) => (
                <View key={`${item.product_name_snapshot}-${idx}`} style={styles.billItemRow}>
                  <View style={{ flex: 1 }}>
                    <Text
                      style={[styles.invoiceItem, { color: surface.textPrimary }]}
                      numberOfLines={2}
                    >
                      {item.product_name_snapshot}
                    </Text>
                    <Text style={[styles.billUnit, { color: surface.textMuted }]}>
                      {item.unit_label_snapshot}
                    </Text>
                  </View>
                  <Text style={[styles.billCellNum, { color: surface.textPrimary }]}>
                    {item.qty}
                  </Text>
                  <Text style={[styles.billCellNum, { color: surface.textPrimary }]}>
                    {formatPaise(item.unit_price_paise)}
                  </Text>
                  <Text
                    style={[styles.billCellNum, { color: surface.textPrimary, fontWeight: '800' }]}
                  >
                    {formatPaise(item.line_total_paise)}
                  </Text>
                </View>
              ))}
              {order.items.length === 0 && (
                <Text style={[styles.billUnit, { color: surface.textMuted, paddingVertical: 8 }]}>
                  {t.invoiceOlderOrder}
                </Text>
              )}

              <View style={[styles.divider, { backgroundColor: surface.border }]} />

              {/* totals */}
              <View style={styles.invoiceRow}>
                <Text style={[styles.invoiceLabel, { color: surface.textSecondary }]}>
                  Subtotal
                </Text>
                <Text style={[styles.invoiceVal, { color: surface.textPrimary }]}>
                  {formatPaise(order.subtotal_paise)}
                </Text>
              </View>
              <View style={styles.invoiceRow}>
                <Text style={[styles.invoiceLabel, { color: surface.textSecondary }]}>
                  {t.deliveryFeeLabel}
                </Text>
                <Text style={[styles.invoiceVal, { color: surface.textPrimary }]}>
                  {order.delivery_fee_paise === 0 ? 'FREE' : formatPaise(order.delivery_fee_paise)}
                </Text>
              </View>
              {order.handling_fee_paise > 0 ? (
                <View style={styles.invoiceRow}>
                  <Text style={[styles.invoiceLabel, { color: surface.textSecondary }]}>
                    {t.handlingFeeLabel}
                  </Text>
                  <Text style={[styles.invoiceVal, { color: surface.textPrimary }]}>
                    {formatPaise(order.handling_fee_paise)}
                  </Text>
                </View>
              ) : null}
              {order.discount_paise > 0 ? (
                <View style={styles.invoiceRow}>
                  <Text style={[styles.invoiceLabel, { color: BRAND_COLORS.electricGreen }]}>
                    {t.invoicePromoDiscount}
                  </Text>
                  <Text style={[styles.invoiceVal, { color: BRAND_COLORS.electricGreen }]}>
                    -{formatPaise(order.discount_paise)}
                  </Text>
                </View>
              ) : null}
              {order.tax_paise > 0 ? (
                <View style={styles.invoiceRow}>
                  <Text style={[styles.invoiceLabel, { color: surface.textSecondary }]}>
                    Tax (GST)
                  </Text>
                  <Text style={[styles.invoiceVal, { color: surface.textPrimary }]}>
                    {formatPaise(order.tax_paise)}
                  </Text>
                </View>
              ) : (
                <Text style={[styles.billUnit, { color: surface.textMuted }]}>
                  A line-wise GST breakup arrives in Phase 2 — GST is currently included in prices.
                </Text>
              )}
              <View style={[styles.billGrandRow, { borderTopColor: surface.border }]}>
                <Text style={[styles.grandLabel, { color: surface.textPrimary }]}>GRAND TOTAL</Text>
                <Text style={[styles.grandVal, { color: surface.textPrimary }]}>
                  {formatPaise(order.total_paise)}
                </Text>
              </View>

              <View style={[styles.divider, { backgroundColor: surface.border }]} />

              {/* bill-to */}
              <View style={styles.billBlock}>
                <Text style={[styles.billMetaLabel, { color: surface.textMuted }]}>BILLED TO</Text>
                <Text style={[styles.billStoreName, { color: surface.textPrimary }]}>
                  {billCustomer.name ?? 'Customer'}
                </Text>
                <Text style={[styles.billStoreAddr, { color: surface.textMuted }]}>
                  {billCustomer.phone ?? 'phone missing'}
                </Text>
              </View>

              <Text
                style={[
                  styles.billFootnote,
                  { color: surface.textMuted, borderTopColor: surface.border },
                ]}
              >
                Computer-generated invoice — signature not required.{'\n'}
                Support: Zaff-It app · Orders & Support.
              </Text>
            </View>

            {/* share as PDF (native share-sheet / web print window) */}
            <PrimaryButton
              label="Share bill PDF"
              onPress={() => void shareInvoicePdf()}
              variant="primary"
            />

            {!!billErr && (
              <View
                style={[styles.card, { backgroundColor: '#FFF7F7', borderColor: surface.border }]}
              >
                <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
                  <Ionicons name="warning-outline" size={16} color={STATUS_COLORS.errorBright} />
                  <Text
                    style={{
                      flex: 1,
                      color: surface.textPrimary,
                      fontSize: 12.5,
                      fontWeight: '600',
                    }}
                  >
                    {billErr}
                  </Text>
                </View>
                <View style={{ flexDirection: 'row', gap: 10, marginTop: 10 }}>
                  <Pressable
                    onPress={() => void shareInvoicePdf()}
                    accessibilityRole="button"
                    accessibilityLabel={t.invoiceRetryShareA11y}
                    style={{
                      flex: 1,
                      minHeight: 44,
                      alignItems: 'center',
                      justifyContent: 'center',
                      borderRadius: RADII.full,
                      backgroundColor: brandAlpha(0.16),
                      borderWidth: 1,
                      borderColor: BRAND_COLORS.goldenYellow,
                    }}
                  >
                    <Text style={{ color: surface.textPrimary, fontSize: 12.5, fontWeight: '800' }}>
                      Retry
                    </Text>
                  </Pressable>
                  <Pressable
                    onPress={() => setBillErr(null)}
                    accessibilityRole="button"
                    accessibilityLabel={t.invoiceDismissShareA11y}
                    style={{
                      flex: 1,
                      minHeight: 44,
                      alignItems: 'center',
                      justifyContent: 'center',
                      borderRadius: RADII.full,
                      borderWidth: 1,
                      borderColor: surface.border,
                    }}
                  >
                    <Text style={{ color: surface.textMuted, fontSize: 12.5, fontWeight: '700' }}>
                      Okay
                    </Text>
                  </Pressable>
                </View>
              </View>
            )}

            {footer ? <View style={{ marginTop: 12, gap: 10 }}>{footer}</View> : null}
          </ScrollView>
        ) : null}
      </SafeAreaView>
    </Modal>
  );
};
