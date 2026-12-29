import React from 'react';
import { StyleSheet, View } from 'react-native';
import { LinearGradient } from 'expo-linear-gradient';
import Svg, { Path } from 'react-native-svg';
import { brandAlpha } from '@zaff-it/shared/tokens';
import { Text } from '@/components/LocalizedText';
import { GOLD } from './authPalette';
import { DEV_PREVIEW_CODE } from './devPreviewAuth';
import { styles } from './loginStyles';

/**
 * Honest fallback. Until an SMS provider is configured on the project,
 * signInWithOtp succeeds and no message ever arrives — the screen would sit on
 * an empty OTP box with a working resend button and no explanation. Saying so,
 * and naming the one number that has a test code, costs nothing and stops a new
 * user from concluding the app is broken.
 */
export const LoginSmsFallbackCard: React.FC<{ isDevPreview: boolean }> = ({ isDevPreview }) =>
  isDevPreview ? (
    <View style={styles.noSmsCard}>
      <Text style={styles.noSmsTitle}>DEV PREVIEW</Text>
      <Text style={styles.noSmsBody}>{'Test code: ' + DEV_PREVIEW_CODE}</Text>
    </View>
  ) : (
    <View style={styles.noSmsCard}>
      <Text style={styles.noSmsTitle}>SMS not received?</Text>
      <Text style={styles.noSmsBody}>
        SMS delivery is being switched on for launch. Until then the founder number has a test code
        — support can sign you in manually.
      </Text>
    </View>
  );

export const LoginBottomWave: React.FC = () => (
  <View style={styles.bottomWaveWrap} pointerEvents="none">
    <LinearGradient colors={[brandAlpha(0.1), brandAlpha(0.3)]} style={StyleSheet.absoluteFill} />
    <Svg width="100%" height={72} viewBox="0 0 375 72" preserveAspectRatio="none">
      <Path d="M0,30 C80,2 150,58 235,44 C300,33 340,10 375,22 L375,72 L0,72 Z" fill={GOLD} />
    </Svg>
  </View>
);
