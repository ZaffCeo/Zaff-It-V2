/**
 * A service ask: broker, lawyer, typist, or stamp work.
 *
 * There is no marketplace of providers in v1 and this sheet does not pretend
 * there is. It says what actually happens — the ask is recorded and somebody
 * calls — because the alternative (a list of invented lawyers with ratings) is
 * the single most expensive lie a property app can tell. The row is also the
 * demand data that tells us which professional to onboard first.
 */
import React, { useEffect, useState } from 'react';
import { KeyboardAvoidingView, Modal, Platform, Pressable, TextInput, View } from 'react-native';
import Ionicons from '@expo/vector-icons/Ionicons';
import { WARM } from '@zaff-it/shared/warm';

import { Text } from '@/components/LocalizedText';
import { getTranslation } from '@/i18n';
import { useAppStore } from '@/store/useAppStore';

import type { PropertyLeadKind } from '@/features/property/propertyModel';
import { raiseLead } from '@/features/property/useProperties';

import { propertyStyles as styles } from './propertyStyles';

interface Props {
  kind: PropertyLeadKind | null;
  onClose: () => void;
}

const TITLE_KEY: Record<Exclude<PropertyLeadKind, 'visit'>, string> = {
  broker: 'propertyServiceBroker',
  legal: 'propertyServiceLegal',
  typing: 'propertyServiceTyping',
  stamp: 'propertyServiceStamp',
  callback: 'propertyServiceCallback',
};

export const PropertyServiceSheet: React.FC<Props> = ({ kind, onClose }) => {
  const language = useAppStore((s) => s.language);
  const t = getTranslation(language);
  const [note, setNote] = useState('');
  const [state, setState] = useState<'idle' | 'sending' | 'sent' | 'failed'>('idle');

  useEffect(() => {
    setNote('');
    setState('idle');
  }, [kind]);

  if (!kind || kind === 'visit') return null;
  const title = (t as unknown as Record<string, string>)[TITLE_KEY[kind]] ?? '';

  const submit = async () => {
    if (state === 'sending') return;
    setState('sending');
    const result = await raiseLead({
      listingId: null,
      kind,
      note: note.trim().length > 0 ? note.trim() : null,
    });
    if (result.ok) {
      setState('sent');
      setNote('');
      return;
    }
    setState('failed');
  };

  return (
    <Modal visible transparent animationType="slide" onRequestClose={onClose}>
      <KeyboardAvoidingView
        behavior={Platform.OS === 'ios' ? 'padding' : undefined}
        style={styles.backdrop}
      >
        <View style={styles.sheet}>
          <View style={styles.grabber} />
          <View style={styles.sheetTopRow}>
            <Text style={styles.sheetTitle}>{title}</Text>
            <Pressable
              onPress={onClose}
              accessibilityRole="button"
              accessibilityLabel={t.propertyClose}
              style={styles.sheetCloseBtn}
            >
              <Ionicons name="close" size={22} color={WARM.muted} />
            </Pressable>
          </View>

          {state === 'sent' ? (
            <View style={styles.sentBox}>
              <Ionicons name="checkmark-circle" size={18} color={WARM.cta} />
              <Text style={styles.sentText}>{t.propertyAskSent}</Text>
            </View>
          ) : (
            <>
              <Text style={styles.meta}>{t.propertyAskSub}</Text>
              <TextInput
                value={note}
                onChangeText={setNote}
                placeholder={t.propertyAskNotePlaceholder}
                placeholderTextColor={WARM.faint}
                multiline
                maxLength={500}
                style={styles.noteInput}
                accessibilityLabel={t.propertyAskNotePlaceholder}
              />
              <Pressable
                onPress={() => void submit()}
                disabled={state === 'sending'}
                accessibilityState={{ disabled: state === 'sending' }}
                accessibilityRole="button"
                accessibilityLabel={t.propertyAskSubmit}
                style={styles.primaryButton}
              >
                <Text style={styles.primaryText}>{t.propertyAskSubmit}</Text>
              </Pressable>
              {state === 'failed' ? (
                <Text style={styles.errorText}>{t.propertyAskFailed}</Text>
              ) : null}
            </>
          )}

          <Text style={styles.note}>{t.propertyNoMoneyNote}</Text>
        </View>
      </KeyboardAvoidingView>
    </Modal>
  );
};
