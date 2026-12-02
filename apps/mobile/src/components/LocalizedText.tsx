import React, { forwardRef } from 'react';
import { Text as RNText, TextInput as RNTextInput } from 'react-native';
import type { TextProps, TextInputProps } from 'react-native';
import { useAppStore } from '@/store/useAppStore';
import { translateText } from '@/i18n/uiText';

/**
 * Localized Text / TextInput.
 *
 * Screens keep writing professional English and import these instead of the
 * React Native primitives. Static copy is looked up in `i18n/uiText.ts` and
 * rendered in the active language; dynamic values (prices, product names,
 * user data) pass through untouched because they are not catalog keys.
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

export const Text = forwardRef<React.ElementRef<typeof RNText>, TextProps>((props, ref) => {
  const language = useAppStore((s) => s.language);
  return (
    <RNText ref={ref} {...props}>
      {localizeChildren(props.children, language)}
    </RNText>
  );
});
Text.displayName = 'Text';

// Instance types keep `useRef<Array<TextInput | null>>` style code working.
export type Text = React.ElementRef<typeof RNText>;
export type TextInput = React.ElementRef<typeof RNTextInput>;

export const TextInput = forwardRef<React.ElementRef<typeof RNTextInput>, TextInputProps>(
  (props, ref) => {
    const language = useAppStore((s) => s.language);
    const placeholder =
      typeof props.placeholder === 'string'
        ? translateText(props.placeholder, language)
        : props.placeholder;
    return <RNTextInput ref={ref} {...props} placeholder={placeholder} />;
  },
);
TextInput.displayName = 'TextInput';
