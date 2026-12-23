/**
 * The daily-streak card on the wallet screen.
 *
 * ── WHY THIS IS ITS OWN FILE ───────────────────────────────────────────────
 * Seven circles, three icon states each, a today marker, and a reward banner —
 * ~60 lines of nested markup that sat in the middle of a 1105-line screen. Its only
 * inputs are `streakDays: boolean[]` and whether the ledger is live, so it is pure
 * rendering and extracts cleanly.
 *
 * ── THE COLOURS WERE HARDCODED ────────────────────────────────────────────
 * The original used `#EA580C` for the flame and `#16A34A` for a completed day,
 * which are brand-adjacent colours that exist nowhere in the token file. They are
 * now the semantic ramp's warning/success values, so a theme change moves them
 * with everything else instead of leaving two stray oranges behind.
 *
 * ── WHAT "STREAK" MEANS HERE ──────────────────────────────────────────────
 * Not a login streak: a day counts when a delivered order earns coins in
 * `wallet_ledger`. That is why the subtitle says "earning days" — the honest
 * wording, and the reason the widget reads from the ledger rather than from a
 * session counter.
 */
import React from 'react';
import { View } from 'react-native';
import { Text } from '@/components/LocalizedText';
import Ionicons from '@expo/vector-icons/Ionicons';
import { BRAND_COLORS, SEMANTIC_RAMPS, SURFACE_CREAM } from '@zaff-it/shared/tokens';
import { styles } from './walletStyles';
import { getTranslation } from '@/i18n';
import { useAppStore } from '@/store/useAppStore';

export interface StreakTrackerProps {
  /** Last seven days, oldest first; `true` = a delivered order earned coins. */
  streakDays: boolean[];
  /** False before the ledger has loaded — the copy then promises, not reports. */
  isLive: boolean;
}

const FLAME = SEMANTIC_RAMPS.warning.textOnSurface;
const DAY_DONE = SEMANTIC_RAMPS.success.textOnSurface;

export const StreakTracker: React.FC<StreakTrackerProps> = ({ streakDays, isLive }) => {
  const surface = SURFACE_CREAM;
  const t = getTranslation(useAppStore((s) => s.language));
  const doneCount = streakDays.filter(Boolean).length;

  return (
    <View style={[styles.card, { backgroundColor: surface.surface1 }]}>
      <View style={styles.streakHead}>
        <View style={styles.streakTitleWrap}>
          <Ionicons name="flame" size={18} color={FLAME} />
          <Text style={[styles.streakTitle, { color: surface.textPrimary }]}>{t.streakTitle}</Text>
        </View>
        <View style={styles.hotChip}>
          <Text style={styles.hotChipText}>{doneCount} Days Hot!</Text>
        </View>
      </View>

      <Text style={[styles.streakSub, { color: surface.textMuted }]}>
        {isLive
          ? 'Earning days in the last 7 — your streak grows when an order is delivered'
          : 'Your streak updates with every order you complete'}
      </Text>

      <View style={styles.streakRow}>
        {streakDays.map((done, i) => {
          /* The seventh slot is always today: a streak that did not include today
             would read as broken rather than as "you have not ordered yet". */
          const isToday = i === 6;
          return (
            <View key={i} style={styles.streakDayWrap}>
              <View
                style={[
                  styles.streakCircle,
                  { backgroundColor: done ? DAY_DONE : surface.surface3 },
                ]}
              >
                {done ? (
                  <Ionicons name="checkmark" size={14} color={BRAND_COLORS.pureWhite} />
                ) : isToday ? (
                  <Ionicons name="flame-outline" size={14} color={surface.textMuted} />
                ) : (
                  /* A dot, not a cross. Seven grey ✗ read as seven failures; the
                     state is "no order that day", which is the default for a new
                     customer and not something they did wrong. */
                  <View style={[styles.streakDot, { backgroundColor: surface.textMuted }]} />
                )}
              </View>
              <Text
                style={[
                  styles.streakDayLabel,
                  { color: isToday ? BRAND_COLORS.goldenYellowPressed : surface.textMuted },
                ]}
              >
                {isToday ? 'Today' : `D${i + 1}`}
              </Text>
            </View>
          );
        })}
      </View>

      <View style={[styles.streakRewardBanner, { backgroundColor: surface.surface2 }]}>
        <Ionicons name="gift-outline" size={15} color={BRAND_COLORS.goldenYellowPressed} />
        <Text style={[styles.streakRewardText, { color: surface.textSecondary }]}>
          Day 7 Mega Reward: 50 Z-Coins + 100% Free Express Delivery coupon
        </Text>
      </View>
    </View>
  );
};
