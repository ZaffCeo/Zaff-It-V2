/**
 * The small pieces Explore's four screens share.
 *
 * Everything here is presentational: it takes a value and paints it. The decisions
 * that deserve a test (which partner survives a zone filter, what a fare band is)
 * live in `exploreLogic.ts` and are tested without a renderer.
 */

import React from 'react';
import { Image, Pressable, ScrollView, Text, View } from 'react-native';
import Ionicons from '@expo/vector-icons/Ionicons';

import { formatINR } from '@zaff-it/shared/money';

import { EXPLORE_IS_SEED_DATA, zones, type ExploreCopy } from './exploreSeed.ts';
import { openLabel } from './exploreLogic.ts';
import type { ExploreZone } from './exploreTypes.ts';
import { ON_GOLD, styles, surface } from './exploreStyles';

/**
 * A verification signal, never a score.
 *
 * `verified` and `insured` are separate badges because they are separate promises:
 * one says we met the person, the other says a damaged geyser has cover. Collapsing
 * them into "Trusted ✓" would let a partner keep the tick after the policy lapsed.
 */
export const TrustBadges: React.FC<{
  verified: boolean;
  insured: boolean;
  verifiedLabel?: string;
  insuredLabel?: string;
}> = ({ verified, insured, verifiedLabel = 'Verified partner', insuredLabel = '100% insured' }) => {
  if (!verified && !insured) return null;
  return (
    <View style={styles.badgeRow}>
      {verified ? (
        <View style={styles.badge}>
          <Ionicons name="shield-checkmark" size={11} color={surface.greenChipText} />
          <Text style={styles.badgeText}>{verifiedLabel}</Text>
        </View>
      ) : null}
      {insured ? (
        <View style={styles.badge}>
          <Ionicons name="umbrella" size={11} color={surface.greenChipText} />
          <Text style={styles.badgeText}>{insuredLabel}</Text>
        </View>
      ) : null}
    </View>
  );
};

/**
 * Open / closed, with the hour it reopens.
 *
 * A dot plus a word. The dot is not decoration: on a list of six karigars, colour is
 * what a customer scans before reading, and grey-versus-green survives a glance
 * better than the word alone at 12sp.
 */
export const OpenStateLine: React.FC<{
  openState: Parameters<typeof openLabel>[0];
}> = ({ openState }) => {
  const open = openState.kind === 'open';
  return (
    <View style={styles.metaRow}>
      <View
        style={{
          width: 6,
          height: 6,
          borderRadius: 3,
          backgroundColor: open ? surface.greenChipText : surface.textMuted,
        }}
      />
      <Text style={[styles.metaText, !open && { color: surface.textMuted }]}>
        {openLabel(openState)}
      </Text>
    </View>
  );
};

/**
 * The zone filter, as a chip strip.
 *
 * Horizontal scroll rather than wrapping: five chips wrap into two ragged rows on a
 * 360dp phone, and the second row reads as a different filter group. A strip keeps
 * them one control.
 */
export const ZoneStrip: React.FC<{
  selected: ExploreZone;
  onSelect: (zone: ExploreZone) => void;
  t: ExploreCopy;
}> = ({ selected, onSelect, t }) => (
  <ScrollView
    horizontal
    showsHorizontalScrollIndicator={false}
    contentContainerStyle={{
      gap: 8,
      paddingHorizontal: 16,
      paddingVertical: 4,
    }}
    style={{ flexGrow: 0 }}
  >
    {zones(t).map((zone) => {
      const on = zone.id === selected;
      return (
        <Pressable
          key={zone.id}
          onPress={() => onSelect(zone.id)}
          accessibilityRole="button"
          accessibilityState={{ selected: on }}
          accessibilityLabel={`${zone.label} zone`}
          style={[styles.chip, on && styles.chipOn]}
        >
          <Text style={[styles.chipText, on && styles.chipTextOn]} numberOfLines={1}>
            {zone.label}
          </Text>
        </Pressable>
      );
    })}
  </ScrollView>
);

/**
 * The seal that keeps seed data honest.
 *
 * Rendered on every Explore surface while `EXPLORE_IS_SEED_DATA` is true. It says
 * two things in one line: the listings are samples, and booking is not live — which
 * is the whole difference between a preview and a promise.
 */
export const SampleDataNote: React.FC<{ what?: string }> = ({ what = 'ye listings' }) => {
  if (!EXPLORE_IS_SEED_DATA) return null;
  return (
    <View style={styles.sampleNote} accessibilityRole="text">
      <Ionicons name="information-circle-outline" size={14} color={surface.textSecondary} />
      <Text style={styles.sampleNoteText}>{what} sample data hain. Booking jald live hogi.</Text>
    </View>
  );
};

/**
 * The mascot, sized for a header corner.
 *
 * `resizeMode="contain"` and a fixed square box: the source is a wide scene, so
 * without a box it would stretch the header height on a tall phone.
 */
export const MascotScene: React.FC<{ size?: number }> = ({ size = 96 }) => (
  <Image
    source={require('../../../assets/explore/v2/mascot-explorer.webp')}
    style={{ width: size * 2.4, height: size, resizeMode: 'contain' }}
    accessibilityIgnoresInvertColors
  />
);

/** The brushed-gold infinity mark, used where the app names itself. */
export const BrandMark: React.FC<{ size?: number }> = ({ size = 28 }) => (
  <Image
    source={require('../../../assets/explore/v2/logo-infinity.webp')}
    style={{ width: size, height: size, resizeMode: 'contain' }}
    accessibilityIgnoresInvertColors
  />
);

/**
 * A price with the unit that makes it true.
 *
 * "₹99" alone on a karigar card is ambiguous — visit or repair? `prefix` carries the
 * word ("Visit"), so the number can never be read as a total.
 */
export const PriceLine: React.FC<{ prefix?: string; amountInr: number; suffix?: string }> = ({
  prefix,
  amountInr,
  suffix,
}) => (
  <Text style={styles.metaText}>
    {prefix ? `${prefix} ` : ''}
    <Text style={styles.price}>{formatINR(amountInr * 100, { trimZeros: true })}</Text>
    {suffix ? ` ${suffix}` : ''}
  </Text>
);

/** The header every sub-screen uses: gold bar, back button, title, zone pill. */
export const ExploreHeader: React.FC<{
  title: string;
  subtitle?: string;
  zoneLabel?: string;
  onBack: () => void;
  right?: React.ReactNode;
}> = ({ title, subtitle, zoneLabel, onBack, right }) => (
  <View style={styles.goldHead}>
    <View style={styles.headRow}>
      <View style={styles.headLeft}>
        <Pressable
          onPress={onBack}
          accessibilityRole="button"
          accessibilityLabel="Go back"
          hitSlop={10}
          style={styles.headIconBtn}
        >
          <Ionicons name="arrow-back" size={19} color={ON_GOLD} />
        </Pressable>
        <View style={{ flexShrink: 1 }}>
          <Text style={styles.headTitle} numberOfLines={1}>
            {title}
          </Text>
          {subtitle ? (
            <Text style={styles.headSub} numberOfLines={1}>
              {subtitle}
            </Text>
          ) : null}
        </View>
      </View>
      {zoneLabel ? (
        <View style={styles.zonePill}>
          <Ionicons name="location" size={12} color={ON_GOLD} />
          <Text style={styles.zonePillText} numberOfLines={1}>
            {zoneLabel}
          </Text>
        </View>
      ) : null}
      {right}
    </View>
  </View>
);
