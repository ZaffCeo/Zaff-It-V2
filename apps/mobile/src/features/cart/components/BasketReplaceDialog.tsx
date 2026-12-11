/**
 * "Items from another store" — the confirm a cross-shop add has to pass.
 *
 * ── WHY THIS EXISTS ─────────────────────────────────────────────────────────
 * One basket, one shop: adding an item from shop B while the basket holds shop
 * A's items cannot silently keep both (two sellers, two deliveries, one total
 * that lies) and cannot silently drop A (the customer chose those). So the add
 * stops and asks. That decision was written twice, by copy-and-paste, in
 * UniversalSearch and StoreDetail — same markup, same bug surface, two chances
 * to label one of the two scrims and forget the other.
 *
 * It is one component now, and the properties that were wrong by hand are
 * properties of the component:
 *
 *  - the scrim is `accessible={false}` but *named*: it is a dismiss target, not
 *    a control, so a screen reader must not offer it as a button;
 *  - the card swallows taps meant for the scrim and is likewise not a button;
 *  - Cancel is on the left and is the safe path; Replace says what it destroys.
 *
 * Colours arrive as props rather than being imported: the search screen runs on
 * the theme-aware surface, the store screen on the cream palette, and one of
 * them is dark. Copy is passed in already translated — this component holds no
 * sentence of its own.
 */
import React from 'react';
import { Modal, Pressable, StyleSheet, View } from 'react-native';

import { BRAND_COLORS, RADII, SPACING, TYPOGRAPHY } from '@zaff-it/shared/tokens';
import { Text } from '@/components/LocalizedText';

export interface BasketReplaceColors {
  /** Full-screen dim behind the card. */
  scrim: string;
  /** Card fill. */
  card: string;
  border: string;
  title: string;
  body: string;
  cancelText: string;
  /** Text inside the gold Replace button — must stay readable on gold. */
  confirmText: string;
}

interface Props {
  visible: boolean;
  title: string;
  body: string;
  cancelLabel: string;
  confirmLabel: string;
  /** Spoken label for Cancel when the visible word alone is ambiguous. */
  cancelA11y?: string;
  confirmA11y?: string;
  /** Spoken name of the dismiss target and of the card. */
  a11yDismiss: string;
  a11yDialog: string;
  colors: BasketReplaceColors;
  onCancel: () => void;
  onConfirm: () => void;
}

export const BasketReplaceDialog: React.FC<Props> = ({
  visible,
  title,
  body,
  cancelLabel,
  confirmLabel,
  cancelA11y,
  confirmA11y,
  a11yDismiss,
  a11yDialog,
  colors,
  onCancel,
  onConfirm,
}) => (
  <Modal visible={visible} transparent animationType="fade" onRequestClose={onCancel}>
    <Pressable
      style={[styles.scrim, { backgroundColor: colors.scrim }]}
      onPress={onCancel}
      /* A scrim, not a control: out of the reading order, but named, so an audit sees an
         explained element rather than an anonymous one. */
      accessible={false}
      accessibilityLabel={a11yDismiss}
    >
      <Pressable
        style={[styles.card, { backgroundColor: colors.card, borderColor: colors.border }]}
        onPress={() => undefined}
        /* The card swallows taps meant for the scrim; it is not a button, so it must not
           announce itself as one. */
        accessible={false}
        accessibilityLabel={a11yDialog}
      >
        <Text style={[styles.title, { color: colors.title }]}>{title}</Text>
        <Text style={[styles.body, { color: colors.body }]}>{body}</Text>
        <View style={styles.actions}>
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={cancelA11y ?? cancelLabel}
            onPress={onCancel}
            style={[styles.cancel, { borderColor: colors.border }]}
          >
            <Text style={{ color: colors.cancelText, fontWeight: '700' }}>{cancelLabel}</Text>
          </Pressable>
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={confirmA11y ?? confirmLabel}
            onPress={onConfirm}
            style={styles.confirm}
          >
            <Text style={{ color: colors.confirmText, fontWeight: '800' }}>{confirmLabel}</Text>
          </Pressable>
        </View>
      </Pressable>
    </Pressable>
  </Modal>
);

const styles = StyleSheet.create({
  scrim: { flex: 1, alignItems: 'center', justifyContent: 'center', padding: SPACING.xl },
  card: {
    width: '100%',
    maxWidth: 420,
    borderRadius: RADII.lg,
    borderWidth: 1,
    padding: SPACING.lg,
    gap: SPACING.sm,
  },
  title: { fontSize: TYPOGRAPHY.titleMd.fontSize, fontWeight: '800' },
  body: { fontSize: TYPOGRAPHY.bodyMd.fontSize, lineHeight: 21 },
  actions: { flexDirection: 'row', gap: SPACING.sm, marginTop: SPACING.sm },
  cancel: {
    flex: 1,
    borderWidth: 1,
    borderRadius: RADII.md,
    paddingVertical: 12,
    alignItems: 'center',
  },
  confirm: {
    flex: 1,
    borderRadius: RADII.md,
    paddingVertical: 12,
    alignItems: 'center',
    backgroundColor: BRAND_COLORS.goldenYellow,
  },
});
