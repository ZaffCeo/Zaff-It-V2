/**
 * The map card on the tracking screen: where the rider is, right now.
 *
 * ## What it costs
 *
 * One `get_order_rider_track` RPC every 15 s while the order is dispatched, and
 * nothing at all once it is delivered or cancelled. The map is ZAFFMAP in a
 * WebView that is built **once** per order — position updates are injected into
 * the living page, so a poll never refetches a tile. That split (data polls,
 * page does not reload) is the whole reason a live map is affordable here; the
 * arithmetic is in `docs/RIDER_TRACKING_COST.md`.
 *
 * ## What it refuses to fake
 *
 *   - No rider yet → no card. A map with pins and no rider invites the question
 *     "where is he?", and the honest answer is the status line the screen already
 *     shows.
 *   - A ping older than 90 s → the dot stays, the label says "location paused".
 *     Freezing silently would read as "he is parked outside".
 *   - No coordinates → `ZaffMap`'s own fallback, not a pin in the ocean.
 */
import React, { useMemo } from 'react';
import { Platform, StyleSheet, View } from 'react-native';
import { useIsFocused } from '@react-navigation/native';

import { RADII, SPACING, SURFACE_CREAM, TYPOGRAPHY } from '@zaff-it/shared/tokens';
import { CARD_RADIUS, CARD_SHADOW, WARM } from '@zaff-it/shared/warm';
import { Text } from '@/components/LocalizedText';
import { OrderMiniMapCard } from '@/features/map/OrderMiniMapCard';
import { ZaffMap } from '@/features/map/ZaffMap';
import { getTranslation } from '@/i18n';
import { translateTemplate } from '@/i18n/phrases';
import type { AppLanguage } from '@/i18n/types';
import {
  TRACK_POLL_DISPATCHED_MS,
  etaForTrack,
  isArriving,
  riderFirstName,
  riderPoint,
  trackEnds,
  type OrderTrack,
} from './riderTrack.ts';
import { useRiderTrack } from './useRiderTrack.ts';

export interface RiderTrackCardProps {
  orderId: string | null;
  /** The screen's own mapped status (`pending` … `delivered`). */
  status: string;
  language: AppLanguage;
  variant?: 'dark' | 'cream';
  etaPillLabel?: string;
  storeName?: string;
}

/** Seconds since the ping, rounded down — "12s", not "12.7s". */
function ageSeconds(track: OrderTrack): number {
  const age = track.rider?.ageSeconds;
  if (!Number.isFinite(age)) return 0;
  return Math.max(0, Math.floor(age as number));
}

export const RiderTrackCard: React.FC<RiderTrackCardProps> = ({
  orderId,
  status,
  language,
  variant = 'dark',
  etaPillLabel,
  storeName,
}) => {
  /* A card on an unfocused tab polls nothing. */
  const focused = useIsFocused();
  const { track, stale } = useRiderTrack(orderId, status, focused);

  const points = useMemo(() => (track ? trackEnds(track) : []), [track]);
  const rider = riderPoint(track);

  if (track === null) return null;

  /* Zero extra requests: the ETA is arithmetic on the payload already in hand. */
  const eta = etaForTrack(track);
  /*
   * No dot yet is not "no card": a rider can be assigned and still be walking to
   * the shop. The ETA (shop → door, plus counter allowance) is the useful thing
   * to show, and the map draws the two ends. A card with neither a rider nor an
   * ETA would be decoration, so that case renders nothing.
   */
  if (rider === null && eta === null) return null;

  const t = getTranslation(language);
  const name = riderFirstName(track.rider?.name ?? null);
  const seconds = ageSeconds(track);
  const headline =
    rider === null
      ? translateTemplate('Rider assigned', language, {})
      : name
        ? translateTemplate('{name} is on the way', language, { name })
        : translateTemplate('Rider is on the way', language, {});

  const freshness =
    rider === null
      ? translateTemplate('Waiting for the first location', language, {})
      : stale
        ? translateTemplate('Location paused a while ago', language, {})
        : translateTemplate('Updated {seconds}s ago', language, { seconds });
  const etaLabel =
    eta === null
      ? null
      : isArriving(eta.minutes)
        ? translateTemplate('Arriving', language, {})
        : translateTemplate('~{minutes} min', language, { minutes: eta.minutes });
  const subline =
    eta === null
      ? freshness
      : `${freshness} · ${translateTemplate('{km} km', language, { km: eta.km })}`;
  const computedEtaPill =
    etaPillLabel ??
    (eta !== null
      ? translateTemplate(t.otMapEtaPill, language, {
          km: eta.km.toFixed(1),
          min: String(eta.minutes),
        })
      : undefined);

  if (Platform.OS === 'web' && variant === 'cream') {
    return (
      <OrderMiniMapCard
        storeName={storeName ?? t.pdVerifiedStore}
        riderName={name ?? t.otDefaultRider}
        distanceKm={eta?.km ?? 0}
        etaMinutes={eta?.minutes ?? 0}
        language={language}
        pillOverride={computedEtaPill ?? freshness}
      />
    );
  }

  return (
    <View style={[styles.card, variant === 'cream' ? styles.cardCream : null]}>
      <View style={styles.header}>
        <View style={styles.titleBlock}>
          <View style={styles.titleWrap}>
            <View
              style={[styles.dot, rider !== null && !stale ? styles.dotLive : styles.dotStale]}
            />
            <Text style={styles.title}>{headline}</Text>
          </View>
          <Text style={styles.freshness}>{subline}</Text>
        </View>
        {etaLabel !== null ? (
          <View style={styles.etaPill} accessibilityLabel={etaLabel}>
            <Text style={styles.etaValue}>{etaLabel}</Text>
          </View>
        ) : null}
      </View>
      <ZaffMap
        points={points}
        rider={rider}
        liveRider
        /* 15 s of travel, animated in the page: the dot slides instead of
           jumping, and the page is never rebuilt. */
        riderAnimateMs={TRACK_POLL_DISPATCHED_MS}
        liveDistanceKm={eta?.km}
        floatingLabel={computedEtaPill}
        variant={variant}
        compact
        height={variant === 'cream' ? 170 : 148}
      />
    </View>
  );
};

const styles = StyleSheet.create({
  card: {
    backgroundColor: SURFACE_CREAM.surface1,
    borderRadius: RADII.lg,
    borderWidth: 1,
    borderColor: SURFACE_CREAM.border,
    padding: SPACING.md,
    gap: SPACING.sm,
  },
  cardCream: {
    backgroundColor: WARM.surface,
    borderRadius: CARD_RADIUS,
    borderColor: WARM.sandBorder,
    ...CARD_SHADOW,
  },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: SPACING.sm,
  },
  titleBlock: { flexShrink: 1, gap: 2 },
  titleWrap: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    flexShrink: 1,
  },
  etaPill: {
    paddingHorizontal: 10,
    paddingVertical: 6,
    borderRadius: RADII.full,
    backgroundColor: SURFACE_CREAM.surface2,
    borderWidth: 1,
    borderColor: SURFACE_CREAM.borderStrong,
  },
  etaValue: {
    fontSize: TYPOGRAPHY.titleMd.fontSize,
    fontWeight: '800',
    color: SURFACE_CREAM.textPrimary,
  },
  dot: {
    width: 7,
    height: 7,
    borderRadius: 4,
  },
  dotLive: { backgroundColor: SURFACE_CREAM.onSuccess },
  dotStale: { backgroundColor: SURFACE_CREAM.textMuted },
  title: {
    fontSize: TYPOGRAPHY.bodyMd.fontSize,
    fontWeight: '700',
    color: SURFACE_CREAM.textPrimary,
    flexShrink: 1,
  },
  freshness: {
    fontSize: TYPOGRAPHY.captionMin.fontSize,
    color: SURFACE_CREAM.textMuted,
  },
});

export default RiderTrackCard;
