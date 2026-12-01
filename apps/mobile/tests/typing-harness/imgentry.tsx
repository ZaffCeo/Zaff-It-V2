import React from 'react';
import { createRoot } from 'react-dom/client';
import { View, Text } from 'react-native';
import { Image as ExpoImage } from 'expo-image';

const root = createRoot(document.getElementById('root')!);
root.render(
  <View>
    <Text>EXPO IMAGE SCENE</Text>
    <ExpoImage source={{ uri: 'https://x/y.png' }} style={{ width: 40, height: 40 }} contentFit="cover" />
  </View>,
);
