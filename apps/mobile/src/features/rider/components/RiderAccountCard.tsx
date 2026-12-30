/**
 * RiderAccountCard — 4-language selector + Sign Out for the Rider app.
 *
 * Keeps variant isolation intact (zero merchant/customer imports) while ensuring
 * approved riders can switch between EN / HI / Hinglish / Marwari or sign out.
 */
import React, { useState } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';
import Ionicons from '@expo/vector-icons/Ionicons';

import { Text } from '@/components/LocalizedText';
import { getTranslation } from '@/i18n';
import { LANGUAGE_LABELS, LANGUAGE_ORDER, type AppLanguage } from '@/i18n/types';
import { useAppStore } from '@/store/useAppStore';
import { isSupabaseConfigured, supabase } from '@/core/api/supabase';
import { registerPushToken, unregisterPushToken } from '@/integrations/notifications/push';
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

export const RiderAccountCard: React.FC = () => {
  const language = useAppStore((s) => s.language);
  const setLanguage = useAppStore((s) => s.setLanguage);
  const phone = useAppStore((s) => s.phone);
  const signOutReset = useAppStore((s) => s.signOutReset);
  const t = getTranslation(language);
  const surface = SURFACE_DARK;

  const [signingOut, setSigningOut] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const handleSignOut = async () => {
    setErrorMsg(null);
    setSigningOut(true);
    try {
      if (isSupabaseConfigured()) {
        await unregisterPushToken().catch(() => null);
        const { error } = await supabase.auth.signOut();
        if (error) {
          setErrorMsg(t.raSignOutFailed);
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
    <View style={{ gap: SPACING.md }}>
      <View
        style={[styles.card, { backgroundColor: surface.surface1, borderColor: surface.border }]}
      >
        <Text style={[styles.title, { color: surface.textPrimary }]}>{t.rkSignOutTitle}</Text>
        {phone ? <Text style={[styles.sub, { color: surface.textMuted }]}>{phone}</Text> : null}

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
                style={({ pressed }) => [
                  styles.langChip,
                  {
                    backgroundColor: active ? BRAND_COLORS.goldenYellow : surface.surface2,
                    borderColor: active ? BRAND_COLORS.goldenYellow : surface.border,
                    opacity: pressed ? 0.78 : 1,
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

        {errorMsg ? (
          <Text style={[styles.errText, { color: STATUS_COLORS.errorBright }]}>{errorMsg}</Text>
        ) : null}

        <Pressable
          onPress={() => void handleSignOut()}
          disabled={signingOut}
          accessibilityState={{ disabled: signingOut }}
          accessibilityRole="button"
          accessibilityLabel={t.raA11ySignOut}
          style={({ pressed }) => [
            styles.signOutBtn,
            { borderColor: surface.borderStrong, opacity: signingOut ? 0.6 : pressed ? 0.75 : 1 },
          ]}
        >
          <Ionicons name="log-out-outline" size={17} color={STATUS_COLORS.errorBright} />
          <Text style={[styles.signOutText, { color: STATUS_COLORS.errorBright }]}>
            {t.raSignOut}
          </Text>
        </Pressable>
      </View>

      <PartnerComplianceFooter mode="dark" />
    </View>
  );
};

const styles = StyleSheet.create({
  card: {
    borderRadius: RADII.lg,
    borderWidth: 1,
    padding: SPACING.md,
    gap: SPACING.sm,
  },
  title: { ...TYPOGRAPHY.titleMd, fontWeight: '800' },
  sub: { ...TYPOGRAPHY.captionMin },
  langRow: { flexDirection: 'row', flexWrap: 'wrap', gap: SPACING.xs },
  langChip: {
    minHeight: TOUCH_TARGETS.minSize,
    paddingHorizontal: SPACING.md,
    borderRadius: RADII.md,
    borderWidth: 1,
    justifyContent: 'center',
    alignItems: 'center',
  },
  langText: { ...TYPOGRAPHY.labelMd, fontWeight: '700' },
  errText: { ...TYPOGRAPHY.captionMin },
  signOutBtn: {
    minHeight: TOUCH_TARGETS.minSize,
    borderRadius: RADII.md,
    borderWidth: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: SPACING.xs,
    marginTop: SPACING.xs,
  },
  signOutText: { ...TYPOGRAPHY.labelLg, fontWeight: '700' },
});
