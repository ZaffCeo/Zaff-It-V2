import React from 'react';
import { View } from 'react-native';

import { Text } from '@/components/LocalizedText';
import { formatPaise } from '@/store/useAppStore';
import { formatPriceChangeSummary, type CheckoutPriceChange } from '@/features/checkout/quote';

import { styles } from './styles';

/**
 * The refused charge (migration 139).
 *
 * Not an error state: nothing failed, nothing was charged, and no stock is held.
 * The server declined to take a total the customer had not seen and handed back
 * both numbers, so this is the one place in checkout that asks a question
 * instead of reporting a fault. The next action is the customer's — review the
 * bill above, tap Pay again — which is what turns "we refused" into consent.
 *
 * It lives in its own file because it is the only part of the screen that has to
 * be right about money *and* about tone, and because the screen is at its
 * line budget (docs/CODE_STRUCTURE.md).
 */
export const PriceChangeNotice: React.FC<{
  change: CheckoutPriceChange;
  title: string;
  body: string;
  walletBody: string;
}> = ({ change, title, body, walletBody }) => (
  <View style={styles.priceChangeCard} testID="checkout-price-change">
    <Text style={styles.priceChangeTitle}>{title}</Text>
    <Text style={styles.priceChangeAmount}>{formatPriceChangeSummary(change, formatPaise)}</Text>
    <Text style={styles.priceChangeBody}>
      {change.reason === 'wallet_balance_changed' ? walletBody : body}
    </Text>
  </View>
);
