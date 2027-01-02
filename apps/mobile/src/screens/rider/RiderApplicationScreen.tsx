/**
 * Rider Application — shown when signed in without the `rider` role.
 *
 * Collects masked partner details (Name, Vehicle Type, Zone, Vehicle No.,
 * DL last-4, optional Aadhaar last-4 & Payout UPI VPA), submits via
 * `submit_verification_request('rider')`, tracks status (`pending`/`rejected`),
 * refreshes both application state and `my_roles()` on check status, and offers
 * 4-language switching + clean sign-out.
 */
import React, { useEffect, useState } from 'react';
import { ActivityIndicator, Pressable, ScrollView, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useNavigation } from '@react-navigation/native';
import { ScreenBackChip } from '@/components/Chrome';
import Ionicons from '@expo/vector-icons/Ionicons';

import { Text, TextInput } from '@/components/LocalizedText';
import { ZaffMap } from '@/features/map/ZaffMap';
import { getTranslation } from '@/i18n';
import { LANGUAGE_LABELS, LANGUAGE_ORDER, type AppLanguage } from '@/i18n/types';
import { useAppStore } from '@/store/useAppStore';
import { APP_VARIANT } from '@/core/config/variant';
import { isSupabaseConfigured, supabase } from '@/core/api/supabase';
import { useHeldRoles } from '@/features/persona/useHeldRoles';
import { registerPushToken, unregisterPushToken } from '@/integrations/notifications/push';
import { useRiderApplication, type SubmitError } from '@/features/rider/hooks/useRiderApplication';
import { PartnerComplianceFooter } from '@/shared/ui';
import { BRAND_COLORS, STATUS_COLORS, SURFACE_DARK } from '@zaff-it/shared/tokens';

import { styles } from './RiderApplicationScreenStyles';

const FALLBACK_ZONES = ['Makrana Central', 'Borawar', 'Makrana Industrial'] as const;

function submitErrorText(reason: SubmitError, t: ReturnType<typeof getTranslation>): string {
  switch (reason) {
    case 'name':
      return t.raErrName;
    case 'phone':
      return t.raErrPhone;
    case 'pending':
      return t.raErrPending;
    case 'auth':
      return t.raErrAuth;
    case 'offline':
      return t.raErrOffline;
    case 'aadhaar':
      return t.raErrAadhaar;
    default:
      return t.raErrGeneric;
  }
}

export const RiderApplicationScreen: React.FC = () => {
  const language = useAppStore((s) => s.language);
  const setLanguage = useAppStore((s) => s.setLanguage);
  const phone = useAppStore((s) => s.phone);
  const signOutReset = useAppStore((s) => s.signOutReset);
  const { refresh: refreshRoles } = useHeldRoles();
  const t = getTranslation(language);
  const navigation = useNavigation<any>();

  const { status, load, reviewNote, submittedAt, submit, refresh } = useRiderApplication();

  const [zones, setZones] = useState<readonly string[]>(FALLBACK_ZONES);
  const [fullName, setFullName] = useState('');
  const [vehicleType, setVehicleType] = useState<string>(t.raVehicleBike);
  const [zone, setZone] = useState<string>(FALLBACK_ZONES[0]);
  const [vehicleNumber, setVehicleNumber] = useState('');
  const [dlLast4, setDlLast4] = useState('');
  const [aadhaarLast4, setAadhaarLast4] = useState('');
  const [upiId, setUpiId] = useState('');

  const [submitting, setSubmitting] = useState(false);
  const [checking, setChecking] = useState(false);
  const [signingOut, setSigningOut] = useState(false);
  const [feedback, setFeedback] = useState<{ ok: boolean; text: string } | null>(null);

  useEffect(() => {
    if (!isSupabaseConfigured()) return;
    let active = true;
    void (async () => {
      try {
        const { data } = await supabase
          .from('service_zones')
          .select('name')
          .eq('is_active', true)
          .order('name', { ascending: true });
        if (!active || !Array.isArray(data)) return;
        const names = data
          .map((row) => (row as { name?: unknown }).name)
          .filter((n): n is string => typeof n === 'string' && n.trim().length > 0);
        if (names.length > 0) {
          setZones(names);
          setZone((prev) => (names.includes(prev) ? prev : names[0]));
        }
      } catch {
        // Keep FALLBACK_ZONES offline
      }
    })();
    return () => {
      active = false;
    };
  }, []);

  useEffect(() => {
    if (status === 'approved') {
      void refreshRoles();
    }
  }, [refreshRoles, status]);

  const handleApply = async () => {
    setFeedback(null);
    setSubmitting(true);
    const res = await submit({
      fullName,
      vehicleType,
      vehicleNumber,
      dlLast4,
      aadhaarLast4,
      upiId,
      zone,
    });
    setSubmitting(false);
    if (res.ok) {
      setFeedback({ ok: true, text: t.raSubmitted });
    } else {
      setFeedback({ ok: false, text: submitErrorText(res.reason, t) });
    }
  };

  const handleCheckStatus = async () => {
    setFeedback(null);
    setChecking(true);
    await Promise.all([refresh(), refreshRoles()]);
    setChecking(false);
    setFeedback({ ok: true, text: t.raRefreshed });
  };

  const handleSignOut = async () => {
    setFeedback(null);
    setSigningOut(true);
    try {
      if (isSupabaseConfigured()) {
        await unregisterPushToken().catch(() => null);
        const { error } = await supabase.auth.signOut();
        if (error) {
          setFeedback({ ok: false, text: t.raSignOutFailed });
          registerPushToken().catch(() => null);
          return;
        }
      }
      signOutReset();
    } finally {
      setSigningOut(false);
    }
  };

  const submittedDate = submittedAt
    ? new Date(submittedAt).toLocaleDateString('en-IN', {
        day: 'numeric',
        month: 'short',
        year: 'numeric',
      })
    : null;

  return (
    <SafeAreaView style={styles.safeArea} edges={['top', 'bottom']}>
      <ScrollView contentContainerStyle={styles.scroll} keyboardShouldPersistTaps="handled">
        <View style={styles.hero}>
          {navigation.canGoBack() || APP_VARIANT !== 'rider' ? (
            <ScreenBackChip
              fallback={() => {
                useAppStore.getState().setActivePersona('customer');
                useAppStore.getState().setRole('customer');
                navigation.getParent()?.navigate('HomeTab');
              }}
            />
          ) : null}
          <View style={styles.heroBadge}>
            <Ionicons name="bicycle" size={30} color={BRAND_COLORS.goldenYellow} />
          </View>
          <Text style={styles.label}>{t.raAppTitle}</Text>
          <Text style={styles.heroTitle}>{t.raFormTitle}</Text>
          <Text style={styles.heroSub}>{t.raIntro}</Text>
        </View>

        <View style={styles.card}>
          <Text style={styles.label}>{t.raPhoneLabel}</Text>
          <View style={styles.phoneRow}>
            <Ionicons name="call-outline" size={16} color={BRAND_COLORS.goldenYellow} />
            <Text style={styles.phoneText}>{phone ?? t.raPhoneMissing}</Text>
          </View>
          <Text style={styles.phoneHint}>{t.raPhoneHint}</Text>
        </View>

        {load === 'loading' ? (
          <View style={[styles.card, styles.center]}>
            <ActivityIndicator color={BRAND_COLORS.goldenYellow} />
            <Text style={styles.cardBody}>{t.raCheckingStatus}</Text>
          </View>
        ) : load === 'error' || load === 'offline' ? (
          <View style={styles.card}>
            <Text style={styles.cardTitle}>{t.raStatusTitle}</Text>
            <Text style={styles.cardBody}>
              {load === 'offline' ? t.raStatusBodyOffline : t.raStatusBody}
            </Text>
            <Pressable
              onPress={() => void handleCheckStatus()}
              accessibilityRole="button"
              accessibilityLabel={t.raA11yRecheck}
              style={styles.secondary}
            >
              <Text style={styles.secondaryText}>{t.raRecheck}</Text>
            </Pressable>
          </View>
        ) : status === 'pending' ? (
          <View style={styles.card}>
            <Text style={styles.cardTitle}>{t.raPendingTitle}</Text>
            <View style={styles.pendingRow}>
              <Ionicons name="time-outline" size={20} color={STATUS_COLORS.warningBright} />
              <Text style={styles.pendingText}>{t.raPendingBody}</Text>
            </View>
            {submittedDate ? (
              <Text style={styles.cardBody}>
                {t.raSubmittedOn}: {submittedDate}
              </Text>
            ) : null}
            <Pressable
              onPress={() => void handleCheckStatus()}
              disabled={checking}
              accessibilityState={{ disabled: checking, busy: checking }}
              accessibilityRole="button"
              accessibilityLabel={t.raA11yCheckStatus}
              style={[styles.primary, checking && styles.primaryDisabled]}
            >
              <Text style={styles.primaryText}>{checking ? t.raChecking : t.raCheckStatus}</Text>
            </Pressable>
          </View>
        ) : (
          <View style={styles.card}>
            {status === 'rejected' ? (
              <View style={styles.pendingRow}>
                <Ionicons name="close-circle" size={20} color={STATUS_COLORS.errorBright} />
                <View style={{ flex: 1, gap: 2 }}>
                  <Text style={styles.cardTitle}>{t.raRejectedTitle}</Text>
                  <Text style={styles.cardBody}>{reviewNote ?? t.raRejectedBody}</Text>
                </View>
              </View>
            ) : null}

            <Text style={styles.label}>{t.raNameLabel}</Text>
            <TextInput
              value={fullName}
              onChangeText={setFullName}
              placeholder={t.raNamePlaceholder}
              placeholderTextColor={SURFACE_DARK.textMuted}
              accessibilityLabel={t.raA11yName}
              style={styles.input}
            />

            <Text style={styles.label}>{t.raVehicleTypeLabel}</Text>
            <View style={styles.chipRow}>
              {[t.raVehicleBike, t.raVehicleEv, t.raVehicleAuto].map((vt) => {
                const selected = vehicleType === vt;
                return (
                  <Pressable
                    key={vt}
                    onPress={() => setVehicleType(vt)}
                    accessibilityRole="button"
                    accessibilityState={{ selected }}
                    accessibilityLabel={vt}
                    style={[styles.chip, selected && styles.chipActive]}
                  >
                    <Text style={[styles.chipText, selected && styles.chipTextActive]}>{vt}</Text>
                  </Pressable>
                );
              })}
            </View>

            <Text style={styles.label}>{t.raZoneLabel}</Text>
            <View style={styles.chipRow}>
              {zones.map((z) => {
                const selected = zone === z;
                return (
                  <Pressable
                    key={z}
                    onPress={() => setZone(z)}
                    accessibilityRole="button"
                    accessibilityState={{ selected }}
                    accessibilityLabel={z}
                    style={[styles.chip, selected && styles.chipActive]}
                  >
                    <Text style={[styles.chipText, selected && styles.chipTextActive]}>{z}</Text>
                  </Pressable>
                );
              })}
            </View>

            <Text style={styles.label}>{t.raVehicleLabel}</Text>
            <TextInput
              value={vehicleNumber}
              onChangeText={(txt) => setVehicleNumber(txt.toUpperCase())}
              placeholder={t.raVehiclePlaceholder}
              placeholderTextColor={SURFACE_DARK.textMuted}
              autoCapitalize="characters"
              accessibilityLabel={t.raA11yVehicle}
              style={styles.input}
            />

            <View style={styles.row}>
              <View style={styles.col}>
                <Text style={styles.label}>{t.raDlLabel}</Text>
                <TextInput
                  value={dlLast4}
                  onChangeText={(txt) =>
                    setDlLast4(
                      txt
                        .toUpperCase()
                        .replace(/[^A-Z0-9]/g, '')
                        .slice(0, 4),
                    )
                  }
                  placeholder={t.raDlPlaceholder}
                  placeholderTextColor={SURFACE_DARK.textMuted}
                  autoCapitalize="characters"
                  maxLength={4}
                  accessibilityLabel={t.raA11yDl}
                  style={styles.input}
                />
              </View>
              <View style={styles.col}>
                <Text style={styles.label}>{t.raAadhaarLabel}</Text>
                <TextInput
                  value={aadhaarLast4}
                  onChangeText={(txt) => setAadhaarLast4(txt.replace(/\D/g, '').slice(0, 4))}
                  placeholder={t.raAadhaarPlaceholder}
                  placeholderTextColor={SURFACE_DARK.textMuted}
                  keyboardType="number-pad"
                  maxLength={4}
                  accessibilityLabel={t.raAadhaarLabel}
                  style={styles.input}
                />
              </View>
            </View>

            <Text style={styles.label}>{t.raUpiLabel}</Text>
            <TextInput
              value={upiId}
              onChangeText={setUpiId}
              placeholder={t.raUpiPlaceholder}
              placeholderTextColor={SURFACE_DARK.textMuted}
              autoCapitalize="none"
              accessibilityLabel={t.raUpiLabel}
              style={styles.input}
            />

            <Text style={styles.phoneHint}>{t.raDlHint}</Text>

            <Pressable
              onPress={() => void handleApply()}
              disabled={submitting}
              accessibilityState={{ disabled: submitting, busy: submitting }}
              accessibilityRole="button"
              accessibilityLabel={t.raA11yApply}
              style={[styles.primary, submitting && styles.primaryDisabled]}
            >
              <Text style={styles.primaryText}>{submitting ? t.raApplying : t.raApply}</Text>
            </Pressable>
          </View>
        )}

        {feedback ? (
          <View style={styles.card}>
            <Text style={feedback.ok ? styles.success : styles.error}>{feedback.text}</Text>
          </View>
        ) : null}

        <View style={styles.areaCard}>
          <View style={styles.areaText}>
            <Text style={styles.cardTitle}>{t.raAreaTitle}</Text>
            <Text style={styles.cardBody}>{t.raAreaBody}</Text>
          </View>
          <ZaffMap points={[]} towns compact height={116} style={styles.areaMap} />
        </View>

        <View style={styles.card}>
          <Text style={styles.cardTitle}>{t.raStepsTitle}</Text>
          <View style={styles.steps}>
            {[t.raStep1, t.raStep2, t.raStep3].map((step, idx) => (
              <View key={step} style={styles.stepRow}>
                <Text style={styles.stepNum}>{idx + 1}</Text>
                <Text style={styles.stepText}>{step}</Text>
              </View>
            ))}
          </View>
        </View>

        <View style={styles.card}>
          <Text style={styles.label}>{t.rkSignOutTitle}</Text>
          <View style={styles.chipRow}>
            {LANGUAGE_ORDER.map((lang: AppLanguage) => {
              const active = language === lang;
              return (
                <Pressable
                  key={lang}
                  onPress={() => setLanguage(lang)}
                  accessibilityRole="button"
                  accessibilityState={{ selected: active }}
                  accessibilityLabel={LANGUAGE_LABELS[lang].native}
                  style={[styles.chip, active && styles.chipActive]}
                >
                  <Text style={[styles.chipText, active && styles.chipTextActive]}>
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
            accessibilityLabel={t.raA11ySignOut}
            style={styles.secondary}
          >
            <Text style={styles.secondaryText}>{t.raSignOut}</Text>
          </Pressable>
        </View>

        <PartnerComplianceFooter mode="dark" />
      </ScrollView>
    </SafeAreaView>
  );
};

export default RiderApplicationScreen;
