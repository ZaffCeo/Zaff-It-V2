/**
 * The warm-glass search capsule.
 *
 * ```text
 *  ╭──────────────────────────────────────────────────────────╮   ← 1.6dp gold rim
 *  │ ⌕  Search anything, anywhere…      ⌾  ⧉   ( zaffy )      │      lavender→cyan→rose
 *  ╰──────────────────────────────────────────────────────────╯   ← glass fill + soft glow
 * ```
 *
 * ## The three layers, and why each exists
 *
 * 1. **Glass** — a 78% white fill with a 1dp top highlight. On the cream home
 *    surface this is what a `backdrop-filter: blur(24px)` looks like; the page's
 *    own tint does the sampling. There is no blur engine in this app (see
 *    `searchTheme`), and a fake grey sheet would be worse than glass.
 * 2. **Rim** — one SVG `Rect` with a three-stop gold stroke. A stroke is the only
 *    way to get a shifting edge that follows a capsule's curve without a bitmap,
 *    and it is 1.6dp because at 1dp it disappears on a 3x screen.
 * 3. **Shadow** — gold, not grey. A neutral shadow under a warm rim reads as dirt;
 *    a shadow tinted like the rim reads as light.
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
  Platform,
  Pressable,
  StyleSheet,
  View,
  type TextStyle,
  type ViewStyle,
} from 'react-native';
import { LinearGradient } from 'expo-linear-gradient';
import Svg, { Defs, LinearGradient as SvgLinearGradient, Rect, Stop } from 'react-native-svg';
import { ActivityIndicator } from 'react-native';
import { Search, Mic, ScanText, X } from 'lucide-react-native';
import { TextInput } from '@/components/LocalizedText';
import { ZaffyMark } from './ZaffyMark';
import {
  ACTION_HIT_SLOP,
  ACTION_SIZE,
  RIM_GLOW,
  RIM_STOPS,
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

export function AuroraSearchField({
  value,
  onChangeText,
  onSubmit,
  onFocus,
  onClear,
  placeholder,
  onVoicePress,
  onScanPress,
  onZaffyPress,
  loading = false,
  labels,
  style,
}: AuroraSearchFieldProps): React.ReactElement {
  return (
    <View style={[styles.wrap, style]}>
      <View style={styles.capsule}>
        {/* Glass wash: brighter top-left, per the reference. Not a gradient *of*
            the fill but a light falling across it. */}
        <LinearGradient
          colors={[GLASS_WASH_FROM, GLASS_WASH_TO]}
          start={{ x: 0, y: 0 }}
          end={{ x: 0.9, y: 1 }}
          style={styles.wash}
          pointerEvents="none"
        />

        {/* The rim. Drawn over the fill, inset by half its width so the
            stroke sits *inside* the capsule's radius instead of half-clipped. */}
        <Svg
          width="100%"
          height="100%"
          viewBox={`0 0 100 ${FIELD_HEIGHT}`}
          preserveAspectRatio="none"
          style={StyleSheet.absoluteFill}
          pointerEvents="none"
        >
          <Defs>
            <SvgLinearGradient id="warmRim" x1="0" y1="0" x2="1" y2="0">
              {RIM_STOPS.map((color, index) => (
                <Stop key={color} offset={index / (RIM_STOPS.length - 1)} stopColor={color} />
              ))}
            </SvgLinearGradient>
          </Defs>
          <Rect
            x={0.8}
            y={0.8}
            width={98.4}
            height={FIELD_HEIGHT - 1.6}
            rx={FIELD_RADIUS - 0.8}
            fill="none"
            stroke="url(#warmRim)"
            strokeWidth={1.6}
          />
        </Svg>

        <View style={styles.row}>
          <Search size={19} color={INK_MUTED} strokeWidth={2.2} />

          <TextInput
            value={value}
            onChangeText={onChangeText}
            placeholder={placeholder}
            placeholderTextColor={INK_MUTED}
            style={[styles.input, WEB_INPUT_RESET]}
            returnKeyType="search"
            onSubmitEditing={onSubmit}
            onFocus={onFocus}
            autoCorrect={false}
            /* Native/browser autofill paints its own box over the glass. */
            autoComplete="off"
            spellCheck={false}
            importantForAutofill="no"
            underlineColorAndroid="transparent"
            disableFullscreenUI
            accessibilityLabel={labels.field}
          />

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
 * React Native Web gives a focused `<input>` the browser's black focus ring, which
 * on this capsule is a rectangle of default UA styling sitting inside a rounded
 * glass pill. The rim already shows focus (the input is only reachable by tapping
 * the capsule), so the ring is removed on web only — native has no such ring.
 *
 * Typed as `TextStyle` through a cast because `outlineStyle` is a web-only style
 * that RN's own types do not know about.
 */
const WEB_INPUT_RESET =
  Platform.OS === 'web' ? ({ outlineStyle: 'none' } as unknown as TextStyle) : null;

const styles = StyleSheet.create({
  /**
   * The wrapper owns the shadow so the capsule can own `overflow` without
   * clipping its own glow on iOS.
   */
  wrap: {
    width: '100%',
    borderRadius: FIELD_RADIUS,
    shadowColor: RIM_GLOW,
    shadowOpacity: 0.22,
    shadowRadius: 18,
    shadowOffset: { width: 0, height: 8 },
    elevation: 6,
  },
  capsule: {
    height: FIELD_HEIGHT,
    borderRadius: FIELD_RADIUS,
    backgroundColor: GLASS_FILL,
    borderWidth: 1,
    borderColor: GLASS_EDGE,
    justifyContent: 'center',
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
  input: {
    flex: 1,
    minWidth: 0,
    height: FIELD_HEIGHT,
    marginLeft: 4,
    color: INK,
    ...SEARCH_TYPE.input,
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
