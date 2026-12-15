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
      style={({ pressed }) => [
        styles.pill,
        {
          backgroundColor: pressed ? palette.pressed : palette.glass,
          borderColor: palette.hairline,
          /* With no digits to hold, the pill becomes a perfect disc around the
             token — an asymmetric capsule with nothing in its right half looked
             like a loading state. */
          paddingRight: balance === null ? 4 : 10,
        },
      ]}
    >
      <Image
        source={COIN}
        style={styles.coin}
        resizeMode="contain"
        accessibilityIgnoresInvertColors
      />
      {balance !== null ? (
        <Text style={[styles.balance, { color: palette.ink }]} numberOfLines={1}>
          {formatCoinBalance(balance)}
        </Text>
      ) : null}
    </Pressable>
  );
}

const styles = StyleSheet.create({
  pill: {
    height: HEADER_METRICS.coinHeight,
    borderRadius: HEADER_METRICS.coinRadius,
    borderWidth: 1,
    flexDirection: 'row',
    alignItems: 'center',
    /* The pill is the coin + a number: 3dp on the token side, 10dp after it. */
    paddingLeft: 4,
    gap: 6,
  },
  coin: {
    width: HEADER_METRICS.coinMark,
    height: HEADER_METRICS.coinMark,
    borderRadius: HEADER_METRICS.coinMark / 2,
  },
  balance: {
    ...HEADER_TYPE.balance,
    /* Tabular so the pill does not change width between 9 and 1,240 — a header
       that reflows when the balance changes looks like it is loading. */
    fontVariant: ['tabular-nums'],
  },
});

export default ZaffCoinPill;
