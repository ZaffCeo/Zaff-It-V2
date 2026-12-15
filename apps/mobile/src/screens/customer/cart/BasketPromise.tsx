/**
 * The two things a basket says about itself.
 *
 * Both used to be the shop's name. A customer reading the top of their basket
 * wants to know *when* it arrives and *how* they pay — not who is packing which
 * line. Keeping them in one small component is also what stops a future edit
 * from putting a shop name back next to them: there is no slot for one.
 */
import React from 'react';
import { View } from 'react-native';
import Ionicons from '@expo/vector-icons/Ionicons';

import { Text } from '@/components/LocalizedText';
import { BRAND_COLORS } from '@zaff-it/shared/tokens';

import { styles } from './styles';

export const DeliveryPromiseBanner: React.FC<{ promise: string }> = ({ promise }) => (
  <View style={styles.promiseBanner}>
    <View style={styles.promiseIconWrap}>
      <Ionicons name="bicycle" size={16} color={BRAND_COLORS.electricGreen} />
    </View>
    <Text style={styles.promiseText}>{promise}</Text>
  </View>
);

export const SplitPayNote: React.FC<{ note: string; color: string }> = ({ note, color }) => (
  <Text style={[styles.splitPayNote, { color }]}>{note}</Text>
);
