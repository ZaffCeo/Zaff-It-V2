/**
 * Return / refund request modal — extracted from OrdersAndSupportScreen.
 *
 * Like the ticket modal, all behaviour lives in `useOrderReturn`; this file is
 * the presentation for it. Keeping it here means the order-list screen is about
 * orders again, and the return flow can be changed or tested on its own.
 */
import React from 'react';
import { KeyboardAvoidingView, Modal, Platform, Pressable, ScrollView, View } from 'react-native';
import { Text, TextInput } from '@/components/LocalizedText';
import { SafeAreaView } from 'react-native-safe-area-context';
import Ionicons from '@expo/vector-icons/Ionicons';
import {
  BRAND_COLORS,
  SPACING,
  STATUS_COLORS,
  SURFACE_CREAM,
  TYPOGRAPHY,
} from '@zaff-it/shared/tokens';
import { formatPaise } from '@/store/useAppStore';
import {
  RETURN_REASONS,
  returnReasonLabel,
  type OrderReturnState,
} from '@/features/customer/hooks/useOrderReturn';
import { getTranslation } from '@/i18n';
import { useAppStore } from '@/store/useAppStore';
import { styles } from './styles';

export interface ReturnRequestModalProps {
  /** The `useOrderReturn` return value, passed through unchanged. */
  state: OrderReturnState;
}

export const ReturnRequestModal: React.FC<ReturnRequestModalProps> = ({ state }) => {
  const t = getTranslation(useAppStore((s) => s.language));
  const orderReturn = state;
  const surface = SURFACE_CREAM;

  return (
    <Modal
      visible={orderReturn.modalOpen}
      animationType="slide"
      onRequestClose={() => orderReturn.close()}
    >
      <SafeAreaView
        style={[styles.safe, { backgroundColor: surface.background }]}
        edges={['top', 'bottom', 'left', 'right']}
      >
        <View style={[styles.header, { borderBottomColor: surface.border }]}>
          <View style={styles.headerRow}>
            <Text style={[styles.headerTitle, { color: surface.textPrimary, flex: 1 }]}>
              {t.retReqTitle}
            </Text>
            <Pressable
              onPress={() => orderReturn.close()}
              accessibilityRole="button"
              accessibilityLabel={t.retCloseA11y}
              style={[styles.iconBtn, { borderColor: surface.border }]}
            >
              <Ionicons name="close" size={22} color={surface.textPrimary} />
            </Pressable>
          </View>
        </View>

        <KeyboardAvoidingView
          style={{ flex: 1 }}
          behavior={Platform.OS === 'ios' ? 'padding' : 'height'}
        >
          <ScrollView
            contentContainerStyle={styles.scrollContent}
            keyboardShouldPersistTaps="handled"
          >
            <View
              style={[
                styles.card,
                { backgroundColor: surface.surface1, borderColor: surface.border },
              ]}
            >
              <Text style={[styles.sectionLabel, { color: surface.textPrimary }]}>
                {orderReturn.order?.order_number ?? ''} •{' '}
                {formatPaise(orderReturn.order?.total_paise ?? 0)}
              </Text>
              <Text style={[styles.storeName, { color: surface.textMuted }]}>
                You can request a return within 48 hours of delivery. The merchant or admin decides;
                approved refunds are settled with the store.
              </Text>

              <View style={[styles.divider, { backgroundColor: surface.border }]} />

              <Text style={[styles.sectionLabel, { color: surface.textPrimary }]}>
                {t.retReasonSection}
              </Text>
              <View style={styles.chipWrap}>
                {RETURN_REASONS.map((r) => {
                  const selected = orderReturn.reason === r.id;
                  return (
                    <Pressable
                      key={r.id}
                      onPress={() => orderReturn.setReason(r.id)}
                      accessibilityRole="radio"
                      accessibilityState={{ checked: selected }}
                      accessibilityLabel={returnReasonLabel(r.id, t)}
                      style={[
                        styles.catChip,
                        {
                          backgroundColor: selected ? BRAND_COLORS.goldenYellow : surface.surface2,
                          borderColor: selected ? BRAND_COLORS.goldenYellowPressed : surface.border,
                        },
                      ]}
                    >
                      <Text
                        style={[
                          styles.catChipText,
                          {
                            color: selected ? BRAND_COLORS.charcoalBlack : surface.textPrimary,
                          },
                        ]}
                      >
                        {returnReasonLabel(r.id, t)}
                      </Text>
                    </Pressable>
                  );
                })}
              </View>

              <TextInput
                value={orderReturn.description}
                onChangeText={orderReturn.setDescription}
                placeholder={t.retDetailsPlaceholder}
                placeholderTextColor={surface.textMuted}
                multiline
                maxLength={500}
                style={[
                  styles.textArea,
                  {
                    backgroundColor: surface.surface2,
                    borderColor: surface.border,
                    color: surface.textPrimary,
                    marginTop: SPACING.md,
                  },
                ]}
              />

              {orderReturn.error !== null ? (
                <Text
                  style={{
                    color: STATUS_COLORS.error,
                    fontSize: TYPOGRAPHY.bodySm.fontSize,
                    marginTop: SPACING.sm,
                    fontWeight: '600',
                  }}
                >
                  {orderReturn.error}
                </Text>
              ) : null}

              <Pressable
                onPress={orderReturn.submit}
                disabled={orderReturn.submitting}
                accessibilityState={{
                  disabled: orderReturn.submitting,
                  busy: orderReturn.submitting,
                }}
                accessibilityRole="button"
                accessibilityLabel={t.retSubmitA11y}
                style={[
                  styles.secondaryBtn,
                  {
                    backgroundColor: BRAND_COLORS.goldenYellow,
                    borderColor: BRAND_COLORS.goldenYellowPressed,
                    marginTop: SPACING.md,
                    opacity: orderReturn.submitting ? 0.6 : 1,
                  },
                ]}
              >
                <Ionicons name="return-down-back" size={16} color={BRAND_COLORS.charcoalBlack} />
                <Text style={[styles.secondaryBtnText, { color: BRAND_COLORS.charcoalBlack }]}>
                  {orderReturn.submitting ? 'Sending…' : 'Send return request'}
                </Text>
              </Pressable>
            </View>
          </ScrollView>
        </KeyboardAvoidingView>
      </SafeAreaView>
    </Modal>
  );
};
