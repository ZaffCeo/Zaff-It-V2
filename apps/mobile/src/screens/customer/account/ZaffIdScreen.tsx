import React, { useCallback, useState } from 'react';
import {
  Pressable,
  ScrollView,
  StyleSheet,
  View,
} from 'react-native';
import { Text } from '@/components/LocalizedText';
import { SafeAreaView } from 'react-native-safe-area-context';
import Ionicons from '@expo/vector-icons/Ionicons';
import * as Clipboard from 'expo-clipboard';
import { useNavigation } from '@react-navigation/native';
import type { NativeStackNavigationProp } from '@react-navigation/native-stack';
import type { CustomerStackParamList } from '@/navigation/types';
import { BRAND_COLORS, RADII, TYPOGRAPHY } from '@zaff-it/shared/tokens';
import { isSupabaseConfigured, supabase } from '@/core/api/supabase';
import { useScreenLoad } from '@/shared/hooks/useScreenLoad';
import { useAppStore } from '@/store/useAppStore';
import { getTranslation } from '@/i18n';

type ZaffIdPayload = {
  exists: boolean;
  identity?: {
    id: string;
    public_id: string;
    status: string;
    created_at: string;
    deactivated_at: string | null;
  };
  connected_apps?: Array<{
    app_key: string;
    display_name: string;
    state: 'connected' | 'coming_soon';
    requires_zaffid: boolean;
  }>;
  event_count?: number;
};

/**
 * ZaffID — One ID. Every Zaff. (Phase 1: Zaff-It only)
 * Identity rides the existing Zaff-It account (Supabase Auth). Optional, never forced.
 * Connected-apps list is honest: only shipped integrations say "Connected".
 */
export const ZaffIdScreen: React.FC = () => {
  const navigation =
    useNavigation<NativeStackNavigationProp<CustomerStackParamList>>();

  const language = useAppStore((s) => s.language);
  const t = getTranslation(language);
  const userId = useAppStore((s) => s.userId);
  /** Guest (no session): the screen pitches creation and taps start signup. */
  const isGuest = userId === null;

  const [copied, setCopied] = useState(false);

  /**
   * Loading the identity and changing it are two different things, and before
   * this they shared one `notice` string: a failed `my_zaffid()` read and a
   * failed "Create Your ZaffID" tap wrote to the same line. They now have their
   * own channels (`load.error` vs `actionError`), so a retry can clear the
   * former without erasing the latter.
   *
   * `isGuest` stays a loader dependency on purpose: after a guest signs in, the
   * same screen has to refetch the real ZaffID instead of keeping the claim
   * pitch.
   */
  const zaffId = useScreenLoad<ZaffIdPayload | null>({
    initial: null,
    enabled: !isGuest,
    load: useCallback(async () => {
      if (!isSupabaseConfigured()) {
        throw new Error('Identity needs the Zaff-It backend. Check your connection and try again.');
      }
      const { data } = await supabase.rpc('my_zaffid').throwOnError();
      // `my_zaffid` returns no row for an identity that was never created;
      // that is the claim pitch, not a failure.
      return (data ?? null) as unknown as ZaffIdPayload | null;
    }, []),
  });
  const payload = zaffId.data;
  const loading = zaffId.loading;
  const load = zaffId.reload;
  /**
   * A read failure has no dedicated UI on this screen, so it is rendered in the
   * same notice line the actions use. Reading it through this name keeps the
   * JSX unchanged while the two causes stay separate in state.
   */
  const notice = zaffId.error ?? zaffId.actionError;
  const creating = zaffId.actionBusy;

  const handleCreate = useCallback(async () => {
    if (creating) return;
    const result = await zaffId.run(async () => {
      try {
        // throwOnError keeps a real server failure (RLS, missing function);
        // the catch below replaces its raw PostgREST text with this screen's
        // own copy, which is what the user saw before this refactor.
        await supabase.rpc('get_or_create_my_zaffid').throwOnError();
      } catch {
        throw new Error('Could not create. Please try again.');
      }
    });
    if (result.ok) await load();
  }, [creating, zaffId, load]);

  const handleToggleActive = useCallback(async () => {
    const active = payload?.identity?.status === 'active';
    const result = await zaffId.run(async () => {
      try {
        await supabase.rpc('set_my_zaffid_status', { p_reactivate: !active }).throwOnError();
      } catch {
        throw new Error('Could not update the status');
      }
    });
    if (result.ok) await load();
  }, [payload, zaffId, load]);

  const handleCopy = useCallback(async () => {
    const pid = payload?.identity?.public_id;
    if (!pid) return;
    await Clipboard.setStringAsync(pid);
    setCopied(true);
    setTimeout(() => setCopied(false), 1800);
  }, [payload]);

  const identity = payload?.identity;
  const apps = payload?.connected_apps ?? [];

  return (
    <SafeAreaView
      style={[styles.screen, { backgroundColor: BRAND_COLORS.charcoalBlack }]}
      edges={['top', 'left', 'right']}
    >
      <ScrollView contentContainerStyle={styles.scroll} showsVerticalScrollIndicator={false}>
        {/* Header */}
        <View style={styles.headerRow}>
          <Pressable
            onPress={() => navigation.goBack()}
            style={styles.backBtn}
            accessibilityRole="button"
            accessibilityLabel="Back"
          >
            <Ionicons name="arrow-back" size={20} color={BRAND_COLORS.goldenYellow} />
          </Pressable>
          <Text style={styles.headerTitle}>
            ZaffID
            <Text style={{ color: BRAND_COLORS.goldenYellow }}> · One ID. Every Zaff.</Text>
          </Text>
        </View>

        {loading ? (
          <Text style={styles.bodyMuted}>…</Text>
        ) : (
          <>
            {/* Identity card */}
            <View
              style={[
                styles.idCard,
                { borderColor: BRAND_COLORS.goldenYellow },
              ]}
            >
              <View style={styles.idCardTopRow}>
                <Text style={styles.idCardBrand}>ZAFFID</Text>
                {identity ? (
                  <View
                    style={[
                      styles.statusChip,
                      {
                        backgroundColor:
                          identity.status === 'active'
                            ? 'rgba(30,215,96,0.16)'
                            : 'rgba(138,148,166,0.18)',
                      },
                    ]}
                  >
                    <Text
                      style={[
                        styles.statusChipText,
                        { color: identity.status === 'active' ? BRAND_COLORS.electricGreen : BRAND_COLORS.slateMuted },
                      ]}
                    >
                      {identity.status === 'active' ? 'ACTIVE' : 'DEACTIVATED'}
                    </Text>
                  </View>
                ) : null}
              </View>
              <Text style={styles.idCardTagline}>One ID. Every Zaff.</Text>
              <Text style={styles.idCardBody}>
                {identity
                  ? 'This is your permanent Zaff identity. Future Zaff products will connect to it.'
                  : isGuest
                    ? t.guestZaffIdSubtitle
                    : 'Create your universal Zaff identity and connect with future Zaff products using one account.'}
              </Text>

              {identity ? (
                <>
                  <View style={[styles.pidRow, { borderColor: 'rgba(255,199,3,0.45)' }]}>
                    <Text style={styles.pidText}>{identity.public_id}</Text>
                    <Pressable
                      onPress={handleCopy}
                      style={styles.copyBtn}
                      accessibilityRole="button"
                      accessibilityLabel="Copy ZaffID"
                    >
                      <Ionicons
                        name={copied ? 'checkmark' : 'copy-outline'}
                        size={16}
                        color={BRAND_COLORS.charcoalBlack}
                      />
                      <Text style={styles.copyBtnText}>{copied ? 'Copied' : 'Copy ID'}</Text>
                    </Pressable>
                  </View>
                  <Text style={styles.idCardMeta}>
                    Member since {new Date(identity.created_at).toLocaleDateString('en-IN')} · Free · One-time setup
                  </Text>
                </>
              ) : (
                <>
                  <Pressable
                    onPress={() => {
                      if (isGuest) {
                        // Founder request: claiming a Zaff-ID starts signup.
                        navigation.navigate('LoginOtp');
                        return;
                      }
                      void handleCreate();
                    }}
                    disabled={creating}
                    style={[styles.createBtn, { opacity: creating ? 0.6 : 1 }]}
                    accessibilityRole="button"
                    accessibilityLabel={isGuest ? t.guestZaffIdCta : 'Create Your ZaffID'}
                  >
                    <Ionicons name="id-card" size={18} color={BRAND_COLORS.charcoalBlack} />
                    <Text style={styles.createBtnText}>
                      {creating
                        ? 'Creating…'
                        : isGuest
                          ? t.guestZaffIdCta
                          : 'Create Your ZaffID'}
                    </Text>
                  </Pressable>
                  <Text style={styles.idCardMeta}>Free · One-time setup</Text>
                </>
              )}
            </View>

            {notice !== null ? <Text style={styles.notice}>{notice}</Text> : null}

            {/* Connected applications (State C) — honest states only */}
            {identity ? (
              <View style={[styles.sectionCard, { borderColor: 'rgba(255,199,3,0.22)' }]}>
                <Text style={styles.sectionTitle}>Connected Applications</Text>
                {apps.map((a) => (
                  <View key={a.app_key} style={styles.appRow}>
                    <View style={styles.appIconWrap}>
                      <Ionicons
                        name={
                          a.app_key === 'zaff_it'
                            ? 'flash'
                            : a.app_key === 'zaff_ads'
                              ? 'megaphone'
                              : a.app_key === 'zaff_mail'
                                ? 'mail-outline'
                                : a.app_key === 'zaff_surf'
                                  ? 'globe-outline'
                                  : 'map-outline'
                        }
                        size={16}
                        color={a.state === 'connected' ? BRAND_COLORS.goldenYellow : BRAND_COLORS.slateMuted}
                      />
                    </View>
                    <Text style={styles.appName}>{a.display_name}</Text>
                    <Text
                      style={[
                        styles.appState,
                        { color: a.state === 'connected' ? BRAND_COLORS.electricGreen : BRAND_COLORS.slateMuted },
                      ]}
                    >
                      {a.state === 'connected' ? '✓ Connected' : 'Coming Soon'}
                    </Text>
                  </View>
                ))}
                <Text style={styles.sectionFootnote}>
                  Connected appears only while an integration is live. Future products connect automatically at launch.
                </Text>
              </View>
            ) : null}

            {/* Identity settings */}
            {identity ? (
              <Pressable
                onPress={handleToggleActive}
                style={[styles.settingsRow, { borderColor: 'rgba(255,255,255,0.10)' }]}
                accessibilityRole="button"
                accessibilityLabel={identity.status === 'active' ? 'Deactivate ZaffID' : 'Reactivate ZaffID'}
              >
                <Ionicons
                  name={identity.status === 'active' ? 'power' : 'refresh-outline'}
                  size={16}
                  color="#FF5A5F"
                />
                <Text style={[styles.settingsText, { color: '#FF5A5F' }]}>
                  {identity.status === 'active' ? 'Deactivate ZaffID' : 'Reactivate ZaffID'}
                </Text>
              </Pressable>
            ) : null}

            <Text style={styles.privacyFoot}>
              ZaffID never exposes your phone number or private data. A public ID cannot be used to sign in; it is only a permanent identity label.
            </Text>
          </>
        )}
      </ScrollView>
    </SafeAreaView>
  );
};

const styles = StyleSheet.create({
  screen: { flex: 1 },
  scroll: { padding: 16, paddingBottom: 48, gap: 14 },
  headerRow: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  backBtn: { padding: 6 },
  headerTitle: { fontSize: TYPOGRAPHY.headlineMd.fontSize, fontWeight: '900', color: BRAND_COLORS.softWhite },
  bodyMuted: { color: BRAND_COLORS.slateMuted, fontSize: TYPOGRAPHY.bodyMd.fontSize },
  idCard: {
    borderWidth: 1.5,
    borderRadius: RADII.xl,
    padding: 18,
    backgroundColor: 'rgba(255,199,3,0.06)',
    gap: 8,
  },
  idCardTopRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  idCardBrand: {
    fontSize: TYPOGRAPHY.headlineLg.fontSize,
    fontWeight: '900',
    color: BRAND_COLORS.goldenYellow,
    letterSpacing: 2,
  },
  statusChip: { paddingHorizontal: 8, paddingVertical: 3, borderRadius: 999 },
  statusChipText: { fontSize: 10, fontWeight: '900' },
  idCardTagline: { fontSize: TYPOGRAPHY.bodyMd.fontSize, fontWeight: '900', color: BRAND_COLORS.softWhite },
  idCardBody: { fontSize: TYPOGRAPHY.bodySm.fontSize, color: '#B7BFCC', lineHeight: 19 },
  pidRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    borderWidth: 1,
    borderRadius: RADII.md,
    paddingHorizontal: 12,
    paddingVertical: 10,
    marginTop: 4,
  },
  pidText: {
    fontSize: TYPOGRAPHY.headlineMd.fontSize,
    fontWeight: '900',
    color: BRAND_COLORS.goldenYellow,
    letterSpacing: 1.5,
  },
  copyBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    backgroundColor: BRAND_COLORS.goldenYellow,
    paddingHorizontal: 10,
    paddingVertical: 6,
    borderRadius: RADII.sm,
  },
  copyBtnText: { fontSize: TYPOGRAPHY.bodySm.fontSize, fontWeight: '900', color: BRAND_COLORS.charcoalBlack },
  idCardMeta: { fontSize: 11, color: BRAND_COLORS.slateMuted, fontWeight: '700' },
  createBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    backgroundColor: BRAND_COLORS.goldenYellow,
    paddingVertical: 14,
    borderRadius: RADII.md,
    marginTop: 4,
  },
  createBtnText: { fontSize: TYPOGRAPHY.bodyMd.fontSize, fontWeight: '900', color: BRAND_COLORS.charcoalBlack },
  notice: { fontSize: TYPOGRAPHY.bodySm.fontSize, color: BRAND_COLORS.goldenYellow },
  sectionCard: { borderWidth: 1, borderRadius: RADII.lg, padding: 14, gap: 10 },
  sectionTitle: { fontSize: TYPOGRAPHY.bodyMd.fontSize, fontWeight: '900', color: BRAND_COLORS.softWhite },
  appRow: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  appIconWrap: {
    width: 30,
    height: 30,
    borderRadius: 10,
    backgroundColor: 'rgba(255,255,255,0.06)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  appName: { flex: 1, fontSize: TYPOGRAPHY.bodySm.fontSize, fontWeight: '700', color: BRAND_COLORS.softWhite },
  appState: { fontSize: 11, fontWeight: '900' },
  sectionFootnote: { fontSize: 10, color: BRAND_COLORS.slateMuted, lineHeight: 14 },
  settingsRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    borderWidth: 1,
    borderRadius: RADII.md,
    padding: 12,
  },
  settingsText: { fontSize: TYPOGRAPHY.bodySm.fontSize, fontWeight: '900' },
  privacyFoot: { fontSize: 10, color: BRAND_COLORS.slateMuted, lineHeight: 14, textAlign: 'center' },
});
