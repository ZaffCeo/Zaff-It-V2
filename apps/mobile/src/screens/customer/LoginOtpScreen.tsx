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
import { BRAND_COLORS, RADII, SEMANTIC, SURFACE_CREAM, TOUCH_TARGETS } from '@zaff-it/shared/tokens';
import { useNavigation } from '@react-navigation/native';
import { track } from '@/services/telemetry';
import type { NativeStackNavigationProp } from '@react-navigation/native-stack';
import type { RootStackParamList } from '@/navigation/RootNavigator';
import { useAppStore, type UserRole } from '@/store/useAppStore';
import { getTranslation } from '@/i18n/translations';
import { LANGUAGE_LABELS, LANGUAGE_ORDER, type AppLanguage } from '@/i18n/types';
import { isSupabaseConfigured, supabase } from '@/services/supabase';
import {
  DEMO_OTP_ENABLED,
  DEMO_LOGIN_PHONE,
  DEMO_LOGIN_OTP,
  generateDemoOtp,
} from '@/services/otpAuth';
import { ErrorRetryBanner, PrimaryButton } from '@/components/StateViews';

// ── design palette ─────────────────────────────────────────────────────────
// Cream + brand. Every value below is DERIVED from `palette.ts`; none is a
// hand-picked hex. Re-brand the app and this screen follows automatically —
// including the cream paper, the hairline rules and the deep gold accents.
// `SEMANTIC.success` is used for the secure/verified line because that is a
// state, and states must not move when the brand does.
const CREAM = SURFACE_CREAM.background;
const CREAM_SHEET = SURFACE_CREAM.cream;
const INK = SURFACE_CREAM.textPrimary;
const INK_SOFT = SURFACE_CREAM.textSecondary;
const GOLD = BRAND_COLORS.goldenYellow;
const GOLD_DEEP = BRAND_COLORS.goldInkDeep;
const GOLD_LINE = SURFACE_CREAM.creamBorder;
const CARD = SURFACE_CREAM.surface1;
const TRUST_BG = SURFACE_CREAM.creamDeep;
const GREEN = SEMANTIC.success;

type Step = 'options' | 'phone' | 'otp';

// Inline SVG icons (font icons can fail to load on web builds).
type IconProps = { size?: number; color?: string };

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

const FlaskIcon = ({ size = 12, color = INK }: IconProps) => (
  <Svg width={size} height={size} viewBox="0 0 24 24">
    <Path d="M9 3h6M10 3v5L5.6 18a2 2 0 0 0 1.8 2.9h9.2A2 2 0 0 0 18.4 18L14 8V3" stroke={color} strokeWidth={1.9} fill="none" strokeLinecap="round" strokeLinejoin="round" />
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
    // One shot per tick: an interval keyed on `resendIn` was torn down and
    // rebuilt every second, so a slow render could skip ticks.
    const id = setTimeout(() => setResendIn((s) => (s <= 1 ? 0 : s - 1)), 1000);
    return () => clearTimeout(id);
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
      setErrorMsg('Backend is not configured. Set EXPO_PUBLIC_SUPABASE_URL.');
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
        track('login_fail', { stage: 'send_otp', reason: error.message });
        setErrorMsg(error.message);
        return;
      }
      setOtpSlots(Array<string>(6).fill(''));
      lastSubmittedRef.current = null;
      setStep('otp');
    } catch {
      track('login_fail', { stage: 'send_otp', reason: 'exception' });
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
      // SECURITY (audit 2026-12-02, CRIT-1 / cleanup): there is no backend
      // sign-in here any more. The demo path used to call
      // signInWithPassword() with credentials that were inlined into the
      // public bundle, against a real Supabase user. That user has been
      // deleted, so this now produces a purely local dev session — no token,
      // no server row, nothing an attacker gains by reading the bundle.
      // The whole block is unreachable in release builds (DEMO_OTP_ENABLED
      // requires __DEV__).
      let demoRole: UserRole | null = null;
      // SECURITY (audit 2026-12-02, CRIT-1): the `?role=admin` / /admin path
      // switch is a DEV-ONLY affordance. `__DEV__` is the hard gate — a release
      // bundle can never satisfy it regardless of EXPO_PUBLIC_ENV, so a shipped
      // web build cannot be walked into an admin UI by URL.
      const isDevelopmentEnv = __DEV__ && process.env.EXPO_PUBLIC_ENV !== 'production';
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
      if (navigation.canGoBack()) navigation.goBack();
      return;
    }

    // Real path: Supabase SMS verify.
    if (!isSupabaseConfigured()) {
      setErrorMsg('Backend is not configured. Set EXPO_PUBLIC_SUPABASE_URL.');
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
        track('login_fail', { stage: 'verify_otp', reason: error.message });
        setErrorMsg(error.message);
        return;
      }
      const user = data.user;
      if (user) {
        const metaRole = user.app_metadata?.role as UserRole | undefined;
        completeSignIn(user.id, user.phone ?? normalizedPhone, metaRole ?? 'customer');
      }
    } catch {
      track('login_fail', { stage: 'verify_otp', reason: 'exception' });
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
    setDemoCode(null);
    setErrorMsg(null);
    setPasskeyNote(false);
    setPasskeyError(null);
  };

  const fillOtp = (code: string) => {
    setOtpSlots(code.slice(0, 6).split(''));
    otpRefs.current.forEach((r) => r?.blur());
    if (!loading && code !== lastSubmittedRef.current) {
      lastSubmittedRef.current = code;
      handleVerifyOtp(code);
    }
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
              source={require('../../../assets/login-palace-bg-v2.png')}
              style={[styles.palaceBg, { height: Math.round(170 * Math.max(heroScale, 0.5)) }]}
              resizeMode="cover"
              accessibilityLabel="Makrana palace skyline"
            />
            <Image
              source={require('../../../assets/login-mascot-cheetah-v2.png')}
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
                source={require('../../../assets/zaff-logo-mark.png')}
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
                  ? `${t.loginHeroOtpA} +91 ${phoneDigits}`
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

                <Text style={styles.fieldLabel}>{t.phoneLabel}</Text>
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

                <PrimaryButton
                  label={t.sendOtpBtn}
                  onPress={handleSendOtp}
                  loading={loading}
                  disabled={!isPhoneValid}
                  mode="light"
                  icon="chatbubble-ellipses-outline"
                />
                <Text style={styles.hint}>{t.loginHintPrivacy}</Text>
                {DEMO_OTP_ENABLED ? (
                  <Text style={styles.hint}>Demo: 0000000000 · OTP 123456</Text>
                ) : null}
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
                    accessibilityLabel="Change phone number"
                    style={styles.textLinkBtn}
                    hitSlop={8}
                  >
                    <Text style={styles.textLinkLabel}>{t.changePhoneBtn}</Text>
                  </Pressable>
                </View>

                {authMode === 'demo' && demoCode !== null ? (
                  <View style={styles.demoBand}>
                    <View style={styles.demoBandLeft}>
                      <View style={styles.demoBadge}>
                        <FlaskIcon />
                        <Text style={styles.demoBadgeText}>DEMO</Text>
                      </View>
                      <Text style={styles.demoBandText}>
                        {t.demoCodeLabel}:{' '}
                        <Text style={styles.demoBandCode}>{demoCode}</Text>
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
                ) : null}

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

const styles = StyleSheet.create({
  safe: { flex: 1, backgroundColor: CREAM },
  flex: { flex: 1 },
  scroll: { flexGrow: 1, paddingBottom: 0, alignItems: 'center' },
  // In landscape the row must own the full width; centring it makes flex
  // resolve the form column to min-content (one character per line).
  scrollLandscape: { alignItems: 'stretch' },
  shell: { width: '100%', maxWidth: 470, flexGrow: 1 },
  // Landscape needs the full row width; the 470 cap is a portrait constraint.
  shellWide: { maxWidth: 1180 },
  // Landscape: hero rail on the left, form on the right. No stacked wave — the
  // hero's bottom edge sits against the form's left edge instead.
  // Landscape body: exactly two children — hero rail + form.
  bodyRow: {
    width: '100%',
    flexGrow: 1,
    // Only the form is in flow here; the hero is an absolutely-positioned rail.
    paddingLeft: 0,
  },
  sheetLandscape: {
    alignSelf: 'flex-start',
    // The rail is heroRailWidth wide (never more than 300dp); keep the form
    // clear of it and give it the rest.
    marginLeft: '34%',
    width: '64%',
    maxWidth: 620,
    borderRadius: 22,
    paddingVertical: 14,
  },

  // Top bar
  topBar: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 18,
    paddingTop: 8,
    paddingBottom: 6,
  },
  brandLockup: { flexDirection: 'row', alignItems: 'center', gap: 9, flex: 1 },
  brandBar: { width: 4, height: 30, borderRadius: 2, backgroundColor: GOLD },
  brandTitle: { fontSize: 15, fontWeight: '800', color: INK, letterSpacing: 0.1 },
  brandSubtitle: { fontSize: 11.5, fontStyle: 'italic', color: '#4A4234', marginTop: 1 },
  langPill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    backgroundColor: '#FFFDF6',
    borderRadius: RADII.full,
    borderWidth: 1,
    borderColor: SURFACE_CREAM.creamBorder,
    paddingHorizontal: 12,
    paddingVertical: 8,
  },
  langPillText: { fontSize: 12.5, fontWeight: '700', color: INK },

  langMenu: {
    position: 'absolute',
    top: 46,
    right: 16,
    zIndex: 30,
    backgroundColor: '#FFFDF6',
    borderRadius: 14,
    borderWidth: 1,
    borderColor: SURFACE_CREAM.creamBorder,
    paddingVertical: 6,
    minWidth: 148,
    shadowColor: BRAND_COLORS.goldInkDeep,
    shadowOpacity: 0.18,
    shadowRadius: 14,
    shadowOffset: { width: 0, height: 6 },
    elevation: 8,
  },
  langOption: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 14,
    paddingVertical: 10,
  },
  langOptionActive: { backgroundColor: SURFACE_CREAM.creamDeep },
  langOptionText: { fontSize: 13.5, fontWeight: '600', color: INK },
  langOptionTextActive: { fontWeight: '800' },

  // Hero
  hero: {
    position: 'relative',
    marginTop: 2,
    justifyContent: 'flex-start',
    overflow: 'hidden',
  },
  palaceBg: {
    position: 'absolute',
    left: 0,
    right: 0,
    bottom: 34,
    width: '100%',
    height: 170,
    opacity: 1,
  },
  mascot: { position: 'absolute', left: -10, bottom: 18 },
  logoBlock: {
    position: 'absolute',
    right: 10,
    top: '20%',
    alignItems: 'center',
  },
  logoMark: { marginBottom: 2 },
  logoWord: {
    fontSize: 30,
    fontWeight: '900',
    color: INK,
    letterSpacing: -0.6,
  },
  logoWordIt: { color: GOLD_DEEP },
  logoTag: { fontSize: 12.5, fontWeight: '600', color: INK, marginTop: 2 },
  logoSwoosh: { marginTop: 4 },
  heroWave: { position: 'absolute', left: 0, right: 0, bottom: -1 },

  // Sheet
  sheet: {
    backgroundColor: CREAM_SHEET,
    paddingHorizontal: 20,
    paddingTop: 4,
    paddingBottom: 26,
    alignItems: 'center',
  },
  welcome: {
    fontSize: 32,
    fontWeight: '900',
    color: INK,
    letterSpacing: -0.8,
    textAlign: 'center',
  },
  welcomeSub: {
    fontSize: 13.5,
    color: INK_SOFT,
    textAlign: 'center',
    marginTop: 6,
    lineHeight: 19,
    paddingHorizontal: 6,
  },
  welcomeSwoosh: { marginTop: 6, marginBottom: 14 },
  errorWrap: { alignSelf: 'stretch', marginBottom: 10 },

  // Choice cards
  choiceCard: {
    alignSelf: 'stretch',
    backgroundColor: CARD,
    borderRadius: 22,
    borderWidth: 1.5,
    borderColor: GOLD_LINE,
    paddingHorizontal: 12,
    paddingVertical: 12,
  },
  choiceRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 13,
    paddingVertical: 12,
    paddingHorizontal: 6,
    borderRadius: 16,
  },
  choiceRowPressed: { backgroundColor: SURFACE_CREAM.cream },
  choiceIcon: {
    width: 58,
    height: 58,
    borderRadius: 29,
    backgroundColor: GOLD,
    alignItems: 'center',
    justifyContent: 'center',
  },
  choiceTextWrap: { flex: 1 },
  choiceTitle: { fontSize: 19, fontWeight: '800', color: INK, letterSpacing: -0.3 },
  choiceSub: { fontSize: 12.5, color: INK_SOFT, marginTop: 2 },
  recommended: {
    position: 'absolute',
    top: -8,
    right: -8,
    backgroundColor: GOLD,
    borderTopLeftRadius: 12,
    borderBottomLeftRadius: 12,
    borderTopRightRadius: 16,
    borderBottomRightRadius: 16,
    paddingHorizontal: 12,
    paddingVertical: 5,
  },
  recommendedText: { fontSize: 11.5, fontWeight: '800', color: INK },
  orRow: { flexDirection: 'row', alignItems: 'center', gap: 10, paddingVertical: 6 },
  orLine: { flex: 1, height: 1.4, backgroundColor: SURFACE_CREAM.creamBorder },
  orPill: {
    backgroundColor: SURFACE_CREAM.creamDeep,
    borderRadius: RADII.full,
    paddingHorizontal: 14,
    paddingVertical: 5,
  },
  orText: { fontSize: 11.5, fontWeight: '800', color: SURFACE_CREAM.textSecondary, letterSpacing: 0.6 },
  passkeyNote: {
    fontSize: 12,
    color: BRAND_COLORS.goldInkDeep,
    textAlign: 'center',
    marginTop: 10,
    paddingHorizontal: 12,
    lineHeight: 17,
  },

  // Forms
  formCard: {
    alignSelf: 'stretch',
    backgroundColor: CARD,
    borderRadius: 22,
    borderWidth: 1.5,
    borderColor: GOLD_LINE,
    padding: 16,
    gap: 12,
  },
  backLink: { flexDirection: 'row', alignItems: 'center', gap: 2, alignSelf: 'flex-start' },
  backLinkText: { fontSize: 12.5, fontWeight: '700', color: INK_SOFT },
  fieldLabel: { fontSize: 12.5, fontWeight: '800', color: '#4A4234' },
  phoneRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    borderRadius: 14,
    paddingHorizontal: 14,
    height: TOUCH_TARGETS.primaryCtaHeight - 6,
    backgroundColor: '#FFF8E4',
    borderWidth: 1.4,
    borderColor: SURFACE_CREAM.creamBorder,
  },
  phoneRowFocused: { borderColor: GOLD, backgroundColor: '#FFFAEC' },
  phoneRowError: { borderColor: '#DC2626' },
  countryCode: { fontSize: 15, fontWeight: '800', color: INK, minWidth: 34 },
  countryDivider: { width: 1, height: 22, backgroundColor: SURFACE_CREAM.borderStrong },
  input: { flex: 1, fontSize: 16, fontWeight: '700', letterSpacing: 1, color: INK },
  hint: { fontSize: 10.5, textAlign: 'center', color: INK_SOFT },

  otpHeaderRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 8,
  },
  // Label yields width to the "Change number" link — without flexShrink the
  // 34-char label wrapped under the link and the two texts collided (CR).
  otpHeaderLabel: { flexShrink: 1, fontSize: 12 },
  textLinkBtn: { paddingVertical: 2 },
  textLinkLabel: { fontSize: 12, fontWeight: '800', color: GOLD_DEEP },

  demoBand: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 8,
    backgroundColor: SURFACE_CREAM.creamDeep,
    borderWidth: 1,
    borderColor: GOLD_LINE,
    borderRadius: 12,
    paddingHorizontal: 10,
    paddingVertical: 8,
  },
  demoBandLeft: { flex: 1, flexDirection: 'row', alignItems: 'center', gap: 8 },
  demoBadge: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 3,
    backgroundColor: GOLD,
    borderRadius: 6,
    paddingHorizontal: 6,
    paddingVertical: 3,
  },
  demoBadgeText: { color: INK, fontSize: 9.5, fontWeight: '900', letterSpacing: 0.5 },
  demoBandText: { flex: 1, color: '#4A4234', fontSize: 11.5, fontWeight: '600' },
  demoBandCode: { color: BRAND_COLORS.goldInkDeep, fontWeight: '900', letterSpacing: 2 },
  demoFillBtn: {
    backgroundColor: GOLD,
    borderRadius: 9,
    paddingHorizontal: 10,
    paddingVertical: 7,
  },
  demoFillText: { color: INK, fontSize: 11, fontWeight: '900' },

  otpRow: { flexDirection: 'row', justifyContent: 'space-between', gap: 7 },
  // minWidth 0 + explicit width: RN-web gives <input> a default ~20ch min-width
  // and `aspectRatio` then derives height from it — six boxes rendered 280px
  // wide inside a 338px card (founder screenshot 2026-12-02). width: 0 with
  // flexGrow lets the row divide evenly and aspectRatio keeps the square shape.
  otpBox: {
    flexGrow: 1,
    flexShrink: 1,
    flexBasis: 0,
    minWidth: 0,
    width: 0,
    borderRadius: 12,
    textAlign: 'center',
    fontSize: 20,
    fontWeight: '900',
    textAlignVertical: 'center',
    includeFontPadding: false,
    backgroundColor: '#FFF8E4',
    borderWidth: 1.3,
    borderColor: SURFACE_CREAM.creamBorder,
    color: INK,
  },
  otpBoxActive: { borderColor: GOLD, borderWidth: 1.8, backgroundColor: '#FFFAEC' },
  otpBoxFilled: { borderColor: GOLD_LINE },
  verifyingText: {
    fontSize: 12.5,
    fontWeight: '800',
    textAlign: 'center',
    paddingVertical: 10,
    color: GREEN,
  },
  resendRow: { alignItems: 'center' },
  resendBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    paddingVertical: 10,
    paddingHorizontal: 12,
  },
  resendText: { fontSize: 12.5, fontWeight: '800', color: GOLD_DEEP },

  // Trust strip
  trustStrip: {
    alignSelf: 'stretch',
    marginTop: 16,
    backgroundColor: TRUST_BG,
    borderRadius: 16,
    paddingVertical: 12,
    paddingHorizontal: 14,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 10,
  },
  trustShield: {
    width: 26,
    height: 26,
    borderRadius: 13,
    backgroundColor: GREEN,
    alignItems: 'center',
    justifyContent: 'center',
  },
  trustCopy: { flexShrink: 1 },
  trustTitle: { fontSize: 13, fontWeight: '800', color: SURFACE_CREAM.textPrimary },
  trustSub: { fontSize: 12, fontWeight: '600', color: SURFACE_CREAM.textSecondary, marginTop: 1 },

  // Footer
  footer: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 12,
    marginTop: 16,
    flexWrap: 'wrap',
  },
  footerItem: { flexDirection: 'row', alignItems: 'center', gap: 5 },
  footerText: { fontSize: 12, fontWeight: '600', color: '#4A4234' },
  footerDivider: { width: 1, height: 16, backgroundColor: SURFACE_CREAM.borderStrong },
  footerStrong: { fontSize: 13, fontWeight: '800', color: INK },
  footerSwoosh: { marginLeft: 4 },

  bottomWaveWrap: {
    marginTop: 'auto',
    height: 72,
    justifyContent: 'flex-end',
  },
  hiddenBack: {
    position: 'absolute',
    left: 10,
    bottom: 54,
    width: 30,
    height: 30,
    alignItems: 'center',
    justifyContent: 'center',
    borderRadius: 15,
    backgroundColor: 'rgba(255,255,255,0.55)',
    borderWidth: 1,
    borderColor: SURFACE_CREAM.creamBorder,
  },
});
