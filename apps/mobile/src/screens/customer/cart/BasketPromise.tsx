/**
 * The two things a basket says about itself.
 *
 * Both used to be the shop's name. A customer reading the top of their basket
 * wants to know *when* it arrives and *how* they pay — not who is packing which
 * line. Keeping them in one small component is also what stops a future edit
 * from putting a shop name back next to them: there is no slot for one.
 */
import React from 'react';
import { Image, View } from 'react-native';
import Ionicons from '@expo/vector-icons/Ionicons';

import { etaPillFor } from '@/features/checkout/components/etaPills';

import { Text } from '@/components/LocalizedText';
import { BRAND_COLORS } from '@zaff-it/shared/tokens';

import { styles } from './styles';

/**
 * The promise, in the customer's own language.
 *
 * Four art files exist because the promise is a sentence: telling a Hindi reader "Delivering
 * in 25-30 mins" is the same failure as an English screen. When the art for a language is not
 * in the bundle (it is generated — see tools/eta-pills/prepare.py) this falls back to the text
 * pill rather than to English art, so the sentence is always in the right language even when
 * the picture is not.
 */
export const DeliveryPromiseBanner: React.FC<{ promise: string; language?: string }> = ({
  promise,
  language,
}) => {
  const art = language ? etaPillFor(language) : null;

  if (art) {
    return (
      <Image
        source={art}
        style={styles.promiseArt}
        resizeMode="contain"
        accessibilityRole="image"
        accessibilityLabel={promise}
      />
    );
  }

  return (
    <View style={styles.promiseBanner}>
      <View style={styles.promiseIconWrap}>
        <Ionicons name="bicycle" size={16} color={BRAND_COLORS.electricGreen} />
      </View>
      <Text style={styles.promiseText}>{promise}</Text>
    </View>
  );
};

export const SplitPayNote: React.FC<{ note: string; color: string }> = ({ note, color }) => (
  <Text style={[styles.splitPayNote, { color }]}>{note}</Text>
);
