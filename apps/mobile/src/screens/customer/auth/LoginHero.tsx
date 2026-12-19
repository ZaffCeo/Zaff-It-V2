/**
 * LOGIN HERO — palace skyline, Zaffy mascot, logo lockup and the cream wave that
 * joins the hero to the sheet below it.
 *
 * Extracted from `LoginOtpScreen` in Pass 18 (the screen sat exactly on its
 * 1,050-line cap). This is pure artwork: four images, a swoosh and a wave. It has
 * no state, no callbacks and no idea what a login is.
 *
 * **Why the sizing is props and not recomputed here:** every dimension on this
 * hero is a function of the viewport *and* of how much room the sheet below needs
 * — the hero shrinks to 34% on a 560px-tall screen so the OTP boxes still fit
 * above the keyboard. The screen already computes those (`heroScale`,
 * `mascotWidth`, `logoWidth`, `heroRailWidth`); duplicating the maths here would
 * let the two drift and give a login screen with a hero covering the PIN field.
 *
 * Landscape is the awkward case: the hero stops being a stacked band and becomes
 * a fixed-width rail down the left, with the sheet beside it. That branch lives
 * here because it is a property of the artwork, not of the form.
 */
import React from 'react';
import { Text } from '@/components/LocalizedText';
import { Image, View } from 'react-native';
import Svg, { Path } from 'react-native-svg';
import { CREAM_SHEET, GOLD_DEEP } from './authPalette';
import { styles } from './loginStyles';
import { getTranslation } from '@/i18n';
import { useAppStore } from '@/store/useAppStore';

interface Props {
  /** Multiplier from the screen: 0.34 tiny, 0.62 short, 1 full. */
  heroScale: number;
  mascotWidth: number;
  logoWidth: number;
  /** Width of the left rail when the device is rotated. */
  heroRailWidth: number;
  isLandscape: boolean;
  isVeryShort: boolean;
  shellPad: number;
}

export const LoginHero: React.FC<Props> = ({
  heroScale,
  mascotWidth,
  logoWidth,
  heroRailWidth,
  isLandscape,
  isVeryShort,
  shellPad,
}) => {
  const t = getTranslation(useAppStore((s) => s.language));
  return (
    <View
      /**
       * `pointerEvents` is a prop, not a style. As a style it is silently ignored,
       * so this absolutely-positioned rail still swallowed touches on the form
       * beside it — the OTP boxes under the rail's right edge did not respond.
       */
      pointerEvents="none"
      style={[
        styles.hero,
        { height: mascotWidth * 1.18, marginTop: shellPad },
        // Landscape: the hero becomes a fixed-width left rail that fills the row
        // height, instead of a stacked band that eats the screen.
        //
        // `top: 0; bottom: 0` rather than a computed `height`. The computed height
        // was `windowHeight - 24`, measured before the soft keyboard opened. In
        // landscape the keyboard eats most of the screen, KeyboardAvoidingView
        // shrinks its child, and the rail kept its old height — so it hung past the
        // bottom of the visible area and dragged the layout with it. Anchoring to
        // the parent's top and bottom means the rail follows whatever height the
        // keyboard leaves behind, which is the bug this used to cause.
        isLandscape && {
          position: 'absolute',
          left: 0,
          top: 0,
          bottom: 0,
          // The base style above sets an explicit `height`. An explicit height
          // wins over `bottom`, so without this the rail stayed
          // `mascotWidth * 1.18` tall and `top/bottom` did nothing — the exact
          // overflow the anchors were added to fix. Portrait keeps that height.
          height: 'auto',
          width: heroRailWidth,
          marginTop: 0,
        },
      ]}
    >
      <Image
        source={require('../../../../assets/login-palace-bg-v2.webp')}
        style={[styles.palaceBg, { height: Math.round(170 * Math.max(heroScale, 0.5)) }]}
        resizeMode="cover"
        accessibilityLabel={t.lhPalaceA11y}
      />
      <Image
        source={require('../../../../assets/login-mascot-cheetah-v2.webp')}
        style={[styles.mascot, { width: mascotWidth, height: mascotWidth * 1.09 }]}
        resizeMode="contain"
        accessibilityLabel={t.lhMascotA11y}
      />

      <View style={[styles.logoBlock, { width: logoWidth + 14, top: isVeryShort ? '8%' : '20%' }]}>
        <Image
          source={require('../../../../assets/zaff-logo-mark.webp')}
          style={[styles.logoMark, { width: logoWidth, height: logoWidth * 0.5 }]}
          resizeMode="contain"
          accessibilityLabel={t.lhLogoA11y}
        />
        <Text style={styles.logoWord}>
          Zaff<Text style={styles.logoWordIt}>-It</Text>
        </Text>
        <Text style={styles.logoTag}>Need-It? Zaff-It</Text>
        <Svg width={logoWidth * 0.9} height={8} style={styles.logoSwoosh}>
          <Path
            d={`M2,6 C${logoWidth * 0.28},1 ${logoWidth * 0.6},1 ${logoWidth * 0.86},5`}
            stroke={GOLD_DEEP}
            strokeWidth={3}
            strokeLinecap="round"
            fill="none"
          />
        </Svg>
      </View>

      {/* Hero → sheet cream wave */}
      <Svg
        style={styles.heroWave}
        width="100%"
        height={46}
        viewBox="0 0 375 46"
        preserveAspectRatio="none"
      >
        <Path
          d="M0,26 C70,46 120,8 190,16 C258,24 300,44 375,20 L375,46 L0,46 Z"
          fill={CREAM_SHEET}
        />
      </Svg>
    </View>
  );
};
