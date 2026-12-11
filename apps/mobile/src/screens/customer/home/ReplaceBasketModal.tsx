/**
 * "Replace basket?" — the confirm you get when a product from a second shop is
 * tapped while the cart already holds items from another.
 *
 * Extracted from `CustomerHomeScreen` in Pass 14 (structure rule 7). This is the
 * second-dumbest component in the app on purpose: it asks a question and calls
 * back with yes or no. The decision about *whether* to ask (one store per cart)
 * lives in the screen, and the cart mutation lives in the store — so this file
 * cannot get the rule wrong even if it wanted to.
 */
import React from 'react';
import { Text } from '@/components/LocalizedText';
import { Modal, View } from 'react-native';
import { PrimaryButton } from '@/components/StateViews';
import { styles } from '@/features/home/homeStyles';
import { useOverlayPresence } from '@/core/overlays/overlayPresence';

interface Props {
  visible: boolean;
  onCancel: () => void;
  onConfirm: () => void;
  /** The shop the incoming item belongs to; shown in the body copy. */
  incomingStoreName: string | null;
  labels: {
    title: string;
    note: string;
    /** Already contains a `{store}` placeholder — see `homeReplaceBasketBody`. */
    body: string;
    thisStore: string;
    cancel: string;
    confirm: string;
  };
  surface: { surface1: string; textPrimary: string; textMuted: string; border: string };
}

export const ReplaceBasketModal: React.FC<Props> = ({
  visible,
  onCancel,
  onConfirm,
  incomingStoreName,
  labels,
  surface,
}) => {
  useOverlayPresence(visible);
  return (
    <Modal visible={visible} transparent animationType="fade" onRequestClose={onCancel}>
      <View style={styles.modalBackdrop}>
        <View
          style={[
            styles.modalCard,
            { backgroundColor: surface.surface1, borderColor: surface.border },
          ]}
        >
          <Text style={[styles.modalTitle, { color: surface.textPrimary }]}>{labels.title}</Text>
          <Text style={[styles.modalBody, { color: surface.textMuted }]}>
            {labels.note}
            {labels.body.replace('{store}', incomingStoreName ?? labels.thisStore)}
          </Text>
          <View style={styles.modalActions}>
            <PrimaryButton
              label={labels.cancel}
              variant="outline"
              onPress={onCancel}
              style={styles.modalBtn}
            />
            <PrimaryButton label={labels.confirm} onPress={onConfirm} style={styles.modalBtn} />
          </View>
        </View>
      </View>
    </Modal>
  );
};
