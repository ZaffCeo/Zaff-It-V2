/**
 * Support-ticket modal — extracted from OrdersAndSupportScreen.
 *
 * The form state already lived in `useSupportTicket`; the 118 lines of JSX that
 * rendered it did not belong in a file whose job is the order list. The hook is
 * passed straight through, so this component owns no state of its own and cannot
 * drift from the validation the hook enforces.
 */
import React from 'react';
import { Modal, Pressable, ScrollView, View } from 'react-native';
import { Text, TextInput } from '@/components/LocalizedText';
import { SafeAreaView } from 'react-native-safe-area-context';
import Ionicons from '@expo/vector-icons/Ionicons';
import { PrimaryButton } from '@/components/StateViews';
import { BRAND_COLORS, SURFACE_CREAM } from '@zaff-it/shared/tokens';
import type {
  SupportTicketState,
  TicketCategory,
} from '@/features/customer/hooks/useSupportTicket';
import { styles } from './styles';

/**
 * The categories a customer can pick, with the labels they read. This is
 * presentation, so it lives with the JSX that renders it — the hook only needs
 * to know the `TicketCategory` union its validator checks.
 */
const TICKET_CATEGORIES: ReadonlyArray<{ id: TicketCategory; label: string }> = [
  { id: 'order_issue', label: 'Order Issue' },
  { id: 'missing_item', label: 'Missing Item' },
  { id: 'payment_refund', label: 'Payment / Refund' },
  { id: 'delivery_delay', label: 'Delivery Delay' },
  { id: 'other', label: 'Other' },
];

export interface SupportTicketModalProps {
  /** The `useSupportTicket` return value, passed through unchanged. */
  state: SupportTicketState;
}

export const SupportTicketModal: React.FC<SupportTicketModalProps> = ({ state }) => {
  const supportTicket = state;
  const surface = SURFACE_CREAM;

  return (
    <Modal
      visible={supportTicket.modalOpen}
      animationType="slide"
      onRequestClose={() => supportTicket.close()}
    >
      <SafeAreaView
        style={[styles.safe, { backgroundColor: surface.background }]}
        edges={['top', 'bottom', 'left', 'right']}
      >
        <View style={[styles.header, { borderBottomColor: surface.border }]}>
          <View style={styles.headerRow}>
            <Text style={[styles.headerTitle, { color: surface.textPrimary, flex: 1 }]}>
              Create Support Ticket
            </Text>
            <Pressable
              onPress={() => supportTicket.close()}
              accessibilityRole="button"
              accessibilityLabel="Close support ticket modal"
              style={[styles.iconBtn, { borderColor: surface.border }]}
            >
              <Ionicons name="close" size={22} color={surface.textPrimary} />
            </Pressable>
          </View>
        </View>

        <ScrollView contentContainerStyle={styles.scrollContent}>
          <View
            style={[
              styles.card,
              { backgroundColor: surface.surface1, borderColor: surface.border },
            ]}
          >
            <Text style={[styles.sectionLabel, { color: surface.textPrimary }]}>
              Issue Category
            </Text>
            <View style={styles.chipWrap}>
              {TICKET_CATEGORIES.map((cat) => {
                const selected = supportTicket.category === cat.id;
                return (
                  <Pressable
                    key={cat.id}
                    onPress={() => supportTicket.setCategory(cat.id)}
                    accessibilityRole="radio"
                    accessibilityState={{ checked: selected }}
                    style={[
                      styles.catChip,
                      {
                        backgroundColor: selected ? BRAND_COLORS.goldenYellow : surface.surface2,
                        borderColor: selected ? BRAND_COLORS.goldenYellowPressed : surface.border,
                      },
                    ]}
                  >
                    <Text
                      style={[
                        styles.catChipText,
                        {
                          color: selected ? BRAND_COLORS.charcoalBlack : surface.textPrimary,
                        },
                      ]}
                    >
                      {cat.label}
                    </Text>
                  </Pressable>
                );
              })}
            </View>

            <TextInput
              value={supportTicket.subject}
              onChangeText={supportTicket.setSubject}
              placeholder="Subject (e.g. Missing item in my order)"
              placeholderTextColor={surface.textMuted}
              style={[
                styles.input,
                {
                  backgroundColor: surface.surface2,
                  borderColor: surface.border,
                  color: surface.textPrimary,
                },
              ]}
            />
            <TextInput
              value={supportTicket.description}
              onChangeText={supportTicket.setDescription}
              placeholder="Describe what happened so our Makrana team can help quickly..."
              placeholderTextColor={surface.textMuted}
              multiline
              numberOfLines={4}
              textAlignVertical="top"
              style={[
                styles.textArea,
                {
                  backgroundColor: surface.surface2,
                  borderColor: surface.border,
                  color: surface.textPrimary,
                },
              ]}
            />
          </View>

          <PrimaryButton
            label="Submit Support Ticket"
            onPress={supportTicket.submit}
            loading={supportTicket.submitting}
            variant="success"
            icon="send-outline"
            mode="light"
          />
        </ScrollView>
      </SafeAreaView>
    </Modal>
  );
};
