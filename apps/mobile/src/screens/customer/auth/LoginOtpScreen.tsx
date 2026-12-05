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
import React, { useEffect, useRef, useState } from 'react';
import {
  Image,
  KeyboardAvoidingView,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  useWindowDimensions,
  View,
} from 'react-native';
import { Text, TextInput } from '@/components/LocalizedText';
import { SafeAreaView } from 'react-native-safe-area-context';
import { LinearGradient } from 'expo-linear-gradient';
import Svg, { Circle, Path } from 'react-native-svg';
import { useNavigation } from '@react-navigation/native';
import type { NativeStackNavigationProp } from '@react-navigation/native-stack';
import type { RootStackParamList } from '@/navigation/types';
import { useAppStore, type UserRole } from '@/store/useAppStore';
import { getTranslation } from '@/i18n/translations';
import { LANGUAGE_LABELS, LANGUAGE_ORDER, type AppLanguage } from '@/i18n/types';
import { isSupabaseConfigured, supabase } from '@/core/api/supabase';
import {
} from '@/core/auth/otpAuth';
import { ErrorRetryBanner, PrimaryButton } from '@/components/StateViews';
import { CREAM_SHEET, GOLD, GOLD_DEEP, GREEN, INK, INK_SOFT } from './authPalette';
import { styles } from './loginStyles';


type Step = 'options' | 'phone' | 'otp';

// Inline SVG icons (font icons can fail to load on web builds).
type IconProps = { size?: number; color?: string };

const PhoneIcon = ({ size = 15, color = INK }: IconProps) => (
  <Svg width={size} height={size} viewBox="0 0 24 24" fill="none">
    <Path
      d="M7 2.5h10a2 2 0 0 1 2 2v15a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2v-15a2 2 0 0 1 2-2Z"
      stroke={color}
      strokeWidth={1.7}
    />
    <Path d="M10.5 18h3" stroke={color} strokeWidth={1.7} strokeLinecap="round" />
  </Svg>
);

const MailIcon = ({ size = 15, color = INK }: IconProps) => (
  <Svg width={size} height={size} viewBox="0 0 24 24" fill="none">
    <Path
      d="M3 6.5h18v11a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-11Z"
      stroke={color}
      strokeWidth={1.7}
    />
    <Path d="m3.5 7.5 8.5 6 8.5-6" stroke={color} strokeWidth={1.7} strokeLinejoin="round" />
  </Svg>
);

const GlobeIcon = ({ size = 15, color = INK }: IconProps) => (
  <Svg width={size} height={size} viewBox="0 0 24 24">
    <Circle cx={12} cy={12} r={9} stroke={color} strokeWidth={1.7} fill="none" />
    <Path d="M3 12h18M12 3c3 3.6 3 14.4 0 18M12 3c-3 3.6-3 14.4 0 18" stroke={color} strokeWidth={1.5} fill="none" />
  </Svg>
);

const ChevronDownIcon = ({ size = 13, color = INK }: IconProps) => (
  <Svg width={size} height={size} viewBox="0 0 24 24">
    <Path d="M5 9l7 7 7-7" stroke={color} strokeWidth={2.6} fill="none" strokeLinecap="round" strokeLinejoin="round" />
  </Svg>
);

const ChevronRightIcon = ({ size = 20, color = INK }: IconProps) => (
  <Svg width={size} height={size} viewBox="0 0 24 24">
    <Path d="M9 5l7 7-7 7" stroke={color} strokeWidth={2.4} fill="none" strokeLinecap="round" strokeLinejoin="round" />
  </Svg>
);

const ChevronLeftIcon = ({ size = 16, color = INK }: IconProps) => (
  <Svg width={size} height={size} viewBox="0 0 24 24">
    <Path d="M15 5l-7 7 7 7" stroke={color} strokeWidth={2.4} fill="none" strokeLinecap="round" strokeLinejoin="round" />
  </Svg>
);

const CheckIcon = ({ size = 15, color = INK }: IconProps) => (
  <Svg width={size} height={size} viewBox="0 0 24 24">
    <Path d="M5 13l4.5 4.5L19 7" stroke={color} strokeWidth={2.6} fill="none" strokeLinecap="round" strokeLinejoin="round" />
  </Svg>
);

const ChatIcon = ({ size = 26, color = INK }: IconProps) => (
  <Svg width={size} height={size} viewBox="0 0 24 24">
    <Path d="M4 4.5h16v11H10l-6 4.2V4.5z" stroke={color} strokeWidth={1.9} fill="none" strokeLinejoin="round" />
    <Path d="M8 8.6h8M8 12h5" stroke={color} strokeWidth={1.9} strokeLinecap="round" />
  </Svg>
);

const FingerprintIcon = ({ size = 28, color = INK }: IconProps) => (
  <Svg width={size} height={size} viewBox="0 0 24 24">
    <Path d="M12 20c-1.5 0-2.6-.7-3.6-1.7M12 3.2c4.8 0 8.6 3.4 8.6 8" stroke={color} strokeWidth={1.7} fill="none" strokeLinecap="round" />
    <Path d="M3.4 11.2C3.4 6.7 7.2 3.2 12 3.2s8.6 3.5 8.6 8c0 3.2-.7 6.4-2.3 8.8" stroke={color} strokeWidth={1.7} fill="none" strokeLinecap="round" />
    <Path d="M6.6 11.6c0-3 2.4-5.4 5.4-5.4s5.4 2.4 5.4 5.4c0 3-.7 5.9-1.9 7.9" stroke={color} strokeWidth={1.7} fill="none" strokeLinecap="round" />
    <Path d="M9.4 11.8c0-1.5 1.2-2.7 2.6-2.7s2.6 1.2 2.6 2.7c0 2.7-.5 4.9-1.3 6.6" stroke={color} strokeWidth={1.7} fill="none" strokeLinecap="round" />
    <Path d="M3.6 15.4c.6 2 1.8 3.6 3.4 4.6" stroke={color} strokeWidth={1.7} fill="none" strokeLinecap="round" />
  </Svg>
);

const ShieldCheckIcon = ({ size = 16, color = '#FFFFFF' }: IconProps) => (
  <Svg width={size} height={size} viewBox="0 0 24 24">
    <Path d="M12 2.8l7.5 3v6.4c0 4.6-3.1 7.9-7.5 9.4-4.4-1.5-7.5-4.8-7.5-9.4V5.8l7.5-3z" fill={color} />
    <Path d="M8.4 12.1l2.6 2.6 4.6-5" stroke={GREEN} strokeWidth={2.1} fill="none" strokeLinecap="round" strokeLinejoin="round" />
  </Svg>
);

const PinIcon = ({ size = 14, color = INK_SOFT }: IconProps) => (
  <Svg width={size} height={size} viewBox="0 0 24 24">
    <Path d="M12 21c4-4.4 6.5-7.6 6.5-10.6A6.5 6.5 0 0 0 5.5 10.4C5.5 13.4 8 16.6 12 21z" stroke={color} strokeWidth={1.8} fill="none" strokeLinejoin="round" />
    <Circle cx={12} cy={10.2} r={2.4} stroke={color} strokeWidth={1.8} fill="none" />
  </Svg>
);

const RefreshIcon = ({ size = 15, color = GOLD_DEEP }: IconProps) => (
  <Svg width={size} height={size} viewBox="0 0 24 24">
    <Path d="M20 12a8 8 0 1 1-2.4-5.7" stroke={color} strokeWidth={2} fill="none" strokeLinecap="round" />
    <Path d="M20 4.5V9h-4.6" stroke={color} strokeWidth={2} fill="none" strokeLinecap="round" strokeLinejoin="round" />
  </Svg>
);

const CheckCircleIcon = ({ size = 20, color = GREEN }: IconProps) => (
  <Svg width={size} height={size} viewBox="0 0 24 24">
    <Circle cx={12} cy={12} r={9.2} fill={color} />
    <Path d="M7.8 12.3l2.9 2.9 5.5-6" stroke="#FFFFFF" strokeWidth={2.1} fill="none" strokeLinecap="round" strokeLinejoin="round" />
  </Svg>
);

/**
 * Passkey errors surface raw GoTrue strings ("passkey_disabled",
 * "webauthn_disabled", "WebAuthn is not supported"). Map the ones we know to
 * an actionable line; anything else keeps the server text so support can debug.
 */
const friendlyPasskeyError = (raw: string, code?: string | null): string => {
  // Prefer the stable GoTrue error code (CR r1) — messages are user-facing
  // prose that can change between releases, codes are the contract.
  const key = `${code ?? ''} ${raw}`;
  if (/passkey_disabled|webauthn_disabled|passkeys?_?not_?enabled/i.test(key)) {
    return 'Passkeys are not enabled on Zaff-It yet. Use OTP to sign in.';
  }
  if (
    /webauthn_not_supported|browser.*not.*support|not supported|unsupported|isSecureContext|NotAllowedError|SecurityError/i.test(
      key,
    )
  ) {
    return 'This device or browser cannot use passkeys right now. Use OTP to sign in.';
  }
  if (/previously_registered|already.*registered|duplicate|credential.*exists/i.test(key)) {
    return 'This device already has a passkey for Zaff-It. Sign in with it or use OTP.';
  }
  return raw;
};

export const LoginOtpScreen: React.FC = () => {
  const language = useAppStore((s) => s.language);
  const setLanguage = useAppStore((s) => s.setLanguage);
  const setSession = useAppStore((s) => s.setSession);
  const navigation = useNavigation<NativeStackNavigationProp<RootStackParamList>>();
  const t = getTranslation(language);
  const { width, height } = useWindowDimensions();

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
  const otpLen = channel === 'email' ? 8 : 6;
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
      setErrorMsg('Backend is not configured. Set EXPO_PUBLIC_SUPABASE_URL.');
      return;
    }
    setResendIn(60);
    setLoading(true);
    try {
      const { error } = await supabase.auth.signInWithOtp({ email: addr });
      if (error) {
        setErrorMsg(error.message);
        return;
      }
      lastSubmittedRef.current = null;
      // Supabase's email OTP default template sends EIGHT digits, not six.
      setOtpSlots(Array<string>(8).fill(''));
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

    // One path: Supabase native SMS (the only auth provider).
    if (!isSupabaseConfigured()) {
      setErrorMsg('Backend is not configured. Set EXPO_PUBLIC_SUPABASE_URL.');
      return;
    }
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

    // Real path: Supabase SMS verify.
    if (!isSupabaseConfigured()) {
      setErrorMsg('Backend is not configured. Set EXPO_PUBLIC_SUPABASE_URL.');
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
        setErrorMsg(error.message);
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
      const { data, error } = await supabase.auth.signInWithPasskey();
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
  const isShort = height < 700;
  const isVeryShort = height < 560;

  // Hero scale: 1 on a normal portrait phone, tapering to 0.34 when vertical
  // space is scarce. Never below 0.34 — the mascot must stay recognisable.
  // Landscape gets its own layout (hero and form side by side) rather than an
  // ever-smaller stacked one, so the hero does not need to shrink much.
  const heroScale = isVeryShort ? 0.34 : isShort ? 0.62 : isLandscape ? 0.95 : 1;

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
  const shellPad = isVeryShort ? 8 : isShort ? 12 : 18;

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
                <Text style={styles.brandTitle}>ZaffMind Technology</Text>
                <Text style={styles.brandSubtitle}>Innovate &amp; Dominate</Text>
              </View>
            </View>

            <Pressable
              onPress={() => setLangOpen((v) => !v)}
              accessibilityRole="button"
              accessibilityLabel="Change language"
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
                      setLanguage(code);
                      setLangOpen(false);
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
          {/* ── Hero: palace, mascot, logo ────────────────────────── */}
          <View
            style={[
              styles.hero,
              { height: mascotWidth * 1.18, marginTop: shellPad },
              // Landscape: the hero becomes a fixed-width left rail that fills
              // the row height, instead of a stacked band that eats the screen.
              isLandscape && {
                position: 'absolute',
                left: 0,
                top: 0,
                width: heroRailWidth,
                height: height - 24,
                marginTop: 0,
                pointerEvents: 'none',
              },
            ]}
          >
            <Image
              source={require('../../../../assets/login-palace-bg-v2.png')}
              style={[styles.palaceBg, { height: Math.round(170 * Math.max(heroScale, 0.5)) }]}
              resizeMode="cover"
              accessibilityLabel="Makrana palace skyline"
            />
            <Image
              source={require('../../../../assets/login-mascot-cheetah-v2.png')}
              style={[styles.mascot, { width: mascotWidth, height: mascotWidth * 1.09 }]}
              resizeMode="contain"
              accessibilityLabel="Zaffy mascot"
            />

            <View
              style={[
                styles.logoBlock,
                { width: logoWidth + 14, top: isVeryShort ? '8%' : '20%' },
              ]}
            >
              <Image
                source={require('../../../../assets/zaff-logo-mark.png')}
                style={[styles.logoMark, { width: logoWidth, height: logoWidth * 0.5 }]}
                resizeMode="contain"
                accessibilityLabel="Zaff-It logo"
              />
              <Text style={styles.logoWord}>
                Zaff<Text style={styles.logoWordIt}>-It</Text>
              </Text>
              <Text style={styles.logoTag}>Need-It? Zaff-It</Text>
              <Svg width={logoWidth * 0.9} height={8} style={styles.logoSwoosh}>
                <Path
                  d={`M2,6 C${logoWidth * 0.28},1 ${logoWidth * 0.6},1 ${logoWidth * 0.86},5`}
                  stroke={GOLD_DEEP}
                  strokeWidth={3}
                  strokeLinecap="round"
                  fill="none"
                />
              </Svg>
            </View>

            {/* Hero → sheet cream wave */}
            <Svg
              style={styles.heroWave}
              width="100%"
              height={46}
              viewBox="0 0 375 46"
              preserveAspectRatio="none"
            >
              <Path
                d="M0,26 C70,46 120,8 190,16 C258,24 300,44 375,20 L375,46 L0,46 Z"
                fill={CREAM_SHEET}
              />
            </Svg>
          </View>

          {/* ── Sheet ────────────────────────────────────────────── */}
          <View style={[styles.sheet, isLandscape && styles.sheetLandscape]}>
            {/* "Welcome Back!" greets a first-time visitor like a returning one.
                This screen is the only door, so most arrivals are new. */}
            <Text style={styles.welcome}>Welcome to ZAFF-IT</Text>
            <Text style={styles.welcomeSub}>
              {step === 'options'
                ? 'Sign in to continue shopping in Makrana & Borawar'
                : step === 'otp'
                  ? `${t.loginHeroOtpA} ${channel === 'email' ? email.trim() : `+91 ${phoneDigits}`}`
                  : channel === 'email'
                    ? 'Enter your email to sign in. Creating an account is free.'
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
                    accessibilityLabel="Continue with OTP"
                    style={({ pressed }) => [styles.choiceRow, pressed && styles.choiceRowPressed]}
                  >
                    <View style={styles.choiceIcon}>
                      <ChatIcon />
                    </View>
                    <View style={styles.choiceTextWrap}>
                      <Text style={styles.choiceTitle}>Continue with OTP</Text>
                      <Text style={styles.choiceSub}>Get a secure OTP on your mobile</Text>
                    </View>
                    <ChevronRightIcon />
                    <View style={styles.recommended}>
                      <Text style={styles.recommendedText}>Recommended</Text>
                    </View>
                  </Pressable>

                  <View style={styles.orRow}>
                    <View style={styles.orLine} />
                    <View style={styles.orPill}>
                      <Text style={styles.orText}>OR</Text>
                    </View>
                    <View style={styles.orLine} />
                  </View>

                  <Pressable
                    onPress={() => {
                      if (passkeyLoading) return;
                      void handlePasskeySignIn();
                    }}
                    disabled={passkeyLoading}
                    accessibilityRole="button"
                    accessibilityLabel="Continue with Passkey"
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
                      <Text style={styles.choiceTitle}>Continue with Passkey</Text>
                      <Text style={styles.choiceSub}>
                        {passkeyLoading ? 'Opening passkey prompt…' : 'Fingerprint, Face Unlock or PIN'}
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
                  accessibilityLabel="Back"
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
                  {([
                    { key: 'phone' as const, label: 'Mobile OTP', Icon: PhoneIcon },
                    { key: 'email' as const, label: 'Email OTP', Icon: MailIcon },
                  ]).map((opt) => {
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
                        accessibilityLabel={`Sign in with ${opt.label}`}
                        style={[styles.segmentItem, active && styles.segmentItemActive]}
                      >
                        <opt.Icon size={15} color={active ? INK : INK_SOFT} />
                        <Text style={[styles.segmentLabel, active && styles.segmentLabelActive]}>
                          {opt.label}
                        </Text>
                      </Pressable>
                    );
                  })}
                </View>

                <Text style={styles.fieldLabel}>
                  {channel === 'email' ? 'Your email address' : t.phoneLabel}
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
                      accessibilityLabel="Email address"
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
                    value={phoneDigits}
                    onChangeText={(txt) => setPhoneDigits(txt.replace(/\D/g, '').slice(0, 10))}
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
                  {phoneDigits.length === 10 ? (
                    <CheckCircleIcon />
                  ) : null}
                </View>
                )}

                <PrimaryButton
                  label={channel === 'email' ? 'Email me a code' : t.sendOtpBtn}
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
                    accessibilityLabel={channel === 'email' ? 'Change email address' : 'Change phone number'}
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
                        accessibilityLabel={`${t.otpLabel} digit ${i + 1}`}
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

                <View style={styles.resendRow}>
                  <Pressable
                    onPress={handleSendOtp}
                    disabled={loading || resendIn > 0}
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

                {/*
                 * Honest fallback. Until an SMS provider is configured on the
                 * project, signInWithOtp succeeds and no message ever arrives —
                 * the screen would sit on an empty OTP box with a working
                 * resend button and no explanation. Saying so, and naming the
                 * one number that has a test code, costs nothing and stops a
                 * new user from concluding the app is broken.
                 */}
                <View style={styles.noSmsCard}>
                  <Text style={styles.noSmsTitle}>SMS not received?</Text>
                  <Text style={styles.noSmsBody}>
                    SMS delivery is being switched on for launch. Until then the
                    founder number has a test code — support can sign you in
                    manually.
                  </Text>
                </View>
              </View>
            ) : null}

            {/* ── Trust strip ───────────────────────────────────── */}
            <View style={styles.trustStrip}>
              <View style={styles.trustShield}>
                <ShieldCheckIcon />
              </View>
              <View style={styles.trustCopy}>
                <Text style={styles.trustTitle}>Your data is safe with ZaffMind Technology</Text>
                <Text style={styles.trustSub}>— Powered by ZaffID</Text>
              </View>
            </View>

            {/* ── Footer ────────────────────────────────────────── */}
            <View style={styles.footer}>
              <View style={styles.footerItem}>
                <PinIcon />
                <Text style={styles.footerText}>Makrana • Rajasthan • India</Text>
              </View>
              <View style={styles.footerDivider} />
              <View style={styles.footerItem}>
                <Text style={styles.footerStrong}>Innovate &amp; Dominate</Text>
                <Svg width={64} height={7} style={styles.footerSwoosh}>
                  <Path
                    d="M2,5 C18,1 44,1 62,4"
                    stroke={GOLD_DEEP}
                    strokeWidth={2.6}
                    strokeLinecap="round"
                    fill="none"
                  />
                </Svg>
              </View>
            </View>
          </View>

          {/* ── Bottom gold wave ───────────────────────────────── */}
          <View style={styles.bottomWaveWrap} pointerEvents="none">
            <LinearGradient
              colors={['rgba(255,199,3,0.10)', 'rgba(255,199,3,0.30)']}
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
            accessibilityLabel="Back"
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

