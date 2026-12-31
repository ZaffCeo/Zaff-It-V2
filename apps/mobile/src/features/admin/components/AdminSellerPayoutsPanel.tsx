import React, { useCallback, useEffect, useState } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';
import { Text, TextInput } from '@/components/LocalizedText';
import { isSupabaseConfigured, supabase } from '@/core/api/supabase';
import { SectionCard, StatusChip, type ChromeMode } from '@/components/Chrome';
import type { TranslationDictionary } from '@/i18n';
import {
  BRAND_COLORS,
  RADII,
  SPACING,
  STATUS_COLORS,
  SURFACE_DARK,
  SURFACE_LIGHT,
  TOUCH_TARGETS,
  TYPOGRAPHY,
} from '@zaff-it/shared/tokens';
import { formatPaise } from '@zaff-it/shared/money';
import { TABULAR } from '@zaff-it/shared/warm';

interface QueueRow {
  payout_id: string;
  settlement_id: string;
  store_name: string;
  amount_paise: number;
  status: string;
  beneficiary_name: string | null;
  account_last4: string | null;
  ifsc: string | null;
  failure_reason: string | null;
}

interface AccountRow {
  store_id: string;
  beneficiary_name: string;
  account_last4: string | null;
  ifsc: string | null;
  upi_vpa: string | null;
  status: string;
}

interface MoneyReport {
  revenue?: { net_revenue_paise?: number };
  cash?: { net_cash_in_paise?: number };
  seller_payable?: { accrued_not_batched_paise?: number; batched_pending_paise?: number };
  payouts?: { payouts_enabled?: boolean };
}

export const AdminSellerPayoutsPanel: React.FC<{ mode: ChromeMode; t: TranslationDictionary }> = ({
  mode,
  t,
}) => {
  const surface = mode === 'dark' ? SURFACE_DARK : SURFACE_LIGHT;
  const [queue, setQueue] = useState<QueueRow[]>([]);
  const [accounts, setAccounts] = useState<AccountRow[]>([]);
  const [report, setReport] = useState<MoneyReport | null>(null);
  const [utrById, setUtrById] = useState<Record<string, string>>({});
  const [busyId, setBusyId] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  const load = useCallback(async () => {
    if (!isSupabaseConfigured()) return;
    const toIso = new Date().toISOString();
    const fromIso = new Date(Date.now() - 7 * 86_400_000).toISOString();
    const [qRes, aRes, mRes] = await Promise.all([
      supabase.rpc('seller_payout_queue', { p_limit: 40 }),
      supabase
        .from('seller_payout_accounts')
        .select('store_id, beneficiary_name, account_last4, ifsc, upi_vpa, status')
        .neq('status', 'verified')
        .limit(20),
      supabase.rpc('admin_money_report', { p_from: fromIso, p_to: toIso }),
    ]);
    if (!qRes.error && Array.isArray(qRes.data)) setQueue(qRes.data as QueueRow[]);
    if (!aRes.error && Array.isArray(aRes.data)) setAccounts(aRes.data as AccountRow[]);
    if (!mRes.error && mRes.data) setReport(mRes.data as MoneyReport);
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  const runRpc = async (id: string, call: () => Promise<{ error: { message: string } | null }>) => {
    setBusyId(id);
    setNotice(null);
    try {
      const { error } = await call();
      if (error) setNotice(error.message);
      else await load();
    } catch (e) {
      setNotice(e instanceof Error ? e.message : String(e));
    } finally {
      setBusyId(null);
    }
  };

  return (
    <View style={styles.wrap}>
      {report ? (
        <SectionCard mode={mode} style={styles.card}>
          <Text style={[styles.title, { color: surface.textPrimary }]}>
            {t.vaultMoneyReportTitle}
          </Text>
          <View style={styles.row}>
            <Text style={[styles.meta, { color: surface.textSecondary }, TABULAR]}>
              {t.vaultRevCashFmt
                .replace('{rev}', formatPaise(Number(report.revenue?.net_revenue_paise ?? 0)))
                .replace('{cash}', formatPaise(Number(report.cash?.net_cash_in_paise ?? 0)))}
            </Text>
          </View>
          <Text style={[styles.meta, { color: surface.textMuted }, TABULAR]}>
            {t.vaultPayableFmt
              .replace(
                '{payable}',
                formatPaise(Number(report.seller_payable?.accrued_not_batched_paise ?? 0)),
              )
              .replace('{state}', report.payouts?.payouts_enabled ? 'ON' : 'OFF')}
          </Text>
        </SectionCard>
      ) : null}

      {accounts.map((acc) => (
        <SectionCard mode={mode} key={acc.store_id} style={styles.card}>
          <View style={styles.headRow}>
            <Text style={[styles.title, { color: surface.textPrimary }]}>
              {acc.beneficiary_name}
            </Text>
            <StatusChip mode={mode} label={acc.status.toUpperCase()} tone="warning" />
          </View>
          <Text style={[styles.meta, { color: surface.textMuted }]}>
            {[acc.account_last4 ? `••••${acc.account_last4}` : null, acc.ifsc, acc.upi_vpa]
              .filter(Boolean)
              .join(' · ')}
          </Text>
          <Pressable
            onPress={() =>
              void runRpc(acc.store_id, async () =>
                supabase.rpc('verify_seller_payout_account', {
                  p_store_id: acc.store_id,
                  p_approve: true,
                  p_note: 'admin_vault_verified',
                }),
              )
            }
            disabled={busyId !== null}
            accessibilityState={{ disabled: busyId !== null, busy: busyId === acc.store_id }}
            accessibilityRole="button"
            accessibilityLabel={`${t.vaultVerifyAcctBtn} — ${acc.beneficiary_name}`}
            style={styles.goldBtn}
          >
            <Text style={styles.goldBtnText}>{t.vaultVerifyAcctBtn}</Text>
          </Pressable>
        </SectionCard>
      ))}

      <SectionCard mode={mode} style={styles.card}>
        <Text style={[styles.title, { color: surface.textPrimary }]}>
          {t.vaultSellerPayoutsTitle} ({queue.length})
        </Text>
        {notice ? <Text style={styles.errText}>{notice}</Text> : null}
        {queue.map((q) => {
          const utr = utrById[q.payout_id] ?? '';
          return (
            <View key={q.payout_id} style={styles.qItem}>
              <View style={styles.headRow}>
                <Text style={[styles.qStore, { color: surface.textPrimary }]}>{q.store_name}</Text>
                <Text style={[styles.qAmt, { color: surface.textPrimary }, TABULAR]}>
                  {formatPaise(q.amount_paise)}
                </Text>
              </View>
              <Text style={[styles.meta, { color: surface.textMuted }]}>
                {q.status.toUpperCase()} · {q.beneficiary_name ?? '—'}{' '}
                {q.account_last4 ? `(${q.account_last4})` : ''}
              </Text>
              {q.status === 'awaiting_approval' ? (
                <Pressable
                  onPress={() =>
                    void runRpc(q.payout_id, async () =>
                      supabase.rpc('approve_seller_payout', { p_payout_id: q.payout_id }),
                    )
                  }
                  disabled={busyId !== null}
                  accessibilityState={{ disabled: busyId !== null, busy: busyId === q.payout_id }}
                  accessibilityRole="button"
                  accessibilityLabel={`${t.vaultApproveBtn} — ${q.store_name}`}
                  style={styles.goldBtn}
                >
                  <Text style={styles.goldBtnText}>{t.vaultApproveBtn}</Text>
                </Pressable>
              ) : null}
              {['approved', 'processing', 'requested'].includes(q.status) ? (
                <View style={styles.payRow}>
                  <TextInput
                    style={[
                      styles.utrInput,
                      { color: surface.textPrimary, borderColor: surface.border },
                    ]}
                    value={utr}
                    onChangeText={(v) => setUtrById((m) => ({ ...m, [q.payout_id]: v }))}
                    placeholder={t.vaultUtrHint}
                    placeholderTextColor={surface.textMuted}
                    autoCapitalize="characters"
                  />
                  <Pressable
                    onPress={() =>
                      void runRpc(q.payout_id, async () =>
                        supabase.rpc('mark_seller_payout_paid', {
                          p_payout_id: q.payout_id,
                          p_utr: utr.trim(),
                          p_provider_payout_id: null,
                        }),
                      )
                    }
                    disabled={busyId !== null || utr.trim().length < 6}
                    accessibilityState={{ disabled: busyId !== null || utr.trim().length < 6 }}
                    accessibilityRole="button"
                    accessibilityLabel={`${t.vaultMarkPaidBtn} — ${q.store_name}`}
                    style={styles.goldBtnSm}
                  >
                    <Text style={styles.goldBtnText}>{t.vaultMarkPaidBtn}</Text>
                  </Pressable>
                  <Pressable
                    onPress={() =>
                      void runRpc(q.payout_id, async () =>
                        supabase.rpc('fail_seller_payout', {
                          p_payout_id: q.payout_id,
                          p_reason: 'Bank transfer failed — returned to pending',
                        }),
                      )
                    }
                    disabled={busyId !== null}
                    accessibilityState={{ disabled: busyId !== null }}
                    accessibilityRole="button"
                    accessibilityLabel={`${t.vaultFailBtn} — ${q.store_name}`}
                    style={styles.failBtn}
                  >
                    <Text style={styles.failText}>{t.vaultFailBtn}</Text>
                  </Pressable>
                </View>
              ) : null}
            </View>
          );
        })}
      </SectionCard>
    </View>
  );
};

const styles = StyleSheet.create({
  wrap: { gap: SPACING.md },
  card: { gap: SPACING.xs },
  headRow: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
  row: { flexDirection: 'row', justifyContent: 'space-between' },
  title: { ...TYPOGRAPHY.titleMd, fontWeight: '800' },
  meta: { ...TYPOGRAPHY.captionMin },
  qItem: {
    borderTopWidth: 1,
    borderTopColor: SURFACE_DARK.border,
    paddingTop: SPACING.xs,
    gap: 6,
  },
  qStore: { ...TYPOGRAPHY.bodySm, fontWeight: '800' },
  qAmt: { ...TYPOGRAPHY.bodySm, fontWeight: '900' },
  payRow: { flexDirection: 'row', gap: 6, alignItems: 'center' },
  utrInput: {
    flex: 1,
    minHeight: TOUCH_TARGETS.minSize,
    borderWidth: 1,
    borderRadius: RADII.md,
    paddingHorizontal: 8,
    ...TYPOGRAPHY.captionMin,
  },
  goldBtn: {
    minHeight: TOUCH_TARGETS.minSize,
    borderRadius: RADII.md,
    backgroundColor: BRAND_COLORS.goldenYellow,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: SPACING.sm,
  },
  goldBtnSm: {
    minHeight: TOUCH_TARGETS.minSize,
    borderRadius: RADII.md,
    backgroundColor: BRAND_COLORS.goldenYellow,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 10,
  },
  goldBtnText: { ...TYPOGRAPHY.captionMin, color: BRAND_COLORS.charcoalBlack, fontWeight: '900' },
  failBtn: {
    minHeight: TOUCH_TARGETS.minSize,
    borderRadius: RADII.md,
    backgroundColor: STATUS_COLORS.errorBgDark,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 10,
  },
  failText: { ...TYPOGRAPHY.captionMin, color: STATUS_COLORS.errorBright, fontWeight: '800' },
  errText: { ...TYPOGRAPHY.captionMin, color: STATUS_COLORS.errorBright, fontWeight: '700' },
});
