/**
 * ZaffCoin Control Center — the funding side of the loyalty programme.
 *
 * This screen exists because of one rule: **a coin that nobody funded is a
 * discount the business did not choose.** Everything here answers "where did the
 * money come from, and how much of it is still owed?" rather than "how many coins
 * did we hand out?".
 *
 * Two panels, in the order an admin needs them:
 *
 *  1. **Campaigns** — what is running, who is funding it, and how much of the
 *     budget is left. A campaign with `remaining_paise <= 0` is drawn as
 *     exhausted rather than hidden, because a campaign that silently stops
 *     rewarding looks like a bug from the merchant's side.
 *  2. **Funding** — record a tranche against a campaign. `committed` is what was
 *     agreed; `collected` is what has actually arrived. The engine spends
 *     `collected`, so an admin who records a commitment without collection gets a
 *     campaign that cannot issue — which is the safe failure.
 *
 * Deliberately absent: a "grant coins" button. Issuance has exactly one path
 * (`zaffcoin_issue_coins`, which requires a funded lot and a qualifying order),
 * and an admin screen is not a reason to add a second one.
 */
import React, { useCallback, useEffect, useState } from 'react';
import { translateTemplate } from '@/i18n/phrases';
import {
  ActivityIndicator,
  KeyboardAvoidingView,
  Platform,
  Pressable,
  RefreshControl,
  ScrollView,
  StyleSheet,
  TextInput,
  View,
} from 'react-native';
import Ionicons from '@expo/vector-icons/Ionicons';
import { Text } from '@/components/LocalizedText';
import {
  BRAND_COLORS,
  RADII,
  SPACING,
  STATUS_COLORS,
  SURFACE_DARK,
  SURFACE_LIGHT,
} from '@zaff-it/shared/tokens';
import { TABULAR } from '@zaff-it/shared/warm';
import { formatINR } from '@zaff-it/shared/money';
import { isSupabaseConfigured, supabase } from '@/core/api/supabase';
import { recordCampaignFunding, type CoinCampaign } from '@/core/api/zaffcoin';
import { CampaignComposer } from '@/features/zaffcoin/components/CampaignComposer';
import { ScreenErrorState, ScreenSkeleton } from '@/shared/ui';
import { useBottomBarHeight } from '@/core/navigation/useDockHeight';
import { useAppStore } from '@/store/useAppStore';
import { getTranslation } from '@/i18n';
import { ScreenBackChip } from '@/components/Chrome';
import { NavigationContext } from '@react-navigation/native';

type CampaignRow = CoinCampaign & {
  budget_paise: number;
  status: string;
  starts_at: string;
  /** Remaining budget, computed by the query below — the number that matters. */
  remaining_paise: number | null;
};

export const AdminCoinVaultScreen: React.FC = () => {
  const language = useAppStore((s) => s.language);
  const t = getTranslation(language);
  const colorScheme = useAppStore((s) => s.colorScheme);
  const surface = colorScheme === 'dark' ? SURFACE_DARK : SURFACE_LIGHT;

  const [load, setLoad] = useState<'idle' | 'loading' | 'error'>('idle');
  const [campaigns, setCampaigns] = useState<CampaignRow[]>([]);
  const [selected, setSelected] = useState<string | null>(null);
  const [committed, setCommitted] = useState('');
  const [collected, setCollected] = useState('');
  const [reference, setReference] = useState('');
  const [busy, setBusy] = useState(false);
  const [note, setNote] = useState<{ kind: 'ok' | 'err'; text: string } | null>(null);

  const loadData = useCallback(async () => {
    if (!isSupabaseConfigured()) return;
    setLoad('loading');
    try {
      const { data, error } = await supabase
        .from('coin_campaigns')
        .select(
          'id, name, funder_kind, coins_per_reward, ends_at, store_id, budget_paise, status, starts_at',
        )
        .order('created_at', { ascending: false })
        .limit(50);
      if (error !== null) {
        setLoad('error');
        return;
      }
      /*
       * Remaining budget comes from `sum_lot`, one call per campaign.
       *
       * It could be a single joined query, but `sum_lot` is the same function the
       * issuance path checks against — using anything else here would let the
       * admin screen and the engine disagree about how much money is left, which
       * is precisely the class of bug this feature exists to prevent. Fifty round
       * trips on an admin screen opened a few times a day is the right trade.
       */
      const rows = (data ?? []) as unknown as Omit<CampaignRow, 'remaining_paise'>[];
      const withBudget = await Promise.all(
        rows.map(async (row) => {
          const { data: left, error: leftErr } = await supabase.rpc('sum_lot', {
            p_campaign_id: row.id,
          });
          /* A failed `sum_lot` is not a spent budget. Reporting 0 here drew the
           * card as EXHAUSTED in red — an admin would read "no money left" when
           * the truth was "we could not ask". null keeps them apart. */
          return { ...row, remaining_paise: leftErr ? null : Number(left ?? 0) };
        }),
      );
      setCampaigns(withBudget);
      setLoad('idle');
    } catch {
      setLoad('error');
    }
  }, []);

  useEffect(() => {
    void loadData();
  }, [loadData]);

  const submit = useCallback(async () => {
    if (selected === null) {
      setNote({ kind: 'err', text: 'Choose a campaign first' });
      return;
    }
    const committedPaise = Math.round(Number(committed) * 100);
    const collectedPaise = Math.round(Number(collected || committed) * 100);
    if (!Number.isFinite(committedPaise) || committedPaise <= 0) {
      setNote({ kind: 'err', text: 'Committed amount must be more than zero' });
      return;
    }
    if (collectedPaise > committedPaise) {
      setNote({ kind: 'err', text: 'Collected cannot exceed committed' });
      return;
    }

    setBusy(true);
    setNote(null);
    try {
      await recordCampaignFunding(selected, committedPaise, collectedPaise, reference || undefined);
      setCommitted('');
      setCollected('');
      setReference('');
      setNote({ kind: 'ok', text: 'Funding recorded' });
      await loadData();
    } catch (e) {
      // Not swallowed: an admin who believes they funded a campaign and did not
      // is the exact state this screen exists to make impossible.
      setNote({ kind: 'err', text: e instanceof Error ? e.message : 'Funding failed' });
    } finally {
      setBusy(false);
    }
  }, [collected, committed, loadData, reference, selected]);

  const navigation = React.useContext(NavigationContext);
  const bottomBarHeight = useBottomBarHeight();

  return (
    <KeyboardAvoidingView
      style={styles.keyboardWrap}
      behavior={Platform.OS === 'ios' ? 'padding' : undefined}
    >
      <ScrollView
        style={{ flex: 1, backgroundColor: surface.background }}
        contentContainerStyle={[styles.wrap, { paddingBottom: bottomBarHeight }]}
        keyboardShouldPersistTaps="handled"
        refreshControl={
          <RefreshControl
            refreshing={load === 'loading'}
            onRefresh={() => void loadData()}
            tintColor={BRAND_COLORS.goldInkDeep}
          />
        }
      >
        {navigation ? (
          <ScreenBackChip fallback={() => useAppStore.getState().setAdminPreviewCustomer(true)} />
        ) : null}
        <Text style={[styles.title, { color: surface.textPrimary }]}>{t.cvTitle}</Text>
        <Text style={[styles.sub, { color: surface.textMuted }]}>{t.cvSubtitle}</Text>

        <CampaignComposer surface={surface} onCreated={() => void loadData()} />

        {load === 'loading' ? <ScreenSkeleton rows={2} rowHeight={96} /> : null}
        {load === 'error' ? (
          <ScreenErrorState
            title={t.errorGeneric}
            body={t.cvReloadA11y}
            retryLabel={t.retryBtn}
            onRetry={() => void loadData()}
            mode={colorScheme}
          />
        ) : null}

        {campaigns.map((c) => {
          const unknown = c.remaining_paise === null;
          const exhausted = c.remaining_paise !== null && c.remaining_paise <= 0;
          const isSelected = selected === c.id;
          return (
            <Pressable
              key={c.id}
              onPress={() => setSelected(c.id)}
              accessibilityRole="radio"
              accessibilityState={{ selected: isSelected }}
              accessibilityLabel={translateTemplate('{x0}, {x1}, {x2}', language, {
                x0: c.name,
                x1: c.status,
                x2: unknown
                  ? 'budget unknown'
                  : exhausted
                    ? 'budget exhausted'
                    : `${formatINR(c.remaining_paise ?? 0)} remaining`,
              })}
              style={[
                styles.card,
                {
                  backgroundColor: surface.surface1,
                  borderColor: isSelected ? BRAND_COLORS.goldInkDeep : surface.border,
                },
              ]}
            >
              <View style={styles.cardTop}>
                <Text style={[styles.cardName, { color: surface.textPrimary }]} numberOfLines={1}>
                  {c.name}
                </Text>
                <View style={[styles.badge, exhausted && styles.badgeSpent]}>
                  <Text style={styles.badgeText}>
                    {exhausted ? 'EXHAUSTED' : c.funder_kind.replace('_', ' ').toUpperCase()}
                  </Text>
                </View>
              </View>
              <View style={styles.cardRow}>
                <Text style={[styles.cardMeta, { color: surface.textMuted }]}>
                  {c.coins_per_reward} coins/reward · budget {formatINR(c.budget_paise)}
                </Text>
              </View>
              <View style={styles.progressRow}>
                <View style={[styles.progressTrack, { backgroundColor: surface.border }]}>
                  <View
                    style={[
                      styles.progressFill,
                      {
                        width: `${unknown ? 0 : Math.min(100, Math.max(0, 100 - ((c.remaining_paise ?? 0) / Math.max(1, c.budget_paise)) * 100))}%`,
                        backgroundColor: unknown
                          ? surface.border
                          : exhausted
                            ? STATUS_COLORS.error
                            : BRAND_COLORS.goldInkDeep,
                      },
                    ]}
                  />
                </View>
                <Text
                  style={[
                    styles.remaining,
                    { color: exhausted ? STATUS_COLORS.error : surface.textPrimary },
                  ]}
                >
                  {unknown ? '— left' : `${formatINR(c.remaining_paise ?? 0)} left`}
                </Text>
              </View>
            </Pressable>
          );
        })}

        <Text style={[styles.section, { color: surface.textPrimary }]}>{t.cvRecordFunding}</Text>
        <Text style={[styles.hint, { color: surface.textMuted }]}>
          Committed is what was agreed. Collected is what has arrived — the engine only spends
          collected.
        </Text>

        <Field label="Committed (₹)" value={committed} onChange={setCommitted} surface={surface} />
        <Field
          label="Collected (₹) — blank = same"
          value={collected}
          onChange={setCollected}
          surface={surface}
        />
        <Field
          label="Reference (invoice / UTR)"
          value={reference}
          onChange={setReference}
          surface={surface}
        />

        <Pressable
          onPress={() => void submit()}
          disabled={busy}
          accessibilityRole="button"
          accessibilityLabel={t.cvRecordFunding}
          accessibilityState={{ disabled: busy }}
          style={[styles.submit, busy && styles.submitBusy]}
        >
          {busy ? (
            <ActivityIndicator color={BRAND_COLORS.charcoalBlack} />
          ) : (
            <>
              <Ionicons name="lock-closed-outline" size={15} color={BRAND_COLORS.charcoalBlack} />
              <Text style={styles.submitText}>{t.cvRecordFunding}</Text>
            </>
          )}
        </Pressable>

        {note !== null ? (
          <Text
            style={[
              styles.note,
              { color: note.kind === 'ok' ? STATUS_COLORS.success : STATUS_COLORS.error },
            ]}
          >
            {note.text}
          </Text>
        ) : null}
      </ScrollView>
    </KeyboardAvoidingView>
  );
};

const Field: React.FC<{
  label: string;
  value: string;
  onChange: (v: string) => void;
  surface: typeof SURFACE_LIGHT | typeof SURFACE_DARK;
}> = ({ label, value, onChange, surface }) => (
  <View style={styles.field}>
    <Text style={[styles.fieldLabel, { color: surface.textMuted }]}>{label}</Text>
    <TextInput
      value={value}
      onChangeText={onChange}
      keyboardType="decimal-pad"
      placeholder="0"
      placeholderTextColor={surface.textMuted}
      accessibilityLabel={label}
      style={[
        styles.input,
        {
          color: surface.textPrimary,
          borderColor: surface.border,
          backgroundColor: surface.surface1,
        },
      ]}
    />
  </View>
);

const styles = StyleSheet.create({
  keyboardWrap: { flex: 1 },
  wrap: { padding: SPACING.screenPadding, paddingBottom: SPACING.xl },
  title: { fontSize: 22, fontWeight: '800' },
  sub: { fontSize: 12, marginTop: 4, marginBottom: SPACING.lg },
  section: { fontSize: 15, fontWeight: '800', marginTop: SPACING.lg },
  hint: { fontSize: 11, marginTop: 4, marginBottom: SPACING.sm },
  card: { borderRadius: RADII.lg, borderWidth: 1.5, padding: SPACING.md, marginBottom: SPACING.sm },
  cardTop: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 8 },
  cardName: { flex: 1, fontSize: 14, fontWeight: '800' },
  cardRow: { marginTop: 4 },
  cardMeta: { fontSize: 11, ...TABULAR },
  badge: {
    paddingHorizontal: 7,
    paddingVertical: 2,
    borderRadius: RADII.sm,
    backgroundColor: BRAND_COLORS.goldSoft,
  },
  badgeSpent: { backgroundColor: 'rgba(200,30,30,0.14)' },
  badgeText: {
    fontSize: 11,
    fontWeight: '800',
    letterSpacing: 0.4,
    color: BRAND_COLORS.charcoalBlack,
  },
  progressRow: { flexDirection: 'row', alignItems: 'center', gap: 8, marginTop: 8 },
  progressTrack: { flex: 1, height: 5, borderRadius: 4, overflow: 'hidden' },
  progressFill: { height: 5, borderRadius: 4 },
  remaining: { fontSize: 11, fontWeight: '700', ...TABULAR },
  field: { marginTop: SPACING.sm },
  fieldLabel: { fontSize: 11, fontWeight: '700', marginBottom: 4 },
  input: {
    borderWidth: 1,
    borderRadius: RADII.md,
    paddingHorizontal: 12,
    paddingVertical: 10,
    fontSize: 14,
  },
  submit: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 7,
    marginTop: SPACING.lg,
    paddingVertical: 13,
    borderRadius: RADII.lg,
    backgroundColor: BRAND_COLORS.goldenYellow,
  },
  submitBusy: { opacity: 0.6 },
  submitText: { fontSize: 13, fontWeight: '800', color: BRAND_COLORS.charcoalBlack },
  note: { fontSize: 12, fontWeight: '700', marginTop: SPACING.sm },
});

export default AdminCoinVaultScreen;
