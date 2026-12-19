/**
 * AccountComplianceScreen — Profile 2.0 (Wave-A)
 * Hero identity (editable name, avatar initials), live stats (Wallet/ZaffID/Pro),
 * grouped link grid, honest "coming soon" vertical placeholders,
 * preferences, legal & DPDP account deletion.
 */
import React, { useCallback, useEffect, useState, useRef } from 'react';
import { Pressable, ScrollView, View } from 'react-native';
import { Text } from '@/components/LocalizedText';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useNavigation } from '@react-navigation/native';
import { CommonActions } from '@react-navigation/native';
import type { NativeStackNavigationProp } from '@react-navigation/native-stack';
import type { CustomerStackParamList } from '@/navigation/types';
import Ionicons from '@expo/vector-icons/Ionicons';
import { BRAND_COLORS, STATUS_COLORS, SURFACE_CREAM } from '@zaff-it/shared/tokens';

import { styles } from './styles';
import { DeleteAccountModal } from './DeleteAccountModal';
import { LegalModal, type LegalDoc } from './LegalModal';
import { LEGAL_DOCS, LEGAL_SUBTITLE_KEYS } from './legalDocs';
import { NameEditorModal } from './NameEditorModal';
import { ZaffIdRow } from './ZaffIdRow';
import { IdentityHero } from './IdentityHero';
import { PartnerSection } from './PartnerSection';
import { SocialFollowRow } from '@/components/SocialFollowRow';
import { BrandFooter } from '@/components/BrandFooter';
import { usePasskeys } from '@/features/customer/hooks/usePasskeys';
import { useProfileName } from '@/features/customer/hooks/useProfileName';
import { useAppStore } from '@/store/useAppStore';
import { getTranslation, LANGUAGE_LABELS } from '@/i18n';
import { isSupabaseConfigured, supabase, SUPABASE_FUNCTIONS_URL } from '@/core/api/supabase';
import { registerPushToken, unregisterPushToken } from '@/integrations/notifications/push';
import { ErrorRetryBanner, PrimaryButton } from '@/components/StateViews';
import { ScreenBackChip } from '@/components/Chrome';
import { useAutoHideBar } from '@/core/navigation/useAutoHideBar';
import { useBottomBarHeight } from '@/core/navigation/useDockHeight';
import { LinkRow, SectionCard, StatTile, type ChromeMode } from '@/components/Chrome';
import { formatPaise } from '@zaff-it/shared/money';
import { useLanguagePreference } from '@/features/customer/hooks/useLanguagePreference';
import { LanguageSheet } from './LanguageSheet';
import { UpdateReadyRow } from '@/features/customer/components/UpdateReadyRow';

type ProfileData = {
  fullName: string | null;
  avatarUrl: string | null;
  phone: string | null;
};

export const AccountComplianceScreen: React.FC = () => {
  const navigation = useNavigation<NativeStackNavigationProp<CustomerStackParamList>>();
  const language = useAppStore((s) => s.language);
  const onScrollChrome = useAutoHideBar();
  /* The dock floats over the page, so the scroll content must clear it. */
  const bottomBarHeight = useBottomBarHeight();
  const phone = useAppStore((s) => s.phone);
  const userId = useAppStore((s) => s.userId);
  /* Active persona + server-side roles (never the JWT `role` — nothing writes it). */
  const activePersona = useAppStore((s) => s.activePersona);
  const heldPersonas = useAppStore((s) => s.roles);
  const setActivePersona = useAppStore((s) => s.setActivePersona);
  const signOutReset = useAppStore((s) => s.signOutReset);
  const t = getTranslation(language);
  const mode: ChromeMode = 'light'; // W29: customer surfaces = light-cream
  const surface = SURFACE_CREAM;

  const [legalModal, setLegalModal] = useState<LegalDoc | null>(null);
  const [deleteModalOpen, setDeleteModalOpen] = useState(false);
  const [languageSheetOpen, setLanguageSheetOpen] = useState(false);

  const [deleting, setDeleting] = useState(false);
  const [deleteDone, setDeleteDone] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const [myMerchantName, setMyMerchantName] = useState<string | null>(null);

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
  // Latest-value ref: the loader needs `hydrate` only, and must not re-run per keystroke.
  const nameEditorRef = useRef(nameEditor);
  useEffect(() => {
    nameEditorRef.current = nameEditor;
  }, [nameEditor]);

  // Passkeys are self-contained: the hook owns its list, busy and message state.
  const passkeysHook = usePasskeys({ userId });
  const passkeyBusy = passkeysHook.busy;
  const passkeyMsg = passkeysHook.message;
  const passkeys = passkeysHook.passkeys;
  const passkeysLoading = passkeysHook.loading;
  const passkeyDeletingId = passkeysHook.deletingId;
  const handleRegisterPasskey = passkeysHook.register;
  const handleDeletePasskey = passkeysHook.remove;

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
          nameEditorRef.current.hydrate(
            used,
            last && used >= 2 ? new Date(last.getTime() + 30 * 86_400_000).toISOString() : null,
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

  // Merchant display data (business name, store hours) for the persona cards.
  useEffect(() => {
    if (!isSupabaseConfigured() || userId === null) return;
    void (async () => {
      /* Roles are no longer fetched here: `useHeldRoles` (App shell) owns that
       * answer for the whole app. A second `my_roles()` call was a second source
       * of truth that could disagree with the tab bar right after a grant.
       * What stays is merchant *display* data — business name, store hours. */
      const { data: mRows } = await supabase
        .from('merchants')
        .select('id, business_name')
        .eq('owner_user_id', userId)
        .eq('is_active', true)
        .limit(1);
      if (mRows && mRows.length > 0) {
        /*
         * Round 43: the second query here fetched the store's name and opening
         * hours for the persona cards' "Store setup pending / Open 9–9" line.
         * The workspace switch shows the business name only, so the store row
         * is no longer read — one fewer round trip on every Account open.
         */
        setMyMerchantName(String(mRows[0].business_name ?? 'Merchant'));
      }
    })();
  }, [userId]);

  const handleLanguageChange = useLanguagePreference().change;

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
      const response = await fetch(`${SUPABASE_FUNCTIONS_URL}/auth-delete-account`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`,
        },
      });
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

  const walletRupees = walletCoins === null ? '—' : formatPaise(walletCoins * 10);

  /** Guest (browsing without an account) — several tiles must show an honest
   *  sign-in prompt instead of implying data the account does not have. */
  const isGuest = userId === null;
  /* The delivery city the app is actually configured for, from the store's
   * zone — not a hardcoded "Makrana". If the zone moves, the pill moves. */
  const surfZoneCity = useAppStore((st) => st.zone?.city) ?? t.guestModeLabel;

  return (
    <SafeAreaView
      style={[styles.safe, { backgroundColor: surface.background }]}
      edges={['top', 'left', 'right']}
    >
      {/*
        Round 43 — the header used to print the phone number under the title,
        and the hero card printed it again two rows later. The subline is now a
        single status pill: which mode this account is in. The number lives in
        the hero, masked, once.
      */}
      <View style={[styles.header, { borderBottomColor: surface.border }]}>
        <ScreenBackChip />
        <Text style={[styles.headerTitle, { color: surface.textPrimary }]}>{t.accountTitle}</Text>
        <View
          style={[
            styles.headerPill,
            { backgroundColor: surface.surface2, borderColor: surface.border },
          ]}
        >
          <Text style={[styles.headerPillText, { color: surface.textMuted }]}>
            {isGuest ? t.guestModeLabel : surfZoneCity}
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
          <View style={[styles.successBanner, { backgroundColor: STATUS_COLORS.successBgLight }]}>
            <Text style={[styles.successBannerText, { color: STATUS_COLORS.successTextLight }]}>
              {t.deleteAccountSuccess}
            </Text>
          </View>
        ) : null}

        {/* ── Identity hero ──────────────────────────────────────────
            Round 43: the black sign-in banner and the avatar card beneath it
            were the same instruction twice, and a guest's name slot read
            "Sign in" under a lit sign-in button. One card now — IdentityHero
            renders the guest pitch OR the signed-in identity, never both. */}
        <IdentityHero
          isGuest={isGuest}
          fullName={profile.fullName}
          avatarUrl={profile.avatarUrl}
          phone={profile.phone ?? phone}
          zaffPublicId={zaffPublicId}
          proActive={proPlan !== null}
          t={t}
          onSignIn={() => navigation.navigate('LoginOtp')}
          onEditName={() => nameEditor.open()}
        />

        {/* ── Quick actions ──────────────────────────────────────────
            Wallet · Refer · Pro, as three even tiles. A guest sees the ACTION
            ("Activate", "Invite") instead of an em dash: a dash is not a value,
            it is the rendering of "no data", and three of them in a row read as
            a broken screen rather than an empty wallet. */}
        <View style={styles.statsRow}>
          <StatTile
            mode={mode}
            icon="wallet-outline"
            value={isGuest ? t.accActionActivate : walletRupees}
            label={isGuest ? t.guestWalletTileLabel : 'Z-Wallet'}
            accent
            onPress={() => navigation.navigate(isGuest ? 'LoginOtp' : 'Wallet')}
          />
          <StatTile
            mode={mode}
            icon="gift-outline"
            value={isGuest ? t.accActionInvite : '₹50'}
            label={isGuest ? t.guestInviteTileLabel : 'Invite & Earn'}
            accent
            onPress={() => navigation.navigate(isGuest ? 'LoginOtp' : 'Invite')}
          />
          <StatTile
            mode={mode}
            icon="sparkles-outline"
            value={proPlan !== null ? t.accProActive : t.accProJoin}
            label="Zaff-It Pro"
            onPress={() => navigation.navigate('Pro')}
          />
        </View>

        {/* ── Orders & delivery ──────────────────────────────────────
            Address Book moved up here from Account & security: a delivery
            address is part of buying something, not part of the account's
            security. Help & Zaffy AI is one row — "Orders & Support" (which
            already carries the support ticket) and the assistant were two
            doors to the same help.

            VIP Concierge is NOT here. It lives inside Zaff-It Pro (ProScreen),
            because it is a benefit of the membership rather than an order. */}
        <SectionCard mode={mode} style={styles.groupCard}>
          <Text style={[styles.groupTitle, { color: surface.textMuted }]}>
            {t.accGroupOrders.toUpperCase()}
          </Text>
          <LinkRow
            mode={mode}
            icon="receipt-outline"
            title={t.accOrdersTitle}
            subtitle={t.accOrdersSub}
            tint={BRAND_COLORS.goldenYellow}
            onPress={() => navigation.dispatch(CommonActions.navigate({ name: 'TrackingTab' }))}
          />
          <LinkRow
            mode={mode}
            icon="location-outline"
            title={t.accAddressTitle}
            subtitle={t.accAddressSub}
            tint={BRAND_COLORS.goldenYellow}
            onPress={() => navigation.navigate('AddressBook')}
          />
          <LinkRow
            mode={mode}
            icon="chatbubble-ellipses-outline"
            title={t.accHelpTitle}
            subtitle={t.accHelpSub}
            tint={BRAND_COLORS.goldenYellow}
            onPress={() => navigation.navigate('ZaffyChat')}
            last
          />
        </SectionCard>

        {/* ── Account & essentials ─────────────────────────────────── */}
        <SectionCard mode={mode} style={styles.groupCard}>
          <Text style={[styles.groupTitle, { color: surface.textMuted }]}>
            {t.accGroupAccount.toUpperCase()}
          </Text>

          {/*
            ZaffID as one row, not a card (round 43). It used to be ~150px of
            brand chip + explainer + status pill, fifth from the top, for a
            product nobody can claim yet. The honesty rules are unchanged and
            still pinned by zaffid-coming-soon.test.ts: a real ID shows as the
            ID, no claim CTA, no placeholder.
          */}
          <ZaffIdRow
            zaffPublicId={zaffPublicId}
            zaffStatus={zaffStatus}
            t={t}
            onPress={() =>
              // Founder rule: for a guest, claiming a Zaff-ID starts signup.
              navigation.navigate(isGuest ? 'LoginOtp' : 'ZaffId')
            }
          />

          {/*
            Round 43 — passkeys in guest mode were three lines of noise ("Add a
            passkey for faster sign-in", "No passkeys registered yet.", and a
            register handler that could only fail: `usePasskeys.register` returns
            early when userId is null). A guest gets one row that goes where the
            action actually is.
          */}
          {isGuest ? (
            <LinkRow
              mode={mode}
              icon="finger-print-outline"
              title={t.accPasskeysTitle}
              subtitle={t.accPasskeysGuest}
              tint={BRAND_COLORS.goldenYellow}
              onPress={() => navigation.navigate('LoginOtp')}
            />
          ) : (
            <LinkRow
              mode={mode}
              icon="finger-print-outline"
              title={t.accPasskeysTitle}
              subtitle={passkeyBusy ? t.accPasskeyAdding : t.accPasskeysSub}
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
          )}
          {!isGuest ? (
            <>
              {passkeyMsg !== null ? (
                <Text
                  style={[
                    styles.comingNoteText,
                    { color: surface.textSecondary, paddingHorizontal: 4 },
                  ]}
                >
                  {passkeyMsg}
                </Text>
              ) : null}
              {passkeysLoading ? (
                <Text
                  style={[
                    styles.comingNoteText,
                    { color: surface.textSecondary, paddingHorizontal: 4 },
                  ]}
                >
                  Loading passkeys…
                </Text>
              ) : passkeys.length === 0 ? (
                <Text
                  style={[
                    styles.comingNoteText,
                    { color: surface.textSecondary, paddingHorizontal: 4 },
                  ]}
                >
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
                            borderRadius: 12,
                            alignItems: 'center',
                            justifyContent: 'center',
                            backgroundColor: BRAND_COLORS.goldSoft,
                          },
                        ]}
                      >
                        <Ionicons
                          name="finger-print-outline"
                          size={18}
                          color={BRAND_COLORS.goldenYellow}
                        />
                      </View>
                      <View style={{ flex: 1 }}>
                        <Text
                          numberOfLines={1}
                          style={[
                            { fontSize: 14, fontWeight: '700' },
                            { color: surface.textPrimary },
                          ]}
                        >
                          {pk.friendly_name || 'Passkey'}
                        </Text>
                        <Text
                          numberOfLines={1}
                          style={[{ fontSize: 11.5 }, { color: surface.textMuted }]}
                        >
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
                        style={({ pressed }) => [
                          { opacity: pressed || passkeyDeletingId === pk.id ? 0.5 : 1 },
                        ]}
                      >
                        <Ionicons
                          name="trash-outline"
                          size={18}
                          color={STATUS_COLORS?.error ?? '#DC2626'}
                        />
                      </Pressable>
                    </View>
                  ))}
                </View>
              )}
            </>
          ) : null}
        </SectionCard>

        {/*
          Round 43 — the Local Services strip (Medicine, Laundry, Home Services)
          left this screen. All three are discovery surfaces and all three are
          already on Home, in the services row of the header, at full width.
          A profile tab that lists products is a second catalogue with worse
          navigation; the founder's read was right and the page is ~20% shorter
          for it.
        */}
        {/*
          OTA. The bundle downloads quietly — on launch and whenever the app returns to
          the foreground, at most every six hours — and this row is where the customer is
          told it exists. Nothing reloads on its own: a restart during a checkout would
          throw away a full cart, and no update is worth that.
        */}
        <UpdateReadyRow mode={mode} t={t} style={styles.groupCard} />

        {/* ── Preferences ──────────────────────────────────────────── */}
        <SectionCard mode={mode} style={styles.groupCard}>
          <Text style={[styles.groupTitle, { color: surface.textMuted }]}>
            {t.languageTitle.toUpperCase()}
          </Text>
          <Pressable
            onPress={() => setLanguageSheetOpen(true)}
            accessibilityRole="button"
            accessibilityLabel={`${t.languageTitle}: ${LANGUAGE_LABELS[language].native}`}
            style={({ pressed }) => [styles.languageRow, pressed && styles.languageRowPressed]}
          >
            <Text style={[styles.languageRowLabel, { color: surface.textPrimary }]}>
              {t.languageTitle}
            </Text>
            <View style={styles.languageRowRight}>
              <Text style={[styles.languageRowValue, { color: surface.textMuted }]}>
                {LANGUAGE_LABELS[language].native}
              </Text>
              <Ionicons name="chevron-forward" size={16} color={surface.textMuted} />
            </View>
          </Pressable>
        </SectionCard>
        <LanguageSheet
          visible={languageSheetOpen}
          closeLabel={t.closeLabel}
          language={language}
          title={t.languageTitle}
          onClose={() => setLanguageSheetOpen(false)}
          onChange={handleLanguageChange}
        />

        {/* ── Partner with Zaff-It ────────────────────────────────────
            Round 43: PersonaWorkspace and MerchantRecruitBanner were two blocks
            answering the same question. One role → the pitch; two or more →
            the switch. Never a green "You are a customer" card telling a
            customer what the tab already says. */}
        <PartnerSection
          t={t}
          heldRoles={heldPersonas}
          activeRole={activePersona}
          onSwitch={setActivePersona}
          onRegister={() => navigation.navigate('MerchantRegister')}
          merchantName={myMerchantName}
        />

        {/* ── Legal & safety (premium, detailed) ───────────────────── */}
        <SectionCard mode={mode} style={styles.groupCard}>
          <Text style={[styles.groupTitle, { color: surface.textMuted }]}>
            {t.accGroupLegal.toUpperCase()}
          </Text>

          <View
            style={[
              styles.trustStrip,
              { backgroundColor: BRAND_COLORS.electricGreenSurface, borderColor: surface.border },
            ]}
          >
            <Ionicons name="shield-checkmark" size={15} color={BRAND_COLORS.electricGreen} />
            <Text style={[styles.trustText, { color: surface.textPrimary }]}>
              {t.accPrivacyPill}
            </Text>
          </View>

          {/*
            The three documents are data (`legalDocs.ts`), so this is a loop, not
            three copies of markup. Titles and subtitles are translation keys —
            a Hindi user reading a Hindi Privacy Policy should not have to find
            it under an English heading.
          */}
          {(['privacy', 'terms', 'data'] as const).map((id) => (
            <LinkRow
              key={id}
              mode={mode}
              icon={LEGAL_DOCS[id].icon as never}
              title={t[LEGAL_DOCS[id].titleKey]}
              subtitle={t[LEGAL_SUBTITLE_KEYS[id]]}
              tint={BRAND_COLORS.goldenYellow}
              onPress={() => setLegalModal(id)}
              last={id === 'data'}
            />
          ))}
          {/* Social + share: where you look to reach the company. Empty = no render. */}
          <SocialFollowRow variant="list" mode="light" />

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

        {/* Maker line + Share. Not a setting, so it sits outside every card. */}
        <BrandFooter />
      </ScrollView>

      <NameEditorModal
        state={nameEditor}
        labels={{
          cancelBtn: t.cancelBtn,
          confirmBtn: t.confirmBtn,
          a11yCloseScrim: t.a11yCloseWithoutSaving,
          a11yCancel: t.a11yCancelNameChange,
          a11yConfirm: t.a11ySaveName,
        }}
      />
      <LegalModal
        doc={legalModal}
        onClose={() => setLegalModal(null)}
        t={t}
        labels={{
          privacyPolicyTitle: t.privacyPolicyTitle,
          termsOfServiceTitle: t.termsOfServiceTitle,
          confirmBtn: t.confirmBtn,
          a11yClosePolicy: t.a11yClosePolicy,
        }}
      />
      <DeleteAccountModal
        visible={deleteModalOpen}
        deleting={deleting}
        onCancel={() => setDeleteModalOpen(false)}
        onConfirm={() => void handleDeleteAccount()}
        labels={{
          deleteAccountTitle: t.deleteAccountTitle,
          cancelBtn: t.cancelBtn,
          deleteAccountConfirmBtn: t.deleteAccountConfirmBtn,
          a11yCloseScrim: t.a11yCloseWithoutDeleting,
          a11yCancel: t.a11yCancelDeleteAccount,
          a11yConfirm: t.a11yConfirmDeleteAccount,
        }}
      />
    </SafeAreaView>
  );
};
