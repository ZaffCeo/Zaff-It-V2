import React from 'react';
import { useNetworkStatus } from '@/shared/hooks/useNetworkStatus';
import { NoInternetState } from '@/components/EdgeStates';

/**
 * The offline strip, mounted once above the customer stack.
 *
 * ── WHY THIS IS A THIN WRAPPER ──────────────────────────────────────────────
 * The two decisions live where they belong: `useNetworkStatus` owns the
 * "is the OS sure?" question (it refuses to guess when reachability is
 * undefined), and `NoInternetState` owns how offline looks. This file exists
 * only to join them and to be the single mount point — which is what makes it
 * safe to change the detection strategy later without touching a screen.
 *
 * ── WHY NO RETRY BUTTON ─────────────────────────────────────────────────────
 * The banner clears itself when the listener fires. A "Try again" here would
 * have to either re-query expo-network (which the listener already did) or
 * refetch whatever screen is on top (which this component cannot know). A
 * button that only appears to do something is the exact category of control
 * A3 is removing from this codebase, so there is none.
 *
 * ── PLACEMENT ───────────────────────────────────────────────────────────────
 * Top of the screen, below the status bar is NOT handled here: it renders inside
 * the root `View`, above the navigator, so each screen's own `SafeAreaView`
 * continues to govern its own insets. When the banner is hidden it renders
 * `null` and costs nothing — no zero-height container, no layout shift.
 */
export const OfflineBanner: React.FC = () => {
  const { offline } = useNetworkStatus();
  if (!offline) return null;
  return <NoInternetState compact />;
};
