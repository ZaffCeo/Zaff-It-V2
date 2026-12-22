/**
 * The other half of the Control Center: opening a campaign.
 *
 * `AdminCoinVaultScreen` answers "how much money is left"; this answers "commit
 * more money, on what terms". They are separate files because they fail
 * differently — a wrong funding figure is a reconciliation problem, a wrong
 * campaign is a promotion with economics that never closed.
 *
 * The form is deliberately short. Name, funder, budget, reward, and optionally a
 * window. Everything else (the affordable reward cap, the seller-needs-a-store
 * rule, the window ordering) is decided by `zaffcoin_create_campaign` in the
 * database, and this component's only job on the way out is to convert rupees to
 * paise and show the refusal verbatim.
 *
 * Why a live "this budget buys N rewards" line: the two numbers an admin types
 * are the two numbers that decide whether the campaign is viable, and the
 * division is the whole commercial question. Making them do it in their head is
 * how a ₹500 budget ends up promising 100 rewards of 50 coins.
 */
import React, { useMemo, useState } from 'react';
import { ActivityIndicator, Pressable, StyleSheet, TextInput, View } from 'react-native';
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
import { formatINR } from '@zaff-it/shared/money';
import { createCampaign } from '@/core/api/zaffcoin';
import { getTranslation, type TranslationDictionary } from '@/i18n';
import { useAppStore } from '@/store/useAppStore';

type FunderKind = 'seller' | 'zaff_campaign' | 'referral' | 'service_recovery';

const FUNDERS: { kind: FunderKind; label: string }[] = [
  { kind: 'seller', label: 'Shop' },
  { kind: 'zaff_campaign', label: 'Zaff' },
  { kind: 'referral', label: 'Referral' },
  { kind: 'service_recovery', label: 'Goodwill' },
];

/**
 * One line explaining who actually pays for the reward.
 *
 * This is the sentence that decides whether a campaign is funded money or invented coins,
 * so it is the last thing on this panel that should be English-only. The chip labels above
 * stay as written — "Zaff" and "Shop" are what the team calls the two pots.
 */
function funderHint(kind: FunderKind, t: TranslationDictionary): string {
  switch (kind) {
    case 'seller':
      return t.ccHintShop;
    case 'zaff_campaign':
      return t.ccHintZaff;
    case 'referral':
      return t.ccHintReferral;
    default:
      return t.ccHintGoodwill;
  }
}

export interface CampaignComposerProps {
  surface: typeof SURFACE_LIGHT | typeof SURFACE_DARK;
  /** Called after a successful create so the parent can refresh its list. */
  onCreated: (campaignId: string) => void;
}

export const CampaignComposer: React.FC<CampaignComposerProps> = ({ surface, onCreated }) => {
  const t = getTranslation(useAppStore((s) => s.language));
  const [open, setOpen] = useState(false);
  const [name, setName] = useState('');
  const [funder, setFunder] = useState<FunderKind>('zaff_campaign');
  const [budget, setBudget] = useState('');
  const [reward, setReward] = useState('');
  const [storeId, setStoreId] = useState('');
  const [busy, setBusy] = useState(false);
  const [note, setNote] = useState<{ kind: 'ok' | 'err'; text: string } | null>(null);

  /*
   * The same division the database will do, repeated here only to *show* it.
   *
   * This is a preview, not a gate: the number below never decides whether a
   * campaign is created. If the two disagree the database wins, because the
   * database is the one holding the money.
   */
  const preview = useMemo(() => {
    const budgetRupees = Number(budget);
    const coins = Number(reward);
    if (!Number.isFinite(budgetRupees) || !Number.isFinite(coins)) return null;
    if (budgetRupees <= 0 || coins <= 0) return null;
    const rewards = Math.floor((budgetRupees * 100) / (coins * 10));
    const costPerReward = coins / 10;
    return { rewards, costPerReward };
  }, [budget, reward]);

  const submit = async () => {
    setBusy(true);
    setNote(null);
    try {
      const id = await createCampaign({
        name,
        funderKind: funder,
        budgetRupees: Number(budget),
        rewardCoins: Number(reward),
        storeId: funder === 'seller' ? storeId.trim() || null : null,
      });
      setNote({ kind: 'ok', text: 'Campaign created as a draft. Record funding to activate it.' });
      setName('');
      setBudget('');
      setReward('');
      setStoreId('');
      onCreated(id);
    } catch (e) {
      setNote({ kind: 'err', text: e instanceof Error ? e.message : 'Could not create campaign' });
    } finally {
      setBusy(false);
    }
  };

  if (!open) {
    return (
      <Pressable
        onPress={() => setOpen(true)}
        accessibilityRole="button"
        accessibilityLabel={t.ccNewCampaign}
        style={[styles.toggle, { borderColor: surface.border }]}
      >
        <Ionicons name="add-circle-outline" size={16} color={BRAND_COLORS.goldInkDeep} />
        <Text style={[styles.toggleText, { color: surface.textPrimary }]}>{t.ccNewCampaign}</Text>
      </Pressable>
    );
  }

  return (
    <View
      style={[styles.panel, { backgroundColor: surface.surface1, borderColor: surface.border }]}
    >
      <View style={styles.head}>
        <Text style={[styles.title, { color: surface.textPrimary }]}>{t.ccNewCampaign}</Text>
        <Pressable
          onPress={() => setOpen(false)}
          accessibilityRole="button"
          accessibilityLabel={t.closeLabel}
        >
          <Ionicons name="close" size={18} color={surface.textMuted} />
        </Pressable>
      </View>

      <Field label="Name" value={name} onChange={setName} surface={surface} keyboard="default" />

      <Text style={[styles.label, { color: surface.textMuted }]}>Who pays</Text>
      <View style={styles.chips}>
        {FUNDERS.map((f) => {
          const active = funder === f.kind;
          return (
            <Pressable
              key={f.kind}
              onPress={() => setFunder(f.kind)}
              accessibilityRole="radio"
              accessibilityState={{ selected: active }}
              accessibilityLabel={f.label}
              style={[
                styles.chip,
                {
                  borderColor: active ? BRAND_COLORS.goldInkDeep : surface.border,
                  backgroundColor: active ? BRAND_COLORS.goldSoft : 'transparent',
                },
              ]}
            >
              <Text style={[styles.chipText, { color: surface.textPrimary }]}>{f.label}</Text>
            </Pressable>
          );
        })}
      </View>
      <Text style={[styles.hint, { color: surface.textMuted }]}>{funderHint(funder, t)}</Text>

      {funder === 'seller' ? (
        <Field
          label="Store id (shop paying)"
          value={storeId}
          onChange={setStoreId}
          surface={surface}
          keyboard="default"
        />
      ) : null}

      <Field label="Budget (₹)" value={budget} onChange={setBudget} surface={surface} />
      <Field
        label="Reward per order (coins)"
        value={reward}
        onChange={setReward}
        surface={surface}
      />

      {preview !== null ? (
        <Text
          style={[
            styles.preview,
            { color: preview.rewards < 1 ? STATUS_COLORS.error : surface.textMuted },
          ]}
        >
          {preview.rewards < 1
            ? 'This budget cannot pay for a single reward.'
            : `${formatINR(Number(budget) * 100)} buys ${preview.rewards} rewards of ${preview.costPerReward} each.`}
        </Text>
      ) : null}

      <Pressable
        onPress={() => void submit()}
        disabled={busy}
        accessibilityRole="button"
        accessibilityLabel={t.ccCreateDraftA11y}
        accessibilityState={{ disabled: busy }}
        style={[styles.submit, busy && styles.submitBusy]}
      >
        {busy ? (
          <ActivityIndicator color={BRAND_COLORS.charcoalBlack} />
        ) : (
          <>
            <Ionicons name="flag-outline" size={15} color={BRAND_COLORS.charcoalBlack} />
            <Text style={styles.submitText}>{t.ccCreateDraft}</Text>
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
    </View>
  );
};

const Field: React.FC<{
  label: string;
  value: string;
  onChange: (v: string) => void;
  surface: typeof SURFACE_LIGHT | typeof SURFACE_DARK;
  keyboard?: 'decimal-pad' | 'default';
}> = ({ label, value, onChange, surface, keyboard = 'decimal-pad' }) => (
  <View style={styles.field}>
    <Text style={[styles.label, { color: surface.textMuted }]}>{label}</Text>
    <TextInput
      value={value}
      onChangeText={onChange}
      keyboardType={keyboard}
      placeholder="0"
      placeholderTextColor={surface.textMuted}
      accessibilityLabel={label}
      style={[
        styles.input,
        {
          color: surface.textPrimary,
          borderColor: surface.border,
          backgroundColor: surface.background,
        },
      ]}
    />
  </View>
);

const styles = StyleSheet.create({
  toggle: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    borderWidth: 1.5,
    borderStyle: 'dashed',
    borderRadius: RADII.lg,
    paddingVertical: SPACING.md,
    marginTop: SPACING.sm,
  },
  toggleText: { fontSize: 13, fontWeight: '700' },
  panel: {
    borderWidth: 1.5,
    borderRadius: RADII.lg,
    padding: SPACING.md,
    marginTop: SPACING.sm,
    gap: 2,
  },
  head: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  title: { fontSize: 15, fontWeight: '800' },
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: 6, marginTop: 4 },
  chip: { borderWidth: 1.5, borderRadius: RADII.md, paddingHorizontal: 10, paddingVertical: 5 },
  chipText: { fontSize: 12, fontWeight: '700' },
  hint: { fontSize: 11, marginTop: 4, marginBottom: 2 },
  field: { marginTop: SPACING.sm },
  label: { fontSize: 11, fontWeight: '700' },
  input: {
    borderWidth: 1.5,
    borderRadius: RADII.md,
    paddingHorizontal: 10,
    paddingVertical: 8,
    fontSize: 14,
    marginTop: 4,
  },
  preview: { fontSize: 11, marginTop: SPACING.sm, fontWeight: '600' },
  submit: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    backgroundColor: BRAND_COLORS.goldenYellow,
    borderRadius: RADII.md,
    paddingVertical: 11,
    marginTop: SPACING.md,
  },
  submitBusy: { opacity: 0.6 },
  submitText: { fontSize: 13, fontWeight: '800', color: BRAND_COLORS.charcoalBlack },
  note: { fontSize: 12, marginTop: SPACING.sm },
});
