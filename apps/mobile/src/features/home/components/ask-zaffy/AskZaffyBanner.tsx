/**
 * Ask Zaffy v2 — the feed's one offer of help.
 *
 * ```text
 *  ╭──────────────────────────────────────────────────────────╮  aurora rim
 *  │ (mark) HI, I AM ZAFFY              ╭────────╮            │
 *  │ Ask Zaffy                          │ mascot │            │  violet aura
 *  │ Type or say what you need…         ╰────────╯            │
 *  │ [Scan a list] [Compare prices]              ( Poochho → )│
 *  ╰──────────────────────────────────────────────────────────╯
 * ```
 *
 * ## What it is allowed to say
 *
 * Everything on this card is a capability the app actually has, injected by the
 * caller in the customer's own language: the mascot opens the assistant, "scan a
 * list" opens the Parchi scanner, "compare prices" opens the assistant with a
 * comparison prompt. No fake statistics, no invented "2M questions answered".
 *
 * ## Still, on purpose
 *
 * Nothing on this card animates. It renders inside the virtualised home feed, and
 * the feed's frame budget is spent on the product rows' add-to-cart springs, not on
 * a looping decoration halfway down the list. The aurora rim and the aura behind
 * the mascot carry the "alive" feeling at one paint each.
 *
 * ## Why it is split from its decoration
 *
 * The card is three components deep on purpose — `AskZaffyMascot` (art + motion),
 * `askZaffyCopy` (four languages, pure) and this container (layout + rim). The
 * previous version of this break lived inside `FeedSlots.tsx` alongside the loading
 * footer and the end-of-feed card, sharing one 90-key style block; changing the
 * mascot's size meant editing the file that also draws "that's everything".
 */
import React from 'react';
import { Pressable, StyleSheet, View } from 'react-native';
import { LinearGradient } from 'expo-linear-gradient';
import Svg, { Defs, LinearGradient as SvgLinearGradient, Rect, Stop } from 'react-native-svg';
import { ArrowRight, ScanText, Scale } from 'lucide-react-native';
import { Text } from '@/components/LocalizedText';
import { ZaffyMark } from '@/features/search/components/ZaffyMark';
import { AskZaffyMascot } from './AskZaffyMascot';
import {
  ZAFFY_ACTION,
  ZAFFY_AURORA,
  ZAFFY_CARD,
  ZAFFY_CARD_EDGE,
  ZAFFY_EYEBROW,
  ZAFFY_INK,
  ZAFFY_INK_MUTED,
  ZAFFY_MARGIN,
  ZAFFY_RADIUS,
  ZAFFY_TYPE,
  ZAFFY_VIOLET,
  ZAFFY_WELL,
} from './askZaffyTheme';

export interface AskZaffyChip {
  key: 'scan' | 'compare';
  label: string;
  onPress: () => void;
}

export interface AskZaffyBannerProps {
  /** "Hi, I am Zaffy" — the greeting eyebrow, in the customer's language. */
  greeting?: string;
  /** The headline, e.g. "Ask Zaffy". */
  title: string;
  /** One line of what he can do. */
  subtitle: string;
  /** The gold action, e.g. "Poochho". */
  ctaLabel: string;
  /** Optional intents. Zero, one or two; the row disappears when empty. */
  chips?: readonly AskZaffyChip[];
  onPress: () => void;
}

export const AskZaffyBanner: React.FC<AskZaffyBannerProps> = ({
  greeting,
  title,
  subtitle,
  ctaLabel,
  chips = [],
  onPress,
}) => (
  <Pressable
    onPress={onPress}
    accessibilityRole="button"
    accessibilityLabel={`${title}. ${subtitle}`}
    style={({ pressed }) => [styles.card, pressed && styles.pressed]}
  >
    {/* The violet wash: light landing on the far edge, not a second surface. */}
    <LinearGradient
      colors={[ZAFFY_CARD, ZAFFY_CARD_EDGE]}
      start={{ x: 0, y: 0 }}
      end={{ x: 1, y: 1 }}
      style={StyleSheet.absoluteFill}
      pointerEvents="none"
    />

    {/* The aurora rim — the same three stops as the search capsule. */}
    <Svg
      width="100%"
      height="100%"
      viewBox="0 0 100 100"
      preserveAspectRatio="none"
      style={StyleSheet.absoluteFill}
      pointerEvents="none"
    >
      <Defs>
        <SvgLinearGradient id="zaffyRim" x1="0" y1="0" x2="1" y2="1">
          {ZAFFY_AURORA.map((color, index) => (
            <Stop key={color} offset={index / (ZAFFY_AURORA.length - 1)} stopColor={color} />
          ))}
        </SvgLinearGradient>
      </Defs>
      <Rect
        x={0.6}
        y={0.6}
        width={98.8}
        height={98.8}
        rx={3.2}
        fill="none"
        stroke="url(#zaffyRim)"
        strokeWidth={1.2}
        strokeOpacity={0.75}
      />
    </Svg>

    <View style={styles.body}>
      <View style={styles.copy}>
        {greeting ? (
          <View style={styles.eyebrowRow}>
            <ZaffyMark size={13} color={ZAFFY_EYEBROW} />
            <Text style={styles.eyebrow} numberOfLines={1}>
              {greeting}
            </Text>
          </View>
        ) : null}

        <Text style={styles.title} numberOfLines={1}>
          {title}
        </Text>
        <Text style={styles.subtitle} numberOfLines={2}>
          {subtitle}
        </Text>

        <View style={styles.footer}>
          {chips.length > 0 ? (
            <View style={styles.chips}>
              {chips.map((chip) => (
                <Pressable
                  key={chip.key}
                  onPress={chip.onPress}
                  accessibilityRole="button"
                  accessibilityLabel={chip.label}
                  style={({ pressed }) => [styles.chip, pressed && styles.chipPressed]}
                >
                  {chip.key === 'scan' ? (
                    <ScanText size={12} color={ZAFFY_INK_MUTED} strokeWidth={2.2} />
                  ) : (
                    <Scale size={12} color={ZAFFY_INK_MUTED} strokeWidth={2.2} />
                  )}
                  <Text style={styles.chipText} numberOfLines={1}>
                    {chip.label}
                  </Text>
                </Pressable>
              ))}
            </View>
          ) : (
            <View style={styles.chips} />
          )}

          <View style={styles.cta}>
            <Text style={styles.ctaText} numberOfLines={1}>
              {ctaLabel}
            </Text>
            <ArrowRight size={13} color={ZAFFY_CARD} strokeWidth={2.6} />
          </View>
        </View>
      </View>

      <View style={styles.mascotWrap}>
        <AskZaffyMascot />
      </View>
    </View>
  </Pressable>
);

const styles = StyleSheet.create({
  card: {
    marginHorizontal: ZAFFY_MARGIN,
    marginVertical: 14,
    borderRadius: ZAFFY_RADIUS,
    backgroundColor: ZAFFY_CARD,
    overflow: 'hidden',
    /* Violet, not grey: a neutral shadow under an aurora rim reads as dirt. */
    shadowColor: ZAFFY_VIOLET,
    shadowOpacity: 0.28,
    shadowRadius: 18,
    shadowOffset: { width: 0, height: 10 },
    elevation: 8,
  },
  pressed: {
    transform: [{ scale: 0.995 }],
    opacity: 0.96,
  },
  body: {
    flexDirection: 'row',
    alignItems: 'center',
    padding: 16,
    paddingRight: 10,
    gap: 8,
  },
  copy: {
    flex: 1,
    minWidth: 0,
  },
  eyebrowRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    marginBottom: 6,
  },
  eyebrow: {
    ...ZAFFY_TYPE.eyebrow,
    color: ZAFFY_EYEBROW,
    textTransform: 'uppercase',
    flexShrink: 1,
  },
  title: {
    ...ZAFFY_TYPE.title,
    color: ZAFFY_INK,
  },
  subtitle: {
    ...ZAFFY_TYPE.subtitle,
    color: ZAFFY_INK_MUTED,
    marginTop: 3,
    lineHeight: 16,
  },
  footer: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginTop: 12,
    gap: 8,
  },
  chips: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    flexShrink: 1,
    flexWrap: 'wrap',
  },
  chip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    paddingHorizontal: 8,
    paddingVertical: 5,
    borderRadius: 999,
    backgroundColor: ZAFFY_WELL,
  },
  chipPressed: {
    opacity: 0.75,
  },
  chipText: {
    ...ZAFFY_TYPE.chip,
    color: ZAFFY_INK_MUTED,
  },
  cta: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    paddingHorizontal: 12,
    height: 32,
    borderRadius: 16,
    backgroundColor: ZAFFY_ACTION,
    flexShrink: 0,
  },
  ctaText: {
    ...ZAFFY_TYPE.cta,
    color: ZAFFY_CARD,
  },
  mascotWrap: {
    /* The art is not square in its frame; this keeps it optically centred. */
    marginLeft: 2,
    marginTop: 2,
  },
});

export default AskZaffyBanner;
