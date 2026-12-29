/**
 * The four questions, one tap under the search field.
 *
 * ```text
 *  (✦)  [ I need 2 kg mangoes… ]  [ Where is my order? ]  …
 * ```
 *
 * ## Why this is in the header and not in the chat
 *
 * The pilot's most common questions are already answered without a model call:
 * `faq.ts` serves the published facts (delivery ₹20, free above ₹199, COD,
 * medicine rates), `identity.ts` serves "who are you", and `directAnswers.ts`
 * serves wallet and offers from the tool row. What was missing was a way for a
 * customer to *reach* them: the free paths only fire once someone types, and
 * typing a question is the expensive part of asking one on a phone.
 *
 * So the four openers Zaffy already handles for free sit one tap under the
 * search field, in the customer's own language, and each one opens the chat
 * with the question already sent. Every chip is a measured free answer, not a
 * decoration: `zaffySuggestion1..4` are the dictionary's own suggestions, so a
 * chip cannot drift into a question the free paths do not cover.
 *
 * ## Why chips and not a card
 *
 * A promo card here would be the fourth card-shaped thing above the fold
 * (address bar, search, hero carousel). A row of pills reads as *shortcuts*,
 * which is what it is, and it costs 40dp of height instead of 120.
 */
import React from 'react';
import { Pressable, ScrollView, StyleSheet, View } from 'react-native';
import { Text } from '@/components/LocalizedText';
import { RADII, SURFACE_CREAM, TOUCH_TARGETS } from '@zaff-it/shared/tokens';
import { RHYTHM, brandAlpha } from '@zaff-it/shared/premium';
import { GLASS_SURFACE } from '@zaff-it/shared/warm';
import { SubtleEntrance, frostedChromeStyle } from '@/shared/ui';
import type { TranslationDictionary } from '@/i18n';
import { ZaffyMark } from '@/features/search/components/ZaffyMark';

export interface ZaffyPromptRailProps {
  t: TranslationDictionary;
  surface?: typeof SURFACE_CREAM;
  /** Opens the assistant with the question already sent. */
  onAsk: (prompt: string) => void;
}

export const ZaffyPromptRail: React.FC<ZaffyPromptRailProps> = ({
  t,
  surface = SURFACE_CREAM,
  onAsk,
}) => {
  /* Dictionary order, dictionary text. The list is data, not layout: adding a
   * fifth suggestion is a locale change, and this file renders whatever it is
   * given. */
  const suggestions = [
    t.zaffySuggestion1,
    t.zaffySuggestion2,
    t.zaffySuggestion3,
    t.zaffySuggestion4,
  ];

  return (
    <SubtleEntrance delayMs={40} offsetY={4}>
      <View style={styles.wrap}>
        <View style={[styles.mark, { backgroundColor: brandAlpha(0.12) }]}>
          <ZaffyMark size={16} color={surface.textPrimary} />
        </View>
        <ScrollView
          horizontal
          showsHorizontalScrollIndicator={false}
          contentContainerStyle={styles.rail}
          /* No snap: the chips are different widths, and a rail that snaps to a
           * width it does not have looks broken rather than tidy. */
          keyboardShouldPersistTaps="handled"
        >
          {suggestions.map((label) => (
            <Pressable
              key={label}
              onPress={() => onAsk(label)}
              accessibilityRole="button"
              accessibilityLabel={label}
              hitSlop={TOUCH_TARGETS.hitSlopDefault}
              style={({ pressed }) => [
                styles.chip,
                pressed && {
                  backgroundColor: GLASS_SURFACE.light.fillWarmTint,
                  transform: [{ scale: 0.96 }],
                },
              ]}
            >
              <Text numberOfLines={1} style={[styles.chipText, { color: surface.textPrimary }]}>
                {label}
              </Text>
            </Pressable>
          ))}
        </ScrollView>
      </View>
    </SubtleEntrance>
  );
};

const styles = StyleSheet.create({
  /* The mark and the rail share one row so the first chip starts where the
   * search field's inner text does — 16dp gutter plus the 28dp mark. */
  wrap: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    marginTop: RHYTHM.rowGap,
    paddingLeft: RHYTHM.screenPadding,
  },
  mark: {
    width: 28,
    height: 28,
    borderRadius: RADII.full,
    alignItems: 'center',
    justifyContent: 'center',
  },
  rail: { gap: 8, paddingRight: RHYTHM.screenPadding },
  chip: {
    height: 32,
    maxWidth: 240,
    paddingHorizontal: 12,
    borderRadius: RADII.full,
    borderWidth: 1,
    justifyContent: 'center',
    ...frostedChromeStyle('pill'),
  },
  /* 12.5/700: a chip is a label, and the name inside it is long enough that 13
   * pushed the third chip off a 360dp screen before the customer saw a reason
   * to scroll. */
  chipText: { fontSize: 12.5, fontWeight: '700', letterSpacing: -0.1 },
});
