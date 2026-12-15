/**
 * The third door of the rider app.
 *
 * ```
 *  signed out / not onboarded   →  LoginOtpScreen
 *  signed in, holds 'rider'     →  RiderTabs
 *  signed in, no rider role     →  this screen
 * ```
 *
 * Without it the rider app had two doors and one of them was a loop: a signed-in
 * non-rider was sent back to `LoginOtpScreen`, which — because they were already
 * signed in — resolved straight back to itself. A rider who installed the APK
 * before an admin created their account could not even ask to be added.
 *
 * This screen is the ask. It files a `verification_requests` row of kind `rider`
 * through `submit_verification_request`; approving it in the admin console grants
 * the role (`admin_decide_verification` inserts into `user_roles`), and the
 * "check status" button re-reads both the request and `my_roles()`.
 *
 * ## What it deliberately does not do
 *
 * It does not grant anything, does not prompt for Aadhaar or PAN, and does not
 * claim the application was approved. Until an admin decides, the honest state is
 * "pending", and that is what it says.
 *
 * ## Copy
 *
 * Every string is a dictionary key (`ra*`), in all four locales — the rider
 * surface was closed in Pass 31 and a new screen does not reopen it.
 */
import React, { useCallback, useMemo, useState } from 'react';
import { ActivityIndicator, Pressable, ScrollView, TextInput, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import Ionicons from '@expo/vector-icons/Ionicons';
import { SURFACE_DARK } from '@zaff-it/shared/tokens';

import { Text } from '@/components/LocalizedText';
import { supabase, isSupabaseConfigured } from '@/core/api/supabase';
import { useHeldRoles } from '@/features/persona/useHeldRoles';
import { useRiderApplication, type SubmitError } from '@/features/rider/hooks/useRiderApplication';
import { useAppStore } from '@/store/useAppStore';
import { getTranslation, type TranslationKey } from '@/i18n';
import { ZaffMap } from '@/features/map/ZaffMap';
import { styles } from './RiderApplicationScreenStyles';

const ERROR_KEY: Record<SubmitError, TranslationKey> = {
  name: 'raErrName',
  phone: 'raErrPhone',
  already_pending: 'raErrPending',
  auth: 'raErrAuth',
  offline: 'raErrOffline',
  generic: 'raErrGeneric',
};

export const RiderApplicationScreen: React.FC = () => {
  const t = getTranslation(useAppStore((s) => s.language));
  const phone = useAppStore((s) => s.phone);
  const signOutReset = useAppStore((s) => s.signOutReset);
  const { refresh: refreshRoles } = useHeldRoles();
  const { status, load, reviewNote, submittedAt, submit, refresh } = useRiderApplication();

  const [name, setName] = useState('');
  const [vehicle, setVehicle] = useState('');
  const [dlLast4, setDlLast4] = useState('');
  const [busy, setBusy] = useState(false);
  const [errorKey, setErrorKey] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  const canSubmit = name.trim().length >= 2 && !busy;

  const onSubmit = useCallback(async () => {
    setBusy(true);
    setErrorKey(null);
    setNotice(null);
    const failure = await submit({
      name,
      vehicleNumber: vehicle || undefined,
      dlLast4: dlLast4 || undefined,
      city: 'Makrana',
    });
    setBusy(false);
    if (failure) {
      setErrorKey(ERROR_KEY[failure]);
      return;
    }
    setNotice(t.raSubmitted);
  }, [submit, name, vehicle, dlLast4, t.raSubmitted]);

  /**
   * Re-read the request **and** the held roles.
   *
   * `my_roles()` is what the app's gate actually reads, so a rider whose approval
   * landed while this screen was open walks straight into the tabs without
   * restarting the app. Two calls, both cheap, both idempotent.
   */
  const onCheckStatus = useCallback(async () => {
    setBusy(true);
    setErrorKey(null);
    setNotice(null);
    await Promise.all([refresh(), refreshRoles()]);
    setBusy(false);
    setNotice(t.raRefreshed);
  }, [refresh, refreshRoles, t.raRefreshed]);

  const onSignOut = useCallback(async () => {
    setBusy(true);
    setErrorKey(null);
    const { error: signOutError } = await supabase.auth.signOut();
    setBusy(false);
    if (signOutError) {
      /* Keep the session: a half-signed-out device is worse than a failed press. */
      setErrorKey('raSignOutFailed');
      return;
    }
    signOutReset();
  }, [signOutReset]);

  const submittedLabel = useMemo(() => {
    if (!submittedAt) return null;
    const when = new Date(submittedAt);
    if (Number.isNaN(when.getTime())) return null;
    return when.toLocaleDateString('en-IN', { day: '2-digit', month: 'short', year: 'numeric' });
  }, [submittedAt]);

  const errorText = errorKey ? t[errorKey as TranslationKey] : null;

  return (
    <SafeAreaView style={styles.safeArea} edges={['top', 'bottom']}>
      <ScrollView
        contentContainerStyle={styles.scroll}
        keyboardShouldPersistTaps="handled"
        showsVerticalScrollIndicator={false}
      >
        <View style={styles.hero}>
          <View style={styles.heroBadge}>
            <Ionicons name="bicycle" size={30} color={SURFACE_DARK.brandOnDark} />
          </View>
          <Text style={styles.heroTitle}>{t.raAppTitle}</Text>
          <Text style={styles.heroSub}>{t.raIntro}</Text>
        </View>

        {/* Which number is applying. Read from the session, never typed here. */}
        <View style={styles.card}>
          <Text style={styles.label}>{t.raPhoneLabel}</Text>
          <View style={styles.phoneRow}>
            <Ionicons name="call-outline" size={16} color={SURFACE_DARK.textMuted} />
            <Text style={styles.phoneText}>{phone ?? t.raPhoneMissing}</Text>
          </View>
          <Text style={styles.phoneHint}>{t.raPhoneHint}</Text>
        </View>

        {load === 'loading' ? (
          <View style={styles.center}>
            <ActivityIndicator color={SURFACE_DARK.brandOnDark} />
            <Text style={styles.cardBody}>{t.raCheckingStatus}</Text>
          </View>
        ) : null}

        {load === 'offline' || load === 'error' ? (
          <View style={styles.card}>
            <Text style={styles.cardTitle}>{t.raStatusTitle}</Text>
            <Text style={styles.cardBody}>
              {isSupabaseConfigured() ? t.raStatusBody : t.raStatusBodyOffline}
            </Text>
            <Pressable
              style={styles.secondary}
              onPress={() => void refresh()}
              accessibilityRole="button"
              accessibilityLabel={t.raA11yRecheck}
            >
              <Text style={styles.secondaryText}>{t.raRecheck}</Text>
            </Pressable>
          </View>
        ) : null}

        {load === 'ready' && status === 'pending' ? (
          <View style={styles.card}>
            <Text style={styles.cardTitle}>{t.raPendingTitle}</Text>
            <View style={styles.pendingRow}>
              <Ionicons name="time-outline" size={18} color={SURFACE_DARK.brandOnDark} />
              <Text style={styles.pendingText}>
                {submittedLabel
                  ? `${t.raSubmittedOn} ${submittedLabel} · ${t.raPendingBody}`
                  : t.raPendingBody}
              </Text>
            </View>
            <Pressable
              style={[styles.primary, busy && styles.primaryDisabled]}
              disabled={busy}
              onPress={() => void onCheckStatus()}
              accessibilityRole="button"
              accessibilityLabel={t.raA11yCheckStatus}
            >
              <Text style={styles.primaryText}>{busy ? t.raChecking : t.raCheckStatus}</Text>
            </Pressable>
          </View>
        ) : null}

        {load === 'ready' && status === 'rejected' ? (
          <View style={styles.card}>
            <Text style={styles.cardTitle}>{t.raRejectedTitle}</Text>
            {reviewNote ? <Text style={styles.error}>{reviewNote}</Text> : null}
            <Text style={styles.cardBody}>{t.raRejectedBody}</Text>
          </View>
        ) : null}

        {/* The form: shown when there is nothing pending and nothing approved. */}
        {load === 'ready' && (status === 'none' || status === 'rejected') ? (
          <View style={styles.card}>
            <Text style={styles.cardTitle}>{t.raFormTitle}</Text>

            <Text style={styles.label}>{t.raNameLabel}</Text>
            <TextInput
              style={styles.input}
              value={name}
              onChangeText={setName}
              placeholder={t.raNamePlaceholder}
              placeholderTextColor={SURFACE_DARK.textMuted}
              autoCapitalize="words"
              maxLength={80}
              accessibilityLabel={t.raA11yName}
            />

            <Text style={styles.label}>{t.raVehicleLabel}</Text>
            <TextInput
              style={styles.input}
              value={vehicle}
              onChangeText={setVehicle}
              placeholder={t.raVehiclePlaceholder}
              placeholderTextColor={SURFACE_DARK.textMuted}
              autoCapitalize="characters"
              maxLength={16}
              accessibilityLabel={t.raA11yVehicle}
            />

            <Text style={styles.label}>{t.raDlLabel}</Text>
            <TextInput
              style={styles.input}
              value={dlLast4}
              onChangeText={setDlLast4}
              placeholder={t.raDlPlaceholder}
              placeholderTextColor={SURFACE_DARK.textMuted}
              autoCapitalize="characters"
              maxLength={4}
              accessibilityLabel={t.raA11yDl}
            />
            <Text style={styles.phoneHint}>{t.raDlHint}</Text>

            <Pressable
              style={[styles.primary, !canSubmit && styles.primaryDisabled]}
              disabled={!canSubmit}
              onPress={() => void onSubmit()}
              accessibilityRole="button"
              accessibilityLabel={t.raA11yApply}
            >
              <Text style={styles.primaryText}>{busy ? t.raApplying : t.raApply}</Text>
            </Pressable>
          </View>
        ) : null}

        {errorText ? <Text style={styles.error}>{errorText}</Text> : null}
        {notice ? <Text style={styles.success}>{notice}</Text> : null}

        {/*
          The area, beside the words. A rider deciding whether to apply wants to
          know how far the work goes before reading a form — and this is the same
          component the task map uses, so it cannot drift.
        */}
        <View style={styles.areaCard}>
          <View style={styles.areaText}>
            <Text style={styles.cardTitle}>{t.raAreaTitle}</Text>
            <Text style={styles.cardBody}>{t.raAreaBody}</Text>
          </View>
          <ZaffMap
            points={[]}
            towns
            compact
            height={116}
            style={styles.areaMap}
            unavailableLabel={t.raStatusBodyOffline}
          />
        </View>

        <View style={styles.card}>
          <Text style={styles.cardTitle}>{t.raStepsTitle}</Text>
          <View style={styles.steps}>
            {[t.raStep1, t.raStep2, t.raStep3].map((step, index) => (
              <View key={step} style={styles.stepRow}>
                <Text style={styles.stepNum}>{index + 1}</Text>
                <Text style={styles.stepText}>{step}</Text>
              </View>
            ))}
          </View>
        </View>

        <Pressable
          style={styles.secondary}
          onPress={() => void onSignOut()}
          disabled={busy}
          accessibilityRole="button"
          accessibilityLabel={t.raA11ySignOut}
        >
          <Text style={styles.secondaryText}>{t.raSignOut}</Text>
        </Pressable>
      </ScrollView>
    </SafeAreaView>
  );
};

export default RiderApplicationScreen;
