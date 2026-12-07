/**
 * Legal document modals — Privacy Policy and Terms.
 *
 * Extracted from AccountComplianceScreen. The two documents share one shell and
 * differ only in body copy, so they are one component with a discriminant rather
 * than two near-identical files.
 *
 * The copy is plain-language on purpose and cites the DPDP Act 2023: it is what a
 * customer reads before trusting the app with an address and a phone number. It
 * is deliberately NOT in a CMS or a translation key — a compliance sentence
 * should change in review, not in a spreadsheet.
 */
import React from 'react';
import { Modal, Pressable, ScrollView, View } from 'react-native';
import { Text } from '@/components/LocalizedText';
import { PrimaryButton } from '@/components/StateViews';
import { SURFACE_CREAM } from '@zaff-it/shared/tokens';
import { styles } from './styles';

export type LegalDoc = 'privacy' | 'terms';

export interface LegalModalProps {
  /** Which document, or null when closed. */
  doc: LegalDoc | null;
  onClose: () => void;
  labels: {
    privacyPolicyTitle: string;
    termsOfServiceTitle: string;
    confirmBtn: string;
    a11yClosePolicy: string;
  };
}

export const LegalModal: React.FC<LegalModalProps> = ({ doc, onClose, labels }) => {
  const surface = SURFACE_CREAM;
  const isPrivacy = doc === 'privacy';

  return (
    <Modal visible={doc !== null} transparent animationType="fade" onRequestClose={onClose}>
      <Pressable
        style={[styles.modalScrim, { backgroundColor: surface.overlayScrim }]}
        onPress={onClose}
        accessibilityRole="button"
        accessibilityLabel={labels.a11yClosePolicy}
      >
        <View
          accessibilityRole="alert"
          accessibilityViewIsModal
          style={[
            styles.modalCard,
            { backgroundColor: surface.surface1, borderColor: surface.border },
          ]}
        >
          <Text style={[styles.modalTitle, { color: surface.textPrimary }]}>
            {isPrivacy ? labels.privacyPolicyTitle : labels.termsOfServiceTitle}
          </Text>
          <ScrollView style={styles.legalBody}>
            {isPrivacy ? (
              <>
                <Text style={[styles.legalText, { color: surface.textSecondary }]}>
                  Zaff-It keeps your data with you. Name, phone, delivery addresses and order
                  history are used only to provide the service.
                </Text>
                <Text style={[styles.legalText, { color: surface.textSecondary }]}>
                  We do not profile individuals. Wallet balance, ZaffID and referrals are linked to
                  your account and are removed or anonymised on deletion (DPDP Act 2023).
                </Text>
                <Text style={[styles.legalText, { color: surface.textSecondary }]}>
                  Payments are processed by Razorpay. Card details are never stored on our servers.
                </Text>
              </>
            ) : (
              <>
                <Text style={[styles.legalText, { color: surface.textSecondary }]}>
                  Zaff-It is a hyperlocal marketplace. Makrana stores list their own products and
                  remain responsible for quality and fulfilment.
                </Text>
                <Text style={[styles.legalText, { color: surface.textSecondary }]}>
                  After a store accepts an order, delivery takes 25–30 minutes depending on the
                  zone. The cancellation policy is on the order status page. Cash-on-delivery orders
                  require rider cash verification.
                </Text>
                <Text style={[styles.legalText, { color: surface.textSecondary }]}>
                  Z-Coins redeem at 10 coins = ₹1, up to 10% of an order excluding fees. Coins can
                  expire — see the Wallet screen.
                </Text>
              </>
            )}
          </ScrollView>
          <PrimaryButton label={labels.confirmBtn} onPress={onClose} mode="light" />
        </View>
      </Pressable>
    </Modal>
  );
};
