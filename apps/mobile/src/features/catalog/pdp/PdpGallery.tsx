/**
 * The hero: one white card holding a swipeable gallery.
 *
 * Three badges used to sit on the picture at once — category, discount, stock —
 * and the customer read the same "Out of Stock" three more times down the page.
 * The rule now is one badge per corner and one status line, total:
 *
 *   top-left      the offer, terracotta, only when there is a real discount
 *   top-right     the delivery promise, green
 *   bottom-centre the single stock line, and only when it is not "in stock"
 *
 * Paging dots appear only when there is more than one photograph. A dot row under
 * a single image is a control that cannot do anything, which is the same mistake
 * as the pack card that was always "selected".
 */
import React, { useCallback, useEffect, useState } from 'react';
import { Pressable, ScrollView, View, useWindowDimensions } from 'react-native';
import Ionicons from '@expo/vector-icons/Ionicons';
import { Image } from 'expo-image';
import { LinearGradient } from 'expo-linear-gradient';
import { Text } from '@/components/LocalizedText';
import { SPACING } from '@zaff-it/shared/tokens';
import { catalogueArtFor } from '@/features/catalogue/catalogueArt';
import { prefetchImages } from '@/core/media/prefetchImages';
import { PILL_RADIUS, WARM } from '@zaff-it/shared/warm';
import { styles } from './pdpStyles';

type Props = {
  name: string;
  images: readonly string[];
  fallbackIcon: React.ComponentProps<typeof Ionicons>['name'];
  offerPercent: number;
  etaLabel: string;
  stockLabel: string | null;
  stockAgeLabel: string | null;
  onOpenPhoto: (index: number) => void;
  openLabel: string;
};

const MAX_HERO = 360;

export const PdpGallery: React.FC<Props> = ({
  name,
  images,
  fallbackIcon,
  offerPercent,
  etaLabel,
  stockLabel,
  stockAgeLabel,
  onOpenPhoto,
  openLabel,
}) => {
  const { width } = useWindowDimensions();
  const pageWidth = Math.min(MAX_HERO, width - SPACING.screenPadding * 2);
  const [index, setIndex] = useState(0);

  const onScroll = useCallback(
    (event: { nativeEvent: { contentOffset: { x: number } } }) => {
      const next = Math.round(event.nativeEvent.contentOffset.x / Math.max(1, pageWidth));
      setIndex((prev) => (prev === next ? prev : next));
    },
    [pageWidth],
  );

  const bundled = catalogueArtFor(name);
  const pages = images.length > 0 ? images : [null];
  const open = () => onOpenPhoto(index);

  /*
   * Warm the rest of the gallery the moment the first photo is on screen.
   *
   * Only the first photo is expensive to *wait* for; the other three are only ever
   * one swipe away, and a swipe past a photo that has to be fetched is a blank card
   * in the middle of the one screen where the picture is the product. Skipping index
   * 0 is deliberate: that `<Image>` has already started its own request, and asking
   * again would be a duplicate.
   *
   * `images` is a prop that comes from the product query, so this runs once per
   * product rather than per render; the prefetch plan also de-duplicates against
   * everything this session has already asked for, which covers going back and
   * forth between two products.
   */
  useEffect(() => {
    prefetchImages(images, { skip: [0], max: 4 });
  }, [images]);

  return (
    <View style={[styles.heroCard, { height: pageWidth }]}>
      <ScrollView
        horizontal
        pagingEnabled
        showsHorizontalScrollIndicator={false}
        onMomentumScrollEnd={onScroll}
      >
        {pages.map((uri, pageIndex) => (
          <Pressable
            key={uri ?? `fallback-${pageIndex}`}
            onPress={open}
            accessibilityRole="imagebutton"
            accessibilityLabel={name}
            accessibilityHint={openLabel}
            style={[styles.heroPage, { width: pageWidth, height: pageWidth }]}
          >
            {uri ? (
              <Image
                testID="pdp-hero-image"
                source={{ uri }}
                style={{ width: pageWidth, height: pageWidth }}
                contentFit="contain"
                transition={180}
                /* The Pressable above is the announced, interactive node; the
                 * picture inside it is decoration. Two nodes with the same label
                 * made every screen-reader query and the RNTL query ambiguous. */
                accessible={false}
              />
            ) : bundled ? (
              <Image
                testID="pdp-hero-image"
                source={bundled}
                style={{ width: pageWidth, height: pageWidth }}
                contentFit="contain"
                transition={180}
                accessible={false}
              />
            ) : (
              /* No photograph and no bundled art: a tinted plate with the
               * category's mark. A wireframe cube said "image missing"; this says
               * "a product lives here", which is true either way. */
              <LinearGradient
                colors={[WARM.canvas, WARM.surface]}
                style={[
                  styles.heroArt,
                  styles.heroFallback,
                  { width: pageWidth, height: pageWidth },
                ]}
              >
                <Ionicons name={fallbackIcon} size={72} color={WARM.leaf} />
                <Text style={{ color: WARM.muted, fontSize: 12 }}>{name}</Text>
              </LinearGradient>
            )}
          </Pressable>
        ))}
      </ScrollView>

      {offerPercent > 0 ? (
        <View style={styles.offerPill} pointerEvents="none">
          <Text style={styles.offerText}>{`${offerPercent}% OFF`}</Text>
        </View>
      ) : null}

      <View style={styles.etaPill} pointerEvents="none">
        <Ionicons name="time-outline" size={13} color={WARM.surface} />
        <Text style={styles.etaText}>{etaLabel}</Text>
      </View>

      {stockLabel ? (
        <View style={styles.stockPill} pointerEvents="none">
          <Text style={styles.stockPillText}>{stockLabel}</Text>
          {stockAgeLabel ? <Text style={styles.stockPillAge}>{stockAgeLabel}</Text> : null}
        </View>
      ) : null}

      {pages.length > 1 ? (
        <View style={styles.dots} pointerEvents="none">
          {pages.map((uri, dotIndex) => (
            <View
              key={uri ?? `dot-${dotIndex}`}
              style={[
                styles.dot,
                {
                  backgroundColor: dotIndex === index ? WARM.cta : WARM.sand,
                  borderRadius: PILL_RADIUS,
                },
              ]}
            />
          ))}
        </View>
      ) : null}
    </View>
  );
};
