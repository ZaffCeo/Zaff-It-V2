/**
 * ScreenShell — shared safe-area page shell (`frontend-duplication-2026-12-23.md` §1).
 *
 * Centralises `SafeAreaView` edges and background surface (`SURFACE_CREAM` or
 * `SURFACE_DARK`) so every screen stops re-declaring `styles.safe` and safe-area
 * props independently.
 */
import React from 'react';
import { StyleSheet, type StyleProp, type ViewStyle } from 'react-native';
import { SafeAreaView, type Edge } from 'react-native-safe-area-context';
import { SURFACE_CREAM, SURFACE_DARK, type ColorSchemeMode } from '@zaff-it/shared/tokens';

export interface ScreenShellProps {
  mode?: ColorSchemeMode;
  backgroundColor?: string;
  edges?: readonly Edge[];
  style?: StyleProp<ViewStyle>;
  children: React.ReactNode;
}

const DEFAULT_EDGES: readonly Edge[] = ['top', 'left', 'right'];

export const ScreenShell: React.FC<ScreenShellProps> = ({
  mode = 'light',
  backgroundColor,
  edges = DEFAULT_EDGES,
  style,
  children,
}) => {
  const bg =
    backgroundColor ?? (mode === 'dark' ? SURFACE_DARK.background : SURFACE_CREAM.background);
  return (
    <SafeAreaView style={[styles.safe, { backgroundColor: bg }, style]} edges={edges}>
      {children}
    </SafeAreaView>
  );
};

const styles = StyleSheet.create({
  safe: { flex: 1 },
});

export default ScreenShell;
