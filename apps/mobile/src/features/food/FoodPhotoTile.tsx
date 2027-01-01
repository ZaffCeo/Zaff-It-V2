/**
 * A food tile that shows a real photo when the menu carries one, and falls
 * back to the name's initials until the photo arrives (or if it fails to load).
 *
 * The photo comes from the menu data itself (`dishes[].image_url` or the
 * listing's `image_url`), so no screen code changes when photos land — only
 * the data does. Empty, white-space or non-http values are treated as "no
 * photo" so the tile never renders a broken image box.
 */
import React, { useEffect, useState } from 'react';
import { View, type StyleProp, type TextStyle, type ViewStyle } from 'react-native';
import { Image } from 'expo-image';

import { Text } from '@/components/LocalizedText';
import { initialsFor } from '@/features/food/kitchens';

/** Only an http(s) URL can be a photo; empty text and junk stay placeholders. */
export function photoUrl(url: string | null | undefined): string | null {
  if (typeof url !== 'string') return null;
  const trimmed = url.trim();
  return /^https?:\/\//i.test(trimmed) ? trimmed : null;
}

export interface FoodPhotoTileProps {
  uri: string | null | undefined;
  name: string;
  style: StyleProp<ViewStyle>;
  textStyle: StyleProp<TextStyle>;
}

export const FoodPhotoTile: React.FC<FoodPhotoTileProps> = ({ uri, name, style, textStyle }) => {
  const src = photoUrl(uri);
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    setFailed(false);
  }, [src]);

  return (
    <View style={[style, { overflow: 'hidden' }]}>
      {src !== null && !failed ? (
        <Image
          source={{ uri: src }}
          style={{ width: '100%', height: '100%' }}
          contentFit="cover"
          transition={120}
          onError={() => setFailed(true)}
          accessibilityLabel={name}
        />
      ) : (
        <Text style={textStyle}>{initialsFor(name)}</Text>
      )}
    </View>
  );
};
