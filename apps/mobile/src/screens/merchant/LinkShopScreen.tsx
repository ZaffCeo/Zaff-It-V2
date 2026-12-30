/**
 * LinkShopScreen — two-door merchant onboarding in the standalone Seller app.
 *
 * Door 1: Claim a pre-seeded pilot shop linked to the user's OTP-verified phone
 *         (`merchant_claim_account()`).
 * Door 2: Register a brand-new Makrana storefront (`MerchantRegister`) when
 *         the user's phone has no pre-seeded merchant row.
 *
 * Also exposes signed-in phone, 4-language picker, and honest Sign Out so a
 * seller who signed in with the wrong number is never stranded.
 */
import React, { useState } from 'react';
import { ActivityIndicator, Pressable, ScrollView, StyleSheet, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { ScreenBackChip } from '@/components/Chrome';
import Ionicons from '@expo/vector-icons/Ionicons';
import { useNavigation } from '@react-navigation/native';
import type { NativeStackNavigationProp } from '@react-navigation/native-stack';

import { Text } from '@/components/LocalizedText';
import { getTranslation } from '@/i18n';
import { LANGUAGE_LABELS, LANGUAGE_ORDER, type AppLanguage } from '@/i18n/types';
import { useAppStore } from '@/store/useAppStore';
import { isSupabaseConfigured, supabase } from '@/core/api/supabase';
import { useHeldRoles } from '@/features/persona/useHeldRoles';
import { registerPushToken, unregisterPushToken } from '@/integrations/notifications/push';
import { humanizeError } from '@/core/errors/userFacingErrors';
import type { MerchantStackParamList } from '@/navigation/types';
import {
  BRAND_COLORS,
  RADII,
  SPACING,
  STATUS_COLORS,
  SURFACE_DARK,
  TOUCH_TARGETS,
  TYPOGRAPHY,
} from '@zaff-it/shared/tokens';
import { PartnerComplianceFooter } from '@/shared/ui';

type Nav = NativeStackNavigationProp<MerchantStackParamList, 'LinkShop'>;

function mapClaimError(
  raw: string,
  t: ReturnType<typeof getTranslation>,
): { message: string; suggestRegister: boolean } {
  if (raw.includes('no_shop_for_phone')) {
    return { message: t.lsErrNoShop, suggestRegister: true };
  }
  if (raw.includes('already_claimed') || raw.includes('ambiguous_merchant')) {
    return { message: t.lsErrClaimed, suggestRegister: false };
  }
  if (raw.includes('no_verified_phone')) {
    return { message: t.lsErrPhone, suggestRegister: true };
  }
  return { message: humanizeError(new Error(raw), t.errorGeneric), suggestRegister: false };
}

export const LinkShopScreen: React.FC = () => {
  const navigation = useNavigation<Nav>();
  const language = useAppStore((s) => s.language);
  const setLanguage = useAppStore((s) => s.setLanguage);
  const phone = useAppStore((s) => s.phone);
  const setRole = useAppStore((s) => s.setRole);
  const setActivePersona = useAppStore((s) => s.setActivePersona);
  const signOutReset = useAppStore((s) => s.signOutReset);
  const { refresh } = useHeldRoles();
  const t = getTranslation(language);
  const surface = SURFACE_DARK;

  const [claiming, setClaiming] = useState(false);
  const [signingOut, setSigningOut] = useState(false);
  const [claimError, setClaimError] = useState<string | null>(null);
  const [highlightRegister, setHighlightRegister] = useState(false);

  const handleClaim = async () => {
    setClaimError(null);
    setHighlightRegister(false);
    if (!isSupabaseConfigured()) {
      setClaimError(t.offlineTitle);
      return;
    }
    setClaiming(true);
    try {
      const { error: rpcError } = await supabase.rpc('merchant_claim_account');
      if (rpcError) {
        const mapped = mapClaimError(rpcError.message, t);
        setClaimError(mapped.message);
        setHighlightRegister(mapped.suggestRegister);
        return;
      }
      await refresh();
      setRole('merchant');
      setActivePersona('merchant');
    } catch (e) {
      const msg = e instanceof Error ? e.message : t.errorGeneric;
      const mapped = mapClaimError(msg, t);
      setClaimError(mapped.message);
      setHighlightRegister(mapped.suggestRegister);
    } finally {
      setClaiming(false);
    }
  };

  const handleSignOut = async () => {
    setClaimError(null);
    setSigningOut(true);
    try {
      if (isSupabaseConfigured()) {
        await unregisterPushToken().catch(() => null);
        const { error } = await supabase.auth.signOut();
        if (error) {
          setClaimError(humanizeError(error, t.errorGeneric));
          registerPushToken().catch(() => null);
          return;
        }
      }
      signOutReset();
    } finally {
      setSigningOut(false);
    }
  };

  return (
    <SafeAreaView
      style={[styles.safe, { backgroundColor: surface.background }]}
      edges={['top', 'bottom']}
    >
      <ScrollView contentContainerStyle={styles.scroll} showsVerticalScrollIndicator={false}>
        <View style={styles.hero}>
          <ScreenBackChip
            fallback={() => {
              useAppStore.getState().setActivePersona('customer');
              useAppStore.getState().setRole('customer');
            }}
          />
          <View
            style={[
              styles.iconDisc,
              { backgroundColor: surface.surface2, borderColor: surface.border },
            ]}
          >
            <Ionicons name="storefront" size={30} color={BRAND_COLORS.goldenYellow} />
          </View>
          <Text style={[styles.title, { color: surface.textPrimary }]}>{t.lsTitle}</Text>
          <Text style={[styles.body, { color: surface.textSecondary }]}>{t.lsBody}</Text>
        </View>

        {phone ? (
          <View
            style={[
              styles.phoneCard,
              { backgroundColor: surface.surface1, borderColor: surface.border },
            ]}
          >
            <Text style={[styles.fieldLabel, { color: surface.textMuted }]}>{t.lsPhoneLabel}</Text>
            <View style={styles.phoneRow}>
              <Ionicons name="call-outline" size={16} color={BRAND_COLORS.goldenYellow} />
              <Text style={[styles.phoneText, { color: surface.textPrimary }]}>{phone}</Text>
            </View>
          </View>
        ) : null}

        {/* Door 1: Pre-seeded shop claim */}
        <View
          style={[styles.card, { backgroundColor: surface.surface1, borderColor: surface.border }]}
        >
          <Pressable
            onPress={() => void handleClaim()}
            disabled={claiming || signingOut}
            accessibilityState={{ disabled: claiming || signingOut }}
            accessibilityRole="button"
            accessibilityLabel={t.lsA11yClaim}
            style={({ pressed }) => [
              styles.primaryBtn,
              {
                backgroundColor: BRAND_COLORS.goldenYellow,
                opacity: claiming || pressed ? 0.85 : 1,
              },
            ]}
          >
            {claiming ? (
              <>
                <ActivityIndicator size="small" color={BRAND_COLORS.charcoalBlack} />
                <Text style={[styles.primaryText, { color: BRAND_COLORS.charcoalBlack }]}>
                  {t.lsLinking}
                </Text>
              </>
            ) : (
              <>
                <Ionicons name="link-outline" size={18} color={BRAND_COLORS.charcoalBlack} />
                <Text style={[styles.primaryText, { color: BRAND_COLORS.charcoalBlack }]}>
                  {t.lsCta}
                </Text>
              </>
            )}
          </Pressable>

          {claimError ? (
            <View style={[styles.errorBox, { backgroundColor: STATUS_COLORS.errorBgDark }]}>
              <Ionicons name="alert-circle" size={16} color={STATUS_COLORS.errorBright} />
              <Text style={[styles.errorText, { color: STATUS_COLORS.errorBright }]}>
                {claimError}
              </Text>
            </View>
          ) : null}
        </View>

        {/* Door 2: Self-serve shop registration */}
        <View
          style={[
            styles.card,
            {
              backgroundColor: surface.surface1,
              borderColor: highlightRegister ? BRAND_COLORS.goldenYellow : surface.border,
              borderWidth: highlightRegister ? 1.5 : 1,
            },
          ]}
        >
          <Text style={[styles.cardTitle, { color: surface.textPrimary }]}>{t.lsOrNewShop}</Text>
          <Text style={[styles.cardSub, { color: surface.textSecondary }]}>{t.lsRegisterHint}</Text>
          <Pressable
            onPress={() => navigation.navigate('MerchantRegister')}
            accessibilityRole="button"
            accessibilityLabel={t.lsA11yRegister}
            style={({ pressed }) => [
              styles.registerBtn,
              {
                backgroundColor: highlightRegister ? BRAND_COLORS.goldenYellow : surface.surface2,
                borderColor: highlightRegister ? BRAND_COLORS.goldenYellow : surface.borderStrong,
                opacity: pressed ? 0.85 : 1,
              },
            ]}
          >
            <Ionicons
              name="add-circle-outline"
              size={18}
              color={highlightRegister ? BRAND_COLORS.charcoalBlack : BRAND_COLORS.goldenYellow}
            />
            <Text
              style={[
                styles.registerText,
                {
                  color: highlightRegister ? BRAND_COLORS.charcoalBlack : surface.textPrimary,
                },
              ]}
            >
              {t.lsRegisterCta}
            </Text>
            <Ionicons
              name="arrow-forward"
              size={16}
              color={highlightRegister ? BRAND_COLORS.charcoalBlack : surface.textSecondary}
            />
          </Pressable>
        </View>

        {/* Language & Account footer */}
        <View
          style={[styles.card, { backgroundColor: surface.surface1, borderColor: surface.border }]}
        >
          <Text style={[styles.fieldLabel, { color: surface.textMuted }]}>
            {t.languageTitle.toUpperCase()}
          </Text>
          <View style={styles.langRow}>
            {LANGUAGE_ORDER.map((lang: AppLanguage) => {
              const active = language === lang;
              return (
                <Pressable
                  key={lang}
                  onPress={() => setLanguage(lang)}
                  accessibilityRole="button"
                  accessibilityState={{ selected: active }}
                  accessibilityLabel={LANGUAGE_LABELS[lang].native}
                  style={[
                    styles.langChip,
                    {
                      backgroundColor: active ? BRAND_COLORS.goldenYellow : surface.surface2,
                      borderColor: active ? BRAND_COLORS.goldenYellow : surface.border,
                    },
                  ]}
                >
                  <Text
                    style={[
                      styles.langText,
                      { color: active ? BRAND_COLORS.charcoalBlack : surface.textSecondary },
                    ]}
                  >
                    {LANGUAGE_LABELS[lang].native}
                  </Text>
                </Pressable>
              );
            })}
          </View>

          <Pressable
            onPress={() => void handleSignOut()}
            disabled={signingOut}
            accessibilityState={{ disabled: signingOut }}
            accessibilityRole="button"
            accessibilityLabel={t.lsA11ySignOut}
            style={[styles.signOutBtn, { borderColor: surface.borderStrong }]}
          >
            <Ionicons name="log-out-outline" size={17} color={STATUS_COLORS.errorBright} />
            <Text style={[styles.signOutText, { color: STATUS_COLORS.errorBright }]}>
              {t.lsSignOut}
            </Text>
          </Pressable>
        </View>

        <PartnerComplianceFooter mode="dark" />
        <Text style={[styles.footnote, { color: surface.textMuted }]}>{t.lsForCustomers}</Text>
      </ScrollView>
    </SafeAreaView>
  );
};

const styles = StyleSheet.create({
  safe: { flex: 1 },
  scroll: { padding: SPACING.screenPadding, gap: SPACING.md, paddingBottom: SPACING.xxxl },
  hero: { alignItems: 'center', paddingVertical: SPACING.md, gap: SPACING.sm },
  iconDisc: {
    width: 64,
    height: 64,
    borderRadius: RADII.xl,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  title: { ...TYPOGRAPHY.headlineLg, textAlign: 'center' },
  body: { ...TYPOGRAPHY.bodyMd, textAlign: 'center', lineHeight: 20, maxWidth: 320 },
  phoneCard: {
    borderRadius: RADII.lg,
    borderWidth: 1,
    padding: SPACING.md,
    gap: SPACING.xs,
  },
  fieldLabel: { ...TYPOGRAPHY.captionMin, fontWeight: '800', letterSpacing: 0.7 },
  phoneRow: { flexDirection: 'row', alignItems: 'center', gap: SPACING.xs },
  phoneText: { ...TYPOGRAPHY.titleMd, fontWeight: '700' },
  card: {
    borderRadius: RADII.lg,
    borderWidth: 1,
    padding: SPACING.lg,
    gap: SPACING.sm,
  },
  cardTitle: { ...TYPOGRAPHY.titleMd, fontWeight: '800' },
  cardSub: { ...TYPOGRAPHY.bodySm, lineHeight: 19 },
  primaryBtn: {
    minHeight: TOUCH_TARGETS.minSize + 2,
    borderRadius: RADII.md,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: SPACING.xs,
    paddingHorizontal: SPACING.md,
  },
  primaryText: { ...TYPOGRAPHY.titleMd, fontWeight: '800' },
  errorBox: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: SPACING.xs,
    borderRadius: RADII.md,
    padding: SPACING.sm,
  },
  errorText: { ...TYPOGRAPHY.bodySm, flex: 1, fontWeight: '600' },
  registerBtn: {
    minHeight: TOUCH_TARGETS.minSize + 2,
    borderRadius: RADII.md,
    borderWidth: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: SPACING.xs,
    paddingHorizontal: SPACING.md,
    marginTop: SPACING.xs,
  },
  registerText: { ...TYPOGRAPHY.titleMd, fontWeight: '800' },
  langRow: { flexDirection: 'row', flexWrap: 'wrap', gap: SPACING.xs, marginTop: 2 },
  langChip: {
    minHeight: TOUCH_TARGETS.minSize,
    paddingHorizontal: SPACING.md,
    borderRadius: RADII.md,
    borderWidth: 1,
    justifyContent: 'center',
    alignItems: 'center',
  },
  langText: { ...TYPOGRAPHY.labelMd, fontWeight: '700' },
  signOutBtn: {
    minHeight: TOUCH_TARGETS.minSize,
    borderRadius: RADII.md,
    borderWidth: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: SPACING.xs,
    marginTop: SPACING.sm,
  },
  signOutText: { ...TYPOGRAPHY.labelLg, fontWeight: '700' },
  footnote: { ...TYPOGRAPHY.captionMin, textAlign: 'center', marginTop: SPACING.xs },
});

export default LinkShopScreen;
