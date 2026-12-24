/**
 * ParchiSheet — the "photo or list" modal: a receipt photo → OCR, a pasted list →
 * catalogue matches, matches → basket.
 *
 * ── WHY THIS IS ITS OWN FILE ───────────────────────────────────────────────
 * 256 lines inside `CustomerHomeScreen`, which was already carrying a feed, a
 * search engine, three modals and sixteen pieces of state. The state machine for
 * this flow was already extracted (see `features/home/hooks/useParchi.ts`); only
 * the markup lagged behind, which is the worst arrangement — logic in a hook,
 * presentation somewhere else, in a file too big to read.
 *
 * It is one self-contained flow, so it takes the hook's output as props and owns
 * nothing. Nothing here is Home-specific: the same sheet would work from the search
 * screen or a "your usual list" entry point.
 *
 * ── THE TWO INPUT MODES ARE ONE PROMISE ───────────────────────────────────
 * Text and photo are tabs, not separate features: a customer with a handwritten
 * list photographs it, and one with a WhatsApp forward pastes it. Both end in the
 * same match list, with the same steppers, and the same "Add N items" button —
 * which is why quantity lives on the match rows rather than on the input.
 */
import React, { useRef } from 'react';
import { useAppStore } from '@/store/useAppStore';
import { getSpeechRecognition } from '@/core/voice/speechRecognition';
import { translateTemplate } from '@/i18n/phrases';
import { Modal, Pressable, ScrollView, View } from 'react-native';
import { Text, TextInput } from '@/components/LocalizedText';
import Ionicons from '@expo/vector-icons/Ionicons';
import { BRAND_COLORS, STATUS_COLORS, SURFACE_CREAM } from '@zaff-it/shared/tokens';
import { formatPaise } from '@/store/useAppStore';
import { getTranslation } from '@/i18n';
import { styles } from '@/features/home/homeStyles';
import type { ParchiMatch } from '@/features/home/hooks/useParchi';
import { useOverlayPresence } from '@/core/overlays/overlayPresence';

type ProcT = ReturnType<typeof getTranslation>;

/**
 * The green used for "we can act on this" in the sheet: the scan icon, the camera
 * button, and the mic while listening. The original used `#16A34A`, a shade that
 * exists nowhere in the token file; the app's green is `electricGreen`, so the
 * sheet now matches the rest of the product.
 */
const SCAN_GREEN = BRAND_COLORS.electricGreen;

export interface ParchiSheetProps {
  open: boolean;
  onClose: () => void;
  tab: 'text' | 'photo';
  setTab: (tab: 'text' | 'photo') => void;
  text: string;
  setText: (text: string) => void;
  note: string | null;
  setNote: (note: string | null) => void;
  parsing: boolean;
  matches: ParchiMatch[];
  ocrBusy: boolean;
  voiceListening: boolean;
  pickAndOcr: (fromCamera: boolean) => Promise<void> | void;
  onParse: () => void;
  bumpQty: (idx: number, delta: number) => void;
  addMatchesToCart: () => void;
  startVoice: (onHeard: (s: string) => void, onMessage: (m: string) => void) => void;
  t: ProcT;
}

export const ParchiSheet: React.FC<ParchiSheetProps> = ({
  open,
  onClose,
  tab,
  setTab,
  text,
  setText,
  note,
  setNote,
  parsing,
  matches,
  ocrBusy,
  voiceListening,
  pickAndOcr,
  onParse,
  bumpQty,
  addMatchesToCart,
  startVoice,
  t,
}) => {
  const language = useAppStore((s) => s.language);
  /* The sheet is handed a `t` for its long copy; the short labels on its controls were
   * still English. One dictionary, read once. */
  const tr = getTranslation(language);
  useOverlayPresence(open);
  const inputRef = useRef<TextInput | null>(null);
  const surface = SURFACE_CREAM;

  return (
    <Modal visible={open} transparent animationType="slide" onRequestClose={onClose}>
      <Pressable
        style={styles.modalOverlay}
        onPress={onClose}
        accessibilityRole="button"
        accessibilityLabel={tr.parchiCloseA11y}
      >
        <Pressable
          style={[styles.modalSheet, { backgroundColor: surface.canvasLowest }]}
          onPress={(e) => e.stopPropagation()}
        >
          <View style={styles.modalGrabber} />

          <View style={styles.parchiModalHeader}>
            <View
              style={[
                styles.parchiModalIcon,
                { backgroundColor: BRAND_COLORS.electricGreenSurface },
              ]}
            >
              <Ionicons name="receipt-outline" size={22} color={SCAN_GREEN} />
            </View>
            <View style={{ flex: 1 }}>
              <Text style={[styles.modalTitle, { color: surface.textPrimary }]}>
                {t.homePhotoOrList}
              </Text>
              <Text style={[styles.modalSubtitle, { color: surface.textMuted }]}>
                {t.homeParchiInputHint}
              </Text>
            </View>
          </View>

          {/* Mode tabs — Text / Photo OCR */}
          <View style={styles.parchiTabsRow}>
            <Pressable
              onPress={() => setTab('text')}
              accessibilityRole="button"
              accessibilityState={{ selected: tab === 'text' }}
              style={[
                styles.parchiTabChip,
                {
                  backgroundColor: tab === 'text' ? BRAND_COLORS.charcoalBlack : surface.surface2,
                  borderColor: surface.border,
                },
              ]}
            >
              <Ionicons
                name="chatbubble-ellipses-outline"
                size={14}
                color={tab === 'text' ? BRAND_COLORS.goldenYellow : surface.textSecondary}
              />
              <Text
                style={[
                  styles.parchiTabText,
                  { color: tab === 'text' ? BRAND_COLORS.goldenYellow : surface.textPrimary },
                ]}
              >
                {t.homeParchiTabText}
              </Text>
            </Pressable>
            <Pressable
              onPress={() => setTab('photo')}
              accessibilityRole="button"
              accessibilityState={{ selected: tab === 'photo' }}
              style={[
                styles.parchiTabChip,
                {
                  backgroundColor: tab === 'photo' ? BRAND_COLORS.charcoalBlack : surface.surface2,
                  borderColor: surface.border,
                },
              ]}
            >
              <Ionicons
                name="camera-outline"
                size={14}
                color={tab === 'photo' ? BRAND_COLORS.goldenYellow : surface.textSecondary}
              />
              <Text
                style={[
                  styles.parchiTabText,
                  { color: tab === 'photo' ? BRAND_COLORS.goldenYellow : surface.textPrimary },
                ]}
              >
                {t.homeParchiTabPhoto}
              </Text>
            </Pressable>
          </View>

          {tab === 'photo' ? (
            <View
              style={[
                styles.parchiPhotoBox,
                { backgroundColor: surface.surface1, borderColor: surface.border },
              ]}
            >
              <Ionicons name="scan-outline" size={26} color={SCAN_GREEN} />
              <Text style={[styles.parchiPhotoTitle, { color: surface.textPrimary }]}>
                {t.homeParchiIntro}
              </Text>
              <Text style={[styles.parchiPhotoSub, { color: surface.textMuted }]}>
                {t.homeParchiOcrNote}
              </Text>
              <View style={styles.parchiPhotoBtnRow}>
                <Pressable
                  onPress={() => void pickAndOcr(true)}
                  disabled={ocrBusy}
                  style={[
                    styles.parchiPhotoBtn,
                    { backgroundColor: SCAN_GREEN, opacity: ocrBusy ? 0.5 : 1 },
                  ]}
                  accessibilityRole="button"
                  accessibilityLabel={tr.parchiScanA11y}
                >
                  <Ionicons name="camera-outline" size={15} color={BRAND_COLORS.pureWhite} />
                  <Text style={[styles.parchiPhotoBtnText, { color: BRAND_COLORS.pureWhite }]}>
                    Camera
                  </Text>
                </Pressable>
                <Pressable
                  onPress={() => void pickAndOcr(false)}
                  disabled={ocrBusy}
                  style={[
                    styles.parchiPhotoBtn,
                    { backgroundColor: surface.surface3, opacity: ocrBusy ? 0.5 : 1 },
                  ]}
                  accessibilityRole="button"
                  accessibilityLabel={tr.parchiGalleryA11y}
                >
                  <Ionicons name="images-outline" size={15} color={surface.textPrimary} />
                  <Text style={[styles.parchiPhotoBtnText, { color: surface.textPrimary }]}>
                    Gallery
                  </Text>
                </Pressable>
              </View>
              {/* The promise is the code's promise, not ours: `parchi-ocr` writes
                  nothing and `useParchi` keeps the base64 in memory. The test that
                  guards this sentence reads the edge function. */}
              <Text style={[styles.parchiPhotoSub, { color: surface.textMuted }]}>
                {t.homeParchiPhonePrivacy}
              </Text>
              {ocrBusy && (
                <View style={styles.ocrBusyRow}>
                  <Text style={[styles.ocrBusyText, { color: surface.textSecondary }]}>
                    Reading your list…
                  </Text>
                </View>
              )}
            </View>
          ) : (
            <View>
              <TextInput
                ref={inputRef}
                value={text}
                onChangeText={setText}
                multiline
                numberOfLines={5}
                placeholder={'e.g.\nDoodh 2 litre\nAtta 5kg\nParle-G\nNamak'}
                placeholderTextColor={surface.textMuted}
                style={[
                  styles.parchiInput,
                  {
                    backgroundColor: surface.surface1,
                    borderColor: surface.border,
                    color: surface.textPrimary,
                  },
                ]}
              />
              <Pressable
                onPress={() => {
                  // Native has no SpeechRecognition: the phone keyboard's own mic does
                  // the voice typing, so open the keyboard and say so.
                  if (!getSpeechRecognition()) {
                    inputRef.current?.focus();
                    setNote(tr.voiceKeyboardHint);
                    return;
                  }
                  startVoice(
                    (heard) => setText(text ? `${text}\n${heard}` : heard),
                    (message) => setNote(message),
                  );
                }}
                accessibilityRole="button"
                accessibilityLabel={tr.parchiSpeakA11y}
                style={[
                  styles.parchiVoiceBtn,
                  { backgroundColor: surface.surface2, borderColor: surface.border },
                ]}
              >
                <Ionicons
                  name="mic-outline"
                  size={15}
                  color={voiceListening ? SCAN_GREEN : surface.textSecondary}
                />
                <Text style={[styles.parchiVoiceText, { color: surface.textSecondary }]}>
                  {voiceListening ? 'Listening… speak now' : 'Speak your list (mic)'}
                </Text>
              </Pressable>
            </View>
          )}

          {note ? (
            <View style={styles.parchiNoteBox}>
              <Ionicons
                name="information-circle"
                size={15}
                color={BRAND_COLORS.goldenYellowPressed}
              />
              <Text style={[styles.parchiNoteText, { color: surface.textSecondary }]}>{note}</Text>
            </View>
          ) : null}

          {matches.length > 0 ? (
            <ScrollView style={styles.parchiResults} showsVerticalScrollIndicator={false}>
              {matches.map((m, idx) => (
                <View
                  key={`${m.query}-${idx}`}
                  style={[
                    styles.parchiResultRow,
                    { backgroundColor: surface.surface1, borderColor: surface.border },
                  ]}
                >
                  <View style={{ flex: 1 }}>
                    <Text
                      style={[styles.parchiQueryText, { color: surface.textMuted }]}
                      numberOfLines={1}
                    >
                      {m.query}
                    </Text>
                    {m.row ? (
                      <>
                        <Text
                          style={[styles.parchiMatchName, { color: surface.textPrimary }]}
                          numberOfLines={1}
                        >
                          {m.row.name}
                        </Text>
                        <Text style={[styles.parchiMatchPrice, { color: surface.textMuted }]}>
                          {formatPaise(m.row.selling_price_paise)} · {m.row.store_name}
                        </Text>
                      </>
                    ) : (
                      <Text style={[styles.parchiNoMatch, { color: STATUS_COLORS.error }]}>
                        {t.homeNoMatches}
                      </Text>
                    )}
                  </View>
                  {m.row ? (
                    <View
                      style={[
                        styles.rowCardStepper,
                        { backgroundColor: BRAND_COLORS.goldenYellow },
                      ]}
                    >
                      <Pressable
                        onPress={() => bumpQty(idx, -1)}
                        accessibilityRole="button"
                        accessibilityLabel={translateTemplate('Decrease {x0}', language, {
                          x0: m.query,
                        })}
                        style={styles.rowCardStepBtn}
                      >
                        <Ionicons name="remove" size={13} color={BRAND_COLORS.charcoalBlack} />
                      </Pressable>
                      <Text style={styles.rowCardStepQty}>{m.qty}</Text>
                      <Pressable
                        onPress={() => bumpQty(idx, 1)}
                        accessibilityRole="button"
                        accessibilityLabel={translateTemplate('Add {x0}', language, {
                          x0: m.query,
                        })}
                        style={styles.rowCardStepBtn}
                      >
                        <Ionicons name="add" size={13} color={BRAND_COLORS.charcoalBlack} />
                      </Pressable>
                    </View>
                  ) : null}
                </View>
              ))}
            </ScrollView>
          ) : null}

          <View style={styles.parchiFooter}>
            <Pressable
              onPress={() => void onParse()}
              disabled={parsing}
              accessibilityRole="button"
              accessibilityLabel={tr.parchiMatch}
              style={({ pressed }) => [
                styles.parchiParseBtn,
                { opacity: parsing || text.trim().length === 0 ? 0.6 : pressed ? 0.9 : 1 },
              ]}
            >
              <Text style={styles.parchiParseText}>{parsing ? 'Matching…' : tr.parchiMatch}</Text>
            </Pressable>
            <Pressable
              onPress={addMatchesToCart}
              disabled={!matches.some((m) => m.row !== null && m.qty > 0)}
              accessibilityRole="button"
              accessibilityLabel={tr.parchiAddMatched}
              style={({ pressed }) => [
                styles.parchiAddAllBtn,
                {
                  opacity: matches.some((m) => m.row !== null && m.qty > 0)
                    ? pressed
                      ? 0.9
                      : 1
                    : 0.5,
                },
              ]}
            >
              <Ionicons name="bag-add-outline" size={15} color={BRAND_COLORS.charcoalBlack} />
              <Text style={styles.parchiAddAllText}>
                Add {matches.reduce((n, m) => (m.row && m.qty > 0 ? n + m.qty : n), 0)} items
              </Text>
            </Pressable>
          </View>
        </Pressable>
      </Pressable>
    </Modal>
  );
};
