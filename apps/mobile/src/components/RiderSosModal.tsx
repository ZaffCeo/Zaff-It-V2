/**
 * Rider SOS & Vehicle Breakdown Modal (Wave 28 — Stitch gap #5).
 *
 * Premium full-screen emergency flow for on-duty riders: emergency type
 * chips (accident / vehicle breakdown / health / threat), an optional note,
 * a 112 helpline shortcut, and a fact-based result view (ticket number +
 * what happened to the active delivery task).
 *
 * Replaces the previous Alert.alert confirm — Alert.alert is a no-op on
 * react-native-web, so an emergency confirm MUST be a real Modal (CR r1
 * lesson, PR #83). The RPC call stays in the screen (rider_trigger_sos,
 * 062): the modal only collects input and displays honest outcomes.
 */
import React, { useEffect, useState } from 'react';
import { Linking, Modal, Pressable, ScrollView, StyleSheet, View } from 'react-native';
import { Text, TextInput } from '@/components/LocalizedText';
import { SafeAreaView } from 'react-native-safe-area-context';
import Ionicons from '@expo/vector-icons/Ionicons';

import { BRAND_COLORS, RADII, SPACING, SURFACE_DARK, TYPOGRAPHY } from '@zaff-it/shared/tokens';
import { getTranslation, type TranslationDictionary } from '@/i18n';
import { useAppStore } from '@/store/useAppStore';

export type SosResultUi = {
  ok: boolean;
  title: string;
  fact: string;
  ticketNumber?: string | null;
};

/**
 * The four emergencies, by id and icon only.
 *
 * The labels used to live here as literals, which made them the one part of the SOS flow
 * that could not follow the rider's language — including the label that gets *sent to the
 * control room* in the note. They come from the dictionary now (`sosLabelFor`).
 */
const EMERGENCY_TYPES: Array<{ id: string; icon: keyof typeof Ionicons.glyphMap }> = [
  { id: 'accident', icon: 'medkit-outline' },
  { id: 'breakdown', icon: 'bicycle-outline' },
  { id: 'health', icon: 'heart-half-outline' },
  { id: 'threat', icon: 'warning-outline' },
];

/** Chip label for an emergency id, in the rider's language. */
function sosLabelFor(id: string, t: TranslationDictionary): string {
  switch (id) {
    case 'accident':
      return t.sosTypeAccident;
    case 'breakdown':
      return t.sosTypeBreakdown;
    case 'health':
      return t.sosTypeHealth;
    case 'threat':
      return t.sosTypeThreat;
    default:
      return t.sosTypeFallback;
  }
}

export const RiderSosModal: React.FC<{
  visible: boolean;
  sending: boolean;
  result: SosResultUi | null;
  onClose: () => void;
  onSend: (note: string | null) => void;
}> = ({ visible, sending, result, onClose, onSend }) => {
  const t = getTranslation(useAppStore((s) => s.language));
  const [emergencyType, setEmergencyType] = useState<string>('accident');
  const [note, setNote] = useState('');

  // reset the form each time the modal opens fresh
  useEffect(() => {
    if (visible && result === null) {
      setNote('');
    }
  }, [visible, result]);

  const typeLabel = sosLabelFor(emergencyType, t);
  const sendDisabled = sending || result !== null;

  return (
    <Modal
      visible={visible}
      animationType="slide"
      onRequestClose={() => {
        if (!sending) onClose();
      }}
    >
      <SafeAreaView style={styles.safe} edges={['top', 'bottom']}>
        {/* header */}
        <View style={styles.header}>
          <View style={styles.headerRow}>
            <View style={styles.sirenBadge}>
              <Ionicons name="alert" size={18} color={BRAND_COLORS.goldenYellow} />
            </View>
            <View style={{ flex: 1 }}>
              <Text style={styles.title}>{t.sosTitle}</Text>
              <Text style={styles.subtitle}>
                Alerts the control room immediately and moves your active order to a backup rider
              </Text>
            </View>
            <Pressable
              hitSlop={4}
              accessibilityRole="button"
              accessibilityLabel={t.sosCloseA11y}
              onPress={() => {
                if (!sending) onClose();
              }}
              style={styles.closeBtn}
            >
              <Ionicons name="close" size={20} color={SURFACE_DARK.textSecondary} />
            </Pressable>
          </View>
        </View>

        {result ? (
          /* ---------------- result step ---------------- */
          <ScrollView contentContainerStyle={styles.body} showsVerticalScrollIndicator={false}>
            <View
              style={[
                styles.resultCard,
                { borderColor: result.ok ? 'rgba(16,185,129,0.4)' : 'rgba(248,113,113,0.4)' },
              ]}
            >
              <Ionicons
                name={result.ok ? 'checkmark-circle' : 'close-circle'}
                size={44}
                color={result.ok ? BRAND_COLORS.electricGreenLight : '#F87171'}
              />
              <Text style={styles.resultTitle}>{result.title}</Text>
              <Text style={styles.resultFact}>{result.fact}</Text>
              {result.ticketNumber ? (
                <View style={styles.ticketPill}>
                  <Text style={styles.ticketText}>Ticket #{result.ticketNumber}</Text>
                </View>
              ) : null}
            </View>

            <Pressable
              accessibilityRole="button"
              accessibilityLabel={t.sosCall112A11y}
              onPress={() => void Linking.openURL('tel:112').catch(() => undefined)}
              style={styles.callBtn}
            >
              <Ionicons name="call" size={18} color={BRAND_COLORS.goldenYellow} />
              <Text style={styles.callText}>{t.sosCall112A11y}</Text>
            </Pressable>

            <Pressable
              accessibilityRole="button"
              accessibilityLabel={t.sosCloseResultA11y}
              onPress={onClose}
              style={styles.doneBtn}
            >
              <Text style={styles.doneText}>Done</Text>
            </Pressable>
          </ScrollView>
        ) : (
          /* ---------------- form step ---------------- */
          <ScrollView contentContainerStyle={styles.body} showsVerticalScrollIndicator={false}>
            <Text style={styles.sectionLabel}>{t.sosWhatIsEmergency}</Text>
            <View style={styles.typeGrid}>
              {EMERGENCY_TYPES.map((type) => {
                const active = emergencyType === type.id;
                const label = sosLabelFor(type.id, t);
                return (
                  <Pressable
                    key={type.id}
                    accessibilityRole="button"
                    accessibilityLabel={`${t.sosTypeA11yPrefix}: ${label}`}
                    onPress={() => setEmergencyType(type.id)}
                    style={[styles.typeChip, active && styles.typeChipActive]}
                  >
                    <Ionicons
                      name={type.icon}
                      size={18}
                      color={active ? BRAND_COLORS.goldenYellow : SURFACE_DARK.textSecondary}
                    />
                    <Text style={[styles.typeText, active && styles.typeTextActive]}>{label}</Text>
                  </Pressable>
                );
              })}
            </View>

            <Text style={styles.sectionLabel}>Thoda detail (optional)</Text>
            <TextInput
              value={note}
              onChangeText={setNote}
              multiline
              placeholder="e.g. Tyre puncture near Mori Gate"
              placeholderTextColor={SURFACE_DARK.textMuted}
              style={styles.noteInput}
            />

            <View style={styles.summaryCard}>
              <Ionicons
                name="information-circle-outline"
                size={15}
                color={SURFACE_DARK.textMuted}
              />
              <Text style={styles.summaryText}>
                {typeLabel} report hoga · active order backup pool me release hoga · SOS ticket
                control room me record hoga
              </Text>
            </View>

            <Pressable
              accessibilityRole="button"
              accessibilityLabel={t.sosSendNowA11y}
              disabled={sendDisabled}
              accessibilityState={{ disabled: sendDisabled }}
              onPress={() => {
                if (sendDisabled) return;
                const userNote = note.trim();
                onSend(userNote.length > 0 ? `${typeLabel}: ${userNote}` : typeLabel);
              }}
              style={[styles.sendBtn, sendDisabled && { opacity: 0.6 }]}
            >
              <Text style={styles.sendText}>{sending ? 'Sending SOS…' : 'Send SOS'}</Text>
            </Pressable>

            <Pressable
              accessibilityRole="button"
              accessibilityLabel={t.sosCall112A11y}
              onPress={() => void Linking.openURL('tel:112').catch(() => undefined)}
              style={styles.callBtn}
            >
              <Ionicons name="call-outline" size={16} color={SURFACE_DARK.textSecondary} />
              <Text style={styles.callMuted}>{t.sosCallFirst}</Text>
            </Pressable>

            <Pressable
              accessibilityRole="button"
              accessibilityLabel={t.sosCancelA11y}
              onPress={onClose}
              style={styles.cancelBtn}
            >
              <Text style={styles.cancelText}>Cancel</Text>
            </Pressable>
          </ScrollView>
        )}
      </SafeAreaView>
    </Modal>
  );
};

const styles = StyleSheet.create({
  safe: { flex: 1, backgroundColor: SURFACE_DARK.background },
  header: {
    paddingHorizontal: SPACING.lg,
    paddingVertical: SPACING.md,
    borderBottomWidth: 1,
    borderBottomColor: SURFACE_DARK.border,
  },
  headerRow: { flexDirection: 'row', alignItems: 'center', gap: SPACING.sm },
  sirenBadge: {
    width: 44,
    height: 44,
    borderRadius: RADII.md,
    backgroundColor: BRAND_COLORS.goldenYellowGlow,
    alignItems: 'center',
    justifyContent: 'center',
  },
  title: {
    color: SURFACE_DARK.textPrimary,
    fontSize: TYPOGRAPHY.titleMd.fontSize,
    fontWeight: '900',
  },
  subtitle: {
    color: SURFACE_DARK.textMuted,
    fontSize: TYPOGRAPHY.captionMin.fontSize,
    lineHeight: 16,
    marginTop: 2,
  },
  closeBtn: {
    width: 36,
    height: 36,
    borderRadius: RADII.full,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: SURFACE_DARK.surface2,
  },
  body: { padding: SPACING.lg, paddingBottom: SPACING.xxxl },
  sectionLabel: {
    color: SURFACE_DARK.textSecondary,
    fontSize: TYPOGRAPHY.captionMin.fontSize,
    fontWeight: '800',
    letterSpacing: 0.6,
    textTransform: 'uppercase',
    marginBottom: SPACING.sm,
    marginTop: SPACING.sm,
  },
  typeGrid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: SPACING.sm,
    marginBottom: SPACING.sm,
  },
  typeChip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 7,
    borderWidth: 1,
    borderColor: SURFACE_DARK.border,
    backgroundColor: SURFACE_DARK.surface1,
    borderRadius: RADII.full,
    paddingHorizontal: 14,
    paddingVertical: 10,
  },
  typeChipActive: {
    borderColor: BRAND_COLORS.goldenYellow,
    backgroundColor: BRAND_COLORS.goldenYellowGlow,
  },
  typeText: {
    color: SURFACE_DARK.textSecondary,
    fontSize: TYPOGRAPHY.bodySm.fontSize,
    fontWeight: '700',
  },
  typeTextActive: { color: SURFACE_DARK.brandOnDark },
  noteInput: {
    color: SURFACE_DARK.textPrimary,
    backgroundColor: SURFACE_DARK.surface1,
    borderColor: SURFACE_DARK.border,
    borderWidth: 1,
    borderRadius: RADII.md,
    padding: SPACING.md,
    minHeight: 88,
    textAlignVertical: 'top',
    fontSize: TYPOGRAPHY.bodyMd.fontSize,
    marginBottom: SPACING.sm,
  },
  summaryCard: {
    flexDirection: 'row',
    gap: 7,
    backgroundColor: SURFACE_DARK.surface1,
    borderRadius: RADII.md,
    padding: SPACING.sm,
    alignItems: 'flex-start',
    marginBottom: SPACING.md,
  },
  summaryText: {
    flex: 1,
    color: SURFACE_DARK.textMuted,
    fontSize: TYPOGRAPHY.captionMin.fontSize,
    lineHeight: 16,
  },
  sendBtn: {
    backgroundColor: BRAND_COLORS.goldenYellow,
    borderRadius: RADII.lg,
    paddingVertical: 16,
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: SPACING.sm,
  },
  sendText: {
    color: BRAND_COLORS.charcoalBlack,
    fontSize: TYPOGRAPHY.titleMd.fontSize,
    fontWeight: '900',
    letterSpacing: 0.3,
  },
  callBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
    borderWidth: 1,
    borderColor: BRAND_COLORS.goldBorder,
    borderRadius: RADII.lg,
    paddingVertical: 14,
    marginBottom: SPACING.sm,
  },
  callText: {
    color: SURFACE_DARK.brandOnDark,
    fontSize: TYPOGRAPHY.bodyMd.fontSize,
    fontWeight: '800',
  },
  callMuted: {
    flex: 1,
    color: SURFACE_DARK.textSecondary,
    fontSize: TYPOGRAPHY.captionMin.fontSize,
    lineHeight: 16,
  },
  cancelBtn: { alignItems: 'center', paddingVertical: 12 },
  cancelText: {
    color: SURFACE_DARK.textMuted,
    fontSize: TYPOGRAPHY.bodySm.fontSize,
    fontWeight: '700',
  },
  resultCard: {
    borderWidth: 1,
    backgroundColor: SURFACE_DARK.surface1,
    borderRadius: RADII.lg,
    padding: SPACING.xl,
    alignItems: 'center',
    gap: SPACING.sm,
    marginTop: SPACING.md,
    marginBottom: SPACING.md,
  },
  resultTitle: {
    color: SURFACE_DARK.textPrimary,
    fontSize: TYPOGRAPHY.titleMd.fontSize,
    fontWeight: '900',
    textAlign: 'center',
  },
  resultFact: {
    color: SURFACE_DARK.textSecondary,
    fontSize: TYPOGRAPHY.bodySm.fontSize,
    lineHeight: 20,
    textAlign: 'center',
  },
  ticketPill: {
    backgroundColor: BRAND_COLORS.goldenYellowGlow,
    borderRadius: RADII.full,
    paddingHorizontal: 12,
    paddingVertical: 6,
  },
  ticketText: {
    color: SURFACE_DARK.brandOnDark,
    fontSize: TYPOGRAPHY.captionMin.fontSize,
    fontWeight: '900',
    letterSpacing: 0.4,
  },
  doneBtn: {
    backgroundColor: SURFACE_DARK.surface2,
    borderRadius: RADII.lg,
    paddingVertical: 14,
    alignItems: 'center',
  },
  doneText: {
    color: SURFACE_DARK.textPrimary,
    fontSize: TYPOGRAPHY.bodyMd.fontSize,
    fontWeight: '800',
  },
});
