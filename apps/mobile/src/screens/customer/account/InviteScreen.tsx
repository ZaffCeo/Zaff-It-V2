import React, { useCallback, useState } from 'react';
import {
  KeyboardAvoidingView,
  Linking,
  Platform,
  Pressable,
  RefreshControl,
  ScrollView,
  Share,
  StyleSheet,
  TextInput,
  View,
} from 'react-native';
import { Text } from '@/components/LocalizedText';
import { SafeAreaView } from 'react-native-safe-area-context';
import Ionicons from '@expo/vector-icons/Ionicons';
import { LinearGradient } from 'expo-linear-gradient';
import { useNavigation } from '@react-navigation/native';
import type { NativeStackNavigationProp } from '@react-navigation/native-stack';
import type { CustomerStackParamList } from '@/navigation/types';
import {
  BRAND_FAMILY,
  BRAND_COLORS,
  RADII,
  STATUS_COLORS,
  SURFACE_CREAM,
  TYPOGRAPHY,
} from '@zaff-it/shared/tokens';
import { ErrorRetryBanner } from '@/components/StateViews';
import { elevatedCardSurface } from '@/shared/ui';
import { useAppStore } from '@/store/useAppStore';
import { useAsyncData } from '@/shared/hooks/useAsyncData';
import { getTranslation } from '@/i18n';
import { isSupabaseConfigured, supabase } from '@/core/api/supabase';
import { formatINR, coinsToPaise } from '@zaff-it/shared/money';
import { OFFLINE_MESSAGE } from '@/core/errors/userFacingErrors';
import {
  isPlausibleCode,
  normaliseReferralCode,
  referralErrorKey,
} from '@/features/customer/referralCode';

interface ReferralSummary {
  code: string;
  completed: number;
  pending: number;
  earned_coins: number;
  next_milestone: string;
  tiers: { l2: boolean; l3: boolean; l4: boolean };
}

interface RewardRow {
  id: string;
  status: string;
  reward_referrer_coins: number;
  created_at: string;
}

/**
 * W4a Invite & Earn — Stitch whatsapp_referral_invite_modal design.
 * Doc-honest values: 50/50 first-order (Rs50 = 500 coins each), ladder
 * L2 5 invites -> 1 month Pro, L3 10 -> +Rs100 + Pro, L4 25 -> Zaff Star.
 * No lucky-draw tickets (not in the master doc — no fake promises).
 */
export const InviteScreen: React.FC = () => {
  const navigation = useNavigation<NativeStackNavigationProp<CustomerStackParamList>>();
  const t = getTranslation(useAppStore((s) => s.language));
  const surface = SURFACE_CREAM; // W29: customer surfaces = light-cream
  /** "Copied!" confirmation for the code chip — own state, unrelated to loading. */
  const [copied, setCopied] = useState(false);

  /**
   * Both payloads load together, so they are one unit for the hook. `summary`
   * still starts null: the screen renders the invite card only once a code
   * exists, which is a different state from "loaded with no rewards".
   */
  type InviteData = {
    summary: ReferralSummary | null;
    rewards: RewardRow[];
    /**
     * The code this account already claimed, if any.
     *
     * `apply_referral_code` allows one referral per account, so the entry box has
     * to become a receipt once it has been used — asking again would only produce
     * an error the customer cannot act on.
     */
    appliedCode: string | null;
  };

  const invite = useAsyncData<InviteData>({
    initial: { summary: null, rewards: [], appliedCode: null },
    load: useCallback(async () => {
      if (!isSupabaseConfigured()) {
        throw new Error(OFFLINE_MESSAGE);
      }
      const { data, error } = await supabase.rpc('my_referral_summary');
      // Same user-facing line the screen showed before this refactor.
      if (error) throw new Error(t.errorGeneric);

      const { data: rows } = await supabase
        .from('referrals')
        .select('id, status, reward_referrer_coins, created_at')
        .order('created_at', { ascending: false })
        .limit(5);

      /* Own referee row, if this account was referred. RLS keys `referrals` to
       * the referrer, so a referee read can legitimately come back empty — the
       * card then stays visible and the server answers the mistake. */
      const { data: refereeRows } = await supabase
        .from('referrals')
        .select('code_used, status')
        .eq('referee_id', (await supabase.auth.getSession()).data.session?.user.id ?? '')
        .limit(1);
      const appliedCode =
        ((refereeRows ?? [])[0] as { code_used?: string } | undefined)?.code_used ?? null;

      return {
        summary: (data as unknown as ReferralSummary | null) ?? null,
        rewards: (rows ?? []) as unknown as RewardRow[],
        appliedCode,
      };
    }, [t.errorGeneric]),
  });
  const summary = invite.data.summary;
  const rewards = invite.data.rewards;
  const appliedCode = invite.data.appliedCode;
  /** A friend's code, as typed. Normalised on submit, not on every keystroke. */
  const [codeInput, setCodeInput] = useState('');
  const [applying, setApplying] = useState(false);
  const [codeResult, setCodeResult] = useState<string | null>(null);
  const loading = invite.loading;
  const errorMsg = invite.error;

  const shareMessage = summary
    ? `Order on Zaff-IT with my code ${summary.code} and get ₹50 in wallet coins on your first order. I get ₹50 too.`
    : '';

  const handleCopy = useCallback(async () => {
    if (!summary) return;
    try {
      await Share.share({ message: `My Zaff-IT referral code: ${summary.code}` });
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    } catch {
      // share sheet dismissed
    }
  }, [summary]);

  const handleWhatsApp = useCallback(() => {
    if (!summary) return;
    const url = `https://wa.me/?text=${encodeURIComponent(shareMessage)}`;
    void Linking.openURL(url);
  }, [summary, shareMessage]);

  /**
   * Claims a friend's code.
   *
   * The client only checks the shape; whether the code exists, is the caller's
   * own, has already been used, or has already been claimed on this device is the
   * function's decision, and its exception text is what the customer is shown.
   */
  const handleApplyCode = useCallback(async () => {
    const code = normaliseReferralCode(codeInput);
    if (!isPlausibleCode(code) || applying) return;
    if (!isSupabaseConfigured()) {
      setCodeResult(t.invErrGeneric);
      return;
    }
    setApplying(true);
    setCodeResult(null);
    const { error } = await supabase.rpc('apply_referral_code', { p_code: code });
    setApplying(false);
    if (error) {
      const key = referralErrorKey(error.message);
      setCodeResult(
        key === 'invalid'
          ? t.invErrInvalid
          : key === 'self'
            ? t.invErrSelf
            : key === 'already'
              ? t.invErrAlready
              : key === 'device'
                ? t.invErrDevice
                : t.invErrGeneric,
      );
      return;
    }
    setCodeInput('');
    setCodeResult(t.invApplied);
    await invite.reload();
  }, [applying, codeInput, invite, t]);

  const handleSms = useCallback(() => {
    if (!summary) return;
    const url = `sms:?body=${encodeURIComponent(shareMessage)}`;
    void Linking.openURL(url);
  }, [summary, shareMessage]);

  const [refreshing, setRefreshing] = useState(false);
  const handleRefresh = useCallback(async () => {
    setRefreshing(true);
    try {
      await invite.reload();
    } finally {
      setRefreshing(false);
    }
  }, [invite]);

  return (
    <SafeAreaView
      style={[styles.screen, { backgroundColor: surface.background }]}
      edges={['top', 'left', 'right']}
    >
      {/* Header */}
      <View style={[styles.header, { borderBottomColor: surface.border }]}>
        <Pressable
          onPress={() => {
            if (navigation.canGoBack()) navigation.goBack();
            else navigation.navigate('CustomerTabs');
          }}
          style={styles.backBtn}
          accessibilityRole="button"
          accessibilityLabel="Go back"
        >
          <Ionicons name="arrow-back" size={22} color={surface.textPrimary} />
        </Pressable>
        <Text style={[styles.headerTitle, { color: surface.textPrimary }]}>{t.inviteTitle}</Text>
        <View style={{ width: 44 }} />
      </View>

      <KeyboardAvoidingView
        style={{ flex: 1 }}
        behavior={Platform.OS === 'ios' ? 'padding' : undefined}
      >
        <ScrollView
          contentContainerStyle={styles.scroll}
          showsVerticalScrollIndicator={false}
          refreshControl={
            <RefreshControl
              refreshing={refreshing}
              onRefresh={() => void handleRefresh()}
              tintColor={BRAND_COLORS.goldInkDeep}
            />
          }
        >
          {errorMsg !== null ? (
            <ErrorRetryBanner
              message={errorMsg}
              retryLabel={t.retryBtn}
              onRetry={() => void invite.reload()}
              mode="light"
            />
          ) : null}

        {/* Gold hero — Gift 50, Get 50 */}
        <LinearGradient
          colors={[
            BRAND_COLORS.goldenYellowLight,
            BRAND_COLORS.goldenYellow,
            BRAND_COLORS.goldDeep,
          ]}
          start={{ x: 0, y: 0 }}
          end={{ x: 1, y: 1 }}
          style={styles.hero}
        >
          <View style={styles.heroBadge}>
            <Ionicons name="gift" size={13} color={BRAND_COLORS.charcoalBlack} />
            <Text style={styles.heroBadgeText}>GROW WITH FRIENDS</Text>
          </View>
          <Text style={styles.heroTitle}>Gift ₹50, Get ₹50</Text>
          <Text style={styles.heroSub}>
            You both get ₹50 in wallet coins when your friend’s first order is delivered. Complete
            more invites to unlock Pro and rewards.
          </Text>

          {summary !== null ? (
            <View style={styles.heroStatsRow}>
              <View style={styles.heroStat}>
                <Text style={styles.heroStatValue}>{summary.completed}</Text>
                <Text style={styles.heroStatLabel}>Joined</Text>
              </View>
              <View style={styles.heroStatDivider} />
              <View style={styles.heroStat}>
                <Text style={styles.heroStatValue}>
                  {/* Coins are already coins. Dividing by ten first and then
                   * converting through `coinsToPaise` applied the 10-paise rate
                   * twice, so a customer who had earned ₹50 of coins was shown
                   * ₹5 — a 10× under-report of their own reward. */}
                  {formatINR(coinsToPaise(summary.earned_coins))}
                </Text>
                <Text style={styles.heroStatLabel}>{t.inviteCoinsEarned}</Text>
              </View>
              <View style={styles.heroStatDivider} />
              <View style={styles.heroStat}>
                <Ionicons
                  name={summary.tiers.l4 ? 'ribbon' : 'trophy'}
                  size={18}
                  color={BRAND_COLORS.charcoalBlack}
                />
                <Text style={[styles.heroStatLabel, { marginTop: 3 }]}>
                  {summary.tiers.l4
                    ? 'Zaff Star'
                    : summary.tiers.l3
                      ? 'L3 ✓'
                      : summary.tiers.l2
                        ? 'Pro ✓'
                        : 'Ladder'}
                </Text>
              </View>
            </View>
          ) : null}
        </LinearGradient>

        {/* Personal code */}
        <View
          style={[styles.card, { backgroundColor: surface.surface1, borderColor: surface.border }]}
        >
          <View
            style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' }}
          >
            <Text style={[styles.sectionTitle, { color: surface.textPrimary }]}>
              {t.inviteYourCode}
            </Text>
            <View style={styles.verifiedChip}>
              <Ionicons name="checkmark-circle" size={12} color={BRAND_COLORS.electricGreen} />
              <Text style={styles.verifiedChipText}>Verified</Text>
            </View>
          </View>
          <Text style={[styles.codeText, { color: surface.textPrimary }]}>
            {loading ? '…' : (summary?.code ?? '—')}
          </Text>
          <Text style={[styles.bodyText, { color: surface.textMuted }]}>
            {summary?.next_milestone ?? ''}
          </Text>

          <View style={{ flexDirection: 'row', gap: 8, marginTop: 14 }}>
            <Pressable
              onPress={handleCopy}
              style={[styles.actionBtnSolid, { opacity: summary ? 1 : 0.5 }]}
              accessibilityRole="button"
              accessibilityLabel={t.inviteShareA11y}
            >
              <Ionicons
                name={copied ? 'checkmark' : 'copy'}
                size={16}
                color={BRAND_COLORS.charcoalBlack}
              />
              <Text style={styles.actionBtnSolidText}>{copied ? 'Shared' : 'Share Code'}</Text>
            </Pressable>
          </View>
        </View>

        {/* A friend's code — the half of the loop that had no UI at all. */}
        <View
          style={[styles.card, { backgroundColor: surface.surface1, borderColor: surface.border }]}
        >
          <Text style={[styles.sectionTitle, { color: surface.textPrimary }]}>
            {t.invHaveCodeTitle}
          </Text>
          {appliedCode !== null ? (
            <Text style={[styles.bodyText, { color: surface.textMuted }]}>
              {t.invAppliedBody.replace('{code}', appliedCode)}
            </Text>
          ) : (
            <>
              <Text style={[styles.bodyText, { color: surface.textMuted }]}>
                {t.invHaveCodeBody}
              </Text>
              <View style={{ flexDirection: 'row', gap: 8, marginTop: 12 }}>
                <TextInput
                  value={codeInput}
                  onChangeText={setCodeInput}
                  placeholder={t.invCodePlaceholder}
                  placeholderTextColor={surface.textMuted}
                  autoCapitalize="characters"
                  autoCorrect={false}
                  maxLength={16}
                  accessibilityLabel={t.invCodePlaceholder}
                  style={[
                    styles.codeInput,
                    {
                      color: surface.textPrimary,
                      borderColor: surface.border,
                      backgroundColor: surface.background,
                    },
                  ]}
                />
                <Pressable
                  onPress={handleApplyCode}
                  disabled={!isPlausibleCode(normaliseReferralCode(codeInput)) || applying}
                  accessibilityState={{
                    disabled: !isPlausibleCode(normaliseReferralCode(codeInput)) || applying,
                  }}
                  style={[
                    styles.actionBtnSolid,
                    { opacity: isPlausibleCode(normaliseReferralCode(codeInput)) ? 1 : 0.5 },
                  ]}
                  accessibilityRole="button"
                  accessibilityLabel={t.invApplyCta}
                >
                  <Text style={styles.actionBtnSolidText}>{applying ? '…' : t.invApplyCta}</Text>
                </Pressable>
              </View>
              {codeResult !== null ? (
                <Text style={[styles.bodyText, { color: surface.textMuted, marginTop: 8 }]}>
                  {codeResult}
                </Text>
              ) : null}
            </>
          )}
        </View>

        {/* Share channels */}
        <View
          style={[styles.card, { backgroundColor: surface.surface1, borderColor: surface.border }]}
        >
          <Text style={[styles.sectionTitle, { color: surface.textPrimary }]}>
            {t.inviteSendToFriends}
          </Text>
          <Pressable
            onPress={handleWhatsApp}
            disabled={!summary}
            accessibilityState={{ disabled: !summary }}
            style={[styles.waBtn, { opacity: summary ? 1 : 0.5 }]}
            accessibilityRole="button"
            accessibilityLabel={t.inviteShareWhatsApp}
          >
            <Ionicons name="logo-whatsapp" size={20} color="#FFFFFF" />
            <Text style={styles.waBtnText}>{t.inviteShareWhatsApp}</Text>
          </Pressable>
          <View style={{ flexDirection: 'row', gap: 8, marginTop: 8 }}>
            <Pressable
              onPress={handleSms}
              disabled={!summary}
              accessibilityState={{ disabled: !summary }}
              style={[styles.chipBtn, { borderColor: surface.border, opacity: summary ? 1 : 0.5 }]}
              accessibilityRole="button"
              accessibilityLabel={t.inviteSmsA11y}
            >
              <Ionicons name="chatbubble-ellipses" size={16} color={surface.textPrimary} />
              <Text style={[styles.chipBtnText, { color: surface.textPrimary }]}>SMS</Text>
            </Pressable>
            <Pressable
              onPress={handleCopy}
              disabled={!summary}
              accessibilityState={{ disabled: !summary }}
              style={[styles.chipBtn, { borderColor: surface.border, opacity: summary ? 1 : 0.5 }]}
              accessibilityRole="button"
              accessibilityLabel={t.inviteCopyA11y}
            >
              <Ionicons name="copy" size={16} color={surface.textPrimary} />
              <Text style={[styles.chipBtnText, { color: surface.textPrimary }]}>Copy</Text>
            </Pressable>
          </View>
        </View>

        {/* How it works */}
        <View
          style={[styles.card, { backgroundColor: surface.surface1, borderColor: surface.border }]}
        >
          <Text style={[styles.sectionTitle, { color: surface.textPrimary }]}>
            How It Works — 3 Steps
          </Text>
          {[
            { n: '1', t: 'Share your code', d: 'Send your code to friends on WhatsApp or SMS.' },
            {
              n: '2',
              t: 'They place their first order',
              d: 'They apply your code after signing up and their first order gets delivered.',
            },
            {
              n: '3',
              t: '₹50 for both of you',
              d: 'Wallet coins credit automatically (valid 90 days) plus ladder rewards.',
            },
          ].map((step) => (
            <View key={step.n} style={styles.stepRow}>
              <View style={styles.stepNum}>
                <Text style={styles.stepNumText}>{step.n}</Text>
              </View>
              <View style={{ flex: 1 }}>
                <Text style={[styles.stepTitle, { color: surface.textPrimary }]}>{step.t}</Text>
                <Text style={[styles.bodyText, { color: surface.textMuted }]}>{step.d}</Text>
              </View>
            </View>
          ))}
          <Text style={[styles.bodyText, { color: surface.textMuted, marginTop: 8 }]}>
            Rewards: 5 invites = 1 month Pro · 10 = ₹100 extra and Pro · 25 = Zaff Star badge. One
            referral per device.
          </Text>
        </View>

        {/* Recent rewards */}
        {rewards.length > 0 ? (
          <View
            style={[
              styles.card,
              { backgroundColor: surface.surface1, borderColor: surface.border },
            ]}
          >
            <Text style={[styles.sectionTitle, { color: surface.textPrimary }]}>
              {t.inviteRecentRewards}
            </Text>
            {rewards.map((r) => (
              <View key={r.id} style={styles.rewardRow}>
                <View style={[styles.rewardAvatar, { backgroundColor: surface.surface2 }]}>
                  <Ionicons name="person" size={14} color={surface.textMuted} />
                </View>
                <View style={{ flex: 1 }}>
                  <Text style={[styles.rewardTitle, { color: surface.textPrimary }]}>
                    {r.status === 'rewarded'
                      ? 'First order delivered'
                      : 'Code applied — pehla order pending'}
                  </Text>
                  <Text style={[styles.bodyText, { color: surface.textMuted }]}>
                    {new Date(r.created_at).toLocaleDateString('en-IN')}
                  </Text>
                </View>
                <Text
                  style={[
                    styles.rewardCoins,
                    {
                      color:
                        r.reward_referrer_coins > 0
                          ? BRAND_COLORS.electricGreen
                          : surface.textMuted,
                    },
                  ]}
                >
                  {r.reward_referrer_coins > 0 ? `+${r.reward_referrer_coins}` : '+₹50 soon'}
                </Text>
              </View>
            ))}
          </View>
        ) : null}
        </ScrollView>
      </KeyboardAvoidingView>
    </SafeAreaView>
  );
};

const styles = StyleSheet.create({
  codeInput: {
    flex: 1,
    height: 44,
    borderRadius: RADII.md,
    borderWidth: 1,
    paddingHorizontal: 12,
    ...TYPOGRAPHY.bodyMd,
    letterSpacing: 1.5,
  },
  screen: { flex: 1 },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 16,
    paddingVertical: 12,
    borderBottomWidth: 1,
  },
  backBtn: { width: 44, height: 44, alignItems: 'center', justifyContent: 'center' },
  headerTitle: { fontSize: TYPOGRAPHY.headlineMd.fontSize, fontWeight: '900' },
  scroll: { padding: 16, paddingBottom: 40, gap: 14 },
  hero: {
    borderRadius: RADII.lg,
    padding: 18,
    gap: 8,
  },
  heroBadge: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    alignSelf: 'flex-start',
    backgroundColor: 'rgba(0,0,0,0.12)',
    paddingHorizontal: 10,
    paddingVertical: 4,
    borderRadius: RADII.full,
  },
  heroBadgeText: { fontSize: 11, fontWeight: '900', color: BRAND_COLORS.charcoalBlack },
  heroTitle: { fontSize: 26, fontWeight: '900', color: BRAND_COLORS.charcoalBlack },
  heroSub: {
    fontSize: TYPOGRAPHY.bodySm.fontSize,
    color: BRAND_COLORS.charcoalBlack,
    opacity: 0.85,
  },
  heroStatsRow: {
    flexDirection: 'row',
    alignItems: 'center',
    marginTop: 10,
    backgroundColor: 'rgba(255,255,255,0.55)',
    borderRadius: RADII.md,
    paddingVertical: 10,
  },
  heroStat: { flex: 1, alignItems: 'center' },
  heroStatDivider: { width: 1, height: 28, backgroundColor: 'rgba(0,0,0,0.15)' },
  heroStatValue: {
    fontSize: TYPOGRAPHY.headlineMd.fontSize,
    fontWeight: '900',
    color: BRAND_COLORS.charcoalBlack,
    fontVariant: ['tabular-nums'],
  },
  heroStatLabel: {
    fontSize: 11,
    fontWeight: '700',
    color: BRAND_COLORS.charcoalBlack,
    marginTop: 2,
  },
  card: {
    borderRadius: RADII.lg,
    borderWidth: 1,
    padding: 14,
    ...elevatedCardSurface('card'),
  },
  sectionTitle: { fontSize: TYPOGRAPHY.bodyMd.fontSize, fontWeight: '900' },
  bodyText: { fontSize: TYPOGRAPHY.bodySm.fontSize, marginTop: 2 },
  verifiedChip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 3,
    backgroundColor: 'rgba(30,215,96,0.12)',
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderRadius: RADII.full,
  },
  verifiedChipText: {
    fontSize: 11,
    fontWeight: '800',
    color: STATUS_COLORS.successTextLight,
  },
  codeText: { fontSize: 28, fontWeight: '900', letterSpacing: 2, marginTop: 8 },
  actionBtnSolid: {
    minHeight: 44,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    backgroundColor: BRAND_COLORS.goldenYellow,
    paddingVertical: 10,
    paddingHorizontal: 16,
    borderRadius: RADII.md,
    flex: 1,
  },
  actionBtnSolidText: {
    fontSize: TYPOGRAPHY.bodySm.fontSize,
    fontWeight: '900',
    color: BRAND_FAMILY.onBrand,
  },
  waBtn: {
    minHeight: 48,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
    backgroundColor: '#25D366',
    paddingVertical: 12,
    borderRadius: RADII.md,
  },
  waBtnText: {
    fontSize: TYPOGRAPHY.bodyMd.fontSize,
    fontWeight: '900',
    color: BRAND_COLORS.pureWhite,
  },
  chipBtn: {
    flex: 1,
    minHeight: 44,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    paddingVertical: 10,
    borderRadius: RADII.md,
    borderWidth: 1,
  },
  chipBtnText: { fontSize: TYPOGRAPHY.bodySm.fontSize, fontWeight: '800' },
  stepRow: { flexDirection: 'row', gap: 10, marginTop: 10 },
  stepNum: {
    width: 24,
    height: 24,
    borderRadius: 12,
    backgroundColor: BRAND_COLORS.goldenYellow,
    alignItems: 'center',
    justifyContent: 'center',
  },
  stepNumText: { fontSize: 12, fontWeight: '900', color: BRAND_COLORS.charcoalBlack },
  stepTitle: { fontSize: TYPOGRAPHY.bodySm.fontSize, fontWeight: '800' },
  rewardRow: { flexDirection: 'row', alignItems: 'center', gap: 10, marginTop: 10 },
  rewardAvatar: {
    width: 30,
    height: 30,
    borderRadius: RADII.full,
    alignItems: 'center',
    justifyContent: 'center',
  },
  rewardTitle: { fontSize: TYPOGRAPHY.bodySm.fontSize, fontWeight: '800' },
  rewardCoins: {
    fontSize: TYPOGRAPHY.bodySm.fontSize,
    fontWeight: '900',
    fontVariant: ['tabular-nums'],
  },
});
