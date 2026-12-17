/**
 * "How far will you go?" — the distance sheet behind the header's radius chip.
 *
 * Five stops, each printing how many listings are actually inside it, so choosing is a
 * decision instead of a guess. The count is the honest part: a stop that would show 0
 * says 0, and the customer can see that widening is what unlocks the next eight.
 *
 * A sheet rather than an inline row of chips because the header already carries two
 * controls and a chip row there would push the segment tabs, the search field and the
 * first row of cards off a 390 dp screen. One tap opens it, one tap closes it.
 */
import React from 'react';
import { Modal, Pressable, View } from 'react-native';
import Ionicons from '@expo/vector-icons/Ionicons';
import { Text } from '@/components/LocalizedText';
import { WARM } from '@zaff-it/shared/warm';
import { getTranslation } from '@/i18n';
import { useAppStore } from '@/store/useAppStore';
import type { ReuseRadius } from '@/core/reuse/reuseModel';
import { radiusStyles } from './reuseStyles';

type Props = {
  visible: boolean;
  onClose: () => void;
  value: ReuseRadius;
  counts: Array<{ radius: ReuseRadius; count: number }>;
  onPick: (radius: ReuseRadius) => void;
};

export const ReuseRadiusSheet: React.FC<Props> = ({ visible, onClose, value, counts, onPick }) => {
  const language = useAppStore((s) => s.language);
  const t = getTranslation(language);

  const label = (radius: ReuseRadius) =>
    radius === null ? t.reuseRadiusAny : t.reuseWithin.replace('{n}', String(radius));

  return (
    <Modal visible={visible} transparent animationType="slide" onRequestClose={onClose}>
      <Pressable
        style={radiusStyles.backdrop}
        onPress={onClose}
        accessibilityRole="button"
        accessibilityLabel={t.reuseClose}
      >
        {/* The sheet itself swallows the press so a tap inside does not close it. The
         * Pressable above is the backdrop: one target, the whole dimmed area, which is
         * the gesture people already make to dismiss a sheet. */}
        {/*
          A plain View that claims the touch, not a Pressable: this element is not a
          control, it is a shield so a tap on the sheet does not reach the backdrop
          behind it. A Pressable here would be a button with no action and no name —
          exactly the thing the accessibility ceiling exists to stop.
        */}
        <View style={radiusStyles.sheet} onStartShouldSetResponder={() => true}>
          <View style={radiusStyles.grabber} />
          <View style={radiusStyles.head}>
            <Text style={radiusStyles.title}>{t.reuseRadiusSheetTitle}</Text>
            <Pressable
              onPress={onClose}
              accessibilityRole="button"
              accessibilityLabel={t.reuseClose}
              hitSlop={12}
            >
              <Ionicons name="close" size={22} color={WARM.muted} />
            </Pressable>
          </View>

          {counts.map(({ radius, count }) => {
            const active = radius === value;
            return (
              <Pressable
                key={String(radius)}
                onPress={() => {
                  onPick(radius);
                  onClose();
                }}
                accessibilityRole="radio"
                accessibilityState={{ checked: active }}
                accessibilityLabel={`${label(radius)}, ${count}`}
                style={[radiusStyles.row, active ? radiusStyles.rowActive : null]}
              >
                <Ionicons
                  name={active ? 'radio-button-on' : 'radio-button-off'}
                  size={18}
                  color={active ? WARM.cta : WARM.faint}
                />
                <Text style={[radiusStyles.rowText, active ? radiusStyles.rowTextActive : null]}>
                  {label(radius)}
                </Text>
                <Text style={radiusStyles.rowCount}>{count}</Text>
              </Pressable>
            );
          })}

          <Text style={radiusStyles.note}>{t.reuseRadiusSheetNote}</Text>
        </View>
      </Pressable>
    </Modal>
  );
};
