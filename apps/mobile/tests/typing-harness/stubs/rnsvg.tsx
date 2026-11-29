// Harness-only stub: react-native-svg needs native modules; lucide icons just
// need to render SOMETHING in jsdom. Renders a plain View passthrough.
import React from 'react';
import { View } from 'react-native';

type AnyProps = Record<string, unknown>;

const makeStub = (name: string): React.FC<AnyProps> => {
  const Stub: React.FC<AnyProps> = ({ children }) => (
    <View accessibilityLabel={`svg-stub:${name}`}>{children}</View>
  );
  Stub.displayName = `SvgStub(${name})`;
  return Stub;
};

export const Svg = makeStub('Svg');
export default Svg;
export const Circle = makeStub('Circle');
export const Ellipse = makeStub('Ellipse');
export const G = makeStub('G');
export const Line = makeStub('Line');
export const Path = makeStub('Path');
export const Polygon = makeStub('Polygon');
export const Polyline = makeStub('Polyline');
export const Rect = makeStub('Rect');
export const TSpan = makeStub('TSpan');
export const Text = makeStub('SvgText');
export const TextPath = makeStub('TextPath');
export const Use = makeStub('Use');
export const Defs = makeStub('Defs');
export const Stop = makeStub('Stop');
export const LinearGradient = makeStub('SvgLinearGradient');
export const RadialGradient = makeStub('SvgRadialGradient');
export const ClipPath = makeStub('ClipPath');
export const Mask = makeStub('Mask');
export const Pattern = makeStub('Pattern');
export const Symbol = makeStub('Symbol');
