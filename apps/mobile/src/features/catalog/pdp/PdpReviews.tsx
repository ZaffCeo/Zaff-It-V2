/**
 * Ratings & Reviews — the block the PDP has never had.
 *
 * It is built to be honest at zero. A product with no reviews shows the honest
 * line and no stars, because a row of grey stars under "0 reviews" still reads
 * as a rating. Reviews here only ever come from a delivered order (see
 * migration 182), so the block can say so and mean it.
 */
import React, { useState } from 'react';
import { Pressable, View } from 'react-native';
import Ionicons from '@expo/vector-icons/Ionicons';
import { Text } from '@/components/LocalizedText';
import { SPACING, TYPOGRAPHY } from '@zaff-it/shared/tokens';
import { CARD_RADIUS, PILL_RADIUS, WARM } from '@zaff-it/shared/warm';
import { UgcSafetyBar } from '@/features/ugc/UgcSafetyControls';
import type { RatingSummary, ReviewLine } from './productReviews';

type Props = {
  title: string;
  emptyLabel: string;
  verifiedLabel: string;
  /** "{count} reviews", already formatted with the count in it. */
  countLabel: string;
  summary: RatingSummary | null;
  reviews: ReviewLine[];
};

const Stars: React.FC<{ stars: number; size?: number }> = ({ stars, size = 12 }) => (
  <View style={{ flexDirection: 'row', gap: 1 }}>
    {[1, 2, 3, 4, 5].map((n) => (
      <Ionicons key={n} name={n <= stars ? 'star' : 'star-outline'} size={size} color={WARM.cta} />
    ))}
  </View>
);

export const PdpReviews: React.FC<Props> = ({
  title,
  emptyLabel,
  verifiedLabel,
  countLabel,
  summary,
  reviews,
}) => {
  const [reportIdx, setReportIdx] = useState<number | null>(null);
  const hasRatings = summary !== null && summary.reviewCount > 0;

  return (
    <View style={styles.card}>
      <Text style={styles.title}>{title}</Text>

      {!hasRatings ? (
        <Text style={styles.empty}>{emptyLabel}</Text>
      ) : (
        <>
          <View style={styles.summaryRow}>
            <View style={styles.averageBlock}>
              <Text style={styles.average}>
                {summary.average === null ? '—' : summary.average.toFixed(1)}
              </Text>
              <Stars stars={Math.round(summary.average ?? 0)} size={13} />
              <Text style={styles.count}>{countLabel}</Text>
            </View>
            <View style={styles.bars}>
              {summary.bars.map((bar) => (
                <View key={bar.stars} style={styles.barRow}>
                  <Text style={styles.barStars}>{bar.stars}</Text>
                  <View style={styles.track}>
                    {bar.count > 0 ? (
                      <View
                        style={[
                          styles.fill,
                          { width: `${Math.max(4, Math.round(bar.share * 100))}%` },
                        ]}
                      />
                    ) : null}
                  </View>
                  <Text style={styles.barCount}>{bar.count}</Text>
                </View>
              ))}
            </View>
          </View>

          {reviews.map((line, index) => (
            <View key={`${line.author}-${index}`} style={styles.review}>
              <View style={styles.reviewHead}>
                <Stars stars={line.stars} />
                <Text style={styles.author}>{line.author}</Text>
                {line.date ? <Text style={styles.date}>{line.date}</Text> : null}
                <Pressable
                  onPress={() => setReportIdx((cur) => (cur === index ? null : index))}
                  accessibilityRole="button"
                  accessibilityLabel={`${title}: ${line.author}`}
                  style={styles.reportIconBtn}
                >
                  <Ionicons name="flag-outline" size={14} color={WARM.muted} />
                </Pressable>
              </View>
              <Text style={styles.comment}>{line.comment}</Text>
              <View style={styles.verifiedRow}>
                <Ionicons name="checkmark-circle" size={12} color={WARM.cta} />
                <Text style={styles.verified}>{verifiedLabel}</Text>
              </View>
              {reportIdx === index ? (
                <UgcSafetyBar
                  surface="product_review"
                  targetRefId={`${index}:${line.author}`}
                  compact
                />
              ) : null}
            </View>
          ))}
        </>
      )}
    </View>
  );
};

const styles = {
  card: {
    marginTop: SPACING.md,
    marginHorizontal: SPACING.md,
    padding: SPACING.md,
    borderRadius: CARD_RADIUS,
    backgroundColor: WARM.surface,
    borderWidth: 1,
    borderColor: WARM.sandBorder,
    gap: SPACING.sm,
  },
  title: { ...TYPOGRAPHY.titleMd, color: WARM.ink },
  empty: { ...TYPOGRAPHY.bodySm, color: WARM.muted },
  summaryRow: { flexDirection: 'row' as const, gap: SPACING.lg, alignItems: 'center' as const },
  averageBlock: { alignItems: 'center' as const, gap: 2, minWidth: 84 },
  average: { ...TYPOGRAPHY.displayLg, color: WARM.ink, fontVariant: ['tabular-nums'] as const },
  count: { ...TYPOGRAPHY.captionMin, color: WARM.muted, textAlign: 'center' as const },
  bars: { flex: 1, gap: 3 },
  barRow: { flexDirection: 'row' as const, alignItems: 'center' as const, gap: 6 },
  barStars: {
    ...TYPOGRAPHY.captionMin,
    color: WARM.muted,
    width: 10,
    fontVariant: ['tabular-nums'] as const,
  },
  track: {
    flex: 1,
    height: 6,
    borderRadius: PILL_RADIUS,
    backgroundColor: WARM.sandBorder,
    overflow: 'hidden' as const,
  },
  fill: { height: 6, borderRadius: PILL_RADIUS, backgroundColor: WARM.cta },
  barCount: {
    ...TYPOGRAPHY.captionMin,
    color: WARM.muted,
    width: 18,
    textAlign: 'right' as const,
    fontVariant: ['tabular-nums'] as const,
  },
  review: {
    paddingTop: SPACING.sm,
    borderTopWidth: 1,
    borderTopColor: WARM.sandBorder,
    gap: 4,
  },
  reviewHead: { flexDirection: 'row' as const, alignItems: 'center' as const, gap: SPACING.sm },
  author: { ...TYPOGRAPHY.labelMd, color: WARM.ink },
  date: { ...TYPOGRAPHY.captionMin, color: WARM.muted, marginLeft: 'auto' as const },
  reportIconBtn: {
    width: 44,
    height: 44,
    alignItems: 'center' as const,
    justifyContent: 'center' as const,
    marginRight: -SPACING.sm,
  },
  comment: { ...TYPOGRAPHY.bodySm, color: WARM.ink },
  verifiedRow: { flexDirection: 'row' as const, alignItems: 'center' as const, gap: 4 },
  verified: { ...TYPOGRAPHY.captionMin, color: WARM.cta },
};
