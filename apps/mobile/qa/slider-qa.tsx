/**
 * QA-only web export entry for the pay slider. NEVER SHIPPED.
 *
 * The slider is a piece of choreography, not layout: two halves of the mark that
 * have to register to the pixel, a puck that hands its box to the whole emblem,
 * two halos that bloom and decay. None of that can be asserted by a unit test and
 * none of it can be judged from a diff — the only honest review is a photograph of
 * the states.
 *
 * So this entry renders the real component, twice: one idle, one already paid, plus
 * a third that is live and draggable so a screenshot run can capture the moment the
 * halves meet. Point `index.ts` at it and export to a scratch directory:
 *
 *   npx expo export --platform web --output-dir /tmp/qa-dist
 *
 * The same file caught a real bug in the first draft of the join: the emblem and
 * the confirmed sentence were printed through each other at 390 dp.
 */
import React from 'react';
import { ScrollView, StyleSheet, Text, View } from 'react-native';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import { GestureHandlerRootView } from 'react-native-gesture-handler';

import { InfinitySplitLoopSlider } from '../src/features/checkout/components/InfinitySplitLoopSlider';

const noop = () => undefined;

const base = {
  amountLabel: '₹420',
  promptLabel: 'Complete ∞',
  promptSuffix: 'to Pay',
  confirmedLabel: 'Order Confirmed',
  accessibilityLabel: 'Slide to pay ₹420',
};

export default function SliderQa(): React.ReactElement {
  return (
    <SafeAreaProvider>
      <GestureHandlerRootView style={styles.root}>
        <ScrollView contentContainerStyle={styles.page}>
          <Text style={styles.caption}>idle — two halves apart</Text>
          <InfinitySplitLoopSlider {...base} onComplete={noop} testID="qa-idle" />

          <Text style={styles.caption}>paid — one mark, parked right, glowing</Text>
          <InfinitySplitLoopSlider {...base} onComplete={noop} paid testID="qa-paid" />

          <Text style={styles.caption}>live — drag me, past 88 % it joins</Text>
          <InfinitySplitLoopSlider {...base} onComplete={noop} testID="qa-live" />

          <Text style={styles.caption}>blocked — no address yet</Text>
          <InfinitySplitLoopSlider {...base} onComplete={noop} disabled testID="qa-blocked" />
          <View style={styles.spacer} />
        </ScrollView>
      </GestureHandlerRootView>
    </SafeAreaProvider>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: '#FFF8EC' },
  page: { padding: 16, gap: 10 },
  caption: { fontSize: 12, fontWeight: '700', color: '#6B5B3E', marginTop: 14 },
  spacer: { height: 120 },
});
