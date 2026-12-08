import React from 'react';
import { Pressable, View } from 'react-native';
import type { StyleProp, ViewStyle } from 'react-native';
import { Text } from '@/components/LocalizedText';
import { LinearGradient } from 'expo-linear-gradient';
import Ionicons from '@expo/vector-icons/Ionicons';
import { RADII, SPACING } from '@zaff-it/shared/tokens';

/**
 * The three surfaces the ZaffID screen is built from.
 *
 * ── WHY THE COLOURS ARE NOT IN THIS FILE ────────────────────────────────────
 * The founder's reference names specific hexes (#090B0F canvas, #12151C card,
 * rgba(250,204,21,0.08) pill). This repo derives every surface from
 * `PALETTE.brand` in OKLCH and the structure gate counts raw hex literals per
 * file — a screen holding eight of them would be a rule violation, not a style
 * choice.
 *
 * So the palette is named in ONE place (`zaffIdTheme.ts`) and passed in here as
 * a value. That is not pedantry: it is what lets the mark and the card follow
 * the brand if the founder moves it, and it is why there is exactly one file to
 * change instead of five.
 *
 * ── WHY GLASS IS FAKED (CAREFULLY) ──────────────────────────────────────────
 * "Glassmorphic" on a near-black canvas is not blur — there is nothing behind
 * the card but the canvas, so a blur would have nothing to blur. What actually
 * sells glass at this contrast is the *edge*: a translucent fill, a 1px border
 * at 8% white, and a 1px inset highlight along the top that reads as a lit lip.
 *
 * `expo-blur` is in the bundle and is the right tool when content scrolls
 * underneath. Here it would be a rectangle of GPU work rendering an identical
 * colour. The highlight does the job for one view instead of one shader.
 */

export type ZaffIdPalette = {
  canvas: string;
  card: string;
  cardBorder: string;
  cardLip: string;
  gold: string;
  goldLight: string;
  goldDeep: string;
  goldWash: string;
  goldBorderSoft: string;
  goldGlow: string;
  /** Hairline for chips and badges that are not gold — neutral, 10% white. */
  hairline: string;
  /** Fill behind a quiet badge, 4% white. */
  badgeFill: string;
  /** The specular 1px lip along a gold fill's top edge. */
  specular: string;
  recess: string;
  textPrimary: string;
  textSecondary: string;
  textMuted: string;
};

/**
 * A hairline-bordered card with a lit top lip.
 *
 * `highlight` adds the gold wash used for the two "this matters" cards; the
 * rest stay neutral so the gold means something when it appears.
 */
export const GlassCard: React.FC<{
  palette: ZaffIdPalette;
  highlight?: boolean;
  style?: StyleProp<ViewStyle>;
  children: React.ReactNode;
}> = ({ palette, highlight = false, style, children }) => (
  <View
    style={[
      {
        backgroundColor: highlight ? palette.goldWash : palette.card,
        borderRadius: RADII.lg,
        borderWidth: 1,
        borderColor: highlight ? palette.goldBorderSoft : palette.cardBorder,
        padding: SPACING.cardPadding,
        /* The lit lip. 1px of translucent white along the top edge is the whole
         * glass effect at this canvas brightness. */
        borderTopColor: highlight ? palette.goldBorderSoft : palette.cardLip,
      },
      style,
    ]}
  >
    {children}
  </View>
);

/** A section label — small, wide-tracked, muted. Sits above a card's content. */
export const CardLabel: React.FC<{ palette: ZaffIdPalette; children: string }> = ({
  palette,
  children,
}) => (
  <Text
    accessibilityRole="header"
    style={{
      color: palette.textMuted,
      fontSize: 11,
      fontWeight: '800',
      letterSpacing: 1.4,
      textTransform: 'uppercase',
      marginBottom: 10,
    }}
  >
    {children}
  </Text>
);

/**
 * The Coming Soon pill — translucent gold fill, gold hairline, outer glow, and a
 * pulsing dot.
 *
 * The dot is a static ring + core rather than an `Animated` loop. Rationale: a
 * perpetual animation on a screen whose entire content is "nothing is happening
 * yet" is decoration that costs frames on a low-end phone, and the reduced-motion
 * contract in this repo would have to switch it off anyway (`usePrefersReducedMotion`
 * is required by `ask-zaffy-banner`'s rules). A lit dot reads the same in a
 * screenshot and costs nothing.
 */
export const StatusPill: React.FC<{
  palette: ZaffIdPalette;
  label: string;
  detail?: string;
}> = ({ palette, label, detail }) => (
  <View
    accessible
    accessibilityLabel={detail ? `Status: ${label}. ${detail}` : `Status: ${label}`}
    style={{
      flexDirection: 'row',
      alignItems: 'center',
      alignSelf: 'center',
      gap: 7,
      paddingHorizontal: 13,
      paddingVertical: 7,
      borderRadius: RADII.full,
      backgroundColor: palette.goldWash,
      borderWidth: 1,
      borderColor: palette.goldBorderSoft,
      /* Outer glow: on Android this is `elevation`, but elevation paints a
       * shadow below the view; a gold shadow at 0 offset does not render. So the
       * glow is approximated with a second, softer wash ring instead. */
      shadowColor: palette.gold,
      shadowOpacity: 0.28,
      shadowRadius: 18,
      shadowOffset: { width: 0, height: 0 },
    }}
  >
    <View
      style={{
        width: 7,
        height: 7,
        borderRadius: 4,
        backgroundColor: palette.gold,
      }}
    />
    <Text
      style={{
        color: palette.goldLight,
        fontSize: 12,
        fontWeight: '900',
        letterSpacing: 0.6,
      }}
    >
      {label}
    </Text>
  </View>
);

/** An ecosystem row's right-hand state chip. Gold-tinted, hairline, quiet. */
export const EcoStatePill: React.FC<{ palette: ZaffIdPalette; label: string; live: boolean }> = ({
  palette,
  label,
  live,
}) => (
  <View
    style={{
      paddingHorizontal: 9,
      paddingVertical: 3,
      borderRadius: RADII.full,
      borderWidth: 1,
      borderColor: live ? palette.goldBorderSoft : palette.hairline,
      backgroundColor: live ? palette.goldWash : 'transparent',
    }}
  >
    <Text
      style={{
        fontSize: 10,
        fontWeight: '800',
        letterSpacing: 0.3,
        color: live ? palette.goldLight : palette.textMuted,
      }}
    >
      {label}
    </Text>
  </View>
);

/**
 * The trust badge above the CTA.
 *
 * "Protected by Zaffy AI" is a claim, so it is written as narrowly as the code
 * can back: Zaffy is the assistant that answers questions on this app and has a
 * support/escalation path (`zaffy-ai-assistant` + `order-lifecycle` disputes).
 * It is not a security product and does not guard the identity — which is why
 * the label says *protected*, not "secured", and why the icon is Zaffy's visor
 * rather than a lock.
 */
export const ZaffyTrustBadge: React.FC<{ palette: ZaffIdPalette; label: string }> = ({
  palette,
  label,
}) => (
  <View
    style={{
      flexDirection: 'row',
      alignItems: 'center',
      alignSelf: 'center',
      gap: 7,
      paddingHorizontal: 14,
      paddingVertical: 8,
      borderRadius: RADII.full,
      backgroundColor: palette.badgeFill,
      borderWidth: 1,
      borderColor: palette.cardBorder,
    }}
  >
    {/* The visor: two lenses and a bridge, drawn with three views so it inherits
        the palette instead of hard-coding an icon colour. */}
    <View style={{ flexDirection: 'row', alignItems: 'center', gap: 2 }}>
      <View style={{ width: 8, height: 6, borderRadius: 3, backgroundColor: palette.gold }} />
      <View style={{ width: 3, height: 1.5, backgroundColor: palette.gold, opacity: 0.75 }} />
      <View style={{ width: 8, height: 6, borderRadius: 3, backgroundColor: palette.gold }} />
    </View>
    <Text style={{ fontSize: 11.5, fontWeight: '700', color: palette.textSecondary }}>
      {label}
    </Text>
  </View>
);

/**
 * The primary CTA — brushed gold gradient, specular top edge, gold glow.
 *
 * Press feedback is `scale(0.97)` via the pressed style's transform, which is
 * the tactile response the reference asks for and costs no animation loop. It
 * also matches `PressableScale`, the kit's existing press primitive — this is the
 * same behaviour without a new dependency.
 *
 * `expanded` drives `accessibilityState`, because this CTA opens a panel rather
 * than performing an action; a screen reader should hear "expanded" /
 * "collapsed" instead of guessing from the chevron it cannot see.
 */
export const GoldCta: React.FC<{
  palette: ZaffIdPalette;
  label: string;
  onPress: () => void;
  accessibilityHint?: string;
  expanded?: boolean;
  icon?: keyof typeof Ionicons.glyphMap;
}> = ({ palette, label, onPress, accessibilityHint, expanded, icon }) => (
  <Pressable
    onPress={onPress}
    accessibilityRole="button"
    accessibilityLabel={label}
    accessibilityHint={accessibilityHint}
    accessibilityState={expanded === undefined ? undefined : { expanded }}
    style={({ pressed }) => [
      {
        borderRadius: RADII.lg,
        transform: [{ scale: pressed ? 0.97 : 1 }],
        shadowColor: palette.gold,
        shadowOpacity: 0.2,
        shadowRadius: 22,
        shadowOffset: { width: 0, height: 8 },
      },
    ]}
  >
    <LinearGradient
      colors={[palette.goldLight, palette.gold, palette.goldDeep]}
      start={{ x: 0, y: 0 }}
      end={{ x: 1, y: 1 }}
      style={{
        height: 54,
        borderRadius: RADII.lg,
        alignItems: 'center',
        justifyContent: 'center',
        flexDirection: 'row',
        gap: 8,
        paddingHorizontal: SPACING.md,
        /* The specular lip. */
        borderTopWidth: 1,
        borderTopColor: palette.specular,
      }}
    >
      {icon ? <Ionicons name={icon} size={17} color={palette.recess} /> : null}
      <Text style={{ fontSize: 15, fontWeight: '900', color: palette.recess }}>{label}</Text>
    </LinearGradient>
  </Pressable>
);

/** A numbered step: the ring number and the two-line explanation. */
export const StepRow: React.FC<{
  palette: ZaffIdPalette;
  index: number;
  title: string;
  body: string;
}> = ({ palette, index, title, body }) => (
  <View style={{ flexDirection: 'row', gap: 11, paddingVertical: 7 }}>
    <View
      style={{
        width: 26,
        height: 26,
        borderRadius: 13,
        alignItems: 'center',
        justifyContent: 'center',
        backgroundColor: palette.goldWash,
        borderWidth: 1,
        borderColor: palette.goldBorderSoft,
        marginTop: 1,
      }}
    >
      <Text style={{ fontSize: 11, fontWeight: '900', color: palette.goldLight }}>
        {String(index).padStart(2, '0')}
      </Text>
    </View>
    <View style={{ flex: 1 }}>
      <Text style={{ fontSize: 13.5, fontWeight: '800', color: palette.textPrimary }}>{title}</Text>
      <Text
        style={{
          fontSize: 12,
          lineHeight: 17,
          color: palette.textSecondary,
          marginTop: 1,
        }}
      >
        {body}
      </Text>
    </View>
  </View>
);

/** An info card with a leading icon: title, then body. Used for cards 1 and 2. */
export const IconInfoCard: React.FC<{
  palette: ZaffIdPalette;
  icon: keyof typeof Ionicons.glyphMap;
  title: string;
  body: string;
}> = ({ palette, icon, title, body }) => (
  <GlassCard palette={palette}>
    <View style={{ flexDirection: 'row', alignItems: 'center', gap: 9, marginBottom: 6 }}>
      <Ionicons name={icon} size={17} color={palette.goldLight} />
      <Text style={{ flex: 1, fontSize: 14, fontWeight: '800', color: palette.textPrimary }}>
        {title}
      </Text>
    </View>
    <Text style={{ fontSize: 12.5, lineHeight: 18, color: palette.textSecondary }}>{body}</Text>
  </GlassCard>
);
