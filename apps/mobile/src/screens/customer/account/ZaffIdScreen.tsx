/**
 * ZaffID — "One Identity. Every Zaff Product."
 *
 * ## What this screen is
 *
 * An explanation, not a signup. ZaffID is being built as its own product by
 * ZaffMind Technologies; it will become the single identity across Zaff-It,
 * ZaffMail, ZaffDrive and everything after them. This screen tells a customer
 * what that means, what will happen to the account they already have, and when.
 *
 * ## What it deliberately does NOT do
 *
 * - No "claim" or "create" button. There is nothing to claim yet, and a greyed
 *   button that never enables is worse than no button: it reads as broken.
 * - No fake IDs, no placeholder `ZAFF-XXXXXX`, no "reserve yours" theatre.
 * - No new auth path. Sign-in stays exactly where it is (`LoginOtpScreen`,
 *   Supabase Auth). This screen touches neither.
 * - No claim that ZaffID is available. Every future-tense sentence is
 *   future-tense on purpose.
 *
 * ## The awkward truth this screen has to handle
 *
 * Migration 029 shipped real ZaffID issuance (`get_or_create_my_zaffid`,
 * `zaff_identities`, a public-ID format with a CHECK constraint). Some accounts
 * already hold one. So "Coming Soon" cannot be the whole story: for those
 * accounts this screen shows their ID, its real status, and says plainly that
 * *sign-in* is what arrives later, because that is the true statement.
 *
 * A screen that hid the ID to keep the story simple would be lying to the
 * person holding it. The two-state render below is the cheapest honest thing.
 *
 * ## Architecture note — the integration point
 *
 * When ZaffID's own backend arrives, it lands here:
 *
 *   - `useZaffIdStatus()` below is the single seam. Today it reads the existing
 *     `my_zaffid()` (read-only; no creation).
 *   - SSO would add a `signInWithZaffId()` next to it and a button in the
 *     "How it will work" section — nothing else on this screen changes.
 *   - `ZAFFID_STATUS` in `@/core/config/zaffId` carries the product state
 *     (`'coming_soon' | 'live'`), so flipping the copy is a one-line change
 *     rather than a search for the word "Coming Soon".
 */
import React, { useCallback, useState } from 'react';
import { Pressable, ScrollView, StyleSheet, View, useWindowDimensions } from 'react-native';
import { Text } from '@/components/LocalizedText';
import { SafeAreaView } from 'react-native-safe-area-context';
import Ionicons from '@expo/vector-icons/Ionicons';
import * as Clipboard from 'expo-clipboard';
import { useNavigation } from '@react-navigation/native';
import type { NativeStackNavigationProp } from '@react-navigation/native-stack';
import type { CustomerStackParamList } from '@/navigation/types';
import { BRAND_COLORS, RADII, SURFACE_DARK } from '@zaff-it/shared/tokens';
import { isSupabaseConfigured, supabase } from '@/core/api/supabase';
import { useScreenLoad } from '@/shared/hooks/useScreenLoad';
import { useAppStore } from '@/store/useAppStore';
import { ZAFFID_STATUS, ZAFFID_PRODUCTS } from '@/core/config/zaffId';
import { getTranslation } from '@/i18n';

type ZaffIdPayload = {
  exists: boolean;
  identity?: {
    id: string;
    public_id: string;
    status: string;
    created_at: string;
    deactivated_at: string | null;
  };
};

/**
 * The read-only seam.
 *
 * `my_zaffid()` only reads — it cannot issue an identity, which is why it is
 * safe to call from a screen that promises nothing is being created. The
 * creating RPC (`get_or_create_my_zaffid`) is deliberately not referenced
 * anywhere in this file.
 */
function useZaffIdStatus(userId: string | null) {
  const load = useCallback(async () => {
    if (!isSupabaseConfigured() || userId === null) return { exists: false } as ZaffIdPayload;
    const { data, error } = await supabase.rpc('my_zaffid');
    if (error) throw new Error(error.message);
    return (data ?? { exists: false }) as ZaffIdPayload;
  }, [userId]);

  return useScreenLoad<ZaffIdPayload>({ initial: { exists: false }, load });
}

export const ZaffIdScreen: React.FC = () => {
  const navigation = useNavigation<NativeStackNavigationProp<CustomerStackParamList>>();
  const userId = useAppStore((s) => s.userId);
  const language = useAppStore((s) => s.language);
  const t = getTranslation(language);
  const { width } = useWindowDimensions();
  const narrow = width < 380;

  const { data: payload, loading } = useZaffIdStatus(userId);
  const identity = payload?.identity ?? null;
  const [copied, setCopied] = useState(false);

  const handleCopy = useCallback(async () => {
    if (!identity) return;
    await Clipboard.setStringAsync(identity.public_id);
    setCopied(true);
    setTimeout(() => setCopied(false), 1800);
  }, [identity]);

  const isLive = ZAFFID_STATUS === 'live';

  return (
    <SafeAreaView
      style={[styles.screen, { backgroundColor: BRAND_COLORS.charcoalBlack }]}
      edges={['top', 'left', 'right']}
    >
      <ScrollView
        contentContainerStyle={[styles.scroll, narrow && styles.scrollNarrow]}
        showsVerticalScrollIndicator={false}
      >
        <View style={styles.headerRow}>
          <Pressable
            onPress={() => navigation.goBack()}
            style={styles.backBtn}
            accessibilityRole="button"
            accessibilityLabel="Back"
          >
            <Ionicons name="arrow-back" size={20} color={BRAND_COLORS.goldenYellow} />
          </Pressable>
          <Text style={styles.headerTitle} accessibilityRole="header">
            ZaffID
          </Text>
        </View>

        {/* ── Hero ──────────────────────────────────────────────────────── */}
        <View style={styles.hero}>
          <View style={styles.markWrap}>
            <Ionicons name="id-card" size={26} color={BRAND_COLORS.charcoalBlack} />
          </View>
          <Text style={styles.heroTitle}>{t.zaffidCardTitle}</Text>
          <Text style={styles.heroBody}>
            ZaffID is being built as its own product by ZaffMind Technologies. When it
            arrives, a single ZaffID will be your identity across every Zaff app — no
            separate accounts, no re-verifying your phone in each one.
          </Text>

          {/*
            Status pill. `isLive` is the only thing that changes it, and it is a
            constant today, so the word "Coming Soon" lives in exactly one place.
          */}
          <View style={styles.statusPill} accessible accessibilityLabel={`Status: ${isLive ? 'Available' : 'Coming soon'}`}>
            <View style={styles.statusDot} />
            <Text style={styles.statusText}>{isLive ? 'AVAILABLE' : 'COMING SOON'}</Text>
          </View>
        </View>

        {/* ── Their existing account, and what happens to it ───────────── */}
        <View style={styles.card}>
          <Text style={styles.cardTitle}>Your Zaff-It account stays exactly as it is</Text>
          <Text style={styles.cardBody}>
            Nothing changes today. Your orders, wallet, Zcoins and addresses live on the
            account you already use, and sign-in stays on this phone number. When ZaffID
            launches you will be offered a link — not a migration.
          </Text>
        </View>

        {/* ── Already issued (migration 029) ───────────────────────────── */}
        {identity ? (
          <View style={[styles.card, styles.cardGold]}>
            <Text style={styles.cardTitle}>{t.zaffidIssuedTitle}</Text>
            <View style={styles.pidRow}>
              <Text style={styles.pidText} selectable accessibilityLabel={`Your ZaffID is ${identity.public_id}`}>
                {identity.public_id}
              </Text>
              <Pressable
                onPress={handleCopy}
                style={styles.copyBtn}
                accessibilityRole="button"
                accessibilityLabel={t.zaffidCopyLabel}
              >
                <Ionicons
                  name={copied ? 'checkmark' : 'copy-outline'}
                  size={15}
                  color={BRAND_COLORS.charcoalBlack}
                />
                <Text style={styles.copyBtnText}>{copied ? 'Copied' : 'Copy'}</Text>
              </Pressable>
            </View>
            <Text style={styles.cardMeta}>
              {identity.status === 'active' ? 'Active' : 'Deactivated'} · issued{' '}
              {new Date(identity.created_at).toLocaleDateString('en-IN')}
            </Text>
            <Text style={styles.cardBody}>
              This is your public identity label. It is never used to sign in — it is not a
              password, and knowing it does not let anyone into your account. Signing in with
              ZaffID is the part that has not shipped yet.
            </Text>
          </View>
        ) : loading ? null : (
          <View style={styles.card}>
            <Text style={styles.cardTitle}>{t.zaffidNothingTitle}</Text>
            <Text style={styles.cardBody}>
              There is nothing to claim or reserve. ZaffID will be offered to existing
              accounts first, and it will be free.
            </Text>
          </View>
        )}

        {/* ── The ecosystem ────────────────────────────────────────────── */}
        <View style={styles.card}>
          <Text style={styles.cardTitle}>{t.zaffidAcrossTitle}</Text>
          {ZAFFID_PRODUCTS.map((p) => (
            <View key={p.key} style={styles.appRow}>
              <View style={styles.appIconWrap}>
                <Ionicons name={p.icon} size={15} color={BRAND_COLORS.goldenYellow} />
              </View>
              <Text style={styles.appName}>{p.name}</Text>
              {/* `live` renders "Connected" only once an integration exists — today none do. */}
            <Text style={styles.appState}>{p.state === 'live' ? 'Connected' : 'Coming soon'}</Text>
            </View>
          ))}
          <Text style={styles.sectionFootnote}>
            Every product is listed as coming soon because none of them signs you in
            with ZaffID yet — including this app. They are listed so the promise is
            concrete rather than vague.
          </Text>
        </View>

        {/* ── How it will work ─────────────────────────────────────────── */}
        <View style={styles.card}>
          <Text style={styles.cardTitle}>{t.zaffidHowTitle}</Text>
          {[
            'Your ZaffID becomes the identity behind every Zaff app you sign into.',
            'One verification, once — not a phone OTP per product.',
            'You choose which products are connected, and you can disconnect any of them.',
            'Your public ZaffID is a label, never a credential. Sign-in is separate.',
          ].map((line, i) => (
            <View key={line} style={styles.stepRow}>
              <View style={styles.stepNum}>
                <Text style={styles.stepNumText}>{i + 1}</Text>
              </View>
              <Text style={styles.stepText}>{line}</Text>
            </View>
          ))}
        </View>

        {/*
          ── The integration seam, visible but inert ──────────────────────
          The day ZaffID ships SSO, a real button replaces this line. It is written
          as a note rather than a disabled button on purpose: a disabled control
          implies "almost ready" and invites tapping, while a sentence says the
          truth — there is nothing here yet.
        */}
        <Text style={styles.footNote}>
          Sign-in with ZaffID will appear here when ZaffID launches. Until then, this screen
          is information only — nothing is created, nothing is linked, and your current
          sign-in is unchanged.
        </Text>
      </ScrollView>
    </SafeAreaView>
  );
};

const styles = StyleSheet.create({
  screen: { flex: 1 },
  scroll: { paddingHorizontal: 20, paddingBottom: 40 },
  scrollNarrow: { paddingHorizontal: 14 },
  headerRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    paddingTop: 6,
    paddingBottom: 18,
  },
  backBtn: {
    width: 36,
    height: 36,
    borderRadius: 18,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: 'rgba(255,199,3,0.10)',
  },
  headerTitle: {
    color: BRAND_COLORS.pureWhite,
    fontSize: 18,
    fontWeight: '800',
    letterSpacing: 0.4,
  },
  hero: { alignItems: 'center', paddingBottom: 22 },
  markWrap: {
    width: 56,
    height: 56,
    borderRadius: 18,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: BRAND_COLORS.goldenYellow,
    marginBottom: 16,
  },
  heroTitle: {
    color: BRAND_COLORS.pureWhite,
    fontSize: 24,
    lineHeight: 31,
    fontWeight: '800',
    textAlign: 'center',
    maxWidth: 420,
  },
  heroBody: {
    color: SURFACE_DARK.textSecondary,
    fontSize: 14,
    lineHeight: 21,
    textAlign: 'center',
    marginTop: 10,
    maxWidth: 460,
  },
  statusPill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 7,
    marginTop: 16,
    paddingVertical: 7,
    paddingHorizontal: 14,
    borderRadius: RADII.full,
    backgroundColor: 'rgba(255,199,3,0.14)',
    borderWidth: 1,
    borderColor: 'rgba(255,199,3,0.38)',
  },
  statusDot: {
    width: 7,
    height: 7,
    borderRadius: 4,
    backgroundColor: BRAND_COLORS.goldenYellow,
  },
  statusText: {
    color: BRAND_COLORS.goldenYellow,
    fontSize: 11,
    fontWeight: '800',
    letterSpacing: 1.1,
  },
  card: {
    backgroundColor: '#16191C',
    borderRadius: RADII.lg,
    borderWidth: 1,
    borderColor: 'rgba(255,255,255,0.09)',
    padding: 16,
    marginBottom: 12,
  },
  cardGold: { borderColor: 'rgba(255,199,3,0.40)' },
  cardTitle: {
    color: BRAND_COLORS.pureWhite,
    fontSize: 14,
    fontWeight: '800',
    marginBottom: 8,
  },
  cardBody: {
    color: SURFACE_DARK.textSecondary,
    fontSize: 13,
    lineHeight: 20,
  },
  cardMeta: {
    color: BRAND_COLORS.slateMuted,
    fontSize: 11,
    fontWeight: '600',
    marginTop: 8,
    marginBottom: 8,
  },
  pidRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 10,
    paddingVertical: 10,
    paddingHorizontal: 12,
    borderRadius: RADII.md,
    borderWidth: 1,
    borderColor: 'rgba(255,199,3,0.45)',
    marginTop: 4,
  },
  pidText: {
    color: BRAND_COLORS.goldenYellow,
    fontSize: 16,
    fontWeight: '800',
    letterSpacing: 1.6,
  },
  copyBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    paddingVertical: 6,
    paddingHorizontal: 10,
    borderRadius: RADII.sm,
    backgroundColor: BRAND_COLORS.goldenYellow,
  },
  copyBtnText: { color: BRAND_COLORS.charcoalBlack, fontSize: 11, fontWeight: '800' },
  appRow: { flexDirection: 'row', alignItems: 'center', gap: 10, paddingVertical: 7 },
  appIconWrap: {
    width: 28,
    height: 28,
    borderRadius: 9,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: 'rgba(255,199,3,0.10)',
  },
  appName: { flex: 1, color: BRAND_COLORS.pureWhite, fontSize: 13, fontWeight: '600' },
  appState: { color: BRAND_COLORS.slateMuted, fontSize: 11, fontWeight: '700' },
  sectionFootnote: {
    color: BRAND_COLORS.slateMuted,
    fontSize: 11,
    lineHeight: 16,
    marginTop: 10,
  },
  stepRow: { flexDirection: 'row', gap: 10, paddingVertical: 6 },
  stepNum: {
    width: 20,
    height: 20,
    borderRadius: 10,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: 'rgba(255,199,3,0.14)',
    marginTop: 1,
  },
  stepNumText: { color: BRAND_COLORS.goldenYellow, fontSize: 10, fontWeight: '800' },
  stepText: {
    flex: 1,
    color: SURFACE_DARK.textSecondary,
    fontSize: 13,
    lineHeight: 19,
  },
  footNote: {
    color: BRAND_COLORS.slateMuted,
    fontSize: 11,
    lineHeight: 17,
    textAlign: 'center',
    paddingHorizontal: 8,
    marginTop: 4,
  },
});
