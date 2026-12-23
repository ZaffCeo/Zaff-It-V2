import React from 'react';
import { Text } from '@/components/LocalizedText';

import { styles } from './styles';

type Props = {
  title: string;
  subtitle: string;
  titleColor: string;
  subtitleColor: string;
};

/**
 * The two-line header title, bounded to one line each.
 *
 * Unbounded, "Orders & Support" plus its subtitle took four lines at 360dp and the
 * header grew into the first card — the state the 2026-12 audit screenshotted. A
 * header is chrome: its height must not depend on the copy inside it, so the title
 * shrinks to fit rather than wrapping, and the subtitle ellipsises.
 */
export const OrdersHeaderTitle: React.FC<Props> = ({
  title,
  subtitle,
  titleColor,
  subtitleColor,
}) => (
  <>
    <Text
      numberOfLines={1}
      adjustsFontSizeToFit
      minimumFontScale={0.85}
      style={[styles.headerTitle, { color: titleColor }]}
    >
      {title}
    </Text>
    <Text numberOfLines={1} style={[styles.headerSub, { color: subtitleColor }]}>
      {subtitle}
    </Text>
  </>
);
