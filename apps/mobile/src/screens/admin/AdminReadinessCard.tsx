/**
 * The Dark Store 500/day gate and its two feature flags.
 *
 * Extracted from `AdminOpsBoardScreen` when the funnel card was added: the board is
 * at its line ceiling, and the rule there is "extract before you add". The block is
 * a pure function of `readiness`, so it moves without changing behaviour — the two
 * toggles stay owned by the screen because the confirm-on-shortfall decision and the
 * parent's `onToggleFeatureFlag` callback belong together.
 */
import React from 'react';
import { Switch, View } from 'react-native';

import { Text } from '@/components/LocalizedText';
import { BRAND_COLORS, SURFACE_DARK } from '@zaff-it/shared/tokens';
import type { TranslationDictionary } from '@/i18n/types';
import type { DarkStoreReadiness } from '@/features/admin/types';
import { styles } from './adminOpsBoardStyles';

export type AdminReadinessCardProps = {
  readiness: DarkStoreReadiness;
  /** 0..100, already clamped by the screen. */
  percent: number;
  onToggleDarkStore: (next: boolean) => void;
  onToggleP1Verticals: (next: boolean) => void;
  t: TranslationDictionary;
};

export const AdminReadinessCard: React.FC<AdminReadinessCardProps> = ({
  readiness,
  percent,
  onToggleDarkStore,
  onToggleP1Verticals,
  t,
}) => (
  <View style={styles.sectionCard}>
    <View style={styles.sectionHeader}>
      <Text style={styles.sectionTitle}>Dark Store Readiness (500/day Gate)</Text>
      <Text style={styles.readinessPct}>{percent}%</Text>
    </View>

    <Text style={styles.readinessCount}>
      {readiness.currentDailyOrders} / {readiness.targetDailyOrders} orders/day
    </Text>

    <View style={styles.progressTrack}>
      <View style={[styles.progressFill, { width: `${percent}%` }]} />
    </View>

    <View style={styles.readinessMetaRow}>
      <Text style={styles.metaChip}>{readiness.activeMerchantsCount} Active Merchants</Text>
      <Text style={styles.metaChip}>{readiness.activeRidersCount} Active Riders</Text>
    </View>

    <View style={styles.flagRow}>
      <View style={styles.flagTextCol}>
        <Text style={styles.flagLabel}>enable_dark_store</Text>
        <Text style={styles.flagSub}>
          Unlocks Dark Store & Batch Picker modules (recommended at 500/day)
        </Text>
      </View>
      <View style={styles.switchBox}>
        <Switch
          value={readiness.enableDarkStore}
          onValueChange={onToggleDarkStore}
          trackColor={{ false: SURFACE_DARK.surface3, true: BRAND_COLORS.electricGreen }}
          thumbColor={BRAND_COLORS.pureWhite}
          accessibilityLabel={t.opsToggleDarkStoreA11y}
        />
      </View>
    </View>

    <View style={styles.flagRow}>
      <View style={styles.flagTextCol}>
        <Text style={styles.flagLabel}>enable_p1_verticals</Text>
        <Text style={styles.flagSub}>
          Enables Mohalla Group Orders & Request-It reverse bidding
        </Text>
      </View>
      <View style={styles.switchBox}>
        <Switch
          value={readiness.enableP1Verticals}
          onValueChange={onToggleP1Verticals}
          trackColor={{ false: SURFACE_DARK.surface3, true: BRAND_COLORS.electricGreen }}
          thumbColor={BRAND_COLORS.pureWhite}
          accessibilityLabel={t.opsToggleP1A11y}
        />
      </View>
    </View>
  </View>
);
