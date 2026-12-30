/**
 * "Post a new job" — the customer half of the Services flow.
 *
 * Extracted from `ServicesScreen` in Pass 14 (structure rule 7: a screen renders
 * one screen; two `<Modal>` elements meant a whole sub-flow was living inside it).
 *
 * **State stays in the screen, not here.** The screen already owns `postCat`,
 * `postTitle`, `postDesc`, `posting` and `postErr` and passes them down, because
 * `submitJob()` needs them and lives with the quote-tracking list it feeds. This
 * component is a form: it renders fields and calls back. Moving the state in
 * would mean two owners of one transaction, which is the bug the split exists to
 * avoid, not create.
 *
 * The area line is read-only on purpose: a job's location comes from the
 * customer's delivery zone (`doc §15`), never from a text field they can type a
 * different address into.
 */
import React from 'react';
import { useAppStore } from '@/store/useAppStore';
import { translateTemplate } from '@/i18n/phrases';
import { getTranslation } from '@/i18n';
import { Text, TextInput } from '@/components/LocalizedText';
import { ActivityIndicator, Modal, Pressable, View } from 'react-native';
import Ionicons from '@expo/vector-icons/Ionicons';
import { brandAlpha, BRAND_COLORS } from '@zaff-it/shared/tokens';
import { styles } from './servicesStyles';
import type { ServiceCategory, SurfaceTokens } from './serviceTypes';
import { useOverlayPresence } from '@/core/overlays/overlayPresence';
import { UgcGuidelinesNote } from '@/features/ugc/UgcSafetyControls';

interface Props {
  visible: boolean;
  onClose: () => void;
  categories: readonly ServiceCategory[];
  category: string;
  onCategory: (key: string) => void;
  title: string;
  onTitle: (v: string) => void;
  desc: string;
  onDesc: (v: string) => void;
  /** Where the job will happen — the customer's service zone, not a form field. */
  areaLabel: string;
  submitting: boolean;
  error: string | null;
  onSubmit: () => void;
  surface: SurfaceTokens;
  dark: boolean;
}

export const PostJobModal: React.FC<Props> = ({
  visible,
  onClose,
  categories,
  category,
  onCategory,
  title,
  onTitle,
  desc,
  onDesc,
  areaLabel,
  submitting,
  error,
  onSubmit,
  surface,
  dark,
}) => {
  const language = useAppStore((s) => s.language);
  const t = getTranslation(language);
  useOverlayPresence(visible);
  return (
    <Modal visible={visible} animationType="slide" transparent onRequestClose={onClose}>
      <View style={styles.modalBackdrop}>
        <View
          style={[
            styles.modalCard,
            { backgroundColor: surface.surface1, borderColor: surface.border },
          ]}
        >
          <View style={styles.modalHeader}>
            <Text style={[styles.modalTitle, { color: surface.textPrimary }]}>
              {t.jobPostTitle}
            </Text>
            <Pressable
              onPress={onClose}
              accessibilityRole="button"
              accessibilityLabel={t.jobCloseA11y}
            >
              <Ionicons name="close" size={22} color={surface.textMuted} />
            </Pressable>
          </View>

          <Text style={[styles.fieldLabel, { color: surface.textMuted }]}>Category</Text>
          <View style={styles.catGrid}>
            {categories.map((c) => (
              <Pressable
                key={c.key}
                onPress={() => onCategory(c.key)}
                accessibilityRole="button"
                accessibilityLabel={translateTemplate('Category {x0}', language, { x0: c.label })}
                style={[
                  styles.catChip,
                  {
                    borderColor: category === c.key ? BRAND_COLORS.goldenYellow : surface.border,
                    backgroundColor:
                      category === c.key ? (dark ? brandAlpha(0.12) : '#FFF9E3') : 'transparent',
                  },
                ]}
              >
                <Ionicons
                  name={c.icon}
                  size={15}
                  color={category === c.key ? BRAND_COLORS.goldPressedText : surface.textMuted}
                />
                <Text
                  style={[
                    styles.catChipText,
                    {
                      color:
                        category === c.key ? BRAND_COLORS.goldPressedText : surface.textPrimary,
                    },
                  ]}
                >
                  {c.label}
                </Text>
              </Pressable>
            ))}
          </View>

          <Text style={[styles.fieldLabel, { color: surface.textMuted }]}>{t.jobWhatIsIt}</Text>
          <TextInput
            value={title}
            onChangeText={onTitle}
            placeholder="e.g. Ceiling fan not working — capacitor replacement"
            placeholderTextColor={surface.textMuted}
            style={[styles.input, { color: surface.textPrimary, borderColor: surface.border }]}
          />
          <Text style={[styles.fieldLabel, { color: surface.textMuted }]}>Detail (optional)</Text>
          <TextInput
            value={desc}
            onChangeText={onDesc}
            placeholder="e.g. Godown, after 5 pm today"
            placeholderTextColor={surface.textMuted}
            multiline
            style={[
              styles.input,
              styles.inputMulti,
              { color: surface.textPrimary, borderColor: surface.border },
            ]}
          />
          <View
            style={[
              styles.zoneNote,
              { backgroundColor: dark ? 'rgba(255,255,255,0.04)' : '#F6F7F9' },
            ]}
          >
            <Ionicons name="location-outline" size={13} color={surface.textMuted} />
            <Text style={[styles.zoneNoteText, { color: surface.textMuted }]}>
              Area: {areaLabel} (aapke zone se)
            </Text>
          </View>

          {!!error && <Text style={styles.postErr}>{error}</Text>}

          <UgcGuidelinesNote tone={dark ? 'dark' : 'cream'} />

          <Pressable
            onPress={onSubmit}
            disabled={submitting}
            accessibilityState={{ disabled: submitting, busy: submitting }}
            accessibilityRole="button"
            accessibilityLabel={t.jobSubmitA11y}
            style={[styles.submitBtn, submitting && { opacity: 0.6 }]}
          >
            {submitting ? (
              <ActivityIndicator size="small" color="#121416" />
            ) : (
              <>
                <Ionicons name="send" size={16} color="#121416" />
                <Text style={styles.submitBtnText}>{t.jobPostCta}</Text>
              </>
            )}
          </Pressable>
        </View>
      </View>
    </Modal>
  );
};
