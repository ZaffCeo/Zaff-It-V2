/**
 * Ask Zaffy — the feed's one offer of help, drawn from the founder's reference.
 *
 * ```text
 *  ╭──────────────────────────────────────────────────────────────╮
 *  │ (●) AI ASSISTANT                          ╱▔▔╲               │
 *  │ Ask Zaffy (●)                            │ ◕‿◕ │  mascot      │
 *  │ Can't find what you need? Ask AI to      │ ╱╲  │  standing    │
 *  │ compare, build lists & find deals.       ╲____╱               │
 *  │ [₹ Best under ₹500] [⚖ Compare deals]                        │
 *  │ ( Chat now → )                                               │
 *  ╰──────────────────────────────────────────────────────────────╯
 * ```
 *
 * ## What changed, and why (2026-11-26)
 *
 * The card was charcoal with a gold CTA, a floating 3/4 head shot and a "HI, I AM
 * ZAFFY" eyebrow. The founder's reference — the same banner drawn in English,
 * Hindi, Hinglish and Marwari — disagrees on all five points: pale card, indigo
 * action, full-body mascot, an "AI ASSISTANT" pill, and an eyebrow that names the
 * *thing* rather than the character. The founder's version is the product, so this
 * is it, and the palette lives in `askZaffyTheme` with the reference's own sampled
 * indigo.
 *
 * ## What it is allowed to say
 *
 * Every string arrives from the dictionary in the customer's language, and every
 * chip starts a flow the app actually has: the budget chip asks the assistant for
 * the best under ₹500, the compare chip asks it to compare. No invented statistics,
 * no "2M questions answered".
 *
 * ## Still, on purpose
 *
 * Nothing here animates. It renders inside the virtualised home feed, whose frame
 * budget belongs to the product rows' add-to-cart springs rather than to a looping
 * mascot halfway down the list (pinned by `__tests__/ask-zaffy-banner.test.ts`).
 */
import React from 'react';
import { Pressable, StyleSheet, View } from 'react-native';
import { LinearGradient } from 'expo-linear-gradient';
import ArrowRight from 'lucide-react-native/icons/arrow-right';
import Scale from 'lucide-react-native/icons/scale';
import Wallet from 'lucide-react-native/icons/wallet';
import { Text } from '@/components/LocalizedText';
import { ZaffyMark } from '@/features/search/components/ZaffyMark';
import { AskZaffyMascot } from './AskZaffyMascot';
import {
  ZAFFY_ACTION,
  ZAFFY_ACTION_INK,
  ZAFFY_CARD,
  ZAFFY_CARD_EDGE,
  ZAFFY_CARD_MID,
  ZAFFY_CHIP_INK,
  ZAFFY_EDGE,
  ZAFFY_EYEBROW,
  ZAFFY_EYEBROW_BG,
  ZAFFY_INK,
  ZAFFY_INK_MUTED,
  ZAFFY_MARGIN,
  ZAFFY_MASCOT_WIDTH,
  ZAFFY_RADIUS,
  ZAFFY_SHADOW,
  ZAFFY_TYPE,
  ZAFFY_WELL,
  ZAFFY_WELL_EDGE,
} from './askZaffyTheme';

export interface AskZaffyChip {
  /**
   * `budget` and `compare` are the reference's two intents. The key is only for
   * the icon and the test ids — the *label* is what gets sent to the assistant, so
   * a translated chip asks the question in the customer's own words.
   */
  key: 'budget' | 'compare';
  label: string;
  onPress: () => void;
}

export interface AskZaffyBannerProps {
  /** The eyebrow, e.g. "AI Assistant". Rendered uppercase in a lavender pill. */
  greeting?: string;
  /** The headline, e.g. "Ask Zaffy". */
  title: string;
  /** One line of what he can do. */
  subtitle: string;
  /** The indigo action, e.g. "Chat now". */
  ctaLabel: string;
  /** Zero, one or two intents; the row disappears when empty. */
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
    {/* Lavender → mint → cream, the reference's own wash. */}
    <LinearGradient
      colors={[ZAFFY_CARD, ZAFFY_CARD_MID, ZAFFY_CARD_EDGE]}
      start={{ x: 0, y: 0 }}
      end={{ x: 1, y: 1 }}
      style={StyleSheet.absoluteFill}
      pointerEvents="none"
    />

    <View style={styles.body}>
      <View style={styles.topRow}>
        <View style={styles.mascotWrap}>
          <AskZaffyMascot width={ZAFFY_MASCOT_WIDTH} />
        </View>

        <View style={styles.copy}>
          {greeting ? (
            <View style={styles.eyebrowRow}>
              <ZaffyMark size={11} color={ZAFFY_EYEBROW} />
              <Text style={styles.eyebrow} numberOfLines={1}>
                {greeting}
              </Text>
            </View>
          ) : null}

          <View style={styles.titleRow}>
            <Text style={styles.title} numberOfLines={1}>
              {title}
            </Text>
            <ZaffyMark size={14} color={ZAFFY_INK} />
          </View>

          <Text style={styles.subtitle} numberOfLines={2}>
            {subtitle}
          </Text>
        </View>

        {/* Minimal static amber audio waveform graphic (decorative, zero animation). */}
        <View style={styles.waveform} accessible={false} importantForAccessibility="no">
          <View style={[styles.waveBar, styles.waveShort]} />
          <View style={[styles.waveBar, styles.waveMed]} />
          <View style={[styles.waveBar, styles.waveTall]} />
          <View style={[styles.waveBar, styles.waveMed]} />
          <View style={[styles.waveBar, styles.waveShort]} />
        </View>
      </View>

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
                {chip.key === 'budget' ? (
                  <Wallet size={11} color={ZAFFY_CHIP_INK} strokeWidth={2.1} />
                ) : (
                  <Scale size={11} color={ZAFFY_CHIP_INK} strokeWidth={2.1} />
                )}
                <Text style={styles.chipText} numberOfLines={1}>
                  {chip.label}
                </Text>
              </Pressable>
            ))}
          </View>
        ) : null}

        <View style={styles.cta}>
          <Text style={styles.ctaText} numberOfLines={1}>
            {ctaLabel}
          </Text>
          <ArrowRight size={13} color={ZAFFY_ACTION_INK} strokeWidth={2.6} />
        </View>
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
    borderWidth: 1,
    borderColor: ZAFFY_EDGE,
    overflow: 'hidden',
    shadowColor: ZAFFY_SHADOW,
    shadowOpacity: 0.14,
    shadowRadius: 14,
    shadowOffset: { width: 0, height: 6 },
    elevation: 4,
  },
  pressed: {
    transform: [{ scale: 0.995 }],
    opacity: 0.96,
  },
  body: {
    paddingLeft: 14,
    paddingRight: 10,
    paddingTop: 12,
    paddingBottom: 12,
  },
  topRow: {
    flexDirection: 'row',
    alignItems: 'flex-end',
    gap: 6,
  },
  copy: {
    flex: 1,
    minWidth: 0,
  },
  eyebrowRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    alignSelf: 'flex-start',
    backgroundColor: ZAFFY_EYEBROW_BG,
    paddingHorizontal: 8,
    height: 20,
    borderRadius: 12,
    marginBottom: 7,
  },
  eyebrow: {
    ...ZAFFY_TYPE.eyebrow,
    color: ZAFFY_EYEBROW,
    textTransform: 'uppercase',
    flexShrink: 1,
  },
  titleRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
  },
  title: {
    ...ZAFFY_TYPE.title,
    color: ZAFFY_INK,
    flexShrink: 1,
  },
  subtitle: {
    ...ZAFFY_TYPE.subtitle,
    color: ZAFFY_INK_MUTED,
    marginTop: 4,
    lineHeight: 15,
  },
  /*
   * The reference puts the two intent chips and the action on one line. That row
   * does not survive real copy at 358dp: "Best under ₹500" + "Compare deals" +
   * "Chat now →" measured ~340dp against ~334dp of usable width, so the chips
   * truncated to "Best under …" — measured on the exported build, in English, not
   * estimated. A truncated chip is a promise with the number cut off, so the
   * action drops to its own line and both labels stay whole in all four languages.
   */
  footer: {
    marginTop: 10,
  },
  chips: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    flexShrink: 1,
  },
  chip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    paddingHorizontal: 7,
    height: 26,
    borderRadius: 12,
    backgroundColor: ZAFFY_WELL,
    borderWidth: 1,
    borderColor: ZAFFY_WELL_EDGE,
    flexShrink: 1,
  },
  chipPressed: {
    opacity: 0.75,
  },
  chipText: {
    ...ZAFFY_TYPE.chip,
    color: ZAFFY_CHIP_INK,
    flexShrink: 1,
  },
  cta: {
    flexDirection: 'row',
    alignItems: 'center',
    alignSelf: 'flex-end',
    gap: 5,
    paddingHorizontal: 12,
    height: 30,
    borderRadius: 16,
    backgroundColor: ZAFFY_ACTION,
    marginTop: 9,
  },
  ctaText: {
    ...ZAFFY_TYPE.cta,
    color: ZAFFY_ACTION_INK,
  },
  mascotWrap: {
    marginBottom: -2,
    flexShrink: 0,
  },
  waveform: {
    flexDirection: 'row',
    alignItems: 'center',
    alignSelf: 'center',
    gap: 3,
    paddingLeft: 4,
  },
  waveBar: {
    width: 3,
    borderRadius: 4,
    backgroundColor: ZAFFY_SHADOW,
  },
  waveShort: { height: 8, opacity: 0.55 },
  waveMed: { height: 15, opacity: 0.8 },
  waveTall: { height: 22, opacity: 1 },
});

export default AskZaffyBanner;
