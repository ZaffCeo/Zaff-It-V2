/**
 * The COD appeal sheet.
 *
 * Extracted from `CartCheckoutScreen` when that file crossed its structure
 * budget. It has no logic of its own: the message, the pending flag and the
 * result all come from the screen, which owns `useShieldCodStatus`.
 *
 * Rendered through a `Modal` at the root rather than inline, so the on-screen
 * keyboard cannot cover the message field.
 */
import React from 'react';
import { KeyboardAvoidingView, Modal, Platform, Pressable, TextInput, View } from 'react-native';

import { Text } from '@/components/LocalizedText';
import { SURFACE_CREAM } from '@zaff-it/shared/tokens';
import type { getTranslation } from '@/i18n';

import { styles } from './styles';
import { useOverlayPresence } from '@/core/overlays/overlayPresence';

export interface CodAppealModalProps {
  visible: boolean;
  t: ReturnType<typeof getTranslation>;
  message: string;
  feedback: string | null;
  sending: boolean;
  onChangeMessage: (value: string) => void;
  onSubmit: () => void;
  onClose: () => void;
}

export const CodAppealModal: React.FC<CodAppealModalProps> = ({
  visible,
  t,
  message,
  feedback,
  sending,
  onChangeMessage,
  onSubmit,
  onClose,
}) => {
  useOverlayPresence(visible);
  const surface = SURFACE_CREAM;

  return (
    <Modal visible={visible} transparent animationType="fade" onRequestClose={onClose}>
      <KeyboardAvoidingView
        style={styles.appealBackdrop}
        behavior={Platform.OS === 'ios' ? 'padding' : 'height'}
      >
        <View style={[styles.appealCard, { backgroundColor: surface.surface1 }]}>
          <Text style={[styles.appealTitle, { color: surface.textPrimary }]}>
            {t.ccaModalTitle}
          </Text>
          <Text style={[styles.appealBody, { color: surface.textMuted }]}>{t.ccaModalBody}</Text>

          <TextInput
            style={[
              styles.appealInput,
              { backgroundColor: surface.surface2, color: surface.textPrimary },
            ]}
            value={message}
            onChangeText={onChangeMessage}
            placeholder={t.ccaPlaceholder}
            placeholderTextColor={surface.textMuted}
            multiline
            maxLength={500}
            editable={!sending}
            accessibilityLabel={t.ccaA11y}
          />

          {feedback !== null ? (
            <Text style={[styles.appealFeedback, { color: surface.textPrimary }]}>{feedback}</Text>
          ) : null}

          <Pressable
            style={[styles.appealSubmit, sending && styles.appealSubmitBusy]}
            onPress={onSubmit}
            disabled={sending}
            accessibilityState={{ disabled: sending, busy: sending }}
            accessibilityRole="button"
            accessibilityLabel={t.ccaSubmit}
          >
            <Text style={styles.appealSubmitText}>{sending ? t.ccaSending : t.ccaSubmit}</Text>
          </Pressable>

          <Pressable
            onPress={onClose}
            accessibilityRole="button"
            accessibilityLabel={t.ccaClose}
            style={styles.appealCancel}
          >
            <Text style={[styles.appealCancelText, { color: surface.textMuted }]}>
              {t.ccaClose}
            </Text>
          </Pressable>
        </View>
      </KeyboardAvoidingView>
    </Modal>
  );
};

export default CodAppealModal;
