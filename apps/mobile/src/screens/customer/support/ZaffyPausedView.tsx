import React from 'react';
import { Pressable, StyleSheet, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import Ionicons from '@expo/vector-icons/Ionicons';
import { Text } from '@/components/LocalizedText';
import {
  BRAND_COLORS,
  RADII,
  SPACING,
  SURFACE_CREAM,
  TOUCH_TARGETS,
  TYPOGRAPHY,
} from '@zaff-it/shared/tokens';

export interface ZaffyPausedViewProps {
  title: string;
  body: string;
  backLabel: string;
  backA11y: string;
  onBack: () => void;
}

export const ZaffyPausedView: React.FC<ZaffyPausedViewProps> = ({
  title,
  body,
  backLabel,
  backA11y,
  onBack,
}) => (
  <SafeAreaView style={styles.safe} edges={['top', 'bottom']}>
    <View style={styles.card}>
      <View style={styles.iconDisc}>
        <Ionicons name="pause-circle-outline" size={28} color={BRAND_COLORS.goldenYellowPressed} />
      </View>
      <Text style={styles.title}>{title}</Text>
      <Text style={styles.body}>{body}</Text>
      <Pressable
        onPress={onBack}
        accessibilityRole="button"
        accessibilityLabel={backA11y}
        style={({ pressed }) => [styles.btn, pressed && { opacity: 0.85 }]}
      >
        <Text style={styles.btnText}>{backLabel}</Text>
      </Pressable>
    </View>
  </SafeAreaView>
);

const styles = StyleSheet.create({
  safe: {
    flex: 1,
    backgroundColor: SURFACE_CREAM.background,
    justifyContent: 'center',
    padding: SPACING.screenPadding,
  },
  card: {
    backgroundColor: SURFACE_CREAM.canvasLowest,
    borderRadius: RADII.xl,
    borderWidth: 1,
    borderColor: SURFACE_CREAM.border,
    padding: SPACING.xl,
    alignItems: 'center',
    gap: SPACING.sm,
  },
  iconDisc: {
    width: 56,
    height: 56,
    borderRadius: RADII.full,
    backgroundColor: SURFACE_CREAM.cream,
    alignItems: 'center',
    justifyContent: 'center',
  },
  title: { ...TYPOGRAPHY.titleMd, color: SURFACE_CREAM.textPrimary, textAlign: 'center' },
  body: { ...TYPOGRAPHY.bodyMd, color: SURFACE_CREAM.textSecondary, textAlign: 'center' },
  btn: {
    marginTop: SPACING.sm,
    minHeight: TOUCH_TARGETS.minSize,
    paddingHorizontal: SPACING.xl,
    borderRadius: RADII.lg,
    backgroundColor: SURFACE_CREAM.textPrimary,
    alignItems: 'center',
    justifyContent: 'center',
  },
  btnText: { ...TYPOGRAPHY.labelLg, color: SURFACE_CREAM.canvasLowest },
});
