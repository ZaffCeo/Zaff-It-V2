/**
 * "We don't stock it — yet." The only place a non-catalogue product may appear.
 *
 * Two rules make this honest:
 *
 *   - **No Add button, no price, no stock.** A web result is a candidate, and the
 *     one action it offers is the true one: ask us to stock it. Putting an Add
 *     button here would be selling something we cannot deliver.
 *   - **The photo is the point.** A tile without one is dropped by the function, and
 *     the fallback here is the product's own initial — not a stock illustration that
 *     would imply we know what the thing looks like.
 *
 * It renders *above* our own no-results state rather than replacing it: the customer
 * still needs the "try milk, atta, doodh" prompts when the web does not know the
 * phrase either.
 */
import React from 'react';
import { Image, Pressable, ScrollView, View } from 'react-native';
import Ionicons from '@expo/vector-icons/Ionicons';

import { Text } from '@/components/LocalizedText';
import { BRAND_COLORS, RADII, SURFACE_CREAM, TYPOGRAPHY } from '@zaff-it/shared/tokens';

import type { WebCatalogueItem } from '../hooks/useWebCatalogue';

/** Two lines at 112 px in the bold 13 px face is about 28 characters; beyond that the name is a
 * description, not a label ("MAGGI Bouillon Kub Huile d'Olive et Herbes 18 cubes
 * - 180g"). Truncating here rather than trusting `numberOfLines` is deliberate:
 * measured in the web build, a three-line `Text` printed over the quantity line
 * below it instead of clipping. */
const NAME_LIMIT = 28;
const shortName = (name: string): string =>
  name.length <= NAME_LIMIT ? name : `${name.slice(0, NAME_LIMIT - 1).trimEnd()}…`;

export interface WebCatalogueRailProps {
  items: WebCatalogueItem[];
  /** True while a lookup for the current phrase is in flight (unused for layout: the
   * rail simply appears when it has something to show). */
  checking: boolean;
  heading: string;
  actionLabel: string;
  onRequest: (name: string) => void;
  surface: typeof SURFACE_CREAM;
}

export const WebCatalogueRail: React.FC<WebCatalogueRailProps> = ({
  items,
  heading,
  actionLabel,
  onRequest,
  surface,
}) => {
  /* Nothing to say until there is a photo to say it with. A "…" placeholder here
   * would flicker on every keystroke of a phrase we don't stock. */
  if (items.length === 0) return null;
  return (
    <View style={{ marginBottom: 8 }}>
      <View
        style={{
          flexDirection: 'row',
          alignItems: 'center',
          gap: 6,
          marginBottom: 8,
          paddingHorizontal: 2,
        }}
      >
        <Ionicons name="globe-outline" size={14} color={surface.textSecondary} />
        <Text
          style={{
            fontSize: TYPOGRAPHY.bodySm.fontSize,
            fontWeight: '700',
            color: surface.textSecondary,
          }}
        >
          {heading}
        </Text>
      </View>
      <ScrollView horizontal showsHorizontalScrollIndicator={false}>
        {items.map((item) => (
          <View
            key={item.name}
            style={{
              width: 132,
              marginRight: 10,
              borderRadius: 16,
              borderWidth: 1,
              borderColor: surface.border,
              backgroundColor: surface.surface1,
              padding: 10,
            }}
          >
            <Image
              source={{ uri: item.imageUrl }}
              style={{ width: 112, height: 96, borderRadius: 12 }}
              resizeMode="contain"
              accessibilityLabel={item.name}
            />
            <Text
              numberOfLines={2}
              style={{
                marginTop: 6,
                /* Two lines of room whether the name needs one or two: OFF names
                   vary from "Maggi Noodles" to a 60-character French bouillon, and
                   without this the request buttons step down the row like stairs. */
                /* A fixed two-line box, by max height only: giving it a min
                   height makes RN Web print a third line over the quantity, while
                   max height alone quietly clamps one-line and two-line names to
                   the same box — which is what keeps the buttons in a row. */
                height: 34,
                overflow: 'hidden',
                fontSize: TYPOGRAPHY.bodySm.fontSize,
                fontWeight: '700',
                color: surface.textPrimary,
              }}
            >
              {shortName(item.name)}
            </Text>
            {/* Always present, even when OFF has no quantity: a missing unit
                otherwise lifts that card's button and the row of tiles reads as
                ragged. A non-breaking space keeps the line box. */}
            <Text
              numberOfLines={1}
              style={{
                minHeight: 16,
                fontSize: TYPOGRAPHY.captionMin.fontSize,
                color: surface.textMuted,
              }}
            >
              {item.unit ?? '\u00a0'}
            </Text>
            <Pressable
              onPress={() => onRequest(item.name)}
              accessibilityRole="button"
              accessibilityLabel={`${actionLabel}: ${item.name}`}
              style={{
                marginTop: 8,
                borderRadius: RADII.full,
                paddingVertical: 6,
                alignItems: 'center',
                backgroundColor: BRAND_COLORS.electricGreen,
              }}
            >
              <Text
                style={{
                  color: BRAND_COLORS.pureWhite,
                  fontSize: TYPOGRAPHY.captionMin.fontSize,
                  fontWeight: '800',
                }}
              >
                {actionLabel}
              </Text>
            </Pressable>
          </View>
        ))}
      </ScrollView>
    </View>
  );
};
