/**
 * AccountComplianceScreen — Profile 2.0 (Wave-A)
 * Hero identity (editable name, avatar initials), live stats (Wallet/ZaffID/Pro),
 * grouped link grid, honest "coming soon" vertical placeholders,
 * preferences, legal & DPDP account deletion.
 */
import React, { useCallback, useEffect, useState, useRef } from 'react';
import {
  Alert,
  Image,
  Modal,
  Platform,
  Pressable,
  ScrollView,
  View,
} from 'react-native';
import { Text, TextInput } from '@/components/LocalizedText';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useNavigation } from '@react-navigation/native';
import { CommonActions } from '@react-navigation/native';
import type { NativeStackNavigationProp } from '@react-navigation/native-stack';
import type { CustomerStackParamList } from '@/navigation/types';
import { Ionicons } from '@expo/vector-icons';
import {
  BRAND_COLORS,
  BRAND_GRADIENTS,
  STATUS_COLORS,
  SURFACE_CREAM,
} from '@zaff-it/shared/tokens';

import { styles } from './styles';
import { useProfileName } from './useProfileName';
import { LinearGradient } from 'expo-linear-gradient';
import { useAppStore } from '@/store/useAppStore';
import {
  getTranslation,
  LANGUAGE_LABELS,
  LANGUAGE_ORDER,
  type AppLanguage,
} from '@/i18n/translations';
import {
  isSupabaseConfigured,
  supabase,
  SUPABASE_FUNCTIONS_URL,
} from '@/core/api/supabase';
import { registerPushToken, unregisterPushToken } from '@/integrations/notifications/push';
import { ErrorRetryBanner, PrimaryButton } from '@/components/StateViews';
import { ScreenBackChip } from '@/components/Chrome';
import { useAutoHideBar } from '@/core/navigation/useAutoHideBar';
import { useBottomBarHeight } from '@/core/navigation/components/ZaffTabBar';
import {
  ComingSoonCard,
  LinkRow,
  SectionCard,
  StatTile,
  type ChromeMode,
} from '@/components/Chrome';

const LANGUAGES: AppLanguage[] = LANGUAGE_ORDER;
type ProfileData = {
  fullName: string | null;
  avatarUrl: string | null;
  phone: string | null;
};

/**
 * Passkey errors arrive as raw GoTrue codes ("passkey_disabled"). Map the
 * known ones to an actionable line; unknown errors keep the server text.
 */
const friendlyPasskeyError = (raw: string, code?: string | null): string => {
  // Stable GoTrue error codes first (CR r1), message text second.
  const key = `${code ?? ''} ${raw}`;
  if (/passkey_disabled|webauthn_disabled|passkeys?_?not_?enabled/i.test(key)) {
    return 'Passkeys are not enabled on Zaff-It yet. Our team is turning them on.';
  }
  if (/previously_registered|already.*registered|duplicate|credential.*exists/i.test(key)) {
    return 'This device already has a passkey for Zaff-It — try signing in with it.';
  }
  if (
    /webauthn_not_supported|browser.*not.*support|not supported|unsupported|isSecureContext|NotAllowedError|SecurityError/i.test(
      key,
    )
  ) {
    return 'This device or browser cannot use passkeys right now.';
  }
  return raw;
};

export const AccountComplianceScreen: React.FC = () => {
  const navigation = useNavigation<NativeStackNavigationProp<CustomerStackParamList>>();
  const language = useAppStore((s) => s.language);
  /** Bottom bar hides on forward scroll, returns on back-scroll. */
  const onScrollChrome = useAutoHideBar();
  /* The dock floats over the page, so the scroll content must clear it. */
  const bottomBarHeight = useBottomBarHeight();
  const phone = useAppStore((s) => s.phone);
  const userId = useAppStore((s) => s.userId);
  const role = useAppStore((s) => s.role);
  const setLanguage = useAppStore((s) => s.setLanguage);
  const setRole = useAppStore((s) => s.setRole);
  const signOutReset = useAppStore((s) => s.signOutReset);
  const t = getTranslation(language);
  const mode: ChromeMode = 'light'; // W29: customer surfaces = light-cream
  const surface = SURFACE_CREAM;

  const [legalModal, setLegalModal] = useState<'privacy' | 'terms' | null>(null);
  const [deleteModalOpen, setDeleteModalOpen] = useState(false);
  const [deleting, setDeleting] = useState(false);
  const [deleteDone, setDeleteDone] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  // Persona workspace — earned roles only (037: my_roles + register_as_merchant)
  const [myRoles, setMyRoles] = useState<string[]>([]);
  const [myMerchantName, setMyMerchantName] = useState<string | null>(null);
  const [myStore, setMyStore] = useState<{
    name: string;
    isOpen: boolean;
    opensAt: string;
    closesAt: string;
  } | null>(null);

  // Profile 2.0 live data
  const [profile, setProfile] = useState<ProfileData>({
    fullName: null,
    avatarUrl: null,
    phone: null,
  });
  const [walletCoins, setWalletCoins] = useState<number | null>(null);
  const [zaffPublicId, setZaffPublicId] = useState<string | null>(null);
  const [zaffStatus, setZaffStatus] = useState<string | null>(null);
  const [proPlan, setProPlan] = useState<string | null>(null);
  /*
   * Name editing owns six pieces of state and one async command. It lived here
   * inline; it now lives in ./useProfileName so the cooldown rules can be read
   * without scrolling past the rest of this screen.
   */
  const nameEditor = useProfileName({
    userId,
    currentName: profile.fullName ?? '',
    initialChangesUsed: 0,
    initialNextChangeAt: null,
    onSaved: (fullName) => setProfile((p) => ({ ...p, fullName })),
    setScreenError: setErrorMsg,
  });

  const [comingSoonNote, setComingSoonNote] = useState<string | null>(null);
  const [passkeyBusy, setPasskeyBusy] = useState(false);
  const [passkeyMsg, setPasskeyMsg] = useState<string | null>(null);
  const [passkeys, setPasskeys] = useState<
    { id: string; friendly_name?: string; created_at: string; last_used_at?: string }[]
  >([]);
  const [passkeysLoading, setPasskeysLoading] = useState(false);
  const [passkeyDeletingId, setPasskeyDeletingId] = useState<string | null>(null);

  const initials = (profile.fullName ?? phone ?? 'Z')
    .replace(/[^a-zA-Z ]/g, ' ')
    .trim()
    .split(/\s+/)
    .slice(0, 2)
    .map((w) => w.charAt(0).toUpperCase())
    .join('') || 'Z';

  const loadProfileData = useCallback(async () => {
    if (!isSupabaseConfigured()) return;
    try {
      const { data: sess } = await supabase.auth.getSession();
      const uid = sess.session?.user?.id;
      if (!uid) return;

      void (async () => {
        const { data } = await supabase
          .from('profiles')
          .select('full_name, avatar_url, phone')
          .eq('id', uid)
          .maybeSingle();
        if (data) {
          setProfile({
            fullName: data.full_name ?? null,
            avatarUrl: data.avatar_url ?? null,
            phone: data.phone ?? null,
          });
        }
      })();

      void (async () => {
        const { data: profRow } = await supabase
          .from('profiles')
          .select('name_change_count, last_name_change_at')
          .eq('id', uid)
          .maybeSingle();
        if (profRow) {
          const used = Number(profRow.name_change_count ?? 0);
          // BUGFIX: the modal needs the NEXT allowed date (last change + 30d),
          // not the past last-change date — the old code displayed a date in
          // the past, making the working cooldown look like a broken feature.
          const last = profRow.last_name_change_at
            ? new Date(String(profRow.last_name_change_at))
            : null;
          nameEditor.hydrate(
            used,
            last && used >= 2
              ? new Date(last.getTime() + 30 * 86_400_000).toISOString()
              : null,
          );
        }
      })();

      void (async () => {
        const { data } = await supabase
          .from('wallet_ledger')
          .select('balance_after')
          .eq('user_id', uid)
          .order('created_at', { ascending: false })
          .limit(1);
        if (data && data.length > 0) {
          setWalletCoins(Number(data[0].balance_after ?? 0));
        }
      })();

      void (async () => {
        // my_zaffid shape: { exists, identity: { public_id, status, ... }, connected_apps, event_count }
        const { data, error } = await supabase.rpc('my_zaffid');
        if (!error && data && typeof data === 'object') {
          const d = data as Record<string, unknown>;
          const ident = d.identity as Record<string, unknown> | undefined;
          if (d.exists === true && ident && typeof ident.public_id === 'string') {
            setZaffPublicId(ident.public_id);
            setZaffStatus(typeof ident.status === 'string' ? ident.status : null);
          } else {
            setZaffPublicId(null);
            setZaffStatus(null);
          }
        }
      })();

      void (async () => {
        const { data } = await supabase
          .from('pro_memberships')
          .select('plan, status, expires_at')
          .eq('user_id', uid)
          .eq('status', 'active')
          .order('expires_at', { ascending: false })
          .limit(1);
        if (data && data.length > 0) {
          setProPlan(String(data[0].plan ?? 'pro'));
        }
      })();
    } catch {
      // keep placeholder state on failure
    }
  }, []);

  useEffect(() => {
    void loadProfileData();
  }, [loadProfileData]);

  // Persona workspace: earned roles + merchant persona (037 RPCs)
  useEffect(() => {
    if (!isSupabaseConfigured() || userId === null) return;
    void (async () => {
      const { data: rolesData } = await supabase.rpc('my_roles');
      if (Array.isArray(rolesData)) {
        setMyRoles(rolesData.map((r) => String((r as Record<string, unknown>).role ?? '')));
      }
      const { data: mRows } = await supabase
        .from('merchants')
        .select('id, business_name')
        .eq('owner_user_id', userId)
        .eq('is_active', true)
        .limit(1);
      if (mRows && mRows.length > 0) {
        setMyMerchantName(String(mRows[0].business_name ?? 'Merchant'));
        const { data: sRows } = await supabase
          .from('stores')
          .select('name, is_open, opens_at, closes_at')
          .eq('merchant_id', mRows[0].id)
          .eq('is_active', true)
          .limit(1);
        if (sRows && sRows.length > 0) {
          setMyStore({
            name: String(sRows[0].name ?? ''),
            isOpen: Boolean(sRows[0].is_open),
            opensAt: String(sRows[0].opens_at ?? '').slice(0, 5),
            closesAt: String(sRows[0].closes_at ?? '').slice(0, 5),
          });
        }
      }
    })();
  }, [userId]);

  const handleLanguageChange = async (nextLang: AppLanguage) => {
    setLanguage(nextLang);
    if (isSupabaseConfigured() && userId !== null) {
      await supabase
        .from('profiles')
        .update({ preferred_language: nextLang })
        .eq('id', userId);
    }
  };


  const handleDeleteAccount = async () => {
    setErrorMsg(null);
    if (!isSupabaseConfigured()) {
      setDeleteDone(true);
      setDeleteModalOpen(false);
      return;
    }

    setDeleting(true);
    try {
      const { data: sessionData } = await supabase.auth.getSession();
      const token = sessionData.session?.access_token ?? '';
      const response = await fetch(
        `${SUPABASE_FUNCTIONS_URL}/auth-delete-account`,
        {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            Authorization: `Bearer ${token}`,
          },
        },
      );
      if (!response.ok) {
        setErrorMsg(t.errorGeneric);
        return;
      }
      setDeleteDone(true);
      setDeleteModalOpen(false);
    } catch {
      setErrorMsg(t.errorGeneric);
    } finally {
      setDeleting(false);
    }
  };

  // CR fix: which operation the visible error belongs to ('profile' default).
  // Ref (not state/let) — survives the re-render the error triggers.
  const failedOpRef = useRef<'profile' | 'signout'>('profile');

  const handleSignOut = async () => {
    if (isSupabaseConfigured()) {
      // Push token unlink happens while the session is still alive (RLS) —
      // best-effort, never blocks sign-out itself.
      await unregisterPushToken().catch(() => null);
      const { error } = await supabase.auth.signOut();
      // CR fix: if server sign-out fails (network), the refresh token is still
      // valid — wiping local state would silently re-hydrate a half-signed-out
      // device. Keep session + basket and surface the error instead.
      if (error) {
        failedOpRef.current = 'signout';
        setErrorMsg('Sign out failed. Check your network and try again.');
        // session is retained — restore push registration for it (CR r1)
        registerPushToken().catch(() => null);
        return;
      }
    }
    signOutReset();
  };

  const loadPasskeys = useCallback(async () => {
    if (!isSupabaseConfigured() || userId === null) {
      setPasskeys([]);
      return;
    }
    setPasskeysLoading(true);
    try {
      const { data, error } = await supabase.auth.passkey.list();
      if (error) {
        setPasskeyMsg(friendlyPasskeyError(error.message, error.code));
        return;
      }
      setPasskeys(Array.isArray(data) ? data : []);
    } catch (e) {
      setPasskeyMsg(e instanceof Error ? friendlyPasskeyError(e.message) : 'Could not load passkeys.');
    } finally {
      setPasskeysLoading(false);
    }
  }, [userId]);

  const handleDeletePasskey = async (passkeyId: string) => {
    if (passkeyDeletingId !== null) return;
    Alert.alert(
      'Remove passkey?',
      'You will no longer be able to sign in with this passkey.',
      [
        { text: 'Cancel', style: 'cancel' },
        {
          text: 'Remove',
          style: 'destructive',
          onPress: async () => {
            setPasskeyDeletingId(passkeyId);
            setPasskeyMsg(null);
            try {
              const { error } = await supabase.auth.passkey.delete({ passkeyId });
              if (error) {
                setPasskeyMsg(friendlyPasskeyError(error.message, error.code));
                return;
              }
              setPasskeys((prev) => prev.filter((p) => p.id !== passkeyId));
              setPasskeyMsg('Passkey removed.');
            } catch (e) {
              setPasskeyMsg(e instanceof Error ? friendlyPasskeyError(e.message) : 'Could not remove passkey.');
            } finally {
              setPasskeyDeletingId(null);
            }
          },
        },
      ],
    );
  };

  const handleRegisterPasskey = async () => {
    if (passkeyBusy) return;
    setPasskeyMsg(null);
    if (Platform.OS !== 'web') {
      setPasskeyMsg('Passkeys are only supported in the web browser. Use OTP sign-in on this device.');
      return;
    }
    if (userId === null) {
      setPasskeyMsg('Sign in first to add a passkey.');
      return;
    }
    if (!isSupabaseConfigured()) {
      setPasskeyMsg('Backend is not configured. Passkeys need Supabase Auth.');
      return;
    }
    setPasskeyBusy(true);
    try {
      const { error } = await supabase.auth.registerPasskey();
      if (error) {
        setPasskeyMsg(friendlyPasskeyError(error.message, error.code));
        return;
      }
      setPasskeyMsg('Passkey added. You can now sign in with fingerprint, face or PIN.');
    } catch (e) {
      setPasskeyMsg(
        e instanceof Error ? friendlyPasskeyError(e.message) : 'Could not add passkey. Try again.',
      );
    } finally {
      setPasskeyBusy(false);
    }
    // Refresh the list after a successful registration.
    if (isSupabaseConfigured()) {
      void loadPasskeys();
    }
  };

  useEffect(() => {
    void loadPasskeys();
  }, [loadPasskeys]);

  const walletRupees =
    walletCoins === null ? '—' : `₹${(walletCoins / 10).toFixed(2)}`;

  /** Guest (browsing without an account) — several tiles must show an honest
   *  sign-in prompt instead of implying data the account does not have. */
  const isGuest = userId === null;

  const showComingSoon = (label: string) => {
    setComingSoonNote(`${label} is coming soon. The backend is live; the UI is on the way.`);
  };

  return (
    <SafeAreaView
      style={[styles.safe, { backgroundColor: surface.background }]}
      edges={['top', 'left', 'right']}
    >
      <View style={[styles.header, { borderBottomColor: surface.border }]}>
        <ScreenBackChip />
        <View>
          <Text style={[styles.headerTitle, { color: surface.textPrimary }]}>
            {t.accountTitle}
          </Text>
          <Text style={[styles.phoneSub, { color: surface.textMuted }]}>
            {profile.phone ?? phone ?? (isGuest ? t.guestModeLabel : 'Customer')}
          </Text>
        </View>
      </View>

      <ScrollView
        contentContainerStyle={[styles.scrollContent, { paddingBottom: bottomBarHeight }]}
        onScroll={onScrollChrome}
        scrollEventThrottle={16}
      >
        {errorMsg !== null ? (
          <ErrorRetryBanner
            message={errorMsg}
            retryLabel={t.retryBtn}
            onRetry={() => {
              setErrorMsg(null);
              // CR fix: retry the operation that FAILED — a failed sign-out
              // must re-attempt sign-out, not the profile loader.
              if (failedOpRef.current === 'signout') {
                void handleSignOut();
              } else {
                void loadProfileData();
              }
            }}
            mode="light"
          />
        ) : null}

        {deleteDone ? (
          <View
            style={[
              styles.successBanner,
              { backgroundColor: STATUS_COLORS.successBgLight },
            ]}
          >
            <Text
              style={[
                styles.successBannerText,
                { color: STATUS_COLORS.successTextLight },
              ]}
            >
              {t.deleteAccountSuccess}
            </Text>
          </View>
        ) : null}

        {/* ── Guest call-to-action ───────────────────────────────────
            A guest has no obvious way back to sign-in once they are browsing.
            This card is the only entry point in the Account tab, so it must
            state the benefit (cart + orders) and lead straight to LoginOtp. */}
        {isGuest ? (
          <Pressable
            onPress={() => navigation.navigate('LoginOtp')}
            accessibilityRole="button"
            accessibilityLabel="Sign in or create account"
            style={({ pressed }) => [
              styles.guestCta,
              {
                backgroundColor: BRAND_COLORS.charcoalBlack,
                borderColor: BRAND_COLORS.goldBorder,
              },
              pressed && { opacity: 0.9 },
            ]}
          >
            <Ionicons name="person-circle-outline" size={34} color={BRAND_COLORS.goldenYellow} />
            <View style={{ flex: 1 }}>
              <Text style={[styles.guestCtaTitle, { color: BRAND_COLORS.softWhite }]}>
                {t.guestSignInTitle}
              </Text>
              <Text style={[styles.guestCtaSub, { color: '#D6D3C8' }]}>
                {t.guestSignInSubtitle}
              </Text>
            </View>
            <Ionicons name="chevron-forward" size={18} color={BRAND_COLORS.goldenYellow} />
          </Pressable>
        ) : null}

        {/* ── Hero identity ─────────────────────────────────────────── */}
        <SectionCard mode={mode} style={styles.heroCard}>
          <View style={styles.heroRow}>
            {profile.avatarUrl !== null && profile.avatarUrl !== '' ? (
              <Image source={{ uri: profile.avatarUrl }} style={styles.avatarImg} />
            ) : (
              <View
                style={[
                  styles.avatar,
                  {
                    backgroundColor: BRAND_COLORS.charcoalBlack,
                  },
                ]}
              >
                <Text
                  style={[
                    styles.avatarText,
                    {
                      color: BRAND_COLORS.goldenYellow,
                    },
                  ]}
                >
                  {initials}
                </Text>
              </View>
            )}
            <View style={styles.heroTextWrap}>
              <View style={styles.heroNameRow}>
                <Text
                  numberOfLines={1}
                  style={[styles.heroName, { color: surface.textPrimary }]}
                >
                  {profile.fullName ?? (isGuest ? t.guestProfileTileLabel : 'Set your name')}
                </Text>
                {/* Guest has no profile yet — an edit pencil next to "Sign in" invites
                    them to rename nobody. The sign-in CTA below is the action. */}
                {!isGuest && (
                  <Pressable
                    onPress={() => {
                      nameEditor.open();
                    }}
                    accessibilityRole="button"
                    accessibilityLabel="Edit name"
                    style={[
                      styles.nameEditBtn,
                      { backgroundColor: surface.surface2, borderColor: surface.border },
                    ]}
                  >
                    <Ionicons
                      name="pencil"
                      size={14}
                      color={surface.textSecondary}
                    />
                  </Pressable>
                )}
              </View>
              <Text style={[styles.heroPhone, { color: surface.textMuted }]}>
                {profile.phone ?? phone ?? '—'}
              </Text>
              <View style={styles.heroChips}>
                <Pressable
                  onPress={() => navigation.navigate('ZaffId')}
                  accessibilityRole="button"
                  accessibilityLabel="Open ZaffID"
                  style={[styles.heroChip, { backgroundColor: BRAND_COLORS.goldSoft }]}
                >
                  <Ionicons name="id-card" size={11} color={BRAND_COLORS.goldInkDeep} />
                  <Text style={[styles.heroChipText, { color: BRAND_COLORS.goldPressedText }]}>
                    {zaffPublicId ?? (isGuest ? t.guestZaffIdTileLabel : 'Create your ZaffID')}
                  </Text>
                  {zaffStatus === 'deactivated' && (
                    <Text style={[styles.heroChipText, { color: STATUS_COLORS.error }]}>
                      · OFF
                    </Text>
                  )}
                  <Ionicons name="chevron-forward" size={11} color={BRAND_COLORS.goldInkDeep} />
                </Pressable>
                {proPlan !== null ? (
                  <View
                    style={[
                      styles.heroChip,
                      {
                        backgroundColor: STATUS_COLORS.successBgLight,
                      },
                    ]}
                  >
                    <Ionicons name="shield-checkmark" size={11} color={BRAND_COLORS.electricGreen} />
                    <Text style={[styles.heroChipText, { color: BRAND_COLORS.electricGreen }]}>
                      PRO
                    </Text>
                  </View>
                ) : null}
                <View
                  style={[
                    styles.heroChip,
                    { backgroundColor: surface.surface2 },
                  ]}
                >
                  <Text style={[styles.heroChipText, { color: surface.textSecondary }]}>
                    {role.toUpperCase()}
                  </Text>
                </View>
              </View>
            </View>
          </View>
        </SectionCard>

        {/* ── Live stats (workable) ────────────────────────────────── */}
        <View style={styles.statsRow}>
          <StatTile
            mode={mode}
            icon="wallet-outline"
            // Founder request: a guest sees "Activate Wallet" and the tap
            // starts signup instead of opening an empty wallet.
            value={isGuest ? '—' : walletRupees}
            label={isGuest ? t.guestWalletTileLabel : 'Z-Wallet'}
            accent
            onPress={() => navigation.navigate(isGuest ? 'LoginOtp' : 'Wallet')}
          />
          <StatTile
            mode={mode}
            icon="gift-outline"
            // ₹50 is the referral reward for a SHARED code — a guest has no
            // code yet, so showing ₹50 would promise money they cannot have.
            value={isGuest ? '—' : '₹50'}
            label={isGuest ? t.guestInviteTileLabel : 'Invite & Earn'}
            accent
            onPress={() => navigation.navigate(isGuest ? 'LoginOtp' : 'Invite')}
          />
          <StatTile
            mode={mode}
            icon="shield-checkmark-outline"
            value={proPlan !== null ? 'ON' : 'OFF'}
            label="Zaff-It Pro"
            onPress={() => navigation.navigate('Pro')}
          />
        </View>

        {/* ── Zaff VIP Concierge row (Wave 21) ─────────────────────── */}
        <Pressable
          onPress={() => navigation.navigate('VipConcierge')}
          accessibilityRole="button"
          accessibilityLabel="Zaff VIP Concierge lounge"
          style={[
            styles.proToggleCard,
            {
              backgroundColor: surface.surface2,
              borderColor: 'rgba(255,199,3,0.5)',
              marginBottom: 10,
            },
          ]}
        >
          <Ionicons name="sparkles" size={20} color={BRAND_COLORS.goldenYellow} />
          <View style={{ flex: 1, marginLeft: 12 }}>
            <Text style={{ fontSize: 14, fontWeight: '900', color: surface.textPrimary }}>
              Zaff VIP Concierge
            </Text>
            <Text style={{ fontSize: 12, color: surface.textMuted }}>
              Express runs · mandi rates · priority lounge
            </Text>
          </View>
          <Ionicons name="chevron-forward" size={18} color={BRAND_COLORS.goldenYellow} />
        </Pressable>

        {/* ── Shopping & activity ──────────────────────────────────── */}
        <SectionCard mode={mode} style={styles.groupCard}>
          <Text style={[styles.groupTitle, { color: surface.textMuted }]}>
            SHOPPING & ACTIVITY
          </Text>
          <LinkRow
            mode={mode}
            icon="receipt-outline"
            title="Orders & Support"
            subtitle="Invoices, cancellations, help desk"
            tint={BRAND_COLORS.goldenYellow}
            onPress={() =>
              navigation.dispatch(CommonActions.navigate({ name: 'TrackingTab' }))
            }
          />
          <LinkRow
            mode={mode}
            icon="notifications-outline"
            title="Notifications"
            subtitle="Order updates & offers"
            tint={BRAND_COLORS.goldenYellow}
            onPress={() => navigation.navigate('NotificationCenter')}
          />
          <LinkRow
            mode={mode}
            icon="chatbubble-ellipses-outline"
            title="Zaffy AI Help"
            subtitle="24×7 Makrana assistant"
            tint={BRAND_COLORS.goldenYellow}
            onPress={() => navigation.navigate('ZaffyChat')}
            last
          />
        </SectionCard>

        {/* ── Account & essentials ─────────────────────────────────── */}
        <SectionCard mode={mode} style={styles.groupCard}>
          <Text style={[styles.groupTitle, { color: surface.textMuted }]}>
            ACCOUNT & ESSENTIALS
          </Text>

          {/* ZaffID dedicated space — aapka permanent identity */}
          <Pressable
            onPress={() =>
              // Founder rule: for a guest, claiming a Zaff-ID starts signup.
              navigation.navigate(isGuest ? 'LoginOtp' : 'ZaffId')
            }
            accessibilityRole="button"
            accessibilityLabel={isGuest ? t.guestZaffIdCta : 'Open ZaffID'}
            style={[
              styles.zaffIdCard,
              { backgroundColor: surface.surface2, borderColor: BRAND_COLORS.goldBorder },
            ]}
          >
            <View style={[styles.zaffIdBadge, { backgroundColor: BRAND_COLORS.charcoalBlack }]}>
              <Ionicons name="id-card" size={15} color={BRAND_COLORS.goldenYellow} />
              <Text style={styles.zaffIdBadgeText}>ZAFF-ID</Text>
            </View>
            <Text style={[styles.zaffIdValue, { color: surface.textPrimary }]}>
              {zaffPublicId ?? (isGuest ? t.guestZaffIdTitle : 'Create your ZaffID — free')}
            </Text>
            <Text style={[styles.zaffIdExplainer, { color: surface.textSecondary }]}>
              {zaffPublicId !== null
                ? 'One ID for the whole Zaff ecosystem — ZaffMail and ZaffMaps will use it too. A public ID is never used to sign in; it is your permanent identity label.'
                : isGuest
                  ? t.guestZaffIdSubtitle
                  : 'ZaffID is your permanent identity across the Zaff ecosystem. Setup takes 30 seconds, it is free, and your phone number is never exposed.'}
            </Text>
            <View style={styles.zaffIdFootRow}>
              <View
                style={[
                  styles.zaffIdStatus,
                  {
                    backgroundColor:
                      zaffStatus === 'deactivated'
                        ? STATUS_COLORS.errorBgDark
                        : zaffPublicId === null
                          ? surface.surface2
                          : BRAND_COLORS.electricGreenSurface,
                  },
                ]}
              >
                <Text
                  style={[
                    styles.zaffIdStatusText,
                    {
                      color:
                        zaffStatus === 'deactivated'
                          ? STATUS_COLORS.errorBright
                          : zaffPublicId === null
                            ? surface.textMuted
                            : BRAND_COLORS.electricGreen,
                    },
                  ]}
                >
                  {zaffStatus === 'deactivated'
                    ? 'DEACTIVATED'
                    : zaffPublicId === null
                      ? isGuest
                        ? t.guestZaffIdBadge.toUpperCase()
                        : 'NOT CREATED'
                      : 'ACTIVE'}
                </Text>
              </View>
              <Ionicons name="chevron-forward" size={16} color={surface.textMuted} />
            </View>
          </Pressable>

          <LinkRow
            mode={mode}
            icon="finger-print-outline"
            title="Passkeys"
            subtitle={
              passkeyBusy ? 'Adding passkey…' : 'Add a passkey for faster sign-in'
            }
            tint={BRAND_COLORS.goldenYellow}
            onPress={() => {
              // Guard double-tap: every tap runs a full WebAuthn ceremony and
              // Supabase stores each one — repeated taps silently pile up
              // duplicate passkeys on the account. handleRegisterPasskey also
              // re-checks passkeyBusy so both entry points are safe.
              if (passkeyBusy) return;
              void handleRegisterPasskey();
            }}
          />
          {passkeyMsg !== null ? (
            <Text style={[styles.comingNoteText, { color: surface.textSecondary, paddingHorizontal: 4 }]}>
              {passkeyMsg}
            </Text>
          ) : null}
          {passkeysLoading ? (
            <Text style={[styles.comingNoteText, { color: surface.textSecondary, paddingHorizontal: 4 }]}>
              Loading passkeys…
            </Text>
          ) : passkeys.length === 0 ? (
            <Text style={[styles.comingNoteText, { color: surface.textSecondary, paddingHorizontal: 4 }]}>
              No passkeys registered yet.
            </Text>
          ) : (
            <View style={{ alignSelf: 'stretch', paddingHorizontal: 4, gap: 6, marginTop: 4 }}>
              {passkeys.map((pk) => (
                <View
                  key={pk.id}
                  style={[
                    {
                      flexDirection: 'row',
                      alignItems: 'center',
                      gap: 10,
                      paddingVertical: 8,
                      paddingHorizontal: 6,
                    },
                  ]}
                >
                  <View
                    style={[
                      {
                        width: 34,
                        height: 34,
                        borderRadius: 10,
                        alignItems: 'center',
                        justifyContent: 'center',
                        backgroundColor: BRAND_COLORS.goldSoft,
                      },
                    ]}
                  >
                    <Ionicons name="finger-print-outline" size={18} color={BRAND_COLORS.goldenYellow} />
                  </View>
                  <View style={{ flex: 1 }}>
                    <Text numberOfLines={1} style={[{ fontSize: 14, fontWeight: '700' }, { color: surface.textPrimary }]}>
                      {pk.friendly_name || 'Passkey'}
                    </Text>
                    <Text numberOfLines={1} style={[{ fontSize: 11.5 }, { color: surface.textMuted }]}>
                      {pk.last_used_at
                        ? `Last used ${new Date(pk.last_used_at).toLocaleDateString()}`
                        : `Added ${new Date(pk.created_at).toLocaleDateString()}`}
                    </Text>
                  </View>
                  <Pressable
                    onPress={() => void handleDeletePasskey(pk.id)}
                    disabled={passkeyDeletingId === pk.id}
                    accessibilityRole="button"
                    accessibilityLabel="Remove passkey"
                    hitSlop={8}
                    style={({ pressed }) => [{ opacity: pressed || passkeyDeletingId === pk.id ? 0.5 : 1 }]}
                  >
                    <Ionicons name="trash-outline" size={18} color={STATUS_COLORS?.error ?? '#DC2626'} />
                  </Pressable>
                </View>
              ))}
            </View>
          )}
          <LinkRow
            mode={mode}
            icon="location-outline"
            title="Address Book"
            subtitle="Delivery addresses & pins"
            tint={BRAND_COLORS.goldenYellow}
            onPress={() => navigation.navigate('AddressBook')}
            last
          />
        </SectionCard>

        {/* ── Coming soon (honest placeholders) ────────────────────── */}
        <View style={styles.comingSection}>
          <Text style={[styles.groupTitle, { color: surface.textMuted }]}>
            COMING SOON
          </Text>
          <ScrollView
            horizontal
            showsHorizontalScrollIndicator={false}
            contentContainerStyle={styles.comingScroll}
          >
            <ComingSoonCard
              mode={mode}
              icon="medkit-outline"
              title="Medicine Delivery"
              subtitle="₹69 din · ₹99 raat (10PM–6AM)"
              note="Coming to checkout soon"
              onPress={() => showComingSoon('Medicine')}
            />
            <ComingSoonCard
              mode={mode}
              icon="shirt-outline"
              title="Laundry Pickup"
              subtitle="₹40 jodi · ₹20 single · ₹10 press"
              note="Wash + Press included · free pickup"
              onPress={() => navigation.navigate('Laundry')}
            />
            <ComingSoonCard
              mode={mode}
              icon="build-outline"
              title="Home Services"
              subtitle="Quotes from verified professionals"
              note="Repair · Cleaning · Appliance"
              onPress={() => showComingSoon('Home Services')}
            />
          </ScrollView>
          {comingSoonNote !== null ? (
            <View
              style={[
                styles.comingNoteBanner,
                {
                  backgroundColor: surface.surface2,
                  borderColor: BRAND_COLORS.goldBorder,
                },
              ]}
            >
              <Ionicons
                name="information-circle"
                size={16}
                color={BRAND_COLORS.goldenYellow}
              />
              <Text style={[styles.comingNoteText, { color: surface.textSecondary }]}>
                {comingSoonNote}
              </Text>
            </View>
          ) : null}
        </View>

        {/* ── Preferences ──────────────────────────────────────────── */}
        <SectionCard mode={mode} style={styles.groupCard}>
          <Text style={[styles.groupTitle, { color: surface.textMuted }]}>
            {t.languageTitle.toUpperCase()}
          </Text>
          <View style={styles.chipRow}>
            {LANGUAGES.map((code) => {
              const active = language === code;
              return (
                <Pressable
                  key={code}
                  onPress={() => handleLanguageChange(code)}
                  accessibilityRole="button"
                  accessibilityState={{ selected: active }}
                  style={[
                    styles.choiceChip,
                    {
                      backgroundColor: active
                        ? BRAND_COLORS.goldenYellow
                        : surface.surface2,
                      borderColor: active
                        ? BRAND_COLORS.goldenYellow
                        : surface.borderStrong,
                    },
                  ]}
                >
                  <Text
                    style={[
                      styles.choiceChipText,
                      {
                        color: active
                          ? BRAND_COLORS.charcoalBlack
                          : surface.textPrimary,
                      },
                    ]}
                  >
                    {LANGUAGE_LABELS[code].native}
                  </Text>
                </Pressable>
              );
            })}
          </View>
        </SectionCard>

        {/* ── Persona workspace (earned roles only) ────────────────── */}
        <SectionCard mode={mode} style={styles.groupCard}>
          <Text style={[styles.groupTitle, { color: surface.textMuted }]}>
            PERSONA WORKSPACE
          </Text>

          {/* Customer persona — always present */}
          <View
            style={[
              styles.personaCard,
              {
                backgroundColor:
                  role === 'customer' ? BRAND_COLORS.electricGreenSurface : surface.surface2,
                borderColor: role === 'customer' ? BRAND_COLORS.electricGreen : surface.borderStrong,
              },
            ]}
          >
            <View style={styles.personaTopRow}>
              <View style={[styles.personaIconWrap, { backgroundColor: surface.surface3 }]}>
                <Ionicons name="home-outline" size={18} color={surface.textPrimary} />
              </View>
              <View style={styles.personaTitleCol}>
                <Text style={[styles.personaTitle, { color: surface.textPrimary }]}>
                  Customer / Personal Mode
                </Text>
                {role === 'customer' && (
                  <View style={[styles.activePill, { backgroundColor: BRAND_COLORS.electricGreen }]}>
                    <Ionicons name="checkmark" size={11} color={BRAND_COLORS.pureWhite} />
                    <Text style={styles.activePillText}>CURRENTLY ACTIVE</Text>
                  </View>
                )}
              </View>
            </View>
            <Text style={[styles.personaDesc, { color: surface.textSecondary }]}>
              Daily groceries and errands from Makrana stores in 25–30 minutes — Zaff Kwick delivery, doorstep riders and Request-It errands.
            </Text>
          </View>

          {/* Merchant persona — only if earned via registration */}
          {myRoles.includes('merchant') && (
            <View
              style={[
                styles.personaCard,
                {
                  backgroundColor:
                    role === 'merchant' ? BRAND_COLORS.goldSoft : surface.surface2,
                  borderColor: role === 'merchant' ? BRAND_COLORS.goldBorder : surface.borderStrong,
                },
              ]}
            >
              <View style={styles.personaTopRow}>
                <View style={[styles.personaIconWrap, { backgroundColor: surface.surface3 }]}>
                  <Ionicons name="storefront-outline" size={18} color={BRAND_COLORS.goldenYellow} />
                </View>
                <View style={styles.personaTitleCol}>
                  <Text style={[styles.personaTitle, { color: surface.textPrimary }]}>
                    Business and store partner
                  </Text>
                  {role === 'merchant' ? (
                    <View style={[styles.activePill, { backgroundColor: BRAND_COLORS.goldenYellow }]}>
                      <Ionicons name="checkmark" size={11} color={BRAND_COLORS.charcoalBlack} />
                      <Text style={[styles.activePillText, { color: BRAND_COLORS.charcoalBlack }]}>
                        CURRENTLY ACTIVE
                      </Text>
                    </View>
                  ) : (
                    <Text style={[styles.personaSub, { color: surface.textSecondary }]}>
                      {myMerchantName ?? 'Verified'}
                    </Text>
                  )}
                </View>
              </View>
              {myStore ? (
                <Text style={[styles.personaDesc, { color: surface.textSecondary }]}>
                  {myStore.name} · {myStore.isOpen ? 'OPEN' : 'CLOSED'}
                  {myStore.opensAt && myStore.closesAt
                    ? ` · ${myStore.opensAt}–${myStore.closesAt}`
                    : ''}
                </Text>
              ) : (
                <Text style={[styles.personaDesc, { color: surface.textSecondary }]}>
                  Store setup pending — add your details in the Store tab.
                </Text>
              )}
              {role !== 'merchant' && (
                <Pressable
                  onPress={() => setRole('merchant')}
                  accessibilityRole="button"
                  style={[styles.personaSwitchBtn, { backgroundColor: BRAND_COLORS.goldenYellow }]}
                >
                  <Ionicons name="swap-horizontal" size={15} color={BRAND_COLORS.charcoalBlack} />
                  <Text style={[styles.personaSwitchText, { color: BRAND_COLORS.charcoalBlack }]}>
                    Switch in the merchant app
                  </Text>
                </Pressable>
              )}
            </View>
          )}

          {/* Rider persona — only if granted */}
          {myRoles.includes('rider') && (
            <View
              style={[
                styles.personaCard,
                {
                  backgroundColor: role === 'rider' ? BRAND_COLORS.electricGreenSurface : surface.surface2,
                  borderColor: role === 'rider' ? BRAND_COLORS.electricGreen : surface.borderStrong,
                },
              ]}
            >
              <View style={styles.personaTopRow}>
                <View style={[styles.personaIconWrap, { backgroundColor: surface.surface3 }]}>
                  <Ionicons name="bicycle-outline" size={18} color={surface.textPrimary} />
                </View>
                <View style={styles.personaTitleCol}>
                  <Text style={[styles.personaTitle, { color: surface.textPrimary }]}>
                    Delivery Partner / Rider
                  </Text>
                  {role === 'rider' && (
                    <View style={[styles.activePill, { backgroundColor: BRAND_COLORS.electricGreen }]}>
                      <Ionicons name="checkmark" size={11} color={BRAND_COLORS.pureWhite} />
                      <Text style={styles.activePillText}>CURRENTLY ACTIVE</Text>
                    </View>
                  )}
                </View>
              </View>
              <Text style={[styles.personaDesc, { color: surface.textSecondary }]}>
                Handle trip dispatches, per-drop incentives and COD vault reconciliation.
              </Text>
              {role !== 'rider' && (
                <Pressable
                  onPress={() => setRole('rider')}
                  accessibilityRole="button"
                  style={[styles.personaSwitchBtn, { backgroundColor: BRAND_COLORS.electricGreen }]}
                >
                  <Ionicons name="swap-horizontal" size={15} color={BRAND_COLORS.pureWhite} />
                  <Text style={[styles.personaSwitchText, { color: BRAND_COLORS.pureWhite }]}>
                    Switch in rider mode
                  </Text>
                </Pressable>
              )}
            </View>
          )}

          {/* Admin persona — only if granted (never shown to normal users) */}
          {myRoles.includes('admin') && (
            <View
              style={[
                styles.personaCard,
                {
                  backgroundColor: role === 'admin' ? BRAND_COLORS.electricGreenSurface : surface.surface2,
                  borderColor: role === 'admin' ? BRAND_COLORS.electricGreen : surface.borderStrong,
                },
              ]}
            >
              <View style={styles.personaTopRow}>
                <View style={[styles.personaIconWrap, { backgroundColor: surface.surface3 }]}>
                  <Ionicons name="shield-checkmark-outline" size={18} color={surface.textPrimary} />
                </View>
                <View style={styles.personaTitleCol}>
                  <Text style={[styles.personaTitle, { color: surface.textPrimary }]}>
                    Admin Control Tower
                  </Text>
                  {role === 'admin' && (
                    <View style={[styles.activePill, { backgroundColor: BRAND_COLORS.electricGreen }]}>
                      <Ionicons name="checkmark" size={11} color={BRAND_COLORS.pureWhite} />
                      <Text style={styles.activePillText}>CURRENTLY ACTIVE</Text>
                    </View>
                  )}
                </View>
              </View>
              {role !== 'admin' && (
                <Pressable
                  onPress={() => setRole('admin')}
                  accessibilityRole="button"
                  style={[styles.personaSwitchBtn, { backgroundColor: BRAND_COLORS.charcoalBlack }]}
                >
                  <Ionicons name="swap-horizontal" size={15} color={BRAND_COLORS.goldenYellow} />
                  <Text style={[styles.personaSwitchText, { color: BRAND_COLORS.goldenYellow }]}>
                    Open admin console
                  </Text>
                </Pressable>
              )}
            </View>
          )}
        </SectionCard>

        {/* ── Business banner (no merchant persona yet) ─────────────── */}
        {!myRoles.includes('merchant') && (
          <LinearGradient
            colors={[...BRAND_GRADIENTS.goldWarm]}
            style={styles.bizBanner}
          >
            <View style={styles.bizTopRow}>
              <Ionicons name="business-outline" size={22} color={BRAND_COLORS.charcoalBlack} />
              <Text style={styles.bizTitle}>Do you run a shop or a service?</Text>
            </View>
            <Text style={styles.bizSub}>
              Connect to Zaff-It to take live orders, put your store on the 25–30 minute delivery network and start earning today.
            </Text>
            <Pressable
              onPress={() => navigation.navigate('MerchantRegister')}
              accessibilityRole="button"
              style={styles.bizCta}
            >
              <Ionicons name="rocket-outline" size={16} color={BRAND_COLORS.goldenYellow} />
              <Text style={styles.bizCtaText}>Become a merchant or seller — register</Text>
              <Ionicons name="arrow-forward" size={15} color={BRAND_COLORS.goldenYellow} />
            </Pressable>
          </LinearGradient>
        )}

        {/* ── Legal & safety (premium, detailed) ───────────────────── */}
        <SectionCard mode={mode} style={styles.groupCard}>
          <Text style={[styles.groupTitle, { color: surface.textMuted }]}>
            LEGAL & SAFETY
          </Text>

          <View
            style={[
              styles.trustStrip,
              { backgroundColor: BRAND_COLORS.electricGreenSurface, borderColor: surface.border },
            ]}
          >
            <Ionicons name="shield-checkmark" size={15} color={BRAND_COLORS.electricGreen} />
            <Text style={[styles.trustText, { color: surface.textPrimary }]}>
              Only you can see your account · No profiling · Your phone number is never exposed
            </Text>
          </View>

          <LinkRow
            mode={mode}
            icon="document-text-outline"
            title="Privacy Policy"
            subtitle="Your data, your control — never sold to anyone"
            tint={BRAND_COLORS.goldenYellow}
            onPress={() => setLegalModal('privacy')}
          />
          <LinkRow
            mode={mode}
            icon="newspaper-outline"
            title="Terms of Service"
            subtitle="Fair-use rules for buyers, sellers and riders"
            tint={BRAND_COLORS.goldenYellow}
            onPress={() => setLegalModal('terms')}
          />
          <LinkRow
            mode={mode}
            icon="server-outline"
            title="Data Safety"
            subtitle="Private by default · Encrypted sessions · You can delete anytime"
            tint={BRAND_COLORS.goldenYellow}
            onPress={() => setLegalModal('privacy')}
            last
          />
          {/* A guest has no account to delete. Showing a red destructive button to
              someone who never signed in is how you scare a first-time visitor off. */}
          {!isGuest && (
            <View style={styles.deleteWrap}>
              <PrimaryButton
                label={t.deleteAccountTitle}
                variant="danger"
                onPress={() => setDeleteModalOpen(true)}
                mode="light"
                icon="trash-outline"
              />
              <Text style={[styles.deleteFoot, { color: surface.textMuted }]}>
                Deletion is immediate — wallet coins and your ZaffID are removed as well
              </Text>
            </View>
          )}
        </SectionCard>

        {!isGuest && (
          <PrimaryButton
            label={t.logoutBtn}
            variant="outline"
            onPress={handleSignOut}
            mode="light"
            icon="log-out-outline"
          />
        )}
      </ScrollView>

      {/* ── Name edit modal ────────────────────────────────────────── */}
      <Modal
        visible={nameEditor.modalOpen}
        transparent
        animationType="fade"
        onRequestClose={nameEditor.close}
      >
        <Pressable
          style={[styles.modalScrim, { backgroundColor: surface.overlayScrim }]}
          onPress={() => nameEditor.close()}
        >
          <Pressable
            style={[
              styles.modalCard,
              { backgroundColor: surface.surface1, borderColor: surface.border },
            ]}
          >
            <Text style={[styles.modalTitle, { color: surface.textPrimary }]}>
              Update your name
            </Text>
            <View
              style={[
                styles.nameLimitBox,
                {
                  backgroundColor: surface.surface2,
                  borderColor: surface.border,
                },
              ]}
            >
              <Ionicons name="information-circle-outline" size={14} color={surface.textMuted} />
              <Text style={[styles.nameLimitText, { color: surface.textSecondary }]}>
                {nameEditor.changesUsed < 2
                  ? `${2 - nameEditor.changesUsed} free changes left — after that, once every 30 days`
                  : nameEditor.nextChangeAt
                    ? `30-day rule: next change after ${new Date(nameEditor.nextChangeAt).toLocaleDateString('en-IN', { day: 'numeric', month: 'long' })}.`
                    : 'Changes limited — once every 30 days'}
              </Text>
            </View>
            {nameEditor.error ? (
              <Text style={[styles.nameErrorText, { color: STATUS_COLORS.error }]}>{nameEditor.error}</Text>
            ) : null}
            <TextInput
              value={nameEditor.draft}
              onChangeText={nameEditor.setDraft}
              placeholder="Full name"
              placeholderTextColor={surface.textMuted}
              maxLength={60}
              style={[
                styles.nameInput,
                {
                  backgroundColor: surface.surface2,
                  borderColor: surface.borderStrong,
                  color: surface.textPrimary,
                },
              ]}
            />
            <View style={styles.modalBtnRow}>
              <Pressable
                onPress={() => nameEditor.close()}
                style={[styles.modalCancel, { borderColor: surface.borderStrong }]}
              >
                <Text style={[styles.modalCancelText, { color: surface.textSecondary }]}>
                  {t.cancelBtn}
                </Text>
              </Pressable>
              <Pressable
                onPress={nameEditor.save}
                disabled={nameEditor.saving || nameEditor.draft.trim().length < 2}
                style={[
                  styles.modalSave,
                  {
                    backgroundColor: BRAND_COLORS.goldenYellow,
                    opacity: nameEditor.saving || nameEditor.draft.trim().length < 2 ? 0.5 : 1,
                  },
                ]}
              >
                <Text style={[styles.modalSaveText, { color: BRAND_COLORS.charcoalBlack }]}>
                  {nameEditor.saving ? 'Saving…' : t.confirmBtn}
                </Text>
              </Pressable>
            </View>
          </Pressable>
        </Pressable>
      </Modal>

      {/* ── Legal modals ───────────────────────────────────────────── */}
      <Modal
        visible={legalModal !== null}
        transparent
        animationType="fade"
        onRequestClose={() => setLegalModal(null)}
      >
        <Pressable
          style={[styles.modalScrim, { backgroundColor: surface.overlayScrim }]}
          onPress={() => setLegalModal(null)}
        >
          <Pressable
            style={[
              styles.modalCard,
              { backgroundColor: surface.surface1, borderColor: surface.border },
            ]}
          >
            <Text style={[styles.modalTitle, { color: surface.textPrimary }]}>
              {legalModal === 'privacy'
                ? t.privacyPolicyTitle
                : t.termsOfServiceTitle}
            </Text>
            <ScrollView style={styles.legalBody}>
              {legalModal === 'privacy' ? (
                <>
                  <Text style={[styles.legalText, { color: surface.textSecondary }]}>
                    Zaff-It keeps your data with you. Name, phone, delivery addresses and order history are used only to provide the service.
                  </Text>
                  <Text style={[styles.legalText, { color: surface.textSecondary }]}>
                    We do not profile individuals. Wallet balance, ZaffID and referrals are linked to your account and are removed or anonymised on deletion (DPDP Act 2023).
                  </Text>
                  <Text style={[styles.legalText, { color: surface.textSecondary }]}>
                    Payments are processed by Razorpay. Card details are never stored on our servers.
                  </Text>
                </>
              ) : (
                <>
                  <Text style={[styles.legalText, { color: surface.textSecondary }]}>
                    Zaff-It is a hyperlocal marketplace. Makrana stores list their own products and remain responsible for quality and fulfilment.
                  </Text>
                  <Text style={[styles.legalText, { color: surface.textSecondary }]}>
                    After a store accepts an order, delivery takes 25–30 minutes depending on the zone. The cancellation policy is on the order status page. Cash-on-delivery orders require rider cash verification.
                  </Text>
                  <Text style={[styles.legalText, { color: surface.textSecondary }]}>
                    Z-Coins redeem at 10 coins = ₹1, up to 10% of an order excluding fees. Coins can expire — see the Wallet screen.
                  </Text>
                </>
              )}
            </ScrollView>
            <PrimaryButton
              label={t.confirmBtn}
              onPress={() => setLegalModal(null)}
              mode="light"
            />
          </Pressable>
        </Pressable>
      </Modal>

      {/* ── Delete confirm modal ───────────────────────────────────── */}
      <Modal
        visible={deleteModalOpen}
        transparent
        animationType="fade"
        onRequestClose={() => setDeleteModalOpen(false)}
      >
        <Pressable
          style={[styles.modalScrim, { backgroundColor: surface.overlayScrim }]}
          onPress={() => setDeleteModalOpen(false)}
        >
          <Pressable
            style={[
              styles.modalCard,
              { backgroundColor: surface.surface1, borderColor: surface.border },
            ]}
          >
            <Text style={[styles.modalTitle, { color: surface.textPrimary }]}>
              {t.deleteAccountTitle}
            </Text>
            <Text style={[styles.legalText, { color: surface.textSecondary }]}>
              Deletion is immediate (DPDP Act 2023): your name, phone and email are anonymised, saved addresses are deleted and the sign-in account is removed. This cannot be undone. Are you sure?
            </Text>
            <View style={styles.modalBtnRow}>
              <Pressable
                onPress={() => setDeleteModalOpen(false)}
                style={[styles.modalCancel, { borderColor: surface.borderStrong }]}
              >
                <Text style={[styles.modalCancelText, { color: surface.textSecondary }]}>
                  {t.cancelBtn}
                </Text>
              </Pressable>
              <Pressable
                onPress={handleDeleteAccount}
                disabled={deleting}
                style={[
                  styles.modalDelete,
                  { backgroundColor: STATUS_COLORS.error, opacity: deleting ? 0.5 : 1 },
                ]}
              >
                <Text style={[styles.modalSaveText, { color: BRAND_COLORS.pureWhite }]}>
                  {deleting ? 'Deleting…' : t.deleteAccountConfirmBtn}
                </Text>
              </Pressable>
            </View>
          </Pressable>
        </Pressable>
      </Modal>
    </SafeAreaView>
  );
};

