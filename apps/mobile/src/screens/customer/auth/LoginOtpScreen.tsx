/**
 * LoginOtpScreen — design-matched build (Nov 2026).
 *
 * Visual: cream + gold "ZaffMIND" layout — palace silhouette hero, cheetah
 * mascot, brand lockup, Welcome Back headline, OTP / Passkey choice cards,
 * trust strip and footer. Copy is professional English and translates through
 * the i18n catalog.
 *
 * Auth logic (unchanged, honest channels):
 *  - 'demo'    = Demo OTP (code shown on screen; Indian SMS gateway baad me)
 *  - 'supabase'= Supabase native SMS (EXPO_PUBLIC_DEMO_OTP=false + gateway)
 */
import { log } from '../../../core/logging/logger.ts';
import React, { useCallback, useEffect, useRef, useState } from 'react';
import { translateTemplate } from '@/i18n/phrases';
import {
  KeyboardAvoidingView,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  useWindowDimensions,
  View,
} from 'react-native';
import { Text, TextInput } from '@/components/LocalizedText';
import { useKeyboardHeight } from '@/core/platform/useKeyboardHeight';
import { SafeAreaView } from 'react-native-safe-area-context';
import { LinearGradient } from 'expo-linear-gradient';
import Svg, { Path } from 'react-native-svg';
import { useNavigation } from '@react-navigation/native';

import { useAppStore, type UserRole } from '@/store/useAppStore';
import { getTranslation } from '@/i18n';
import { loadLanguage } from '@/i18n';
import { LANGUAGE_LABELS, LANGUAGE_ORDER, type AppLanguage } from '@/i18n/types'; // labels for the picker
import { announceLanguageChange } from '@/i18n/announceLanguage';
import { isSupabaseConfigured, supabase } from '@/core/api/supabase';
import { withTimeout } from '@/core/api/withTimeout';
import {
  describeEmailOtpError,
  otpErrorCopy,
  EMAIL_OTP_LENGTH,
  SMS_OTP_LENGTH,
} from '@/core/auth/emailOtpErrors';
import { ErrorRetryBanner, PrimaryButton } from '@/components/StateViews';
import { GOLD, GOLD_DEEP, INK, INK_SOFT } from './authPalette';
import {
  PhoneIcon,
  MailIcon,
  GlobeIcon,
  ChevronDownIcon,
  ChevronRightIcon,
  ChevronLeftIcon,
  CheckIcon,
  ChatIcon,
  FingerprintIcon,
  RefreshIcon,
  CheckCircleIcon,
} from './loginIcons';
import { LoginTrustFooter } from './LoginTrustFooter';
import { friendlyPasskeyError } from '@/features/customer/hooks/passkeyErrors';
import { styles } from './loginStyles';
import { LoginHero } from './LoginHero';
import { DEV_PREVIEW_CODE, isDevPreviewPhone, shouldSkipDevPreviewSms } from './devPreviewAuth';
import { configErrorMessage, humanizeError } from '@/core/errors/userFacingErrors';
import { brandAlpha } from '@zaff-it/shared/tokens';

type Step = 'options' | 'phone' | 'otp';

export const LoginOtpScreen: React.FC = () => {
  const language = useAppStore((s) => s.language);
  const setLanguage = useAppStore((s) => s.setLanguage);
  const setSession = useAppStore((s) => s.setSession);
  const completeOnboarding = useAppStore((s) => s.completeOnboarding);
  /*
   * Untyped on purpose. This screen is shared by all three apps, whose stacks
   * have different route lists, and the only thing it does with `navigation` is
   * `canGoBack()` / `goBack()` — neither of which depends on a route name. Typing
   * it against one app's stack would have forced the other two to depend on that
   * app's param list.
   */
  const navigation = useNavigation();
  const t = getTranslation(language);
  const { width, height } = useWindowDimensions();
  /**
   * The keyboard is the reason this screen "fell apart". `height` is the window,
   * and it does not change when a keyboard opens on either platform, so every
   * `isShort` decision below was made against a screen the user could not see.
   * `visibleHeight` is what is actually left.
   */
  const { keyboardHeight, availableHeight: visibleHeight } = useKeyboardHeight();

  const [phoneDigits, setPhoneDigits] = useState('');
  const [step, setStep] = useState<Step>('options');
  const [loading, setLoading] = useState(false);
  const [resendIn, setResendIn] = useState(0);
  const [langOpen, setLangOpen] = useState(false);
  const [passkeyNote, setPasskeyNote] = useState(false);
  const [passkeyLoading, setPasskeyLoading] = useState(false);
  const [passkeyError, setPasskeyError] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [phoneFocused, setPhoneFocused] = useState(false);
  const fixInput = useCallback((n: any) => { if (n && typeof n.setAttribute === 'function') try { n.style.minWidth = '0'; n.style.width = '100%'; n.setAttribute('size', '1'); } catch { /* native */ } }, []);
  // Email fallback. India's DLT registration gates SMS delivery by weeks, so a
  // launch that can ONLY do phone OTP has a hard dependency on paperwork
  // finishing. Supabase's email OTP is already enabled on the project and needs
  // no provider, so it is the second door — same code boxes, different channel.
  const [channel, setChannel] = useState<'phone' | 'email'>('phone');
  const [email, setEmail] = useState('');

  // 6-box OTP: per-box focus tracking. Slots keep POSITIONAL gaps — joining
  // away empties made box-3 delete shift digits 4-6 left (CR major fix).
  const otpRefs = useRef<Array<TextInput | null>>([]);
  const [otpBoxFocus, setOtpBoxFocus] = useState<number>(-1);
  // 6 digits for SMS, 8 for Supabase's default email template.
  const otpLen = channel === 'email' ? EMAIL_OTP_LENGTH : SMS_OTP_LENGTH;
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
  const isOtpValid = otpJoined.length === otpLen;

  const tryAutoSubmit = (slots: string[]) => {
    const code = slots.every(Boolean) ? slots.join('') : '';
    if (code.length === otpLen && code !== lastSubmittedRef.current && !loading) {
      lastSubmittedRef.current = code;
      handleVerifyOtp(code);
    }
  };

  const normalizedPhone = `+91${phoneDigits.replace(/\D/g, '').slice(0, 10)}`;
  const isPhoneValid = phoneDigits.replace(/\D/g, '').length === 10;
  // Dev-only preview: the founder test number skips SMS entirely.
  const isDevPreview = __DEV__ && channel === 'phone' && isDevPreviewPhone(normalizedPhone);

  useEffect(() => {
    if (resendIn <= 0) return;
    const id = setInterval(() => setResendIn((s) => (s <= 1 ? 0 : s - 1)), 1000);
    return () => clearInterval(id);
  }, [resendIn]);

  /**
   * Guest flow: LoginOtp is mounted INSIDE the customer stack, so a successful
   * sign-in does not unmount it (React Navigation keeps the route). Pop back to
   * the tabs — the persisted cart is still there — when this screen was pushed
   * as a second route. Root-level (non-guest) usage has nothing to pop.
   */
  const completeSignIn = (id: string, phone: string, nextRole: UserRole) => {
    completeOnboarding();
    setSession(id, phone, nextRole);
    if (navigation.canGoBack()) {
      navigation.goBack();
    }
  };

  const handleSendOtpEmail = async () => {
    setErrorMsg(null);
    const addr = email.trim();
    if (!/^[^@\s]+@[^@\s]+\.[^@\s]{2,}$/.test(addr)) {
      setErrorMsg('Enter a valid email address.');
      return;
    }
    if (!isSupabaseConfigured()) {
      setErrorMsg(configErrorMessage('Sign-in', 'EXPO_PUBLIC_SUPABASE_URL'));
      return;
    }
    setResendIn(60);
    setLoading(true);
    try {
      /* Bounded: the send button shows `loading` until this resolves, so a host
         that never answers used to leave it spinning with no way to try again. The
         `catch` below already turns a failed send into a message. */
      const { error } = await withTimeout(supabase.auth.signInWithOtp({ email: addr }));
      if (error) {
        /* Raw Supabase strings ("Email address not authorized") read as the
         * customer's fault — map to actionable copy first (emailOtpErrors.ts). */
        const copy = describeEmailOtpError(error);
        /* The classifier says *what* went wrong; the dictionary says it in the
         * customer's language. This screen is the last thing a locked-out customer
         * reads, and it used to be the one screen that always answered in English. */
        setErrorMsg(otpErrorCopy(copy.reason, t));
        if (copy.retryable) log.warn('[email-otp]', error.code ?? '', error.message);
        /* A failure that retrying cannot fix must not start the 60s cooldown. */
        if (!copy.retryable) setResendIn(0);
        return;
      }
      lastSubmittedRef.current = null;
      setOtpSlots(Array<string>(EMAIL_OTP_LENGTH).fill(''));
      setStep('otp');
    } catch {
      setErrorMsg(t.errorGeneric);
    } finally {
      setLoading(false);
    }
  };

  const handleSendOtp = async () => {
    setErrorMsg(null);
    if (channel === 'email') {
      await handleSendOtpEmail();
      return;
    }
    if (!isPhoneValid) {
      setErrorMsg(t.invalidPhoneError);
      return;
    }

    // Dev-only preview: skip SMS delivery for the founder test number.
    if (shouldSkipDevPreviewSms(normalizedPhone)) { setOtpSlots(Array<string>(otpLen).fill('')); lastSubmittedRef.current = null; setStep('otp'); return; }

    // One path: Supabase native SMS (the only auth provider).
    if (!isSupabaseConfigured()) {
      setErrorMsg(configErrorMessage('Sign-in', 'EXPO_PUBLIC_SUPABASE_URL'));
      return;
    }
    setResendIn(60); // server-side OTP resend windows (Supabase) + client spam guard
    setLoading(true);
    try {
      const { error } = await supabase.auth.signInWithOtp({
        phone: normalizedPhone,
      });
      if (error) {
        setErrorMsg(humanizeError(error, t.errorGeneric));
        return;
      }
      setOtpSlots(Array<string>(otpLen).fill(''));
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
    const expectedLen = channel === 'email' ? 8 : 6;
    if (code.length !== expectedLen) {
      setErrorMsg(t.invalidOtpError);
      return;
    }
    if (channel === 'email' && !email.trim()) {
      setErrorMsg('Enter your email address again.');
      setStep('phone');
      return;
    }

    // Dev-only preview sign-in for the founder's test number.
    if (__DEV__ && channel === 'phone' && isDevPreviewPhone(normalizedPhone) && code === DEV_PREVIEW_CODE) { completeSignIn('dev-preview-customer', normalizedPhone, 'customer'); return; }

    // Real path: Supabase SMS verify.
    if (!isSupabaseConfigured()) {
      setErrorMsg(configErrorMessage('Sign-in', 'EXPO_PUBLIC_SUPABASE_URL'));
      return;
    }

    setLoading(true);
    try {
      const { data, error } =
        channel === 'email'
          ? await supabase.auth.verifyOtp({
              email: email.trim(),
              token: code,
              type: 'email',
            })
          : await supabase.auth.verifyOtp({
              phone: normalizedPhone,
              token: code,
              type: 'sms',
            });
      if (error) {
        setErrorMsg(humanizeError(error, t.errorGeneric));
        return;
      }
      const user = data.user;
      if (user) {
        const metaRole = user.app_metadata?.role as UserRole | undefined;
        completeSignIn(user.id, user.phone ?? normalizedPhone, metaRole ?? 'customer');
      }
    } catch {
      setErrorMsg(t.errorGeneric);
    } finally {
      setLoading(false);
    }
  };

  const handlePasskeySignIn = async () => {
    setPasskeyNote(false);
    setPasskeyError(null);
    if (Platform.OS !== 'web') {
      setPasskeyError('Passkeys are only supported in the web browser. Use OTP to sign in.');
      setPasskeyNote(true);
      return;
    }
    if (!isSupabaseConfigured()) {
      setPasskeyNote(true);
      return;
    }
    setPasskeyLoading(true);
    try {
      const { data, error } = await withTimeout(supabase.auth.signInWithPasskey());
      if (error) {
        setPasskeyError(friendlyPasskeyError(error.message, error.code));
        setPasskeyNote(true);
        return;
      }
      const user = data?.user ?? data?.session?.user;
      if (user) {
        const metaRole = user.app_metadata?.role as UserRole | undefined;
        completeSignIn(user.id, user.phone ?? '', metaRole ?? 'customer');
        return;
      }
      // Some flows (e.g. conditional mediation) return no session synchronously.
      const { data: sessData } = await supabase.auth.getSession();
      const sessUser = sessData.session?.user;
      if (sessUser) {
        const metaRole = sessUser.app_metadata?.role as UserRole | undefined;
        completeSignIn(sessUser.id, sessUser.phone ?? '', metaRole ?? 'customer');
        return;
      }
      setPasskeyError('Passkey sign-in did not return a session. Use OTP to sign in.');
      setPasskeyNote(true);
    } catch (e) {
      setPasskeyError(
        e instanceof Error
          ? friendlyPasskeyError(e.message)
          : 'Passkey sign-in failed. Use OTP to sign in.',
      );
      setPasskeyNote(true);
    } finally {
      setPasskeyLoading(false);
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

  const goToOptions = () => {
    setStep('options');
    setOtpSlots(Array<string>(6).fill(''));
    lastSubmittedRef.current = null;
    setErrorMsg(null);
    setPasskeyNote(false);
    setPasskeyError(null);
  };

  const handleBack = () => {
    if (step !== 'options') {
      goToOptions();
      return;
    }
    if (navigation.canGoBack()) {
      navigation.goBack();
    } else {
      useAppStore.setState({ hasCompletedOnboarding: false });
    }
  };

  // ── Device-fit layout (founder request 2026-12-02: "content device ke hisab
  //    se arrange ho, screen automatically fit ho") ────────────────────────────
  //
  // The screen used to size itself from `width` alone. That is fine on a tall
  // phone and wrong on three devices we actually support:
  //
  //   • small phones (SE / older Android, ~667dp tall): a 190dp mascot plus a
  //     170dp palace pushed the OTP boxes below the fold — the user had to
  //     scroll to find the thing they were told to type into.
  //   • landscape / short windows (height 375–420dp): the hero ate the whole
  //     viewport and the buttons were unreachable.
  //   • tablets: content already capped at 470dp wide, but the hero stayed
  //     phone-sized and looked stranded.
  //
  // Two independent signals below: `isLandscape` (orientation) and `isShort`
  // (not enough vertical room for the full hero). Both only ever SHRINK the
  // hero — nothing that works today gets bigger, so this cannot push a working
  // layout off-screen.
  const isLandscape = width > height;
  /**
   * Both thresholds measure `visibleHeight`, not `height`. With the keyboard open
   * a 900dp phone has ~500dp of usable space, and that is the number the hero has
   * to fit into — measuring the window is what let the OTP row scroll out of
   * reach. The keyboard also forces the compact hero: there is no version of this
   * screen where a full-height illustration and a keypad share the glass.
   */
  const keyboardOpen = keyboardHeight > 0;
  const isShort = visibleHeight < 700 || keyboardOpen;
  const isVeryShort = visibleHeight < 560 || (keyboardOpen && visibleHeight < 640);

  // Hero scale: 1 on a normal portrait phone, tapering to 0.34 when vertical
  // space is scarce. Never below 0.34 — the mascot must stay recognisable.
  // Landscape gets its own layout (hero and form side by side) rather than an
  // ever-smaller stacked one, so the hero does not need to shrink much.
  const heroScale = isVeryShort ? 0.3 : isShort ? 0.5 : isLandscape ? 0.95 : 1;

  const mascotWidth = isLandscape
    ? Math.min(150, height * 0.34)
    : Math.min(190, width * 0.44) * heroScale;
  const logoWidth = isLandscape
    ? Math.min(120, height * 0.28)
    : Math.min(150, width * 0.36) * Math.max(heroScale, 0.72);

  // In landscape the hero occupies a left rail and the form the right column.
  // Cap the rail so the form always keeps at least ~420dp.
  const heroRailWidth = Math.min(300, Math.round(width * 0.32));
  // Vertical padding around the form: trim it on short screens so the OTP row
  // and the verify button both land above the fold.
  const shellPad = isVeryShort ? 4 : isShort ? 8 : 18;

  // OTP box height. 6 boxes + 5 gaps of 7dp must fit inside the card, so the
  // available width per box is (contentWidth - 35) / 6, capped at the shell's
  // 470dp max and padded 2×24dp for the card. Clamped to 46–62dp: below 46 the
  // tap target gets uncomfortable, above 62 it is just a tall empty box.
  const otpRowWidth = Math.min(width, 470) - 48;
  const otpBoxHeight = Math.max(46, Math.min(62, Math.round((otpRowWidth - 35) / 6 / 0.82)));

  const currentLangLabel = LANGUAGE_LABELS[language]?.native ?? 'English';

  return (
    <SafeAreaView style={styles.safe} edges={['top', 'bottom', 'left', 'right']}>
      <KeyboardAvoidingView
        style={styles.flex}
        behavior={Platform.OS === 'ios' ? 'padding' : 'height'}
      >
        <ScrollView
          contentContainerStyle={[styles.scroll, isLandscape && styles.scrollLandscape]}
          keyboardShouldPersistTaps="handled"
          showsVerticalScrollIndicator={false}
        >
          <View style={[styles.shell, isLandscape && styles.shellWide]}>
            {/* ── Top bar: ZaffMIND lockup + language pill ─────────── */}
            <View style={styles.topBar}>
              <View style={styles.brandLockup}>
                <View style={styles.brandBar} />
                <View>
                  <Text style={styles.brandTitle}>{t.authLegalEntity}</Text>
                  <Text style={styles.brandSubtitle}>{t.authTagline}</Text>
                </View>
              </View>

              <Pressable
                onPress={() => setLangOpen((v) => !v)}
                accessibilityRole="button"
                accessibilityLabel={t.authChangeLanguage}
                style={({ pressed }) => [styles.langPill, pressed && { opacity: 0.85 }]}
                hitSlop={6}
              >
                <GlobeIcon />
                <Text style={styles.langPillText}>{currentLangLabel}</Text>
                <ChevronDownIcon />
              </Pressable>
            </View>

            {langOpen ? (
              <View style={styles.langMenu}>
                {LANGUAGE_ORDER.map((code: AppLanguage) => {
                  const active = code === language;
                  return (
                    <Pressable
                      key={code}
                      onPress={() => {
                        void loadLanguage(code).then(() => {
                          setLanguage(code);
                          setLangOpen(false);
                          announceLanguageChange(code);
                        });
                      }}
                      accessibilityRole="button"
                      accessibilityLabel={LANGUAGE_LABELS[code].label}
                      style={({ pressed }) => [
                        styles.langOption,
                        active && styles.langOptionActive,
                        pressed && { opacity: 0.85 },
                      ]}
                    >
                      <Text style={[styles.langOptionText, active && styles.langOptionTextActive]}>
                        {LANGUAGE_LABELS[code].native}
                      </Text>
                      {active ? <CheckIcon /> : null}
                    </Pressable>
                  );
                })}
              </View>
            ) : null}

            <View style={isLandscape ? styles.bodyRow : undefined}>
              {/* ── Hero: palace, mascot, logo — own file, see LoginHero.tsx ── */}
              <LoginHero
                heroScale={heroScale}
                mascotWidth={mascotWidth}
                logoWidth={logoWidth}
                heroRailWidth={heroRailWidth}
                isLandscape={isLandscape}
                isVeryShort={isVeryShort}
                shellPad={shellPad}
              />

              {/* ── Sheet ────────────────────────────────────────────── */}
              <View style={[styles.sheet, isLandscape && styles.sheetLandscape]}>
                {/* "Welcome Back!" greets a first-time visitor like a returning one.
                This screen is the only door, so most arrivals are new. */}
                <Text style={styles.welcome}>Welcome to ZAFF-IT</Text>
                <Text style={styles.welcomeSub}>
                  {step === 'options'
                    ? t.loginSignInMakrana
                    : step === 'otp'
                      ? isDevPreview
                      ? 'Enter the test code to sign in'
                      : `${t.loginHeroOtpA} ${channel === 'email' ? email.trim() : `+91 ${phoneDigits}`}`
                      : channel === 'email'
                        ? t.loginEnterEmail
                        : t.loginHeroSubPhone}
                </Text>
                <Svg width={92} height={9} style={styles.welcomeSwoosh}>
                  <Path
                    d="M2,7 C26,2 64,2 90,6"
                    stroke={GOLD_DEEP}
                    strokeWidth={3}
                    strokeLinecap="round"
                    fill="none"
                  />
                </Svg>

                {errorMsg !== null ? (
                  <View style={styles.errorWrap}>
                    <ErrorRetryBanner
                      message={errorMsg}
                      retryLabel={t.retryBtn}
                      onRetry={step === 'otp' ? handleVerifyOtp : handleSendOtp}
                      mode="light"
                    />
                  </View>
                ) : null}

                {/* ── Choice cards ──────────────────────────────────── */}
                {step === 'options' ? (
                  <>
                    <View style={styles.choiceCard}>
                      <Pressable
                        onPress={() => {
                          setPasskeyNote(false);
                          setPasskeyError(null);
                          setStep('phone');
                        }}
                        accessibilityRole="button"
                        accessibilityLabel={t.authContinueOtp}
                        style={({ pressed }) => [
                          styles.choiceRow,
                          pressed && styles.choiceRowPressed,
                        ]}
                      >
                        <View style={styles.choiceIcon}>
                          <ChatIcon />
                        </View>
                        <View style={styles.choiceTextWrap}>
                          <Text style={styles.choiceTitle}>{t.authContinueOtp}</Text>
                          <Text style={styles.choiceSub}>{t.authOtpSub}</Text>
                        </View>
                        <ChevronRightIcon />
                        <View style={styles.recommended}>
                          <Text style={styles.recommendedText}>{t.authRecommended}</Text>
                        </View>
                      </Pressable>

                      <View style={styles.orRow}>
                        <View style={styles.orLine} />
                        <View style={styles.orPill}>
                          <Text style={styles.orText}>{t.authOr}</Text>
                        </View>
                        <View style={styles.orLine} />
                      </View>

                      <Pressable
                        onPress={() => {
                          if (passkeyLoading) return;
                          void handlePasskeySignIn();
                        }}
                        disabled={passkeyLoading}
                        accessibilityState={{ disabled: passkeyLoading, busy: passkeyLoading }}
                        accessibilityRole="button"
                        accessibilityLabel={t.authContinuePasskey}
                        style={({ pressed }) => [
                          styles.choiceRow,
                          pressed && styles.choiceRowPressed,
                          passkeyLoading && { opacity: 0.6 },
                        ]}
                      >
                        <View style={styles.choiceIcon}>
                          <FingerprintIcon />
                        </View>
                        <View style={styles.choiceTextWrap}>
                          <Text style={styles.choiceTitle}>{t.authContinuePasskey}</Text>
                          <Text style={styles.choiceSub}>
                            {passkeyLoading ? t.authPasskeyOpening : t.authPasskeySub}
                          </Text>
                        </View>
                        <ChevronRightIcon />
                      </Pressable>
                    </View>

                    {passkeyNote || passkeyError ? (
                      <Text style={styles.passkeyNote}>
                        {passkeyError ??
                          'Passkey sign-in is not available on this device yet. Use OTP to sign in.'}
                      </Text>
                    ) : null}
                  </>
                ) : null}

                {/* ── Phone step ────────────────────────────────────── */}
                {step === 'phone' ? (
                  <View style={styles.formCard}>
                    <Pressable
                      onPress={goToOptions}
                      accessibilityRole="button"
                      accessibilityLabel={t.a11yBack}
                      style={styles.backLink}
                      hitSlop={8}
                    >
                      <ChevronLeftIcon color={INK_SOFT} />
                      <Text style={styles.backLinkText}>Back</Text>
                    </Pressable>

                    {/*
                     * Channel switch, above everything it controls.
                     *
                     * Two real doors, both live: SMS through Supabase, email through
                     * the same OTP boxes (Supabase's email template is 8 digits, so
                     * the boxes are sized from the channel). It sits first because a
                     * control that changes the form below it belongs above the form —
                     * previously these were chips under the phone field, so an email
                     * user saw a phone input they did not need and a disabled button.
                     */}
                    <View style={styles.segment} accessibilityRole="tablist">
                      {[
                        { key: 'phone' as const, label: t.authMobileOtp, Icon: PhoneIcon },
                        { key: 'email' as const, label: t.authEmailOtp, Icon: MailIcon },
                      ].map((opt) => {
                        const active = channel === opt.key;
                        return (
                          <Pressable
                            key={opt.key}
                            onPress={() => {
                              setChannel(opt.key);
                              setErrorMsg(null);
                            }}
                            accessibilityRole="tab"
                            accessibilityState={{ selected: active }}
                            accessibilityLabel={translateTemplate('Sign in with {x0}', language, {
                              x0: opt.label,
                            })}
                            style={[styles.segmentItem, active && styles.segmentItemActive]}
                          >
                            <opt.Icon size={15} color={active ? INK : INK_SOFT} />
                            <Text
                              style={[styles.segmentLabel, active && styles.segmentLabelActive]}
                            >
                              {opt.label}
                            </Text>
                          </Pressable>
                        );
                      })}
                    </View>

                    <Text style={styles.fieldLabel}>
                      {channel === 'email' ? t.authEmailLabel : t.phoneLabel}
                    </Text>
                    {channel === 'email' ? (
                      <View style={[styles.phoneRow, errorMsg !== null && styles.phoneRowError]}>
                        <MailIcon size={18} color={INK_SOFT} />
                        <View style={styles.countryDivider} />
                        <TextInput
                          value={email}
                          onChangeText={setEmail}
                          placeholder="you@example.com"
                          placeholderTextColor={INK_SOFT}
                          keyboardType="email-address"
                          autoCapitalize="none"
                          autoCorrect={false}
                          returnKeyType="done"
                          onSubmitEditing={handleSendOtp}
                          style={styles.input}
                          accessibilityLabel={t.authEmailA11y}
                        />
                      </View>
                    ) : (
                      <View
                        style={[
                          styles.phoneRow,
                          phoneFocused && styles.phoneRowFocused,
                          errorMsg !== null && styles.phoneRowError,
                        ]}
                      >
                        <Text style={styles.countryCode} numberOfLines={1}>
                          +91
                        </Text>
                        <View style={styles.countryDivider} />
                        <TextInput
                          ref={fixInput}
                          value={phoneDigits}
                          onChangeText={(txt) =>
                            setPhoneDigits(txt.replace(/\D/g, '').slice(0, 10))
                          }
                          onFocus={() => setPhoneFocused(true)}
                          onBlur={() => setPhoneFocused(false)}
                          placeholder={t.phonePlaceholder}
                          placeholderTextColor={INK_SOFT}
                          keyboardType="phone-pad"
                          maxLength={10}
                          returnKeyType="done"
                          onSubmitEditing={handleSendOtp}
                          style={styles.input}
                          accessibilityLabel={t.phoneLabel}
                        />
                        {phoneDigits.length === 10 ? <View style={{ width: 20, height: 20 }}><CheckCircleIcon /></View> : null}
                      </View>
                    )}

                    <PrimaryButton
                      label={channel === 'email' ? t.authEmailMeCode : t.sendOtpBtn}
                      onPress={handleSendOtp}
                      loading={loading}
                      // Was `!isPhoneValid`, which disabled the button on the email
                      // path unless a phone number was also typed — the one field
                      // that path does not use.
                      disabled={channel === 'email' ? email.trim().length === 0 : !isPhoneValid}
                      mode="light"
                      icon="chatbubble-ellipses-outline"
                    />
                    <Text style={styles.hint}>
                      {channel === 'email'
                        ? 'The code arrives by email. Never share it.'
                        : t.loginHintPrivacy}
                    </Text>
                  </View>
                ) : null}

                {/* ── OTP step ──────────────────────────────────────── */}
                {step === 'otp' ? (
                  <View style={styles.formCard}>
                    <View style={styles.otpHeaderRow}>
                      <Text style={[styles.fieldLabel, styles.otpHeaderLabel]} numberOfLines={1}>
                        {t.otpLabel}
                      </Text>
                      <Pressable
                        onPress={() => setStep('phone')}
                        accessibilityRole="button"
                        accessibilityLabel={
                          channel === 'email' ? 'Change email address' : 'Change phone number'
                        }
                        style={styles.textLinkBtn}
                        hitSlop={8}
                      >
                        <Text style={styles.textLinkLabel}>
                          {channel === 'email' ? 'Change email' : t.changePhoneBtn}
                        </Text>
                      </Pressable>
                    </View>

                    <View style={styles.otpRow}>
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
                              // height is derived in JS rather than by aspectRatio:
                              // six boxes across a 320dp screen give ~48dp each, and
                              // aspectRatio 0.82 would make them 58dp tall — fine —
                              // but on a very short screen that is 20% of the
                              // viewport. Clamp to a 46–62dp band.
                              { height: otpBoxHeight, fontSize: Math.min(22, otpBoxHeight * 0.42) },
                              isActive && styles.otpBoxActive,
                              digit ? styles.otpBoxFilled : null,
                            ]}
                            accessibilityLabel={translateTemplate('{x0} digit {x1}', language, {
                              x0: t.otpLabel,
                              x1: i + 1,
                            })}
                          />
                        );
                      })}
                    </View>

                    {isOtpValid && loading ? (
                      <Text style={styles.verifyingText}>Verifying…</Text>
                    ) : (
                      <PrimaryButton
                        label={t.verifyOtpBtn}
                        onPress={handleVerifyOtp}
                        loading={loading}
                        disabled={!isOtpValid}
                        variant="success"
                        mode="light"
                        icon="checkmark-circle-outline"
                      />
                    )}

                    {!isDevPreview ? (
                      <View style={styles.resendRow}>
                        <Pressable
                          onPress={handleSendOtp}
                          disabled={loading || resendIn > 0}
                          accessibilityState={{ disabled: loading || resendIn > 0 }}
                          accessibilityRole="button"
                          accessibilityLabel={
                            resendIn > 0
                              ? `Resend OTP available in ${resendIn} seconds`
                              : 'Resend OTP'
                          }
                          style={styles.resendBtn}
                        >
                          <RefreshIcon color={resendIn > 0 ? INK_SOFT : GOLD_DEEP} />
                          <Text style={[styles.resendText, resendIn > 0 && { color: INK_SOFT }]}>
                            {resendIn > 0 ? `${t.resendOtpBtn} · ${resendIn}s` : t.resendOtpBtn}
                          </Text>
                        </Pressable>
                      </View>
                    ) : null}

                    {/*
                     * Honest fallback. Until an SMS provider is configured on the
                     * project, signInWithOtp succeeds and no message ever arrives —
                     * the screen would sit on an empty OTP box with a working
                     * resend button and no explanation. Saying so, and naming the
                     * one number that has a test code, costs nothing and stops a
                     * new user from concluding the app is broken.
                     */}
                    {isDevPreview ? (
                      <View style={styles.noSmsCard}>
                        <Text style={styles.noSmsTitle}>DEV PREVIEW</Text>
                        <Text style={styles.noSmsBody}>{'Test code: ' + DEV_PREVIEW_CODE}</Text>
                      </View>
                    ) : (
                      <View style={styles.noSmsCard}>
                        <Text style={styles.noSmsTitle}>SMS not received?</Text>
                        <Text style={styles.noSmsBody}>
                          SMS delivery is being switched on for launch. Until then the founder number
                          has a test code — support can sign you in manually.
                        </Text>
                      </View>
                    )}
                  </View>
                ) : null}

                <LoginTrustFooter />
              </View>

              {/* ── Bottom gold wave ───────────────────────────────── */}
              <View style={styles.bottomWaveWrap} pointerEvents="none">
                <LinearGradient
                  colors={[brandAlpha(0.1), brandAlpha(0.3)]}
                  style={StyleSheet.absoluteFill}
                />
                <Svg width="100%" height={72} viewBox="0 0 375 72" preserveAspectRatio="none">
                  <Path
                    d="M0,30 C80,2 150,58 235,44 C300,33 340,10 375,22 L375,72 L0,72 Z"
                    fill={GOLD}
                  />
                </Svg>
              </View>

              <Pressable
                onPress={handleBack}
                accessibilityRole="button"
                accessibilityLabel={t.a11yBack}
                style={styles.hiddenBack}
                hitSlop={10}
              >
                <ChevronLeftIcon size={18} color={INK_SOFT} />
              </Pressable>
            </View>
          </View>
        </ScrollView>
      </KeyboardAvoidingView>
    </SafeAreaView>
  );
};
