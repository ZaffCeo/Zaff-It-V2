/**
 * The product page's header: two circular buttons on the left and right, and the
 * wordmark in the middle.
 *
 * It used to live inside a gradient hero along with the share and wishlist
 * controls, which meant the page had no header of its own: scroll and the buttons
 * left with the picture, and the customer had no way back from the middle of the
 * page. They are outside the scroller now, so "back" is always in the same place.
 *
 * Scrolling turns the wordmark into the product itself — "Zaff Fresh Guava • ₹39"
 * — because by then the name and the price have scrolled away too, and the header
 * is the only line on the page that can say what is being bought for how much.
 */
import React from 'react';
import { View } from 'react-native';
import Ionicons from '@expo/vector-icons/Ionicons';
import { Text } from '@/components/LocalizedText';
import { PressableScale } from '@/shared/ui';
import { WARM } from '@zaff-it/shared/warm';
import { styles } from './pdpStyles';

type Props = {
  /** The product's name, shown once the hero has scrolled past. */
  title: string;
  /** …and what it costs, because after the scroll this line is the whole story. */
  priceLabel: string;
  /** True once the gallery is out of view. */
  collapsed: boolean;
  onBack: () => void;
  onShare: () => void;
  onWishlist: () => void;
  wishlisted: boolean;
  backLabel: string;
  shareLabel: string;
  wishlistLabel: string;
};

export const PdpHeader: React.FC<Props> = ({
  title,
  priceLabel,
  collapsed,
  onBack,
  onShare,
  onWishlist,
  wishlisted,
  backLabel,
  shareLabel,
  wishlistLabel,
}) => (
  <View style={styles.header}>
    <PressableScale
      onPress={onBack}
      accessibilityRole="button"
      accessibilityLabel={backLabel}
      style={styles.circleButton}
    >
      <Ionicons name="arrow-back" size={21} color={WARM.ink} />
    </PressableScale>
    {collapsed ? (
      /*
       * Two nodes, not one string: the name yields and ellipsises, the price never
       * does. "India Gate Basmati …" is useful; "… • ₹459" cut off before the price
       * is the one thing this header exists to show.
       */
      <View style={styles.headerTitleRow}>
        <Text style={styles.headerTitle} numberOfLines={1}>
          {title}
        </Text>
        <Text style={styles.headerPrice} numberOfLines={1}>
          • {priceLabel}
        </Text>
      </View>
    ) : (
      <Text style={styles.wordmark} numberOfLines={1}>
        ZAFF-IT
      </Text>
    )}
    <View style={styles.headerActions}>
      <PressableScale
        onPress={onShare}
        accessibilityRole="button"
        accessibilityLabel={shareLabel}
        style={styles.circleButton}
      >
        <Ionicons name="share-social-outline" size={20} color={WARM.ink} />
      </PressableScale>
      <PressableScale
        onPress={onWishlist}
        accessibilityRole="button"
        accessibilityLabel={wishlistLabel}
        accessibilityState={{ selected: wishlisted }}
        style={styles.circleButton}
      >
        <Ionicons
          name={wishlisted ? 'heart' : 'heart-outline'}
          size={20}
          color={wishlisted ? WARM.offer : WARM.ink}
        />
      </PressableScale>
    </View>
  </View>
);
