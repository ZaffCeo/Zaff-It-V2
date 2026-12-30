/**
 * The trust strip and the footer at the bottom of the login sheet.
 *
 * ── WHY THIS IS ITS OWN FILE ───────────────────────────────────────────────
 * Two self-contained blocks of *claims*, not logic: "your data is safe" plus the
 * ZaffID attribution, and the market signature ("Makrana • Rajasthan • India",
 * "Innovate & Dominate"). They carry their own icons and a hand-drawn swoosh, so
 * inline they were 33 lines of SVG paths wedged between the OTP form and the
 * closing wave — the least-appetising place in the file to have to edit a legal
 * sentence.
 *
 * ── NO PROPS ON PURPOSE ────────────────────────────────────────────────────
 * If this ever needs a prop, the copy has probably stopped being static, and that
 * is worth noticing. Today it renders the same three sentences everywhere, so it
 * takes none.
 */
import React, { useState } from 'react';
import { Pressable, View } from 'react-native';
import { Text } from '@/components/LocalizedText';
import Svg, { Path } from 'react-native-svg';
import { TOUCH_TARGETS } from '@zaff-it/shared/tokens';
import { GOLD_DEEP, GREEN, INK_SOFT } from './authPalette';
import { styles } from './loginStyles';
import { getTranslation } from '@/i18n';
import { getPolicyCopy } from '@/i18n/policyCopy';
import { useAppStore } from '@/store/useAppStore';
import { LegalModal, type LegalDoc } from '@/screens/customer/account/LegalModal';

const ShieldCheckIcon: React.FC<{ size?: number; color?: string }> = ({
  size = 16,
  color = '#FFFFFF',
}) => (
  <Svg width={size} height={size} viewBox="0 0 24 24">
    <Path
      d="M12 2.8l7.5 3v6.4c0 4.6-3.1 7.9-7.5 9.4-4.4-1.5-7.5-4.8-7.5-9.4V5.8l7.5-3z"
      fill={color}
    />
    <Path
      d="M8.4 12.1l2.6 2.6 4.6-5"
      stroke={GREEN}
      strokeWidth={2.1}
      fill="none"
      strokeLinecap="round"
      strokeLinejoin="round"
    />
  </Svg>
);

const PinIcon: React.FC<{ size?: number; color?: string }> = ({ size = 14, color = INK_SOFT }) => (
  <Svg width={size} height={size} viewBox="0 0 24 24">
    <Path
      d="M12 21c4-4.4 6.5-7.6 6.5-10.6A6.5 6.5 0 0 0 5.5 10.4C5.5 13.4 8 16.6 12 21z"
      stroke={color}
      strokeWidth={1.8}
      fill="none"
      strokeLinejoin="round"
    />
    <Svg viewBox="0 0 24 24" width={size} height={size}>
      <Path
        d="M14.4 10.2a2.4 2.4 0 1 1-4.8 0 2.4 2.4 0 0 1 4.8 0z"
        stroke={color}
        strokeWidth={1.8}
        fill="none"
      />
    </Svg>
  </Svg>
);

export const LoginTrustFooter: React.FC = () => {
  const language = useAppStore((s) => s.language);
  const t = getTranslation(language);
  const pCopy = getPolicyCopy(language);
  const [legalDoc, setLegalDoc] = useState<LegalDoc | null>(null);

  return (
    <>
      {/* ── Legal consent row (Terms + Privacy) ────────────────────── */}
      <View
        style={{
          flexDirection: 'row',
          flexWrap: 'wrap',
          alignItems: 'center',
          justifyContent: 'center',
          marginTop: 10,
          gap: 2,
        }}
      >
        <Text style={[styles.footerText, { fontSize: 12 }]}>{pCopy.loginTermsPrefix}</Text>
        <Pressable
          onPress={() => setLegalDoc('terms')}
          accessibilityRole="link"
          accessibilityLabel={pCopy.loginTermsLink}
          hitSlop={8}
          style={({ pressed }) => ({
            minHeight: TOUCH_TARGETS.minSize,
            justifyContent: 'center',
            opacity: pressed ? 0.6 : 1,
          })}
        >
          <Text style={[styles.footerStrong, { fontSize: 12, textDecorationLine: 'underline' }]}>
            {pCopy.loginTermsLink}
          </Text>
        </Pressable>
        <Text style={[styles.footerText, { fontSize: 12 }]}>{pCopy.loginTermsAnd}</Text>
        <Pressable
          onPress={() => setLegalDoc('privacy')}
          accessibilityRole="link"
          accessibilityLabel={pCopy.loginPrivacyLink}
          hitSlop={8}
          style={({ pressed }) => ({
            minHeight: TOUCH_TARGETS.minSize,
            justifyContent: 'center',
            opacity: pressed ? 0.6 : 1,
          })}
        >
          <Text style={[styles.footerStrong, { fontSize: 12, textDecorationLine: 'underline' }]}>
            {pCopy.loginPrivacyLink}
          </Text>
        </Pressable>
      </View>

      {/* ── Trust strip ─────────────────────────────────────────────── */}
      <View style={styles.trustStrip}>
        <View style={styles.trustShield}>
          <ShieldCheckIcon />
        </View>
        <View style={styles.trustCopy}>
          <Text style={styles.trustTitle}>{t.authTrustFooter}</Text>
          <Text style={styles.trustSub}>— Powered by ZaffID</Text>
        </View>
      </View>

      {/* ── Footer ──────────────────────────────────────────────────── */}
      <View style={styles.footer}>
        <View style={styles.footerItem}>
          <PinIcon />
          <Text style={styles.footerText}>Makrana • Rajasthan • India</Text>
        </View>
        <View style={styles.footerDivider} />
        <View style={styles.footerItem}>
          <Text style={styles.footerStrong}>Innovate &amp; Dominate</Text>
          <Svg width={64} height={7} style={styles.footerSwoosh}>
            <Path
              d="M2,5 C18,1 44,1 62,4"
              stroke={GOLD_DEEP}
              strokeWidth={2.6}
              strokeLinecap="round"
              fill="none"
            />
          </Svg>
        </View>
      </View>

      <LegalModal
        doc={legalDoc}
        onClose={() => setLegalDoc(null)}
        t={t}
        labels={{
          privacyPolicyTitle: t.privacyPolicyTitle,
          termsOfServiceTitle: t.termsOfServiceTitle,
          confirmBtn: t.confirmBtn,
          a11yClosePolicy: t.a11yClosePolicy,
        }}
      />
    </>
  );
};
