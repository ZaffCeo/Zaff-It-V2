/**
 * ZaffID — "One Identity. Every Zaff App."
 *
 * ## What this screen is
 *
 * An explanation, not a signup. ZaffID is being built as its own product by
 * ZaffmIND Technology; it will become the single identity across Zaff-It,
 * ZaffMail, ZaffDrive and everything after them. This screen tells a customer
 * what that means, what happens to the account they already have, and what is
 * actually true today.
 *
 * ## What it deliberately does NOT do
 *
 * - No "claim" or "create" button, and no "notify me" form either. A form that
 *   writes nowhere is worse than a sentence: it collects a tap, returns a
 *   confirmation, and no one ever hears back. There is no ZaffID waitlist table
 *   in this database (`077` is Zaffy's, keyed to Zaffy's own channels), and
 *   inventing one to make a button light up would be the exact kind of fake the
 *   rest of this codebase refuses. So the CTA opens the explanation the customer
 *   actually wants, and says where the announcement will appear.
 * - No fake IDs, no placeholder `ZAFF-XXXXXX`, no "reserve yours" theatre.
 * - No new auth path. Sign-in stays where it is (`LoginOtpScreen`, Supabase
 *   Auth); this screen never touches it.
 * - No claim that ZaffID is available. Every future-tense sentence is
 *   future-tense on purpose, and every product row is `coming_soon` because
 *   that is what the code says.
 *
 * ## The awkward truth this screen has to handle
 *
 * Migration 029 shipped real ZaffID issuance (`get_or_create_my_zaffid`,
 * `zaff_identities`, a public-ID format with a CHECK constraint). Some accounts
 * already hold one. So "Coming Soon" cannot be the whole story: for those
 * accounts this screen shows the ID, its real status, and says plainly that
 * *sign-in* is the part that has not shipped — which is the true statement.
 * A screen that hid the ID to keep the story simple would be lying to the person
 * holding it.
 *
 * ## Design — the founder's reference, structure kept, colours derived
 *
 * The reference is a Midnight Obsidian canvas with brushed champagne metal on
 * it. That contrast is what the screen is: near-black, one warm metal, hairlines
 * for structure. What changed and why:
 *
 *   - **Colours are derived, not copied.** The mockup names #090B0F and #12151C.
 *     This repo derives every surface from one brand hex in OKLCH and the
 *     structure gate counts raw literals per file, so `zaffIdTheme.ts` maps the
 *     reference's relationships onto the repo's own ramp (`SURFACE_DARK`). Three
 *     points of lightness apart, identical in feel on a phone, and the screen
 *     moves when the brand moves.
 *   - **The emblem is a seal, not a sensor.** The reference's orb reads a little
 *     like an iris scanner. Nothing in this app scans anything — there is no
 *     biometric hardware, and ZaffID does not authenticate at all yet. `ZaffIdEmblem`
 *     is drawn as engraved metal (ticks, hairlines, a struck glyph) so it cannot
 *     be mistaken for a device. See that file for the full reasoning.
 *   - **Glass without blur.** A card over a flat canvas has nothing behind it to
 *     blur; the glass is a 1px 8% border plus a lit top lip, which is the part
 *     the eye actually reads.
 *   - **The pulsing dot is static.** A perpetual animation on a "nothing is
 *     happening yet" screen costs frames on cheap phones and would have to honour
 *     reduced-motion anyway. A lit dot says the same thing in a screenshot.
 *
 * ## Architecture note — the integration point
 *
 *   - `useZaffIdStatus()` is the single read seam: the existing `my_zaffid()`
 *     (read-only; no creation). The creating RPC is not referenced here.
 *   - SSO would add a `signInWithZaffId()` and a real button where the "what
 *     happens at launch" card is — nothing else changes.
 *   - `ZAFFID_STATUS` in `@/core/config/zaffId` carries the product state, so
 *     flipping the pill and the copy is a one-line change rather than a search
 *     for the word "Coming Soon". `zaffidPill` / `zaffidPillLive` exist for it.
 */
import React, { useCallback, useState } from 'react';
import { translateTemplate } from '@/i18n/phrases';
import { Pressable, ScrollView, StyleSheet, View, useWindowDimensions } from 'react-native';
import { Text } from '@/components/LocalizedText';
import { SafeAreaView } from 'react-native-safe-area-context';
import Ionicons from '@expo/vector-icons/Ionicons';
import * as Clipboard from 'expo-clipboard';
import { useNavigation } from '@react-navigation/native';
import type { NativeStackNavigationProp } from '@react-navigation/native-stack';
import type { CustomerStackParamList } from '@/navigation/types';
import { RADII, SPACING } from '@zaff-it/shared/tokens';
import { isSupabaseConfigured, supabase } from '@/core/api/supabase';
import { useScreenLoad } from '@/shared/hooks/useScreenLoad';
import { useAppStore } from '@/store/useAppStore';
import { ZAFFID_STATUS, ZAFFID_PRODUCTS } from '@/core/config/zaffId';
import { getTranslation } from '@/i18n';
import { ZaffIdEmblem } from './ZaffIdEmblem';
import {
  CardLabel,
  EcoStatePill,
  GlassCard,
  GoldCta,
  IconInfoCard,
  StepRow,
  StatusPill,
  ZaffyTrustBadge,
} from './ZaffIdSurfaces';
import { ZAFFID_CTA_INK, ZAFFID_PALETTE as P } from './zaffIdTheme';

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

/** The four steps, in order. Labels come from the dictionary, not from JSX. */
const STEP_KEYS = [
  ['zaffidStep1Title', 'zaffidStep1Body'],
  ['zaffidStep2Title', 'zaffidStep2Body'],
  ['zaffidStep3Title', 'zaffidStep3Body'],
  ['zaffidStep4Title', 'zaffidStep4Body'],
] as const;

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
  const [launchOpen, setLaunchOpen] = useState(false);

  const handleCopy = useCallback(async () => {
    if (!identity) return;
    await Clipboard.setStringAsync(identity.public_id);
    setCopied(true);
    setTimeout(() => setCopied(false), 1800);
  }, [identity]);

  const isLive = ZAFFID_STATUS === 'live';

  return (
    <SafeAreaView
      style={[styles.screen, { backgroundColor: P.canvas }]}
      edges={['top', 'left', 'right']}
    >
      <ScrollView
        contentContainerStyle={[styles.scroll, narrow && styles.scrollNarrow]}
        showsVerticalScrollIndicator={false}
      >
        {/* Header: back, wordmark, caption. Both strings are dictionary keys. */}
        <View style={styles.headerRow}>
          <Pressable
            onPress={() => navigation.goBack()}
            style={styles.backBtn}
            accessibilityRole="button"
            accessibilityLabel={t.a11yBack}
            hitSlop={8}
          >
            <Ionicons name="chevron-back" size={19} color={P.gold} />
          </Pressable>
          <View style={styles.headerText}>
            <Text style={styles.headerTitle} accessibilityRole="header">
              {t.zaffidHeaderTitle}
            </Text>
            <Text style={styles.headerBy}>{t.zaffidHeaderBy}</Text>
          </View>
          {/*
            The reference puts an ⓘ here. It is deliberately a spacer instead:
            an info button on the page that IS the information has nowhere to
            go, and a control that opens nothing is the exact thing this screen
            refuses. A spacer keeps the wordmark optically centred.
          */}
          <View style={styles.headerSpacer} />
        </View>

        {/* ── Hero ──────────────────────────────────────────────────────── */}
        <View style={styles.hero}>
          <View style={styles.markHalo}>
            <ZaffIdEmblem
              size={narrow ? 156 : 178}
              goldLight={P.goldLight}
              goldMid={P.gold}
              goldDeep={P.goldDeep}
              recess={P.recess}
              label={t.zaffidEmblemA11y}
            />
          </View>
          <Text style={styles.heroTitle}>{t.zaffidHeroTitle}</Text>
          <Text style={styles.heroBody}>{t.zaffidHeroSub}</Text>
          <View style={styles.pillWrap}>
            <StatusPill palette={P} label={isLive ? t.zaffidPillLive : t.zaffidPill} />
          </View>
        </View>

        {/* ── 1. What happens to the account they already have ──────────── */}
        <View style={styles.cardGap}>
          <IconInfoCard
            palette={P}
            icon="shield-checkmark-outline"
            title={t.zaffidIntactTitle}
            body={t.zaffidIntactBody}
          />
        </View>

        {/* ── 1b. Already issued (migration 029) ───────────────────────── */}
        {identity ? (
          <View style={styles.cardGap}>
            <GlassCard palette={P} highlight>
              <Text style={styles.issuedLabel}>{t.zaffidIssuedTitle}</Text>
              <View style={styles.pidRow}>
                <Text
                  style={styles.pidText}
                  selectable
                  accessibilityLabel={translateTemplate('{x0}: {x1}', language, {
                    x0: t.zaffidIssuedTitle,
                    x1: identity.public_id,
                  })}
                >
                  {identity.public_id}
                </Text>
                <Pressable
                  onPress={handleCopy}
                  style={styles.copyBtn}
                  accessibilityRole="button"
                  accessibilityLabel={t.zaffidCopyLabel}
                  hitSlop={6}
                >
                  <Ionicons
                    name={copied ? 'checkmark' : 'copy-outline'}
                    size={14}
                    color={ZAFFID_CTA_INK}
                  />
                  <Text style={styles.copyBtnText}>
                    {copied ? t.zaffidCopied : t.zaffidCopyShort}
                  </Text>
                </Pressable>
              </View>
              <Text style={styles.issuedMeta}>
                {identity.status === 'active' ? t.zaffidStatusActive : t.zaffidStatusDeactivated} ·{' '}
                {new Date(identity.created_at).toLocaleDateString('en-IN')}
              </Text>
              <Text style={styles.issuedBody}>{t.zaffidIssuedExplainer}</Text>
            </GlassCard>
          </View>
        ) : loading ? null : (
          <View style={styles.cardGap}>
            <IconInfoCard
              palette={P}
              icon="checkmark-circle-outline"
              title={t.zaffidNoActionTitle}
              body={t.zaffidNoActionBody}
            />
          </View>
        )}

        {/* ── 2. The ecosystem ───────────────────────────────────────────── */}
        <View style={styles.cardGap}>
          <GlassCard palette={P}>
            <CardLabel palette={P}>{t.zaffidAcrossHeading}</CardLabel>
            {ZAFFID_PRODUCTS.map((p) => (
              <View key={p.key} style={styles.appRow}>
                <View style={styles.appIconWrap}>
                  <Ionicons name={p.icon} size={14} color={P.goldLight} />
                </View>
                <Text style={styles.appName}>{p.name}</Text>
                {/*
                  `live` renders "Connected" only once an integration exists.
                  Today none do: every row in `ZAFFID_PRODUCTS` is coming_soon,
                  and a test fails if that stops being true without the code that
                  would make it true.
                */}
                <EcoStatePill
                  palette={P}
                  label={p.state === 'live' ? t.zaffidStateConnected : t.zaffidStateComingSoon}
                  live={p.state === 'live'}
                />
              </View>
            ))}
            <Text style={styles.footNote}>{t.zaffidAcrossFoot}</Text>
          </GlassCard>
        </View>

        {/* ── 3. How it will work ───────────────────────────────────────── */}
        <View style={styles.cardGap}>
          <GlassCard palette={P}>
            <CardLabel palette={P}>{t.zaffidHowHeading}</CardLabel>
            {STEP_KEYS.map(([titleKey, bodyKey], i) => (
              <StepRow
                key={titleKey}
                palette={P}
                index={i + 1}
                title={t[titleKey]}
                body={t[bodyKey]}
              />
            ))}
          </GlassCard>
        </View>

        {/* ── 4. Trust badge, CTA, honest footnote ─────────────────────── */}
        <View style={styles.closing}>
          <ZaffyTrustBadge palette={P} label={t.zaffidAskZaffyBadge} />

          <View style={styles.ctaWrap}>
            <GoldCta
              palette={P}
              icon={launchOpen ? 'chevron-up' : 'chevron-down'}
              label={t.zaffidCtaLaunch}
              onPress={() => setLaunchOpen((v) => !v)}
              expanded={launchOpen}
            />
          </View>

          {/*
            The disclosure. It is a real panel with the real answer to "so how do
            I get told?", opened by the CTA — because the honest answer exists
            and a fake success toast does not. Nothing is written anywhere.
          */}
          {launchOpen ? (
            <View style={styles.launchCard} accessible>
              <Text style={styles.launchTitle}>{t.zaffidLaunchTitle}</Text>
              <Text style={styles.launchBody}>{t.zaffidLaunchBody}</Text>
            </View>
          ) : null}

          <Text style={styles.ctaFoot}>{t.zaffidCtaFoot}</Text>
        </View>
      </ScrollView>
    </SafeAreaView>
  );
};

const styles = StyleSheet.create({
  screen: { flex: 1 },
  scroll: { paddingHorizontal: 18, paddingBottom: 36 },
  scrollNarrow: { paddingHorizontal: 13 },
  headerRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    paddingTop: 4,
    paddingBottom: 14,
  },
  backBtn: {
    width: 34,
    height: 34,
    borderRadius: 12,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: P.badgeFill,
    borderWidth: 1,
    borderColor: P.cardBorder,
  },
  headerText: { flex: 1, alignItems: 'center' },
  headerTitle: {
    color: P.textPrimary,
    fontSize: 17,
    fontWeight: '800',
    letterSpacing: 0.3,
  },
  headerBy: {
    color: P.textMuted,
    fontSize: 8.5,
    fontWeight: '700',
    letterSpacing: 1.1,
    marginTop: 1,
  },
  headerSpacer: { width: 34, height: 34 },

  hero: { alignItems: 'center', paddingBottom: 20 },
  markHalo: {
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: 18,
    /* A soft gold bloom under the mark — the reference's glow, done with one
     * shadowed view rather than a blurred image. */
    shadowColor: P.gold,
    shadowOpacity: 0.22,
    shadowRadius: 34,
    shadowOffset: { width: 0, height: 0 },
  },
  heroTitle: {
    color: P.textPrimary,
    fontSize: 25,
    lineHeight: 32,
    fontWeight: '800',
    textAlign: 'center',
    letterSpacing: -0.2,
    maxWidth: 420,
  },
  heroBody: {
    color: P.textSecondary,
    fontSize: 13,
    lineHeight: 20,
    textAlign: 'center',
    marginTop: 9,
    maxWidth: 460,
  },
  pillWrap: { marginTop: 14 },

  cardGap: { marginBottom: 11 },
  appRow: { flexDirection: 'row', alignItems: 'center', gap: 9, paddingVertical: 6 },
  appIconWrap: {
    width: 27,
    height: 27,
    borderRadius: 9,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: P.goldWash,
    borderWidth: 1,
    borderColor: P.cardLip,
  },
  appName: { flex: 1, color: P.textPrimary, fontSize: 13, fontWeight: '600' },
  footNote: {
    color: P.textMuted,
    fontSize: 11,
    lineHeight: 16,
    marginTop: 8,
  },

  issuedLabel: {
    color: P.goldLight,
    fontSize: 11,
    fontWeight: '800',
    letterSpacing: 0.8,
    textTransform: 'uppercase',
    marginBottom: 8,
  },
  pidRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 10,
    paddingVertical: 9,
    paddingHorizontal: 11,
    borderRadius: RADII.md,
    borderWidth: 1,
    borderColor: P.goldBorderSoft,
    backgroundColor: P.recess,
  },
  pidText: { color: P.goldLight, fontSize: 15, fontWeight: '800', letterSpacing: 1.5 },
  copyBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    paddingVertical: 5,
    paddingHorizontal: 9,
    borderRadius: RADII.sm,
    backgroundColor: P.gold,
  },
  copyBtnText: { color: ZAFFID_CTA_INK, fontSize: 10.5, fontWeight: '800' },
  issuedMeta: { color: P.textMuted, fontSize: 10.5, fontWeight: '600', marginTop: 7 },
  issuedBody: { color: P.textSecondary, fontSize: 12, lineHeight: 17, marginTop: 6 },

  closing: { alignItems: 'center', paddingTop: 8 },
  ctaWrap: { alignSelf: 'stretch', marginTop: 16 },
  launchCard: {
    alignSelf: 'stretch',
    marginTop: 11,
    padding: SPACING.md,
    borderRadius: RADII.lg,
    backgroundColor: P.card,
    borderWidth: 1,
    borderColor: P.cardBorder,
  },
  launchTitle: { color: P.textPrimary, fontSize: 13.5, fontWeight: '800', marginBottom: 4 },
  launchBody: { color: P.textSecondary, fontSize: 12, lineHeight: 18 },
  ctaFoot: {
    color: P.textMuted,
    fontSize: 10.5,
    lineHeight: 15,
    textAlign: 'center',
    marginTop: 12,
    paddingHorizontal: 6,
  },
});
