/**
 * Native Lottie — the platform renderer, no WASM, no network.
 *
 * Metro resolves `LocalLottie.web.tsx` for web builds and this file everywhere
 * else, so call sites import one component and never branch on platform.
 *
 * On iOS/Android `lottie-react-native` uses the native animation engine, which
 * needs neither WebAssembly nor a CDN. The web variant exists solely to keep the
 * web build off third-party hosts.
 */
import React from 'react';
import LottieView from 'lottie-react-native';
import type { StyleProp, ViewStyle } from 'react-native';

export type LocalLottieProps = {
  /** The animation JSON, as `require('…json')`. */
  source: unknown;
  autoPlay?: boolean;
  loop?: boolean;
  style?: StyleProp<ViewStyle>;
};

export function LocalLottie({
  source,
  autoPlay = true,
  loop = true,
  style,
}: LocalLottieProps): React.JSX.Element {
  return (
    <LottieView
      source={source as never}
      autoPlay={autoPlay}
      loop={loop}
      resizeMode="cover"
      style={style as never}
    />
  );
}
