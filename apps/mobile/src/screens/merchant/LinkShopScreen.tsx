/**
 * LinkShopScreen — the door for a shop that already exists in the database.
 *
 * ## The dead end this replaces
 *
 * `SellerApp` gates on `role === 'merchant'`. A shopkeeper who was seeded by
 * ZAFF-IT (ReSha, the kirana cluster, every pilot shop) has a `merchants` row but
 * no auth user, so `owner_user_id` is null and `my_roles()` answers "customer".
 * They install the seller APK, sign in with the shop's phone number, and the app
 * showed them the login screen again — forever. The shop existed; the app could
 * not see it.
 *
 * ## What it does
 *
 * One button, one RPC: `merchant_claim_account()` matches the **OTP-verified
 * phone on the account** against `merchants.phone` and writes `owner_user_id`.
 * Nothing is trusted from this screen — it sends no phone number, no merchant id,
 * and cannot choose which shop to claim. If the number belongs to a shop, the
 * server links it; if it does not, the server says so and this screen shows the
 * reason.
 *
 * ## After the link
 *
 * `useHeldRoles().refresh()` re-asks `my_roles()` so the app's persona list
 * includes `merchant` — without it the tabs would stay shut until the next cold
 * start, which is the same bug one layer up. Then the workspace switches.
 */
import React, { useCallback, useState } from 'react';
import { SafeAreaView } from 'react-native-safe-area-context';
import { ActivityIndicator, TouchableOpacity, View } from 'react-native';

import { Text } from '@/components/LocalizedText';
import { getTranslation } from '@/i18n';
import { useAppStore } from '@/store/useAppStore';
import { supabase } from '@/core/api/supabase';
import { useHeldRoles } from '@/features/persona/useHeldRoles';
import { BRAND_COLORS, RADII, SURFACE_DARK, TYPOGRAPHY } from '@zaff-it/shared/tokens';

type ErrorKind = 'no_shop' | 'claimed' | 'no_phone' | 'generic' | null;

const errorKind = (message: string | undefined): ErrorKind => {
  if (!message) return 'generic';
  if (message.includes('no_merchant_for_phone')) return 'no_shop';
  if (message.includes('already_claimed')) return 'claimed';
  if (message.includes('no_verified_phone')) return 'no_phone';
  return 'generic';
};

export const LinkShopScreen: React.FC = () => {
  const language = useAppStore((s) => s.language);
  const t = getTranslation(language);
  const setRole = useAppStore((s) => s.setRole);
  const { refresh } = useHeldRoles();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<ErrorKind>(null);

  const handleLink = useCallback(async () => {
    setBusy(true);
    setError(null);
    try {
      const { error: rpcError } = await supabase.rpc('merchant_claim_account');
      if (rpcError) {
        setError(errorKind(rpcError.message));
        return;
      }
      await refresh();
      setRole('merchant');
    } catch {
      setError('generic');
    } finally {
      setBusy(false);
    }
  }, [refresh, setRole]);

  const message =
    error === 'no_shop'
      ? t.lsErrNoShop
      : error === 'claimed'
        ? t.lsErrClaimed
        : error === 'no_phone'
          ? t.lsErrPhone
          : error === 'generic'
            ? t.apErrGeneric
            : null;

  return (
    <SafeAreaView
      style={{
        flex: 1,
        backgroundColor: SURFACE_DARK.background,
        padding: 20,
        justifyContent: 'center',
      }}
      edges={['top', 'bottom']}
    >
      <View
        style={{
          borderWidth: 1,
          borderColor: SURFACE_DARK.border,
          borderRadius: RADII.lg,
          padding: 18,
          gap: 10,
          backgroundColor: SURFACE_DARK.surface1,
        }}
      >
        <Text
          style={{
            fontSize: TYPOGRAPHY.headlineMd.fontSize,
            fontWeight: '900',
            color: SURFACE_DARK.textPrimary,
          }}
        >
          {t.lsTitle}
        </Text>
        <Text
          style={{
            fontSize: TYPOGRAPHY.bodySm.fontSize,
            color: SURFACE_DARK.textMuted,
            lineHeight: 19,
          }}
        >
          {t.lsBody}
        </Text>

        {message !== null && (
          <Text
            style={{
              fontSize: TYPOGRAPHY.bodySm.fontSize,
              fontWeight: '700',
              color: SURFACE_DARK.textPrimary,
            }}
          >
            {message}
          </Text>
        )}

        <TouchableOpacity
          onPress={handleLink}
          disabled={busy}
          accessibilityRole="button"
          accessibilityLabel={busy ? t.lsLinking : t.lsCta}
          accessibilityState={{ disabled: busy }}
          style={{
            minHeight: 48,
            borderRadius: RADII.md,
            backgroundColor: BRAND_COLORS.goldenYellow,
            alignItems: 'center',
            justifyContent: 'center',
            marginTop: 4,
          }}
        >
          {busy ? (
            <ActivityIndicator color={BRAND_COLORS.charcoalBlack} />
          ) : (
            <Text
              style={{
                fontSize: TYPOGRAPHY.bodyMd.fontSize,
                fontWeight: '900',
                color: BRAND_COLORS.charcoalBlack,
              }}
            >
              {busy ? t.lsLinking : t.lsCta}
            </Text>
          )}
        </TouchableOpacity>

        <TouchableOpacity
          onPress={() => void supabase.auth.signOut()}
          accessibilityRole="button"
          accessibilityLabel={t.lsSignOut}
          style={{ minHeight: 44, alignItems: 'center', justifyContent: 'center' }}
        >
          <Text style={{ fontSize: TYPOGRAPHY.bodySm.fontSize, color: SURFACE_DARK.textSecondary }}>
            {t.lsSignOut}
          </Text>
        </TouchableOpacity>
      </View>

      <Text
        style={{
          marginTop: 14,
          textAlign: 'center',
          fontSize: TYPOGRAPHY.captionMin.fontSize,
          color: SURFACE_DARK.textMuted,
        }}
      >
        {t.lsForCustomers}
      </Text>
    </SafeAreaView>
  );
};

export default LinkShopScreen;
