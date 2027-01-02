/**
 * The Z-Coin pill: the founder's 3D coin token, then the real balance.
 *
 * ## Why the number is here now
 *
 * The header used to show the coin as a bare 44dp button. It looked like a badge
 * and told the customer nothing — the balance existed only two taps away in the
 * wallet. The reference makes the pill half token, half number, and the number is
 * the reason to tap: it is the thing that changes when you order.
 *
 * ## What it prints when it does not know
 *
 * Nothing. Not "0", not "240". `balance === null` covers both "still loading" and
 * "signed out", and in both cases the pill is the token alone. A dash would read as
 * zero to half the people who see it, so the pill simply narrows.
 *
 * ## No capsule
 *
 * The token used to sit in a dark charcoal pill with a hairline border. At 22dp
 * inside a 34dp capsule it read as a small dot, so the capsule is gone: the art
 * is drawn at its full 34dp directly on the header and the balance sits beside it
 * in the header's own ink.
 */
import React from 'react';
import { Text } from '@/components/LocalizedText';
import { Image, Pressable, StyleSheet } from 'react-native';
import { formatCoinBalance } from '@/features/wallet/useCoinBalance';
import { HEADER_METRICS, HEADER_TYPE, type HeaderPalette } from './headerTheme';

export interface ZaffCoinPillProps {
  palette: HeaderPalette;
  /** Spendable coins, or null while unknown / signed out. */
  balance: number | null;
  onPress: () => void;
  /** Localised accessibility name, e.g. "Z-Coins wallet, 240 coins". */
  a11yLabel: string;
}

/* The founder's token art. Loaded as a static asset so it is bundled once and
   painted with the pill rather than fetched. */
const COIN = require('../../../../../assets/zaffcoin-v2.webp');

export function ZaffCoinPill({
  palette,
  balance,
  onPress,
  a11yLabel,
}: ZaffCoinPillProps): React.ReactElement {
  return (
    <Pressable
      onPress={onPress}
      accessibilityRole="button"
      accessibilityLabel={a11yLabel}
      /* 34dp tall by design → 44dp target: 5dp of slop on every side. */
      hitSlop={5}
      style={({ pressed }) => [styles.pill, { opacity: pressed ? 0.88 : 1 }]}
    >
      <Image
        source={COIN}
        style={styles.coin}
        resizeMode="contain"
        accessibilityIgnoresInvertColors
      />
      {balance !== null ? (
        <Text style={[styles.balance, { color: palette.coinInk }]} numberOfLines={1}>
          {formatCoinBalance(balance)}
        </Text>
      ) : null}
    </Pressable>
  );
}

const styles = StyleSheet.create({
  pill: {
    height: HEADER_METRICS.coinHeight,
    flexDirection: 'row',
    alignItems: 'center',
    /* Bare token + number: no fill, no border, no inner padding. */
    gap: 4,
  },
  coin: {
    width: HEADER_METRICS.coinMark,
    height: HEADER_METRICS.coinMark,
  },
  balance: {
    ...HEADER_TYPE.balance,
    /* Tabular so the pill does not change width between 9 and 1,240 — a header
       that reflows when the balance changes looks like it is loading. */
    fontVariant: ['tabular-nums'],
  },
});

export default ZaffCoinPill;
