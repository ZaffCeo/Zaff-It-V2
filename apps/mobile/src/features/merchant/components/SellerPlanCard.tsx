/**
 * The one-line answer to "what am I paying?" on the merchant dashboard.
 *
 * Small on purpose: the plan ladder lives in `SellerPlanSheet` (lazy), and this
 * card exists so a shopkeeper who never opens that sheet still sees, every
 * morning, whether the 5% is being taken or the plan has made it zero.
 */
import React, { useCallback, useEffect, useState } from 'react';
import { Pressable, View } from 'react-native';
import Ionicons from '@expo/vector-icons/Ionicons';
import { Text } from '@/components/LocalizedText';
import { getTranslation } from '@/i18n';
import { useAppStore } from '@/store/useAppStore';
import { isSupabaseConfigured, supabase } from '@/core/api/supabase';
import { RADII, SPACING, SURFACE_DARK, TYPOGRAPHY } from '@zaff-it/shared/tokens';

export interface SellerPlanCardProps {
  storeId: string;
  onOpen: () => void;
}

type Mini = {
  status: 'free' | 'trialing' | 'active';
  plan_name: string | null;
  days_left: number;
  sku_used: number;
  sku_limit: number;
  trial_used: boolean;
};

export const SellerPlanCard: React.FC<SellerPlanCardProps> = ({ storeId, onOpen }) => {
  const t = getTranslation(useAppStore((s) => s.language));
  const [state, setState] = useState<Mini | null>(null);

  const load = useCallback(async () => {
    if (!isSupabaseConfigured() || storeId === '') return;
    try {
      const { data, error } = await supabase.rpc('store_plan_state', { p_store_id: storeId });
      if (error === null && data !== null) setState(data as unknown as Mini);
    } catch {
      // the card hides itself rather than showing a wrong number
    }
  }, [storeId]);

  useEffect(() => {
    void load();
  }, [load]);

  if (state === null) return null;

  const headline =
    state.status === 'trialing'
      ? t.spTrialLeft.replace('{days}', String(Math.max(state.days_left, 0)))
      : state.status === 'active'
        ? t.spCardActive.replace('{plan}', state.plan_name ?? 'Pro')
        : state.trial_used
          ? t.spCardFree
          : t.spStartTrial;

  const sub =
    state.sku_limit > 100000
      ? t.spItemsUnlimited.replace('{used}', String(state.sku_used))
      : t.spItems
          .replace('{used}', String(state.sku_used))
          .replace('{limit}', String(state.sku_limit));

  return (
    <Pressable
      onPress={onOpen}
      accessibilityRole="button"
      accessibilityLabel={t.spSeePlans}
      style={{
        backgroundColor: SURFACE_DARK.surface2,
        borderColor: SURFACE_DARK.border,
        borderWidth: 1,
        borderRadius: RADII.lg,
        padding: SPACING.md,
        marginBottom: SPACING.md,
        flexDirection: 'row',
        alignItems: 'center',
        gap: SPACING.sm,
      }}
    >
      <Ionicons name="ribbon-outline" size={18} color={SURFACE_DARK.brandOnDark} />
      <View style={{ flex: 1, gap: 2 }}>
        <Text
          style={{
            color: SURFACE_DARK.textPrimary,
            fontSize: TYPOGRAPHY.bodyMd.fontSize,
            fontWeight: '800',
          }}
        >
          {headline}
        </Text>
        <Text style={{ color: SURFACE_DARK.textMuted, fontSize: TYPOGRAPHY.captionMin.fontSize }}>
          {sub} · {state.status === 'free' ? t.spFivePercent : t.spZeroCommission}
        </Text>
      </View>
      <Text
        style={{
          color: SURFACE_DARK.brandOnDark,
          fontSize: TYPOGRAPHY.captionMin.fontSize,
          fontWeight: '800',
        }}
      >
        {t.spSeePlans}
      </Text>
    </Pressable>
  );
};
