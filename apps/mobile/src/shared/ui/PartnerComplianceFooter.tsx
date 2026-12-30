/**
 * Shared legal, privacy, support, and in-app account deletion footer strip for
 * standalone Seller and Rider variants (and pre-onboarding / application screens).
 *
 * Ensures every APK submitted to Google Play exposes in-app Privacy Policy,
 * Terms of Service, Data Safety, online links, Support Desk, and immediate
 * Account Deletion (when signed in).
 */
import React, { useState } from 'react';
import { Linking, Pressable, StyleSheet, View } from 'react-native';
import Ionicons from '@expo/vector-icons/Ionicons';
import {
  BRAND_COLORS,
  RADII,
  SPACING,
  STATUS_COLORS,
  SURFACE_CREAM,
  SURFACE_DARK,
  TOUCH_TARGETS,
  TYPOGRAPHY,
} from '@zaff-it/shared/tokens';
import { Text } from '@/components/LocalizedText';
import { getTranslation } from '@/i18n';
import { getPolicyCopy } from '@/i18n/policyCopy';
import { useAppStore } from '@/store/useAppStore';
import { useAccountDeletion } from '@/shared/hooks/useAccountDeletion';
import { DeleteAccountModal } from '@/screens/customer/account/DeleteAccountModal';
import { LegalModal, type LegalDoc } from '@/screens/customer/account/LegalModal';
import { LEGAL_WEB_URLS } from '@/screens/customer/account/legalDocs';

export interface PartnerComplianceFooterProps {
  mode?: 'dark' | 'cream';
  showDeleteAccount?: boolean;
}

export const PartnerComplianceFooter: React.FC<PartnerComplianceFooterProps> = ({
  mode = 'dark',
  showDeleteAccount = true,
}) => {
  const language = useAppStore((s) => s.language);
  const userId = useAppStore((s) => s.userId);
  const t = getTranslation(language);
  const pCopy = getPolicyCopy(language);
  const isDark = mode === 'dark';
  const surface = isDark ? SURFACE_DARK : SURFACE_CREAM;

  const [doc, setDoc] = useState<LegalDoc | null>(null);
  const deletion = useAccountDeletion();

  const canDelete = showDeleteAccount && userId !== null;
  const linkColor = isDark ? SURFACE_DARK.brandOnDark : surface.textPrimary;

  return (
    <View
      style={[
        styles.card,
        {
          backgroundColor: surface.surface1,
          borderColor: surface.border,
        },
      ]}
    >
      <View style={styles.headerRow}>
        <Ionicons
          name="shield-checkmark-outline"
          size={16}
          color={isDark ? BRAND_COLORS.goldenYellow : surface.textPrimary}
        />
        <Text style={[styles.title, { color: surface.textPrimary }]}>
          {pCopy.partnerComplianceTitle}
        </Text>
      </View>

      <View style={styles.linksGrid}>
        <Pressable
          onPress={() => setDoc('privacy')}
          accessibilityRole="button"
          accessibilityLabel={pCopy.partnerPrivacyLink}
          style={({ pressed }) => [
            styles.linkPill,
            {
              backgroundColor: surface.surface2,
              borderColor: surface.borderStrong,
              opacity: pressed ? 0.72 : 1,
            },
          ]}
        >
          <Text style={[styles.linkText, { color: linkColor }]}>{pCopy.partnerPrivacyLink}</Text>
        </Pressable>

        <Pressable
          onPress={() => setDoc('terms')}
          accessibilityRole="button"
          accessibilityLabel={pCopy.partnerTermsLink}
          style={({ pressed }) => [
            styles.linkPill,
            {
              backgroundColor: surface.surface2,
              borderColor: surface.borderStrong,
              opacity: pressed ? 0.72 : 1,
            },
          ]}
        >
          <Text style={[styles.linkText, { color: linkColor }]}>{pCopy.partnerTermsLink}</Text>
        </Pressable>

        <Pressable
          onPress={() => setDoc('data')}
          accessibilityRole="button"
          accessibilityLabel={pCopy.partnerDataSafetyLink}
          style={({ pressed }) => [
            styles.linkPill,
            {
              backgroundColor: surface.surface2,
              borderColor: surface.borderStrong,
              opacity: pressed ? 0.72 : 1,
            },
          ]}
        >
          <Text style={[styles.linkText, { color: linkColor }]}>{pCopy.partnerDataSafetyLink}</Text>
        </Pressable>

        <Pressable
          onPress={() => {
            void Linking.openURL(LEGAL_WEB_URLS.support).catch(() => null);
          }}
          accessibilityRole="link"
          accessibilityLabel={pCopy.partnerSupportLink}
          style={({ pressed }) => [
            styles.linkPill,
            {
              backgroundColor: surface.surface2,
              borderColor: surface.borderStrong,
              opacity: pressed ? 0.72 : 1,
            },
          ]}
        >
          <Text style={[styles.linkText, { color: linkColor }]}>{pCopy.partnerSupportLink}</Text>
          <Ionicons name="open-outline" size={13} color={surface.textMuted} />
        </Pressable>
      </View>

      {canDelete ? (
        <View style={[styles.deleteBlock, { borderTopColor: surface.border }]}>
          <Text style={[styles.hint, { color: surface.textMuted }]}>
            {pCopy.partnerDeleteAccountHint}
          </Text>
          {deletion.errorMsg ? (
            <Text
              style={[
                styles.errorText,
                { color: isDark ? STATUS_COLORS.errorBright : STATUS_COLORS.error },
              ]}
            >
              {deletion.errorMsg}
            </Text>
          ) : null}
          <Pressable
            onPress={deletion.openModal}
            accessibilityRole="button"
            accessibilityLabel={pCopy.partnerDeleteAccountBtn}
            style={({ pressed }) => [
              styles.deleteBtn,
              {
                borderColor: isDark ? STATUS_COLORS.errorBright : STATUS_COLORS.error,
                opacity: pressed ? 0.75 : 1,
              },
            ]}
          >
            <Ionicons
              name="trash-outline"
              size={15}
              color={isDark ? STATUS_COLORS.errorBright : STATUS_COLORS.error}
            />
            <Text
              style={[
                styles.deleteText,
                { color: isDark ? STATUS_COLORS.errorBright : STATUS_COLORS.error },
              ]}
            >
              {pCopy.partnerDeleteAccountBtn}
            </Text>
          </Pressable>
        </View>
      ) : null}

      <LegalModal
        doc={doc}
        onClose={() => setDoc(null)}
        t={t}
        mode={mode}
        labels={{
          privacyPolicyTitle: pCopy.partnerPrivacyLink,
          termsOfServiceTitle: pCopy.partnerTermsLink,
          confirmBtn: t.confirmBtn,
          a11yClosePolicy: t.a11yClosePolicy,
        }}
      />

      <DeleteAccountModal
        visible={deletion.modalOpen}
        deleting={deletion.deleting}
        onCancel={deletion.closeModal}
        onConfirm={() => {
          void deletion.confirmDelete();
        }}
        mode={mode}
        errorMsg={deletion.errorMsg}
        labels={{
          deleteAccountTitle: pCopy.partnerDeleteTitle,
          cancelBtn: t.cancelBtn,
          deleteAccountConfirmBtn: pCopy.partnerDeleteConfirmBtn,
          a11yCloseScrim: t.a11yCloseWithoutDeleting,
          a11yCancel: t.a11yCancelDeleteAccount,
          a11yConfirm: t.a11yConfirmDeleteAccount,
        }}
      />
    </View>
  );
};

const styles = StyleSheet.create({
  card: {
    borderRadius: RADII.lg,
    borderWidth: 1,
    padding: SPACING.md,
    gap: SPACING.sm,
  },
  headerRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: SPACING.xs,
  },
  title: {
    ...TYPOGRAPHY.labelLg,
    fontWeight: '800',
  },
  linksGrid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: SPACING.xs,
  },
  linkPill: {
    minHeight: TOUCH_TARGETS.minSize,
    paddingHorizontal: SPACING.sm,
    borderRadius: RADII.md,
    borderWidth: 1,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
  },
  linkText: {
    ...TYPOGRAPHY.labelMd,
    fontWeight: '700',
  },
  deleteBlock: {
    borderTopWidth: StyleSheet.hairlineWidth,
    paddingTop: SPACING.sm,
    gap: SPACING.xs,
  },
  hint: {
    ...TYPOGRAPHY.captionMin,
  },
  errorText: {
    ...TYPOGRAPHY.captionMin,
    fontWeight: '700',
  },
  deleteBtn: {
    minHeight: TOUCH_TARGETS.minSize,
    borderRadius: RADII.md,
    borderWidth: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: SPACING.xs,
    paddingHorizontal: SPACING.md,
  },
  deleteText: {
    ...TYPOGRAPHY.labelMd,
    fontWeight: '800',
  },
});
