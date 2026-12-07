/**
 * "Do you run a shop or a service?" — the merchant recruitment banner on the
 * Account screen.
 *
 * Extracted from `AccountComplianceScreen` in Pass 27, which was one line over its
 * 971-line budget. The banner is 30 lines of gradient, icon, copy and CTA with no
 * state of its own, so it is the right thing to lift rather than shaving lines
 * somewhere else purely to satisfy a number.
 *
 * **The condition is the screen's, not this component's.** It only renders when
 * the account does *not* already hold the merchant role — showing a "become a
 * merchant" banner to a merchant is the kind of thing a customer notices. The
 * screen owns `myRoles`; this file just draws the pitch.
 */
import React from 'react';
import { Pressable, Text, View } from 'react-native';
import Ionicons from '@expo/vector-icons/Ionicons';
import { LinearGradient } from 'expo-linear-gradient';
import { BRAND_COLORS, BRAND_GRADIENTS } from '@zaff-it/shared/tokens';
import { styles } from './styles';

interface Props {
  onRegister: () => void;
}

export const MerchantRecruitBanner: React.FC<Props> = ({ onRegister }) => (
  <LinearGradient colors={[...BRAND_GRADIENTS.goldWarm]} style={styles.bizBanner}>
    <View style={styles.bizTopRow}>
      <Ionicons name="business-outline" size={22} color={BRAND_COLORS.charcoalBlack} />
      <Text style={styles.bizTitle}>Do you run a shop or a service?</Text>
    </View>
    <Text style={styles.bizSub}>
      Connect to Zaff-It to take live orders, put your store on the 25–30 minute
      delivery network and start earning today.
    </Text>
    <Pressable
      onPress={onRegister}
      accessibilityRole="button"
      accessibilityLabel="Become a merchant or seller — register"
      style={styles.bizCta}
    >
      <Ionicons name="rocket-outline" size={16} color={BRAND_COLORS.goldenYellow} />
      <Text style={styles.bizCtaText}>Become a merchant or seller — register</Text>
      <Ionicons name="arrow-forward" size={15} color={BRAND_COLORS.goldenYellow} />
    </Pressable>
  </LinearGradient>
);
