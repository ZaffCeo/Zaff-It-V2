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
import React, { useMemo } from 'react';
import { createBottomTabNavigator } from '@react-navigation/bottom-tabs';

import { useAppStore } from '@/store/useAppStore';
import { StaffDock } from '@/core/navigation/docks/StaffDock';

import { SplashAndOnboardingScreen } from '@/screens/customer/auth/SplashAndOnboardingScreen';
import { CustomerApp } from '@/navigation/CustomerApp';
import { SellerApp } from '@/navigation/SellerApp';
import { RiderApp } from '@/navigation/RiderApp';

import { AdminApprovalsScreen } from '@/screens/admin/AdminApprovalsScreen';
import { AdminOpsBoardScreen } from '@/screens/admin/AdminOpsBoardScreen';
import { AdminMerchantsScreen } from '@/screens/admin/AdminMerchantsScreen';
import { AdminVaultScreen } from '@/screens/admin/AdminVaultScreen';
import { AdminZonesScreen } from '@/screens/admin/AdminZonesScreen';
import { CatalogReviewScreen } from '@/screens/admin/CatalogReviewScreen';

import type { AdminTabParamList } from '@/navigation/types';

const AdminTab = createBottomTabNavigator<AdminTabParamList>();

const AdminTabs: React.FC = () => (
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
    <AdminTab.Screen name="AdminVault" options={{ title: 'COD Vault' }}>
      {() => <AdminVaultScreen />}
    </AdminTab.Screen>
    <AdminTab.Screen name="AdminGeofence" options={{ title: 'Geofence' }}>
      {() => <AdminZonesScreen />}
    </AdminTab.Screen>
  </AdminTab.Navigator>
);

/**
 * The web root: choose by signed-in role, defaulting to the customer app.
 *
 * `LoginOtp` is unreachable here on purpose — each role root carries its own
 * auth wall and mounts `LoginOtpScreen` when the session or role does not match,
 * so there is exactly one login screen in the tree rather than a wrapper stack
 * that would have to be kept in step with three others.
 */
const WebRoot: React.FC = () => {
  const role = useAppStore((s) => s.role);
  const userId = useAppStore((s) => s.userId);
  const hasCompletedOnboarding = useAppStore((s) => s.hasCompletedOnboarding);

  const root = useMemo(() => {
    if (!userId) {
      /*
       * Signed out: the customer app owns onboarding and login. A merchant or
       * rider signing in here is then routed to their own tree on the next
       * render, because `role` changes and this memo recomputes.
       */
      return hasCompletedOnboarding ? 'customer' : 'onboarding';
    }
    if (role === 'admin') return 'admin';
    if (role === 'merchant') return 'seller';
    if (role === 'rider') return 'rider';
    return 'customer';
  }, [role, userId, hasCompletedOnboarding]);

  if (root === 'onboarding') return <SplashAndOnboardingScreen />;
  if (root === 'admin') return <AdminTabs />;
  if (root === 'seller') return <SellerApp />;
  if (root === 'rider') return <RiderApp />;
  return <CustomerApp />;
};

export default WebRoot;
