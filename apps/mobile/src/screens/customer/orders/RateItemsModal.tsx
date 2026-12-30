/**
 * "Rate what you got" — the modal that finally writes to `public.reviews`.
 *
 * Ported from the delivery-feedback flow's shape (hook owns behaviour, this file
 * is the presentation) but with none of its rewards: there is no coin promise
 * here because none is implemented for product reviews. What the modal does say
 * is true: the review is public with your first name only, which is exactly what
 * `get_product_reviews` returns.
 */
import React from 'react';
import {
  ActivityIndicator,
  KeyboardAvoidingView,
  Modal,
  Platform,
  Pressable,
  ScrollView,
  View,
  type ViewStyle,
} from 'react-native';
import { Text, TextInput } from '@/components/LocalizedText';
import { SafeAreaView } from 'react-native-safe-area-context';
import Ionicons from '@expo/vector-icons/Ionicons';
import { RADII, SPACING, SURFACE_CREAM, TYPOGRAPHY } from '@zaff-it/shared/tokens';
import { CARD_EDGE_TOKENS, CARD_SHADOW, PILL_RADIUS, WARM } from '@zaff-it/shared/warm';
import { getTranslation } from '@/i18n';
import { useAppStore } from '@/store/useAppStore';
import type { ItemReviewState } from '@/features/customer/hooks/useItemReviews';
import { REVIEW_COMMENT_MAX, lineKey } from '@/features/customer/hooks/reviewDraft';
import { reviewErrorCopy } from './reviewErrorCopy';

type Props = { state: ItemReviewState };

const Stars: React.FC<{ value: number; onPick: (n: number) => void; label: string }> = ({
  value,
  onPick,
  label,
}) => (
  <View style={reviewStyles.starsRow}>
    {[1, 2, 3, 4, 5].map((n) => (
      <Pressable
        key={n}
        accessibilityRole="button"
        accessibilityLabel={`${label} ${n}`}
        onPress={() => onPick(n)}
        style={reviewStyles.starBtn}
      >
        <Ionicons name={n <= value ? 'star' : 'star-outline'} size={26} color={WARM.cta} />
      </Pressable>
    ))}
  </View>
);

export const RateItemsModal: React.FC<Props> = ({ state }) => {
  const language = useAppStore((s) => s.language);
  const t = getTranslation(language);
  const order = state.order;

  const errorLine = reviewErrorCopy(state.error, t);

  return (
    <Modal visible={state.modalOpen} animationType="slide" onRequestClose={state.close}>
      <SafeAreaView style={[reviewStyles.safe, { backgroundColor: SURFACE_CREAM.background }]}>
        <KeyboardAvoidingView
          style={reviewStyles.safe}
          behavior={Platform.OS === 'ios' ? 'padding' : 'height'}
        >
          <View style={reviewStyles.header}>
            <Text style={reviewStyles.title}>{t.rvTitle}</Text>
            <Pressable
              accessibilityRole="button"
              accessibilityLabel={t.a11yCloseSheet}
              onPress={state.close}
              style={reviewStyles.closeBtn}
            >
              <Ionicons name="close" size={24} color={WARM.ink} />
            </Pressable>
          </View>

          <ScrollView contentContainerStyle={reviewStyles.body} keyboardShouldPersistTaps="handled">
            <Text style={reviewStyles.subtitle}>{t.rvSubtitle}</Text>

            {(order?.lines ?? []).map((line) => {
              const key = lineKey(line.storeProductId);
              const rated = state.reviewed.has(key);
              const note = state.draft.notes[key] ?? '';
              return (
                <View key={key} style={reviewStyles.line}>
                  <View style={reviewStyles.lineHead}>
                    <Text style={reviewStyles.lineName} numberOfLines={2}>
                      {line.productName}
                      {line.unitLabel ? ` · ${line.unitLabel}` : ''}
                    </Text>
                    {rated ? (
                      <View style={reviewStyles.ratedPill}>
                        <Ionicons name="checkmark-circle" size={12} color={WARM.cta} />
                        <Text style={reviewStyles.ratedText}>{t.rvAlready}</Text>
                      </View>
                    ) : null}
                  </View>
                  <Stars
                    value={state.draft.ratings[key] ?? 0}
                    onPick={(n) => state.setRating(line.storeProductId, n)}
                    label={line.productName}
                  />
                  <TextInput
                    style={reviewStyles.note}
                    value={note}
                    onChangeText={(text) =>
                      state.setNote(line.storeProductId, text.slice(0, REVIEW_COMMENT_MAX))
                    }
                    placeholder={t.rvNotePlaceholder}
                    placeholderTextColor={WARM.faint}
                    multiline
                    maxLength={REVIEW_COMMENT_MAX}
                  />
                </View>
              );
            })}

            {state.saved ? (
              <View style={reviewStyles.savedRow}>
                <Ionicons name="checkmark-circle" size={16} color={WARM.cta} />
                <Text style={reviewStyles.savedText}>{t.rvSaved}</Text>
              </View>
            ) : null}

            {errorLine ? <Text style={reviewStyles.error}>{errorLine}</Text> : null}
          </ScrollView>

          <View style={reviewStyles.footer}>
            <Pressable
              accessibilityRole="button"
              accessibilityLabel={t.rvSubmit}
              disabled={state.submitting}
              accessibilityState={{ disabled: state.submitting, busy: state.submitting }}
              onPress={() => void state.submit()}
              style={[reviewStyles.submit, state.submitting && reviewStyles.submitBusy]}
            >
              {state.submitting ? (
                <ActivityIndicator color={SURFACE_CREAM.surface1} />
              ) : (
                <Text style={reviewStyles.submitText}>{t.rvSubmit}</Text>
              )}
            </Pressable>
          </View>
        </KeyboardAvoidingView>
      </SafeAreaView>
    </Modal>
  );
};

const reviewStyles = {
  safe: { flex: 1 },
  header: {
    flexDirection: 'row' as const,
    alignItems: 'center' as const,
    justifyContent: 'space-between' as const,
    paddingHorizontal: SPACING.screenPadding,
    paddingVertical: SPACING.md,
  },
  closeBtn: {
    width: 44,
    height: 44,
    alignItems: 'center' as const,
    justifyContent: 'center' as const,
  },
  title: { ...TYPOGRAPHY.titleMd, color: WARM.ink },
  body: { paddingHorizontal: SPACING.screenPadding, paddingBottom: SPACING.xxl, gap: SPACING.md },
  subtitle: { ...TYPOGRAPHY.bodySm, color: WARM.muted },
  line: {
    backgroundColor: WARM.surface,
    borderRadius: RADII.lg,
    borderWidth: 1,
    borderColor: WARM.sandBorder,
    padding: SPACING.md,
    gap: SPACING.sm,
    ...CARD_SHADOW,
    ...(Platform.OS === 'web'
      ? ({ boxShadow: CARD_EDGE_TOKENS.webShadow } as unknown as ViewStyle)
      : null),
  },
  lineHead: { flexDirection: 'row' as const, alignItems: 'center' as const, gap: SPACING.sm },
  lineName: { ...TYPOGRAPHY.labelMd, color: WARM.ink, flex: 1 },
  ratedPill: {
    flexDirection: 'row' as const,
    alignItems: 'center' as const,
    gap: 4,
    paddingHorizontal: 8,
    paddingVertical: 2,
    borderRadius: PILL_RADIUS,
    backgroundColor: WARM.ctaSoft,
  },
  ratedText: { ...TYPOGRAPHY.captionMin, color: WARM.cta },
  starsRow: { flexDirection: 'row' as const, gap: SPACING.xs },
  starBtn: {
    width: 44,
    height: 44,
    alignItems: 'center' as const,
    justifyContent: 'center' as const,
  },
  note: {
    ...TYPOGRAPHY.bodySm,
    color: WARM.ink,
    backgroundColor: WARM.canvas,
    borderRadius: RADII.md,
    padding: SPACING.sm,
    minHeight: 56,
    textAlignVertical: 'top' as const,
  },
  savedRow: { flexDirection: 'row' as const, alignItems: 'center' as const, gap: 6 },
  savedText: { ...TYPOGRAPHY.bodySm, color: WARM.cta },
  error: { ...TYPOGRAPHY.bodySm, color: WARM.ink },
  footer: {
    paddingHorizontal: SPACING.screenPadding,
    paddingVertical: SPACING.md,
    borderTopWidth: 1,
    borderTopColor: WARM.sandBorder,
  },
  submit: {
    backgroundColor: WARM.cta,
    borderRadius: RADII.md,
    minHeight: 48,
    justifyContent: 'center' as const,
    alignItems: 'center' as const,
  },
  submitBusy: { opacity: 0.7 },
  submitText: { ...TYPOGRAPHY.labelMd, color: SURFACE_CREAM.surface1, fontWeight: '800' as const },
};
