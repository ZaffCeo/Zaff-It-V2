/**
 * LoginOtpScreen — PREMIUM v3 (Nov 2026 redesign).
 *
 * Design refs (2025/26 mobile auth patterns):
 *  - True 6-box OTP input: per-box focus, auto-advance, backspace-nav,
 *    paste/SMS-autofill distribution, AUTO-SUBMIT on the 6th digit.
 *  - Resend link disabled 30s with visible countdown.
 *  - Cinematic dark hero with brand art + trust chips (Blinkit-class).
 *
 * Auth logic (unchanged, honest channels):
 *  - 'demo'    = Demo OTP (code shown on screen; Indian SMS gateway baad me)
 *  - 'supabase'= Supabase native SMS (EXPO_PUBLIC_DEMO_OTP=false + gateway)
 */
import React, { useEffect, useRef, useState } from 'react';
import {
  Image,
  KeyboardAvoidingView,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { LinearGradient } from 'expo-linear-gradient';
import { Ionicons } from '@expo/vector-icons';
import {
  BRAND_COLORS,
  RADII,
  SPACING,
  SURFACE_DARK,
  SURFACE_LIGHT,
  TOUCH_TARGETS,
} from '@zaff-it/shared/tokens';
import { useNavigation } from '@react-navigation/native';
import type { NativeStackNavigationProp } from '@react-navigation/native-stack';
import type { RootStackParamList } from '@/navigation/RootNavigator';
import { useAppStore, type UserRole } from '@/store/useAppStore';
import { getTranslation } from '@/i18n/translations';
import { isSupabaseConfigured, supabase } from '@/services/supabase';
import {
  DEMO_OTP_ENABLED,
  DEMO_LOGIN_PHONE,
  DEMO_LOGIN_OTP,
  DEMO_LOGIN_EMAIL,
  DEMO_LOGIN_PASSWORD,
  activeOtpChannelLabel,
  generateDemoOtp,
} from '@/services/otpAuth';
import { ErrorRetryBanner, PrimaryButton } from '@/components/StateViews';

export const LoginOtpScreen: React.FC = () => {
  const language = useAppStore((s) => s.language);
  const colorScheme = useAppStore((s) => s.colorScheme);
  const setSession = useAppStore((s) => s.setSession);
  const navigation = useNavigation<NativeStackNavigationProp<RootStackParamList>>();
  const t = getTranslation(language);
  const surface = colorScheme === 'dark' ? SURFACE_DARK : SURFACE_LIGHT;

  const [phoneDigits, setPhoneDigits] = useState('');
  const [step, setStep] = useState<'phone' | 'otp'>('phone');
  const [loading, setLoading] = useState(false);
  const [resendIn, setResendIn] = useState(0);
  // Auth channels (Twilio/Firebase removed — founder decision 2026-11-28):
  // 'demo'    = Demo OTP (code shown on screen; Indian SMS gateway baad me)
  // 'supabase'= Supabase native SMS (goes live with EXPO_PUBLIC_DEMO_OTP=false
  //             after the Indian gateway is configured in Supabase Auth)
  const [authMode, setAuthMode] = useState<'demo' | 'supabase'>(
    DEMO_OTP_ENABLED ? 'demo' : 'supabase',
  );
  const [demoCode, setDemoCode] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [phoneFocused, setPhoneFocused] = useState(false);

  // 6-box OTP: per-box focus tracking. Slots keep POSITIONAL gaps — joining
  // away empties made box-3 delete shift digits 4-6 left (CR major fix).
  const otpRefs = useRef<Array<TextInput | null>>([]);
  const [otpBoxFocus, setOtpBoxFocus] = useState<number>(-1);
  const [otpSlots, setOtpSlots] = useState<string[]>(() => Array<string>(6).fill(''));
  // Last code auto-submitted — a rejected wrong code stays remembered, so
  // correcting any digit (without deleting) re-arms auto-verify (CR minor fix).
  const lastSubmittedRef = useRef<string | null>(null);
  // Last physical digit keypress ({ch, t}) — distinguishes an in-place
  // correction ("9" typed over "3" arrives as "39") from a PASTE, whose input
  // event has NO preceding digit keydown. Prefix-matching alone misclassified
  // a "23" paste into a "2…" slot (CR round-4).
  const lastDigitKeyRef = useRef<{ ch: string; t: number } | null>(null);

  const otpJoined = otpSlots.every(Boolean) ? otpSlots.join('') : '';
  const isOtpValid = otpJoined.length === 6;

  const tryAutoSubmit = (slots: string[]) => {
    const code = slots.every(Boolean) ? slots.join('') : '';
    if (code.length === 6 && code !== lastSubmittedRef.current && !loading) {
      lastSubmittedRef.current = code;
      handleVerifyOtp(code);
    }
  };

  const normalizedPhone = `+91${phoneDigits.replace(/\D/g, '').slice(0, 10)}`;
  const isPhoneValid = phoneDigits.replace(/\D/g, '').length === 10;

  useEffect(() => {
    if (resendIn <= 0) return;
    const id = setInterval(() => setResendIn((s) => (s <= 1 ? 0 : s - 1)), 1000);
    return () => clearInterval(id);
  }, [resendIn]);

  const handleSendOtp = async () => {
    setErrorMsg(null);
    if (!isPhoneValid) {
      setErrorMsg(t.invalidPhoneError);
      return;
    }

    // Demo OTP — Indian SMS gateway baad me; abhi code screen par dikhta hai.
    // Founder demo account (0000000000): FIXED code 123456 — same har baar.
    if (DEMO_OTP_ENABLED) {
      const code = phoneDigits === DEMO_LOGIN_PHONE ? DEMO_LOGIN_OTP : generateDemoOtp();
      setDemoCode(code);
      setOtpSlots(Array<string>(6).fill(''));
      lastSubmittedRef.current = null;
      setAuthMode('demo');
      setResendIn(30);
      setErrorMsg(null);
      setStep('otp');
      return;
    }

    // Real path — Supabase native SMS (Indian gateway configured).
    if (!isSupabaseConfigured()) {
      setErrorMsg('Backend configured nahi hai — EXPO_PUBLIC_SUPABASE_URL set karo.');
      return;
    }
    setAuthMode('supabase');
    setResendIn(60); // server-side OTP resend windows (Supabase) + client spam guard
    setLoading(true);
    try {
      const { error } = await supabase.auth.signInWithOtp({
        phone: normalizedPhone,
      });
      if (error) {
        setErrorMsg(error.message);
        return;
      }
      setOtpSlots(Array<string>(6).fill(''));
      lastSubmittedRef.current = null;
      setStep('otp');
    } catch {
      setErrorMsg(t.errorGeneric);
    } finally {
      setLoading(false);
    }
  };

  const handleVerifyOtp = async (overrideOtp?: unknown) => {
    setErrorMsg(null);
    const code = (typeof overrideOtp === 'string' ? overrideOtp : otpJoined).trim();
    if (code.length !== 6) {
      setErrorMsg(t.invalidOtpError);
      return;
    }

    // Demo path: local code match -> session. AUD-LOW-6: demo role switch
    // allowed ONLY in development builds — never EXPO_PUBLIC_ENV=production.
    if (authMode === 'demo') {
      if (code !== demoCode) {
        setErrorMsg(t.invalidOtpError);
        return;
      }
      // Founder demo account: backend configured ho to REAL demo user me
      // sign-in karo (orders/wallet end-to-end chalenge). Account missing
      // ho to neeche wala local dev-session fallback hi chal jata hai.
      if (isSupabaseConfigured()) {
        setLoading(true);
        try {
          const { data, error } = await supabase.auth.signInWithPassword({
            email: DEMO_LOGIN_EMAIL,
            password: DEMO_LOGIN_PASSWORD,
          });
          if (!error && data.user) {
            setSession(data.user.id, `+91${DEMO_LOGIN_PHONE}`, 'customer');
            return;
          }
        } catch {
          // fall through to the local dev session below
        } finally {
          setLoading(false);
        }
      }
      let demoRole: UserRole | null = null;
      const isDevelopmentEnv = process.env.EXPO_PUBLIC_ENV !== 'production';
      if (isDevelopmentEnv && typeof window !== 'undefined') {
        // Role comes from ?role=<x> OR path deep-link /admin /merchant /rider
        // (the web admin tower entry: zaff-it.../admin).
        const param =
          new URLSearchParams(window.location.search).get('role') ??
          window.location.pathname.match(/^\/(merchant|rider|admin)\b/i)?.[1]?.toLowerCase() ??
          null;
        if (param === 'merchant' || param === 'rider' || param === 'admin') {
          demoRole = param;
        }
      }
      const role: UserRole = demoRole ?? 'customer';
      setSession(`dev-${role}-makrana`, normalizedPhone, role, { allowNonUuid: true });
      return;
    }

    // Real path: Supabase SMS verify.
    if (!isSupabaseConfigured()) {
      setErrorMsg('Backend configured nahi hai — EXPO_PUBLIC_SUPABASE_URL set karo.');
      return;
    }

    setLoading(true);
    try {
      const { data, error } = await supabase.auth.verifyOtp({
        phone: normalizedPhone,
        token: code,
        type: 'sms',
      });
      if (error) {
        setErrorMsg(error.message);
        return;
      }
      const user = data.user;
      if (user) {
        const metaRole = user.app_metadata?.role as UserRole | undefined;
        setSession(user.id, user.phone ?? normalizedPhone, metaRole ?? 'customer');
      }
    } catch {
      setErrorMsg(t.errorGeneric);
    } finally {
      setLoading(false);
    }
  };

  /**
   * Per-box OTP change handler.
   * - single digit: set slot `index`, focus next
   * - multi-char (paste / SMS autofill — allowed on ANY box via maxLength 6):
   *   distribute from that box, focus the last filled box
   * - auto-submit once all six slots are in AND the code differs from the
   *   last submitted one (rejected wrong code → correction re-arms verify)
   */
  const handleBoxChange = (index: number, raw: string) => {
    const digits = raw.replace(/\D/g, '');
    const next = [...otpSlots];
    if (digits.length === 0) {
      // deletion inside a filled box — keep later slots in place
      next[index] = '';
      setOtpSlots(next);
      return;
    }
    if (digits.length === 1) {
      next[index] = digits;
      setOtpSlots(next);
      if (index < 5) otpRefs.current[index + 1]?.focus();
      tryAutoSubmit(next);
      return;
    }
    // In-place correction: RN onChangeText returns the RESULTING text, so
    // typing 9 over slot value 3 arrives as "39". Classify as correction ONLY
    // when a matching digit KEYDOWN just preceded the input event — soft
    // keyboards (the login use case) always emit it; a paste never does.
    const lastKey = lastDigitKeyRef.current;
    lastDigitKeyRef.current = null;
    if (
      digits.length === 2 &&
      lastKey !== null &&
      lastKey.ch === digits[1] &&
      Date.now() - lastKey.t < 120
    ) {
      next[index] = digits[1];
      setOtpSlots(next);
      tryAutoSubmit(next);
      return;
    }
    // paste / autofill: distribute from the current box
    const chars = digits.slice(0, 6 - index).split('');
    for (let k = 0; k < chars.length; k++) next[index + k] = chars[k];
    // Ambiguous event (multi-char over filled content with NO keydown —
    // Android hardware keyboards skip onKeyPress) can render a shifted code;
    // NEVER auto-submit that. Empty-region pastes / SMS autofill stay
    // auto-verify.
    const overwritesFilled = digits.length > 1 && otpSlots.slice(index + 1).some(Boolean);
    setOtpSlots(next);
    const lastFilled = Math.min(index + chars.length - 1, 5);
    otpRefs.current[lastFilled]?.blur();
    if (!overwritesFilled) tryAutoSubmit(next);
  };

  const handleBoxKey = (index: number, key: string) => {
    if (/^[0-9]$/.test(key)) {
      lastDigitKeyRef.current = { ch: key, t: Date.now() };
      return;
    }
    if (key !== 'Backspace') return;
    const next = [...otpSlots];
    if (next[index]) {
      next[index] = '';
      setOtpSlots(next);
      return;
    }
    if (index > 0) {
      next[index - 1] = '';
      setOtpSlots(next);
      otpRefs.current[index - 1]?.focus();
    }
  };

  const goToPhoneStep = () => {
    setStep('phone');
    setOtpSlots(Array<string>(6).fill(''));
    lastSubmittedRef.current = null;
    setDemoCode(null);
    setErrorMsg(null);
  };

  const fillOtp = (code: string) => {
    setOtpSlots(code.slice(0, 6).split(''));
    otpRefs.current.forEach((r) => r?.blur());
    if (!loading && code !== lastSubmittedRef.current) {
      lastSubmittedRef.current = code;
      handleVerifyOtp(code);
    }
  };

  return (
    <SafeAreaView
      style={[styles.safe, { backgroundColor: BRAND_COLORS.charcoalBlack }]}
      edges={['top', 'bottom', 'left', 'right']}
    >
      {/* Cinematic brand glow — visual continuity with the splash screen */}
      <LinearGradient
        colors={['rgba(255,199,3,0.20)', 'rgba(255,199,3,0.05)', 'transparent']}
        style={styles.topGlow}
        pointerEvents="none"
      />
      <KeyboardAvoidingView
        style={styles.flex}
        behavior={Platform.OS === 'ios' ? 'padding' : 'height'}
      >
        <ScrollView
          contentContainerStyle={styles.scrollContent}
          keyboardShouldPersistTaps="handled"
          showsVerticalScrollIndicator={false}
        >
          {/* Screen-level back control — project rule: har screen par back.
              Production RootNavigator LoginOtp ko SINGLE route ke roop me
              mount karta hai (auth-flow branch swap), so goBack ka koi
              destination nahi hota — back wapas onboarding start par le jata
              hai (hasCompletedOnboarding flip = production ka real swap). */}
          <View style={styles.backRow}>
            <Pressable
              onPress={() => {
                if (navigation.canGoBack()) {
                  navigation.goBack();
                } else {
                  useAppStore.setState({ hasCompletedOnboarding: false });
                }
              }}
              accessibilityRole="button"
              accessibilityLabel="Back"
              style={({ pressed }) => [styles.backBtn, pressed && { opacity: 0.85 }]}
              hitSlop={8}
            >
              <Ionicons name="chevron-back" size={20} color="#F8F9FA" />
            </Pressable>
          </View>

          {/* ── Hero ─────────────────────────────────────────────── */}
          <View style={styles.headerBlock}>
            <View style={styles.logoRing}>
              <Image
                source={require('../../../assets/zaff-logo-mark.png')}
                style={styles.masterLogo}
                resizeMode="contain"
                accessibilityLabel="Zaff-It logo"
              />
            </View>
            <View style={styles.brandRow}>
              <Text style={styles.brandName}>ZAFF-IT</Text>
              <View style={styles.brandDot} />
              <Text style={styles.brandTag}>Need-It? Zaff-It</Text>
            </View>
            <Text style={styles.heroTitle}>
              {step === 'phone' ? (
                <>
                  {t.loginHeroTitleA}
                  <Text style={styles.heroTitleGold}>{t.loginHeroTitleGold}</Text>
                  {t.loginHeroTitleB}
                </>
              ) : (
                <>
                  {t.loginHeroOtpA}{' '}
                  <Text style={styles.heroTitleGold}>+91 {phoneDigits}</Text>{' '}
                  {t.loginHeroOtpB}
                </>
              )}
            </Text>
            <Text style={styles.heroSub}>
              {step === 'phone' ? t.loginHeroSubPhone : t.loginHeroSubOtp}
            </Text>
          </View>

          {/* ── Auth card ────────────────────────────────────────── */}
          <View
            style={[
              styles.card,
              {
                backgroundColor: surface.surface1,
                borderColor: 'rgba(255,199,3,0.28)',
              },
            ]}
          >
            {errorMsg !== null ? (
              <ErrorRetryBanner
                message={errorMsg}
                retryLabel={t.retryBtn}
                onRetry={step === 'phone' ? handleSendOtp : handleVerifyOtp}
                mode={colorScheme}
              />
            ) : null}

            {step === 'phone' ? (
              <View style={styles.fieldGroup}>
                <Text style={[styles.label, { color: surface.textSecondary }]}>
                  {t.phoneLabel}
                </Text>
                <View
                  style={[
                    styles.phoneInputRow,
                    {
                      backgroundColor: surface.surface2,
                      borderColor:
                        errorMsg !== null
                          ? '#EF4444'
                          : phoneFocused
                            ? BRAND_COLORS.goldenYellow
                            : 'transparent',
                      borderWidth: phoneFocused || errorMsg !== null ? 1.5 : 0,
                      shadowColor: BRAND_COLORS.goldenYellow,
                      shadowOpacity: phoneFocused ? 0.14 : 0,
                      shadowRadius: 16,
                      shadowOffset: { width: 0, height: 0 },
                      elevation: phoneFocused ? 4 : 0,
                    },
                  ]}
                >
                  <Text
                    style={[styles.countryCode, { color: surface.textPrimary }]}
                  >
                    🇮🇳 +91
                  </Text>
                  <View style={[styles.countryDivider, { backgroundColor: surface.border }]} />
                  <TextInput
                    value={phoneDigits}
                    onChangeText={(txt) =>
                      setPhoneDigits(txt.replace(/\D/g, '').slice(0, 10))
                    }
                    onFocus={() => setPhoneFocused(true)}
                    onBlur={() => setPhoneFocused(false)}
                    placeholder={t.phonePlaceholder}
                    placeholderTextColor={surface.textMuted}
                    keyboardType="phone-pad"
                    maxLength={10}
                    returnKeyType="done"
                    onSubmitEditing={handleSendOtp}
                    style={[styles.input, { color: surface.textPrimary }]}
                    accessibilityLabel={t.phoneLabel}
                  />
                  {phoneDigits.length === 10 && (
                    <Ionicons
                      name="checkmark-circle"
                      size={20}
                      color={BRAND_COLORS.electricGreenLight}
                    />
                  )}
                </View>

                <PrimaryButton
                  label={t.sendOtpBtn}
                  onPress={handleSendOtp}
                  loading={loading}
                  disabled={!isPhoneValid}
                  mode={colorScheme}
                  icon="chatbubble-ellipses-outline"
                />
                <Text style={[styles.stepHint, { color: surface.textMuted }]}>
                  {t.loginHintPrivacy}
                </Text>
                {DEMO_OTP_ENABLED ? (
                  <Text style={[styles.demoHint, { color: surface.textMuted }]}>
                    Demo: 0000000000 · OTP 123456
                  </Text>
                ) : null}
              </View>
            ) : (
              <View style={styles.fieldGroup}>
                <View style={styles.otpHeaderRow}>
                  <Text style={[styles.label, { color: surface.textSecondary }]}>
                    {t.otpLabel} · {t.otpChannelLabel}
                  </Text>
                  <Pressable
                    onPress={goToPhoneStep}
                    accessibilityRole="button"
                    accessibilityLabel="Change phone number"
                    style={styles.textLinkBtn}
                  >
                    <Text
                      style={[
                        styles.textLinkLabel,
                        { color: BRAND_COLORS.electricGreen },
                      ]}
                    >
                      {t.changePhoneBtn}
                    </Text>
                  </Pressable>
                </View>

                {authMode === 'demo' && demoCode !== null && (
                  <View style={styles.demoBand}>
                    <View style={styles.demoBandLeft}>
                      <View style={styles.demoBadge}>
                        <Ionicons name="flask-outline" size={12} color="#121416" />
                        <Text style={styles.demoBadgeText}>DEMO</Text>
                      </View>
                      <Text style={styles.demoBandText}>
                        {t.demoCodeLabel}:{' '}
                        <Text style={styles.demoBandCode}>{demoCode}</Text>{'  '}·{' '}
                        {t.demoGatewayNote}
                      </Text>
                    </View>
                    <Pressable
                      onPress={() => fillOtp(demoCode)}
                      accessibilityRole="button"
                      accessibilityLabel="Auto-fill demo OTP"
                      style={styles.demoFillBtn}
                      hitSlop={6}
                    >
                      <Text style={styles.demoFillText}>{t.demoAutoFill}</Text>
                    </Pressable>
                  </View>
                )}

                {/* ── True 6-box OTP input ── */}
                <View
                  style={[
                    styles.otpRow,
                    errorMsg !== null && styles.otpRowError,
                  ]}
                >
                  {Array.from({ length: 6 }).map((_, i) => {
                    const digit = otpSlots[i];
                    const isActive = otpBoxFocus === i;
                    return (
                      <TextInput
                        key={i}
                        ref={(r) => {
                          otpRefs.current[i] = r;
                        }}
                        value={digit ?? ''}
                        onChangeText={(txt) => handleBoxChange(i, txt)}
                        onKeyPress={(e) => handleBoxKey(i, e.nativeEvent.key)}
                        onFocus={() => setOtpBoxFocus(i)}
                        onBlur={() => setOtpBoxFocus((cur) => (cur === i ? -1 : cur))}
                        keyboardType="number-pad"
                        // maxLength 6 on EVERY box so mid-code paste (23456
                        // into box 2) reaches the distribute branch intact.
                        maxLength={6}
                        textContentType={i === 0 ? 'oneTimeCode' : 'none'}
                        autoComplete={i === 0 ? 'sms-otp' : 'off'}
                        style={[
                          styles.otpBox,
                          {
                            backgroundColor: surface.surface2,
                            borderColor: isActive
                              ? BRAND_COLORS.goldenYellow
                              : digit
                                ? surface.borderStrong
                                : surface.border,
                            color: surface.textPrimary,
                            borderWidth: isActive ? 1.8 : 1.2,
                          },
                        ]}
                        accessibilityLabel={`${t.otpLabel} digit ${i + 1}`}
                      />
                    );
                  })}
                </View>

                {isOtpValid && loading ? (
                  <Text style={[styles.autoVerifyText, { color: BRAND_COLORS.electricGreen }]}>
                    ✓ Verify ho raha hai…
                  </Text>
                ) : (
                  <PrimaryButton
                    label={t.verifyOtpBtn}
                    onPress={handleVerifyOtp}
                    loading={loading}
                    disabled={!isOtpValid}
                    variant="success"
                    mode={colorScheme}
                    icon="checkmark-circle-outline"
                  />
                )}

                <View style={styles.resendRow}>
                  <Pressable
                    onPress={handleSendOtp}
                    disabled={loading || resendIn > 0}
                    accessibilityRole="button"
                    accessibilityLabel={resendIn > 0 ? `Resend OTP available in ${resendIn} seconds` : 'Resend OTP'}
                    style={styles.resendBtn}
                  >
                    <Ionicons
                      name="refresh-outline"
                      size={15}
                      color={resendIn > 0 ? surface.textMuted : BRAND_COLORS.goldenYellow}
                    />
                    <Text
                      style={[
                        styles.resendText,
                        { color: resendIn > 0 ? surface.textMuted : BRAND_COLORS.goldenYellow },
                      ]}
                    >
                      {resendIn > 0
                        ? `${t.resendOtpBtn} · ${resendIn}s`
                        : t.resendOtpBtn}
                    </Text>
                  </Pressable>
                </View>
              </View>
            )}
          </View>

          {/* ── Trust chips ──────────────────────────────────────── */}
          <View style={styles.trustRow}>
            <View style={styles.trustChip}>
              <Ionicons name="flash" size={13} color={BRAND_COLORS.goldenYellow} />
              <Text style={styles.trustChipText}>{t.trustDelivery}</Text>
            </View>
            <View style={styles.trustChip}>
              <Ionicons name="cash-outline" size={13} color={BRAND_COLORS.goldenYellow} />
              <Text style={styles.trustChipText}>{t.trustCod}</Text>
            </View>
            <View style={styles.trustChip}>
              <Ionicons name="shield-checkmark" size={13} color={BRAND_COLORS.goldenYellow} />
              <Text style={styles.trustChipText}>{t.trustSecure}</Text>
            </View>
          </View>

          <Text style={[styles.consentText, { color: '#94A3B8' }]}>
            {t.privacyConsentPrefix}
          </Text>
        </ScrollView>
      </KeyboardAvoidingView>
    </SafeAreaView>
  );
};

const styles = StyleSheet.create({
  safe: {
    flex: 1,
  },
  flex: { flex: 1 },
  topGlow: {
    position: 'absolute',
    top: 0,
    left: 0,
    right: 0,
    height: 340,
  },
  scrollContent: {
    flexGrow: 1,
    justifyContent: 'center',
    padding: SPACING.screenPadding,
    paddingBottom: SPACING.xxxl,
    gap: SPACING.md,
  },
  backRow: {
    alignSelf: 'flex-start',
    marginLeft: -6,
  },
  backBtn: {
    width: 38,
    height: 38,
    borderRadius: 19,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: 'rgba(255,255,255,0.08)',
    borderWidth: 1,
    borderColor: 'rgba(255,255,255,0.14)',
  },
  headerBlock: {
    alignItems: 'center',
    gap: 8,
    marginBottom: SPACING.sm,
  },
  logoRing: {
    width: 96,
    height: 96,
    borderRadius: 30,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: 'rgba(255,199,3,0.10)',
    borderWidth: 1.5,
    borderColor: 'rgba(255,199,3,0.45)',
    marginBottom: 4,
  },
  masterLogo: {
    width: 78,
    height: 38,
  },
  demoHint: {
    fontSize: 12,
    fontWeight: '600',
    marginTop: 4,
    textAlign: 'center',
  },
  brandRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  brandName: {
    color: BRAND_COLORS.softWhite,
    fontSize: 15,
    fontWeight: '900',
    letterSpacing: 3,
  },
  brandDot: {
    width: 4,
    height: 4,
    borderRadius: 2,
    backgroundColor: BRAND_COLORS.goldenYellow,
  },
  brandTag: {
    color: BRAND_COLORS.goldenYellow,
    fontSize: 12.5,
    fontWeight: '700',
  },
  heroTitle: {
    color: BRAND_COLORS.softWhite,
    fontSize: 22,
    fontWeight: '900',
    textAlign: 'center',
    lineHeight: 30,
    marginTop: 4,
  },
  heroTitleGold: {
    color: BRAND_COLORS.goldenYellow,
  },
  heroSub: {
    color: '#94A3B8',
    fontSize: 12.5,
    textAlign: 'center',
    lineHeight: 18,
  },
  card: {
    borderWidth: 1,
    borderRadius: RADII.xl,
    padding: SPACING.lg,
    gap: SPACING.sm,
  },
  fieldGroup: {
    gap: SPACING.sm,
  },
  label: {
    fontSize: 12.5,
    fontWeight: '700',
  },
  stepHint: {
    fontSize: 10.5,
    textAlign: 'center',
  },
  phoneInputRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    borderRadius: RADII.md,
    paddingHorizontal: 14,
    height: TOUCH_TARGETS.primaryCtaHeight - 8,
  },
  countryCode: {
    fontSize: 15,
    fontWeight: '800',
  },
  countryDivider: {
    width: 1,
    height: 22,
  },
  input: {
    flex: 1,
    fontSize: 16,
    fontWeight: '700',
    letterSpacing: 1,
  },
  otpHeaderRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 8,
  },
  textLinkBtn: {
    paddingVertical: 4,
  },
  textLinkLabel: {
    fontSize: 12,
    fontWeight: '800',
  },
  demoBand: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 8,
    backgroundColor: 'rgba(255,199,3,0.14)',
    borderWidth: 1,
    borderColor: 'rgba(255,199,3,0.4)',
    borderRadius: 12,
    paddingHorizontal: 10,
    paddingVertical: 8,
  },
  demoBandLeft: { flex: 1, flexDirection: 'row', alignItems: 'center', gap: 8 },
  demoBadge: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 3,
    backgroundColor: BRAND_COLORS.goldenYellow,
    borderRadius: 6,
    paddingHorizontal: 6,
    paddingVertical: 3,
  },
  demoBadgeText: { color: BRAND_COLORS.charcoalBlack, fontSize: 9.5, fontWeight: '900', letterSpacing: 0.5 },
  demoBandText: { flex: 1, color: '#E2E8F0', fontSize: 11.5, fontWeight: '600' },
  demoBandCode: { color: BRAND_COLORS.goldenYellow, fontWeight: '900', letterSpacing: 2 },
  demoFillBtn: {
    backgroundColor: BRAND_COLORS.goldenYellow,
    borderRadius: 9,
    paddingHorizontal: 10,
    paddingVertical: 7,
  },
  demoFillText: { color: BRAND_COLORS.charcoalBlack, fontSize: 11, fontWeight: '900' },
  otpRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    gap: 7,
    marginTop: 2,
  },
  otpRowError: {
    // error tint handled per-box via border color below
  },
  otpBox: {
    flex: 1,
    aspectRatio: 0.82,
    borderRadius: RADII.md,
    textAlign: 'center',
    fontSize: 21,
    fontWeight: '900',
    textAlignVertical: 'center',
    includeFontPadding: false,
  },
  autoVerifyText: {
    fontSize: 12.5,
    fontWeight: '800',
    textAlign: 'center',
    paddingVertical: 10,
  },
  resendRow: {
    alignItems: 'center',
  },
  resendBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    paddingVertical: 14,
    paddingHorizontal: 12,
  },
  resendText: {
    fontSize: 12.5,
    fontWeight: '800',
  },
  trustRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    justifyContent: 'center',
    gap: 8,
  },
  trustChip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    backgroundColor: 'rgba(255,199,3,0.10)',
    borderWidth: 1,
    borderColor: 'rgba(255,199,3,0.30)',
    borderRadius: RADII.full,
    paddingHorizontal: 11,
    paddingVertical: 6,
  },
  trustChipText: {
    color: '#E2E8F0',
    fontSize: 11,
    fontWeight: '700',
  },
  consentText: {
    fontSize: 10.5,
    textAlign: 'center',
    lineHeight: 15,
    paddingHorizontal: SPACING.md,
  },
});
