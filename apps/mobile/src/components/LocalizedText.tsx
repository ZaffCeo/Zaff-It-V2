import React from 'react';
import { Text as RNText, TextInput as RNTextInput, StyleSheet } from 'react-native';
import type { TextProps, TextInputProps } from 'react-native';
import { useAppStore } from '@/store/useAppStore';
import { translateText } from '@/i18n/phrases';
import { indicFontFamilyFor } from '@/i18n/fonts';

/**
 * Localized Text / TextInput.
 *
 * Screens keep writing professional English and import these instead of the
 * React Native primitives. Static copy is looked up in `i18n/uiText.ts` and
 * rendered in the active language; dynamic values (prices, product names,
 * user data) pass through untouched because they are not catalog keys.
 *
 * Devanagari: Hindi / Marwari strings get the bundled Noto face (see
 * `i18n/indicFont.ts`) so they render identically on every device and never
 * degrade to ▯▯▯ boxes in a browser without an Indic font. English strings are
 * returned completely untouched — no font change, no extra style object.
 */
const localizeChildren = (children: React.ReactNode, language: string): React.ReactNode => {
  if (typeof children === 'string') {
    return translateText(children, language as never);
  }
  if (Array.isArray(children)) {
    return children.map((child) =>
      typeof child === 'string' ? translateText(child, language as never) : child,
    );
  }
  return children;
};

/** Joins the renderable text of a node so the font check sees the whole string. */
const flattenText = (node: React.ReactNode): string => {
  if (typeof node === 'string' || typeof node === 'number') return String(node);
  if (Array.isArray(node)) return node.map(flattenText).join('');
  return '';
};

/*
 * `ref` is a plain prop (React 19). `forwardRef` is deprecated and, worse, it
 * hides the prop from the compiler and from anything that spreads props on.
 */
type TextComponentProps = TextProps & { ref?: React.Ref<React.ComponentRef<typeof RNText>> };

export const Text = ({ ref, ...props }: TextComponentProps) => {
  const language = useAppStore((s) => s.language);
  const children = localizeChildren(props.children, language);

  // Only Devanagari content is affected; everything else keeps the exact
  // style object the caller passed. When a screen set its own family, Noto is
  // appended to it rather than replacing it — see indicFont.ts.
  const currentFamily = StyleSheet.flatten(props.style)?.fontFamily;
  const indicFamily = indicFontFamilyFor(flattenText(children), currentFamily);
  const style = indicFamily ? [props.style, { fontFamily: indicFamily }] : props.style;

  return (
    <RNText ref={ref} {...props} style={style}>
      {children}
    </RNText>
  );
};
Text.displayName = 'Text';

// Instance types keep `useRef<Array<TextInput | null>>` style code working.
export type Text = React.ComponentRef<typeof RNText>;
export type TextInput = React.ComponentRef<typeof RNTextInput>;

type TextInputComponentProps = TextInputProps & {
  ref?: React.Ref<React.ComponentRef<typeof RNTextInput>>;
};

export const TextInput = ({ ref, ...props }: TextInputComponentProps) => {
  const language = useAppStore((s) => s.language);
  const placeholder =
    typeof props.placeholder === 'string'
      ? translateText(props.placeholder, language)
      : props.placeholder;

  /* The input's own value AND its placeholder both need the Indic face.
   *
   * This was the ▯▯▯ bug: the placeholder was translated into Devanagari and
   * then handed to <TextInput>, which — unlike our <Text> — applied no font.
   * A browser with no Indic face (desktop Linux, some Windows installs, kiosk
   * webviews) drew boxes where the search hint should be.
   *
   * The family is chosen from the translated placeholder because that is the
   * Devanagari that is always present; typed Latin input keeps its own face
   * via the comma-separated fallback on web.
   */
  const currentFamily = StyleSheet.flatten(props.style)?.fontFamily;
  const indicFamily = indicFontFamilyFor(
    `${flattenText(placeholder)}${typeof props.value === 'string' ? props.value : ''}`,
    currentFamily,
  );
  const style = indicFamily ? [props.style, { fontFamily: indicFamily }] : props.style;

  return <RNTextInput ref={ref} {...props} style={style} placeholder={placeholder} />;
};
TextInput.displayName = 'TextInput';
