/**
 * The warm-glass search capsule.
 *
 * ```text
 *  ╭──────────────────────────────────────────────────────────╮
 *  │ ⌕  Search anything, anywhere…      ⌾  ⧉   ( zaffy )      │
 *  ╰──────────────────────────────────────────────────────────╯
 * ```
 *
 * ## The two layers, and why each exists
 *
 * 1. **Glass** — a 78% white fill with a 1dp top highlight. On the cream home
 *    surface this is what a `backdrop-filter: blur(24px)` looks like; the page's
 *    own tint does the sampling. There is no blur engine in this app (see
 *    `searchTheme`), and a fake grey sheet would be worse than glass.
 * 2. **Shadow** — one soft, warm-tinted drop shadow to lift the capsule off the
 *    champagne header. Nothing else.
 *
 * ## The ring that used to be here
 *
 * A three-stop gold stroke was drawn around the capsule (`RIM_STOPS`, 1.6dp), on
 * the theory that a shifting edge is what makes the field feel like a piece of
 * glass. On a phone it read as a **second border around a bordered pill** — the
 * founder's words: a ring. Two outlines for one object makes the object look
 * wrong, not expensive, and the gold edge competed with the 25–30 Min badge in
 * the address bar one line above it.
 *
 * It is gone. The capsule keeps its 1dp glass highlight and its shadow, so it
 * still sits *on* the cream rather than being painted into it — that is what the
 * depth was for. The SVG was the only thing this file used the drawing library
 * for, so `react-native-svg` left with it.
 *
 * ## What is *not* here
 *
 * No matching logic, no history, no filter state. The field receives a value and
 * calls back; it does not know what a suggestion is. That is `searchBarLogic` and
 * the `SearchBar` container, which is what lets this file be assertable by eye
 * while the behaviour is tested as functions.
 */
import React from 'react';
import {
  Animated,
  Easing,
  Platform,
  Pressable,
  StyleSheet,
  View,
  type TextStyle,
  type ViewStyle,
} from 'react-native';
import { LinearGradient } from 'expo-linear-gradient';
import { ActivityIndicator } from 'react-native';
import Search from 'lucide-react-native/icons/search';
import Mic from 'lucide-react-native/icons/mic';
import ScanText from 'lucide-react-native/icons/scan-text';
import X from 'lucide-react-native/icons/x';
import { BRAND_COLORS } from '@zaff-it/shared/tokens';
import { CARD_EDGE_TOKENS, GLASS_SURFACE } from '@zaff-it/shared/warm';
import { TextInput } from '@/components/LocalizedText';
import { indicFontFamilyFor } from '@/i18n/fonts';
import { ZaffyMark } from './ZaffyMark';
import { useReducedMotionPreference } from '../useRotatingPlaceholder';
import {
  ACTION_HIT_SLOP,
  ACTION_SIZE,
  FIELD_SHADOW_TINT,
  FIELD_HEIGHT,
  FIELD_PAD_X,
  FIELD_RADIUS,
  GLASS_EDGE,
  GLASS_FILL,
  GLASS_WASH_FROM,
  GLASS_WASH_TO,
  INK,
  INK_FAINT,
  INK_MUTED,
  ROW_GAP,
  SEARCH_TYPE,
  ZAFFY_SIZE,
} from '../searchTheme';

export interface AuroraSearchFieldLabels {
  /** Accessibility name for the text field. */
  field: string;
  clear: string;
  voice: string;
  scan: string;
  /** Accessibility name for the mascot button. */
  zaffy: string;
}

export interface AuroraSearchFieldProps {
  value: string;
  onChangeText: (value: string) => void;
  onSubmit: () => void;
  onFocus: () => void;
  /** Fires when the field loses focus; the placeholder rotation resumes on it. */
  onBlur?: () => void;
  onClear: () => void;
  /** Already-localised placeholder. */
  placeholder: string;
  onVoicePress: () => void;
  onScanPress: () => void;
  /** Omit to hide the mascot button (screens without an assistant). */
  onZaffyPress?: () => void;
  loading?: boolean;
  labels: AuroraSearchFieldLabels;
  /** Extra style for the outer wrapper (margins, mostly). */
  style?: ViewStyle;
}

/*
 * The field's family, with the Devanagari face appended.
 *
 * The placeholder used to render as ▯▯▯ boxes on a browser with no Indic system
 * font (a Linux desktop, a kiosk, an in-app webview) because the typography
 * scale names a Latin family and nothing else. Hindi in the *placeholder* is the
 * one string a customer reads before typing, so it is the worst place to lose.
 * Appending rather than replacing keeps Latin exactly as designed — the browser
 * resolves each character against the list in order.
 */
/*
 * Web only: React Native has no font fallback lists, so on native this would
 * replace a Latin face with a Devanagari-only one and turn English into boxes.
 * The browser resolves a list per character, which is why the append is safe
 * there and nowhere else.
 */
const INDIC_FIELD_FAMILY =
  Platform.OS === 'web' ? (indicFontFamilyFor('\u0905') ?? undefined) : undefined;

export function AuroraSearchField({
  value,
  onChangeText,
  onSubmit,
  onFocus,
  onBlur,
  onClear,
  placeholder,
  onVoicePress,
  onScanPress,
  onZaffyPress,
  loading = false,
  labels,
  style,
}: AuroraSearchFieldProps): React.ReactElement {
  const shown = useAnimatedPlaceholder(placeholder);
  /* Drives the focus rim on the capsule; the inner input has no outline on web. */
  const [focused, setFocused] = React.useState(false);

  return (
    <View style={[styles.wrap, style]}>
      <View style={[styles.capsule, focused && styles.capsuleFocused]}>
        {/* Glass wash: brighter top-left, per the reference. Not a gradient *of*
            the fill but a light falling across it. */}
        <LinearGradient
          colors={[GLASS_WASH_FROM, GLASS_WASH_TO]}
          start={{ x: 0, y: 0 }}
          end={{ x: 0.9, y: 1 }}
          style={styles.wash}
          pointerEvents="none"
        />

        <View style={styles.row}>
          <Search size={19} color={INK_MUTED} strokeWidth={2.2} />

          <View style={styles.inputWrap}>
            <TextInput
              value={value}
              onChangeText={onChangeText}
              /*
               * No `placeholder` prop: the placeholder is the animated layer
               * below. The input keeps `accessibilityLabel`, so a screen reader
               * still names the field.
               */
              placeholder=""
              placeholderTextColor={INK_MUTED}
              style={[styles.input, WEB_INPUT_RESET]}
              returnKeyType="search"
              onSubmitEditing={onSubmit}
              onFocus={() => {
                setFocused(true);
                onFocus();
              }}
              onBlur={() => {
                setFocused(false);
                onBlur?.();
              }}
              autoCorrect={false}
              /* Native/browser autofill paints its own box over the glass. */
              autoComplete="off"
              spellCheck={false}
              importantForAutofill="no"
              underlineColorAndroid="transparent"
              disableFullscreenUI
              accessibilityLabel={labels.field}
            />
            {value.length === 0 ? (
              <Animated.View pointerEvents="none" style={[styles.placeholderLayer, shown.style]}>
                <Animated.Text numberOfLines={1} style={styles.placeholderText}>
                  {shown.text}
                </Animated.Text>
              </Animated.View>
            ) : null}
          </View>

          {loading ? (
            <ActivityIndicator size="small" color={INK_MUTED} style={styles.spinner} />
          ) : value.length > 0 ? (
            <Pressable
              onPress={onClear}
              hitSlop={ACTION_HIT_SLOP}
              accessibilityRole="button"
              accessibilityLabel={labels.clear}
              style={styles.action}
            >
              <X size={18} color={INK_FAINT} strokeWidth={2.2} />
            </Pressable>
          ) : null}

          <Pressable
            onPress={onVoicePress}
            hitSlop={ACTION_HIT_SLOP}
            accessibilityRole="button"
            accessibilityLabel={labels.voice}
            style={styles.action}
          >
            <Mic size={19} color={INK_FAINT} strokeWidth={2} />
          </Pressable>

          <Pressable
            onPress={onScanPress}
            hitSlop={ACTION_HIT_SLOP}
            accessibilityRole="button"
            accessibilityLabel={labels.scan}
            style={styles.action}
          >
            <ScanText size={20} color={INK_FAINT} strokeWidth={2} />
          </Pressable>

          {onZaffyPress ? (
            <Pressable
              onPress={onZaffyPress}
              hitSlop={ACTION_HIT_SLOP}
              accessibilityRole="button"
              accessibilityLabel={labels.zaffy}
              style={({ pressed }) => [styles.zaffy, pressed && styles.pressed]}
            >
              {/* No `backgroundColor` here on purpose: a filled disc in a row of
                  bare glyphs was the "circle" that made this the odd one out. */}
              <ZaffyMark size={ZAFFY_SIZE} color={INK} />
            </Pressable>
          ) : null}
        </View>
      </View>
    </View>
  );
}

/**
 * The slide-and-fade behind the placeholder.
 *
 * Two phases, because one value cannot move the outgoing line up while the
 * incoming line rises from below:
 *
 *   out  — opacity 1 → 0, offset 0 → −8dp   (the line lifts and fades)
 *   swap the text after 130 ms
 *   in   — opacity 0 → 1, offset +8dp → 0   (the new line settles into place)
 *
 * 340 ms of motion inside a 2.8 s beat leaves the field still for most of its
 * life: a suggestion that never stops moving reads as a broken GIF, not polish.
 *
 * ## Why React Native's own `Animated`, not Reanimated
 *
 * Reanimated is in the project and would work — but this animation changes two
 * numbers twice per beat, and the native driver already runs it off the JS thread.
 * Importing Reanimated here also pulls `react-native-worklets` into every Jest
 * render of the search bar, which tears down the existing component suite for a
 * 340 ms crossfade. No new dependency, no broken suite, same result on a low-end
 * phone.
 *
 * Reduced motion is read twice on purpose: the rotation hook stops the timer, and
 * this hook drops the tween for the one change that still happens — the language
 * changing under a screen that is already mounted.
 */
function useAnimatedPlaceholder(text: string) {
  const reducedMotion = useReducedMotionPreference();
  /* `useState` with an initialiser, not `useRef`: these values are read during
     render (they are the style), and the compiler's `refs` rule is right to
     reject reading a ref in the render path. */
  const [opacity] = React.useState(() => new Animated.Value(1));
  const [translateY] = React.useState(() => new Animated.Value(0));
  const [shown, setShown] = React.useState(text);

  React.useEffect(() => {
    if (shown === text) return;
    if (reducedMotion) {
      opacity.setValue(1);
      translateY.setValue(0);
      setShown(text);
      return;
    }
    Animated.parallel([
      Animated.timing(opacity, {
        toValue: 0,
        duration: 130,
        easing: Easing.out(Easing.quad),
        useNativeDriver: true,
      }),
      Animated.timing(translateY, {
        toValue: -8,
        duration: 130,
        easing: Easing.out(Easing.quad),
        useNativeDriver: true,
      }),
    ]).start();
    const id = setTimeout(() => {
      setShown(text);
      opacity.setValue(0);
      translateY.setValue(8);
      Animated.parallel([
        Animated.timing(opacity, {
          toValue: 1,
          duration: 210,
          easing: Easing.out(Easing.cubic),
          useNativeDriver: true,
        }),
        Animated.timing(translateY, {
          toValue: 0,
          duration: 210,
          easing: Easing.out(Easing.cubic),
          useNativeDriver: true,
        }),
      ]).start();
    }, 130);
    return () => clearTimeout(id);
  }, [text, shown, reducedMotion, opacity, translateY]);

  return { text: shown, style: { opacity, transform: [{ translateY }] } };
}

/**
 * React Native Web gives a focused `<input>` the browser's black focus ring, which
 * on this capsule is a rectangle of default UA styling sitting inside a rounded
 * glass pill. The rim already shows focus (the input is only reachable by tapping
 * the capsule), so the ring is removed on web only — native has no such ring.
 *
 * Typed as `TextStyle` through a cast because `outlineStyle` is a web-only style
 * that RN's own types do not know about.
 */
const WEB_INPUT_RESET =
  Platform.OS === 'web'
    ? ({
        /*
         * `outlineStyle: none` alone is not enough. Chrome on Android still paints
         * its own focus rectangle for inputs whose outline shorthand it considers
         * unset, and RN Web adds a box-shadow ring of its own. All four are
         * cleared, and the background is made explicit so autofill cannot tint the
         * inner box either. The visible focus lives on the capsule instead — see
         * `capsuleFocused`.
         */
        outlineStyle: 'none',
        outlineWidth: 0,
        outlineColor: 'transparent',
        boxShadow: 'none',
        borderWidth: 0,
        backgroundColor: 'transparent',
      } as unknown as TextStyle)
    : null;

const styles = StyleSheet.create({
  /**
   * The wrapper owns the shadow so the capsule can own `overflow` without
   * clipping its own glow on iOS.
   */
  wrap: {
    width: '100%',
    borderRadius: FIELD_RADIUS,
    shadowColor: FIELD_SHADOW_TINT,
    /* 0.22/18 read as a halo *around* the old gold ring; without the ring the
       shadow is the only edge, so it is quieter and tighter: enough to lift the
       capsule off the champagne, not enough to draw a second outline. */
    shadowOpacity: 0.14,
    shadowRadius: 12,
    shadowOffset: { width: 0, height: 6 },
    elevation: 4,
  },
  /*
   * The pill is the focus indicator. On web the inner input's own outline is
   * removed, so this is what a keyboard user sees and what a tap produces; on
   * native it reads as a lit rim, which is the same idea.
   */
  capsuleFocused: {
    borderColor: BRAND_COLORS.goldenYellow,
    borderWidth: 1.5,
  },
  capsule: {
    height: FIELD_HEIGHT,
    borderRadius: FIELD_RADIUS,
    backgroundColor: GLASS_FILL,
    borderWidth: 1,
    borderColor: GLASS_EDGE,
    justifyContent: 'center',
    ...(Platform.OS === 'web'
      ? ({
          backdropFilter: GLASS_SURFACE.light.blur,
          WebkitBackdropFilter: GLASS_SURFACE.light.blur,
          boxShadow: CARD_EDGE_TOKENS.webGlassShadow,
        } as unknown as ViewStyle)
      : null),
  },
  wash: {
    ...StyleSheet.absoluteFill,
    borderRadius: FIELD_RADIUS,
  },
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: FIELD_PAD_X,
    gap: ROW_GAP,
  },
  inputWrap: {
    flex: 1,
    minWidth: 0,
    justifyContent: 'center',
  },
  input: {
    flex: 1,
    minWidth: 0,
    height: FIELD_HEIGHT,
    marginLeft: 4,
    color: INK,
    ...SEARCH_TYPE.input,
    /* Same reason as the placeholder: typed Hindi must not become boxes. */
    fontFamily: INDIC_FIELD_FAMILY,
  },
  /** Sits exactly over the input, with the same margin, so the suggestion lands
   *  where the typed value will land the moment the customer types. */
  placeholderLayer: {
    position: 'absolute',
    top: 0,
    right: 0,
    bottom: 0,
    left: 0,
    marginLeft: 4,
    justifyContent: 'center',
  },
  placeholderText: {
    color: INK_MUTED,
    ...SEARCH_TYPE.input,
    fontFamily: INDIC_FIELD_FAMILY,
  },
  spinner: {
    width: ACTION_SIZE,
  },
  action: {
    width: ACTION_SIZE,
    height: ACTION_SIZE,
    alignItems: 'center',
    justifyContent: 'center',
  },
  /**
   * The assistant's mark.
   *
   * A bare glyph, sized to sit on the same optical line as the mic and the
   * scanner. It used to be a shaded white disc, which made the bar look like it had
   * a button inside a button — and on a champagne header the disc read as a stray
   * white circle. The press state is the whole affordance now, and the hit area is
   * still 44dp via the `hitSlop` on the Pressable.
   */
  zaffy: {
    width: ZAFFY_SIZE,
    height: ZAFFY_SIZE,
    borderRadius: ZAFFY_SIZE / 2,
    alignItems: 'center',
    justifyContent: 'center',
    marginLeft: 2,
  },

  pressed: {
    transform: [{ scale: 0.94 }],
    opacity: 0.9,
  },
});

export default AuroraSearchField;
