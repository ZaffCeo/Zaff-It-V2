/**
 * The Z-Coin passbook — the list of what actually happened.
 *
 * ## Why this is its own file
 *
 * Three reasons that all point the same way. `WalletScreen` is at its line budget
 * and the honest fix for a screen at budget is extraction, not a bigger budget. The
 * passbook is the one part of the wallet that must be *provably* truthful, so it
 * deserves a boundary where that can be tested and read. And the states it has to
 * render — loading, failed, empty, filtered-to-nothing — are four cases that were
 * previously collapsed into one, which is precisely how a seed row reached the UI.
 *
 * ## The states, and what each one must never do
 *
 * | state     | renders                              | must never                     |
 * | --------- | ------------------------------------ | ------------------------------ |
 * | `loading` | three skeleton rows                  | show a number, or "no activity" |
 * | `error`   | a retry affordance                   | show seed or stale rows         |
 * | `ready`   | the rows, or the empty state         | claim emptiness while filtered  |
 *
 * The `loading` case matters most. Saying "No transactions yet" while a request is
 * in flight is the same class of bug as the fabricated 425 — both state something
 * about the customer's account that we have not been told.
 */
import React from 'react';
import { StyleSheet, View } from 'react-native';
import Ionicons from '@expo/vector-icons/Ionicons';
import { Text } from '@/components/LocalizedText';
import { EmptyState } from '@/components/StateViews';
import { PressableScale } from '@/shared/ui';
import { BRAND_COLORS, STATUS_COLORS } from '@zaff-it/shared/tokens';
import type { LedgerEntry } from './walletRewards';
import { styles } from './walletStyles';
import type { WalletLoadState } from './walletState';
import { getTranslation } from '@/i18n';
import { useAppStore } from '@/store/useAppStore';

export type PassbookFilter = 'all' | 'earn' | 'spent';

export interface PassbookListProps {
  /** Rows already cleared by `visibleLedger`: empty unless the load succeeded. */
  rows: readonly LedgerEntry[];
  /** Whether that emptiness means "loading", "failed", or "genuinely none". */
  state: WalletLoadState;
  filter: PassbookFilter;
  /** Called when the customer taps retry after a failed load. */
  onRetry: () => void;
  surface: {
    surface1: string;
    border: string;
    textPrimary: string;
    textMuted: string;
    textSecondary: string;
  };
}

/** How many rows the card shows before the customer is sent to full history. */
const VISIBLE_ROWS = 8;
/** Skeleton rows while loading — enough to look like a list, few enough to scan. */
const SKELETON_ROWS = 3;

export const PassbookList: React.FC<PassbookListProps> = ({
  rows,
  state,
  filter,
  onRetry,
  surface,
}) => {
  const t = getTranslation(useAppStore((s) => s.language));
  /*
   * A failed load says so and offers the one useful action. It deliberately does
   * NOT fall back to anything cached: on a statement, "we could not reach the
   * server" is a complete and honest answer, and a stale balance dressed as a live
   * one is how a customer gets surprised at checkout.
   */
  if (state === 'error') {
    return (
      <PressableScale
        onPress={onRetry}
        accessibilityRole="button"
        accessibilityLabel={t.pbRetryA11y}
      >
        <EmptyState
          icon="cloud-offline-outline"
          title="Could not load your passbook"
          subtitle="Your coins are safe. Tap to try again."
          mode="light"
        />
      </PressableScale>
    );
  }

  if (state === 'loading') {
    return (
      <View accessibilityLabel={t.pbLoading}>
        {Array.from({ length: SKELETON_ROWS }).map((_, i) => (
          <View
            key={i}
            style={[
              styles.ledgerRow,
              i > 0 && {
                borderTopWidth: StyleSheet.hairlineWidth,
                borderTopColor: surface.border,
              },
            ]}
          >
            <View style={styles.ledgerSkeletonIcon} />
            <View style={styles.ledgerMid}>
              <View style={[styles.ledgerSkeletonBar, { width: '62%' }]} />
              <View style={[styles.ledgerSkeletonBar, { width: '34%', marginTop: 6 }]} />
            </View>
          </View>
        ))}
      </View>
    );
  }

  const filtered = rows
    .filter((e) =>
      filter === 'all' ? true : filter === 'earn' ? e.kind === 'earn' : e.kind === 'redeem',
    )
    .slice(0, VISIBLE_ROWS);

  if (filtered.length === 0) {
    /*
     * The filter is part of the message. "No transactions yet" on a customer with
     * a year of orders who tapped "Spent" is a wrong statement, and the fix is one
     * word.
     */
    return (
      <EmptyState
        icon="receipt-outline"
        title={filter === 'all' ? 'No transactions yet' : 'Nothing in this filter'}
        subtitle={
          filter === 'all'
            ? 'Earn coins on your first order and they will show up here.'
            : 'Switch to "All" to see everything in your passbook.'
        }
        mode="light"
      />
    );
  }

  return (
    <>
      {filtered.map((e, i) => (
        <View
          key={e.id}
          style={[
            styles.ledgerRow,
            i > 0 && {
              borderTopWidth: StyleSheet.hairlineWidth,
              borderTopColor: surface.border,
            },
          ]}
        >
          <Ionicons
            name={e.kind === 'earn' ? 'add-circle' : 'remove-circle'}
            size={22}
            color={
              e.kind === 'earn' ? STATUS_COLORS.successBright : BRAND_COLORS.goldenYellowPressed
            }
          />
          <View style={styles.ledgerMid}>
            <Text style={[styles.ledgerLabel, { color: surface.textPrimary }]} numberOfLines={1}>
              {e.label}
            </Text>
            <Text style={[styles.ledgerWhen, { color: surface.textMuted }]}>{e.when}</Text>
          </View>
          <Text
            style={[
              styles.ledgerCoins,
              {
                color:
                  e.kind === 'earn'
                    ? STATUS_COLORS.successTextLight
                    : BRAND_COLORS.goldenYellowPressed,
              },
            ]}
          >
            {e.coins > 0 ? '+' : ''}
            {e.coins}
          </Text>
        </View>
      ))}
    </>
  );
};
