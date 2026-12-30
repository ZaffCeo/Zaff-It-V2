/**
 * Web variant root.
 *
 * ## Why this exists
 *
 * The three Android variants are single-role by construction: a customer APK
 * must not contain the merchant, rider or admin trees, and `variant-isolation`
 * proves it against the built bundle. The web build cannot make that trade.
 *
 * The live site at `zaff-it-v2.ripplebitceo.workers.dev` is, today, the *only*
 * way an admin reaches the console — `apps/admin` (a separate Vite app) does not
 * exist yet. Cutting the admin tree out of web to satisfy a rule written for
 * APKs would have taken the admin offline in the same deploy that added a
 * security improvement, which is the wrong order.
 *
 * So web is the one variant that is deliberately multi-role, and it says so
 * here, in one file, with the reason recorded. It is also excluded from
 * `variant-isolation` for the same reason — not because it is unchecked, but
 * because "contains every role" is its correct state.
 *
 * ## Why a runtime `role ===` check is acceptable *here*
 *
 * It is not acceptable in an APK, and `variant.ts` says exactly why: a runtime
 * check hides code, a build-time variant removes it. On web there is nothing to
 * remove — the bundle is served to browsers, and the admin screens in it are
 * inert until an authenticated admin loads them, because every admin read and
 * write is gated by `is_admin()` in Postgres and by RLS. An unauthenticated
 * visitor who found `AdminVaultScreen` in the bundle would get a screen whose
 * every RPC returns `Admin access required` — which was probed and confirmed.
 *
 * When `apps/admin` ships, this file is deleted along with the admin branch and
 * web becomes customer-only. Until then, this is the documented intentional
 * exception required by the boundary policy (step 8: "document intentional
 * exceptions").
 */
import React, { Suspense, lazy, useMemo } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';
import { createBottomTabNavigator } from '@react-navigation/bottom-tabs';
import Ionicons from '@expo/vector-icons/Ionicons';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { RADII, SPACING, SURFACE_DARK, TOUCH_TARGETS, TYPOGRAPHY } from '@zaff-it/shared/tokens';
import { Text } from '@/components/LocalizedText';
import { useAppStore } from '@/store/useAppStore';
import { getTranslation } from '@/i18n';
import { StaffDock } from '@/core/navigation/docks/StaffDock';

import { SplashAndOnboardingScreen } from '@/screens/customer/auth/SplashAndOnboardingScreen';
import { CustomerApp } from '@/navigation/CustomerApp';
/*
 * The rider tree is lazy for the same reason the admin screens are, and one more:
 * a customer is not a rider. Fifteen rider screens — task offers, the earnings
 * ledger, KYC upload, the SOS sheet — used to be parsed before a shopper's home
 * screen painted, on the phone that has to scroll a mandi catalogue.
 *
 * `roles` decides the root one authenticated query after boot, so a rider fetches
 * this chunk during their own session. The fallback is the shared cream field.
 */
const RiderApp = lazy(() => import('@/navigation/RiderApp').then((m) => ({ default: m.RiderApp })));

import { RouteFallback } from '@/navigation/lazyScreens';

/*
 * The seven admin screens are lazy, and that is a customer-facing decision.
 *
 * They used to be static imports here, which put every admin form — approvals,
 * the vault, the catalogue review, the coin console — into the chunk a *customer*
 * parses before the home screen paints. `apps/admin` does not exist yet, so web is
 * still the only way an admin reaches the console and the screens have to ship; but
 * they do not have to ship in the entry chunk.
 *
 * The import is reached only after `roles` says `admin`, which is one authenticated
 * query after boot, so the chunk is fetched during the session the admin is already
 * in. The fallback is the same cream field every other deferred route uses, and the
 * whole admin shell sits behind one boundary because an admin visit is not a cold
 * start for a customer.
 */
const AdminApprovalsScreen = lazy(() =>
  import('@/screens/admin/AdminApprovalsScreen').then((m) => ({ default: m.AdminApprovalsScreen })),
);
const AdminOpsBoardScreen = lazy(() =>
  import('@/screens/admin/AdminOpsBoardScreen').then((m) => ({ default: m.AdminOpsBoardScreen })),
);
const AdminMerchantsScreen = lazy(() =>
  import('@/screens/admin/AdminMerchantsScreen').then((m) => ({ default: m.AdminMerchantsScreen })),
);
const AdminVaultScreen = lazy(() =>
  import('@/screens/admin/AdminVaultScreen').then((m) => ({ default: m.AdminVaultScreen })),
);
const AdminCoinVaultScreen = lazy(() =>
  import('@/screens/admin/AdminCoinVaultScreen').then((m) => ({ default: m.AdminCoinVaultScreen })),
);
const AdminZonesScreen = lazy(() =>
  import('@/screens/admin/AdminZonesScreen').then((m) => ({ default: m.AdminZonesScreen })),
);
const CatalogReviewScreen = lazy(() =>
  import('@/screens/admin/CatalogReviewScreen').then((m) => ({ default: m.CatalogReviewScreen })),
);

import type { AdminTabParamList } from '@/navigation/types';

const AdminTab = createBottomTabNavigator<AdminTabParamList>();

const AdminTabs: React.FC = () => {
  const t = getTranslation(useAppStore((s) => s.language));
  return (
    <AdminTab.Navigator
      tabBar={(props) => <StaffDock {...props} />}
      screenOptions={{ headerShown: false }}
    >
      <AdminTab.Screen name="AdminApprovals" options={{ title: 'Approvals' }}>
        {() => <AdminApprovalsScreen />}
      </AdminTab.Screen>
      <AdminTab.Screen name="AdminRadar" options={{ title: 'Radar' }}>
        {() => <AdminOpsBoardScreen />}
      </AdminTab.Screen>
      <AdminTab.Screen name="AdminCatalog" options={{ title: 'Catalog' }}>
        {() => <CatalogReviewScreen />}
      </AdminTab.Screen>
      <AdminTab.Screen name="AdminMerchants" options={{ title: 'Merchants' }}>
        {() => <AdminMerchantsScreen />}
      </AdminTab.Screen>
      {/*
      Funded rewards, separate from cash-on-delivery: two vaults, two questions.
      Ordered before COD Vault because `AdminVault` is the dock's raised disc —
      it splits the row [left] disc [right], so the three tabs to its right
      balance the three to its left. Adding a seventh tab anywhere else would
      have left the disc off-centre by half an item.
    */}
      <AdminTab.Screen name="AdminCoinVault" options={{ title: t.webCoinVault }}>
        {() => <AdminCoinVaultScreen />}
      </AdminTab.Screen>
      <AdminTab.Screen name="AdminVault" options={{ title: 'COD Vault' }}>
        {() => <AdminVaultScreen />}
      </AdminTab.Screen>
      <AdminTab.Screen name="AdminGeofence" options={{ title: 'Geofence' }}>
        {() => <AdminZonesScreen />}
      </AdminTab.Screen>
    </AdminTab.Navigator>
  );
};

/**
 * The web root: choose by signed-in role, defaulting to the customer app.
 *
 * `LoginOtp` is unreachable here on purpose — each role root carries its own
 * auth wall and mounts `LoginOtpScreen` when the session or role does not match,
 * so there is exactly one login screen in the tree rather than a wrapper stack
 * that would have to be kept in step with three others.
 */
const WebRoot: React.FC = () => {
  const heldRoles = useAppStore((s) => s.roles);
  const userId = useAppStore((s) => s.userId);
  const hasCompletedOnboarding = useAppStore((s) => s.hasCompletedOnboarding);
  const adminPreviewCustomer = useAppStore((s) => s.adminPreviewCustomer);
  const setAdminPreviewCustomer = useAppStore((s) => s.setAdminPreviewCustomer);
  const language = useAppStore((s) => s.language);
  const t = getTranslation(language);
  const insets = useSafeAreaInsets();

  const root = useMemo(() => {
    if (!userId) {
      /*
       * Signed out: the customer app owns onboarding and login. A merchant or
       * rider signing in here is then routed to their own tree on the next
       * render, because `roles` changes and this memo recomputes.
       */
      return hasCompletedOnboarding ? 'customer' : 'onboarding';
    }
    /*
     * `roles`, not the JWT `role`: a merchant approved by an admin has a row in
     * `user_roles` and nothing in the JWT, so reading the claim would send them
     * to the customer view with no Business tab.
     */
    if (heldRoles.includes('admin')) {
      return adminPreviewCustomer ? 'admin_preview' : 'admin';
    }
    if (heldRoles.includes('rider')) return 'rider';
    return 'customer';
  }, [heldRoles, userId, hasCompletedOnboarding, adminPreviewCustomer]);

  if (root === 'onboarding') return <SplashAndOnboardingScreen />;
  if (root === 'admin') {
    /* One boundary above the tab navigator: the first admin screen to mount
     * suspends, the cream field paints, and every later tab is instant because the
     * chunks are cached. */
    return (
      <Suspense fallback={<RouteFallback />}>
        <AdminTabs />
      </Suspense>
    );
  }
  if (root === 'admin_preview') {
    return (
      <View style={previewStyles.wrap}>
        <CustomerApp />
        <Pressable
          onPress={() => setAdminPreviewCustomer(false)}
          accessibilityRole="button"
          accessibilityLabel={t.opsExitPreview}
          style={({ pressed }) => [
            previewStyles.pill,
            { top: insets.top + SPACING.xs, opacity: pressed ? 0.9 : 1 },
          ]}
          hitSlop={TOUCH_TARGETS.hitSlopDefault}
        >
          <Ionicons name="shield-checkmark" size={14} color={SURFACE_DARK.brandOnDark} />
          <Text style={previewStyles.pillText}>{t.opsExitPreview}</Text>
        </Pressable>
      </View>
    );
  }
  /*
   * A merchant gets the CUSTOMER app, not a separate seller app.
   *
   * The Business tab is registered inside `CustomerTabs` when `roles` contains
   * `merchant`, so a shop owner sees Home · Explore · ZAFF · Basket · Orders ·
   * Business like on the phone. Rendering `SellerApp` here would give web a
   * console with no shopping in it — the exact split this change removes.
   */
  if (root === 'rider') {
    return (
      <Suspense fallback={<RouteFallback />}>
        <RiderApp />
      </Suspense>
    );
  }
  return <CustomerApp />;
};

const previewStyles = StyleSheet.create({
  wrap: { flex: 1 },
  pill: {
    position: 'absolute',
    right: SPACING.md,
    minHeight: TOUCH_TARGETS.minSize,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    paddingHorizontal: SPACING.md,
    borderRadius: RADII.full,
    backgroundColor: SURFACE_DARK.surface1,
    borderWidth: 1,
    borderColor: SURFACE_DARK.borderStrong,
    zIndex: 99,
  },
  pillText: {
    ...TYPOGRAPHY.captionMin,
    color: SURFACE_DARK.brandOnDark,
    fontWeight: '800',
  },
});

export default WebRoot;
