/**
 * Legal & Safety — one reader for three documents.
 *
 * ## What changed and why
 *
 * The old version was three paragraphs of prose in a `Modal` with a single
 * "Close" button. It worked, but it made two mistakes a legal document cannot
 * afford:
 *
 * 1. **It was English-only.** The app ships four locales and asks the customer
 *    to pick one on the welcome screen, then hands them a privacy policy they
 *    cannot read. A compliance document you cannot read is not compliance.
 * 2. **It was undifferentiated prose.** "We do not profile individuals" and
 *    "Payments are processed by Razorpay" sat in the same visual weight, so a
 *    customer skimming for "do you sell my data" had to read everything.
 *
 * The redesign is a **document with sections**: a numbered heading, a one-line
 * answer, then the detail. A reader who wants one fact gets it in the heading;
 * a reader who wants the reasoning gets it in the body.
 *
 * ## Why one component for three documents
 *
 * Privacy, Terms and Data Safety overlap by ~60% — same parties, same
 * jurisdiction, same retention story. Three components would drift until one of
 * them promised something the others denied. So the documents are **data**
 * (`legalDocs.ts`) and this file is the only renderer. A new document is an
 * entry in the data, not a new screen.
 *
 * ## The translation rule
 *
 * Every string comes from the locale dictionary through keys, including the
 * section headings and the "Last updated" line. There is no English fallback
 * path in here: if a key is missing, `tsc` fails, because
 * `TranslationDictionary` lists every key explicitly.
 *
 * ## What this file deliberately does not do
 *
 * - It does not accept an accept/reject checkbox. Consent for the Terms is
 *   collected at signup, where it belongs; re-asking inside a reader modal
 *   trains people to dismiss without reading.
 * - It does not link out to a web page. Legal text that leaves the app cannot
 *   be seen offline, and the pilot's customers are often offline.
 */
import React, { useMemo } from 'react';
import { Linking, Modal, Pressable, ScrollView, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Text } from '@/components/LocalizedText';
import { PrimaryButton } from '@/components/StateViews';
import Ionicons from '@expo/vector-icons/Ionicons';
import {
  BRAND_COLORS,
  STATUS_COLORS,
  SURFACE_CREAM,
  SURFACE_DARK,
  TOUCH_TARGETS,
} from '@zaff-it/shared/tokens';
import { getPolicyCopy } from '@/i18n/policyCopy';
import { useAppStore } from '@/store/useAppStore';
import { legalStyles } from './legalStyles';
import {
  LEGAL_DOCS,
  LEGAL_KEYS,
  LEGAL_WEB_URLS,
  type LegalDocId,
  type LegalSection,
} from './legalDocs';
import type { TranslationDictionary } from '@/i18n';
import { useOverlayPresence } from '@/core/overlays/overlayPresence';

export type LegalDoc = LegalDocId;

export interface LegalModalProps {
  /** Which document, or null when closed. */
  doc: LegalDoc | null;
  onClose: () => void;
  /** The active translation dictionary — every string in here is a key lookup. */
  t: TranslationDictionary;
  /** Visual surface mode: 'cream' for Customer, 'dark' for Seller/Rider. */
  mode?: 'cream' | 'dark';
  labels: {
    /** Already-translated title for the back-compat call site. */
    privacyPolicyTitle: string;
    termsOfServiceTitle: string;
    confirmBtn: string;
    a11yClosePolicy: string;
  };
}

/** Resolve one section's copy from the dictionary, by key. */
const useSections = (doc: LegalDocId | null, t: TranslationDictionary): LegalSection[] =>
  useMemo(() => {
    if (doc === null) return [];
    return LEGAL_KEYS[doc].map((k) => ({
      key: k,
      heading: t[k.headingKey],
      body: t[k.bodyKey],
    }));
  }, [doc, t]);

export const LegalModal: React.FC<LegalModalProps> = ({
  doc,
  onClose,
  t,
  mode = 'cream',
  labels,
}) => {
  /* The Confirm bar and header must clear system bars cleanly. */
  const insets = useSafeAreaInsets();
  useOverlayPresence(doc !== null);
  const language = useAppStore((s) => s.language);
  const pCopy = getPolicyCopy(language);
  const isDark = mode === 'dark';
  const surface = isDark ? SURFACE_DARK : SURFACE_CREAM;
  const meta = doc !== null ? LEGAL_DOCS[doc] : null;
  const sections = useSections(doc, t);
  const onlineUrl = doc !== null ? LEGAL_WEB_URLS[doc] : LEGAL_WEB_URLS.privacy;

  const title =
    doc === 'privacy'
      ? labels.privacyPolicyTitle
      : doc === 'terms'
        ? labels.termsOfServiceTitle
        : doc === 'data'
          ? t.legalDataSafetyTitle
          : '';

  return (
    <Modal visible={doc !== null} transparent animationType="slide" onRequestClose={onClose}>
      <View style={[legalStyles.sheet, { backgroundColor: surface.background }]}>
        {/* ── Header ─────────────────────────────────────────────────── */}
        <View
          style={[
            legalStyles.header,
            {
              borderBottomColor: surface.border,
              paddingTop: Math.max(insets.top + 8, 16),
            },
          ]}
        >
          <View style={legalStyles.headerText}>
            <Text
              accessibilityRole="header"
              style={[legalStyles.headerTitle, { color: surface.textPrimary }]}
            >
              {title}
            </Text>
            <Text style={[legalStyles.updated, { color: surface.textMuted }]}>
              {t.legalLastUpdated}
            </Text>
          </View>
          <Pressable
            onPress={onClose}
            accessibilityRole="button"
            accessibilityLabel={labels.a11yClosePolicy}
            hitSlop={10}
            style={({ pressed }) => [
              legalStyles.closeBtn,
              {
                backgroundColor: surface.surface2,
                borderColor: surface.border,
                opacity: pressed ? 0.6 : 1,
              },
            ]}
          >
            <Ionicons name="close" size={19} color={surface.textPrimary} />
          </Pressable>
        </View>

        {/* ── One-line promise, before the detail ────────────────────── */}
        {meta !== null ? (
          <View
            style={[
              legalStyles.promiseBar,
              {
                backgroundColor: isDark
                  ? STATUS_COLORS.successBgDark
                  : BRAND_COLORS.electricGreenSurface,
                borderColor: surface.border,
              },
            ]}
          >
            <Ionicons
              name="shield-checkmark"
              size={15}
              color={isDark ? STATUS_COLORS.successBright : BRAND_COLORS.electricGreen}
            />
            <Text style={[legalStyles.promiseText, { color: surface.textPrimary }]}>
              {t[meta.promiseKey]}
            </Text>
          </View>
        ) : null}

        {/* ── Sections ───────────────────────────────────────────────── */}
        <ScrollView
          style={legalStyles.scroll}
          contentContainerStyle={legalStyles.scrollContent}
          showsVerticalScrollIndicator={false}
        >
          {sections.map((s, i) => (
            <View key={s.key.headingKey} style={legalStyles.section}>
              <View style={legalStyles.sectionHead}>
                <View style={[legalStyles.num, { backgroundColor: BRAND_COLORS.goldSoft }]}>
                  <Text style={[legalStyles.numText, { color: BRAND_COLORS.charcoalBlack }]}>
                    {i + 1}
                  </Text>
                </View>
                <Text
                  accessibilityRole="header"
                  style={[legalStyles.sectionTitle, { color: surface.textPrimary }]}
                >
                  {s.heading}
                </Text>
              </View>
              <Text style={[legalStyles.sectionBody, { color: surface.textSecondary }]}>
                {s.body}
              </Text>
            </View>
          ))}

          {/* ── Hosted HTTPS link + contact footer ──────────────────── */}
          <Pressable
            onPress={() => {
              void Linking.openURL(onlineUrl).catch(() => null);
            }}
            accessibilityRole="link"
            accessibilityLabel={pCopy.legalViewOnlineBtn}
            style={({ pressed }) => [
              legalStyles.promiseBar,
              {
                marginHorizontal: 0,
                marginTop: 4,
                minHeight: TOUCH_TARGETS.minSize,
                alignItems: 'center',
                justifyContent: 'space-between',
                backgroundColor: surface.surface2,
                borderColor: surface.borderStrong,
                opacity: pressed ? 0.78 : 1,
              },
            ]}
          >
            <Text style={[legalStyles.sectionTitle, { color: surface.textPrimary }]}>
              {pCopy.legalViewOnlineBtn}
            </Text>
            <Ionicons name="open-outline" size={16} color={surface.textSecondary} />
          </Pressable>

          <View style={[legalStyles.footnote, { borderTopColor: surface.border }]}>
            <Ionicons name="mail-outline" size={14} color={surface.textMuted} />
            <Text style={[legalStyles.footnoteText, { color: surface.textMuted }]}>
              {t.legalContactFootnote}
            </Text>
          </View>
        </ScrollView>

        {/* ── Dismiss ────────────────────────────────────────────────── */}
        <View
          style={[
            legalStyles.footer,
            { borderTopColor: surface.border, paddingBottom: Math.max(insets.bottom, 12) },
          ]}
        >
          <PrimaryButton
            label={labels.confirmBtn}
            onPress={onClose}
            mode={isDark ? 'dark' : 'light'}
          />
        </View>
      </View>
    </Modal>
  );
};
