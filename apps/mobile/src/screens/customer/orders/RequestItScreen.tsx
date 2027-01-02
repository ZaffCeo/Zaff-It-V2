/**
 * Request-It — Zaff-It custom/bulk product request (Stitch: request_it screens).
 *
 * Real flow: customer describes the item (bulk paani ki bottles, marble tools,
 * special kirana) → a support ticket (category 'request_it') is created and
 * the ops team procures it from the market.
 *
 * There is no local-only path. The old one showed a success screen with the
 * reference "DEMO-REQUEST" when the backend was unreachable, so a customer
 * believed an item had been requested that nobody would ever source. A failed
 * submit now says so, and a signed-out submit asks for sign-in.
 */
import React, { useEffect, useState } from 'react';
import {
  KeyboardAvoidingView,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  View,
} from 'react-native';
import { Text, TextInput } from '@/components/LocalizedText';
import { SafeAreaView } from 'react-native-safe-area-context';
import Ionicons from '@expo/vector-icons/Ionicons';
import { LinearGradient } from 'expo-linear-gradient';
import {
  BRAND_FAMILY,
  BRAND_COLORS,
  RADII,
  SPACING,
  STATUS_COLORS,
  SURFACE_CREAM,
  TYPOGRAPHY,
} from '@zaff-it/shared/tokens';
import { useAppStore } from '@/store/useAppStore';
import { getTranslation } from '@/i18n';
import { isSupabaseConfigured, supabase } from '@/core/api/supabase';
import type { CustomerStackParamList } from '@/navigation/types';
import type { NativeStackNavigationProp } from '@react-navigation/native-stack';
import { OFFLINE_MESSAGE } from '@/core/errors/userFacingErrors';

/**
 * Base64 → bytes for the presigned PUT.
 *
 * `fetch` needs a body, and React Native has no `atob`/`Buffer` guaranteed in the JS
 * runtime. The decode is a plain loop over `Uint8Array`: small (one photo), obvious,
 * and free of a new dependency on the upload path.
 */
function decodeBase64(b64: string): Uint8Array {
  const chars = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/';
  const clean = b64.replace(/=+$/, '');
  const out = new Uint8Array(Math.floor((clean.length * 3) / 4));
  let buffer = 0;
  let bits = 0;
  let index = 0;
  for (let i = 0; i < clean.length; i += 1) {
    const value = chars.indexOf(clean[i]);
    if (value < 0) continue;
    buffer = (buffer << 6) | value;
    bits += 6;
    if (bits >= 8) {
      bits -= 8;
      out[index] = (buffer >> bits) & 0xff;
      index += 1;
    }
  }
  return out.subarray(0, index);
}

interface RequestItScreenProps {
  navigation: NativeStackNavigationProp<CustomerStackParamList, 'RequestIt'>;
  route?: {
    params?: {
      initialRequest?: string;
      /**
       * A photo that belongs to the request — a prescription, a broken part, a
       * handwritten list. Base64, because the ticket queue reads text; a local
       * `file://` URI means nothing on the operator's side.
       */
      attachmentBase64?: string;
      attachmentName?: string;
    };
  };
}

type SubmitState =
  | { phase: 'idle' }
  | { phase: 'submitting' }
  | { phase: 'done'; ref: string }
  | { phase: 'error'; message: string };

export const RequestItScreen: React.FC<RequestItScreenProps> = ({ navigation, route }) => {
  const t = getTranslation(useAppStore((s) => s.language));
  const userId = useAppStore((s) => s.userId);
  const zone = useAppStore((s) => s.zone);
  const surface = SURFACE_CREAM;

  // W21: VIP Concierge quick-runs prefill the request text (route param).
  const [itemText, setItemText] = useState(route?.params?.initialRequest ?? '');
  const [budgetText, setBudgetText] = useState('');
  const [areaText, setAreaText] = useState(zone.city);
  const [state, setState] = useState<SubmitState>({ phase: 'idle' });
  /**
   * An attachment is a reference into uploads the operator can open, not the image
   * bytes: support tickets are text rows, and a 400 KB base64 blob in `description`
   * would be unreadable in the queue and unbounded in the database. The photo is
   * uploaded with the same R2 presigner the rest of the app uses and the ticket
   * carries the resulting object key.
   */
  const attachment = route?.params?.attachmentBase64;
  const attachmentName = route?.params?.attachmentName ?? 'attachment.jpg';
  const [attachmentKey, setAttachmentKey] = useState<string | null>(null);
  const [attachmentBusy, setAttachmentBusy] = useState(false);

  /**
   * Uploads the attached photo once, on mount, and keeps the object key.
   *
   * Failure is not fatal: the ticket still goes through without the photo, and the
   * customer is told so in the description rather than being left to assume it
   * arrived. Silent loss is the one outcome that is not allowed.
   */
  useEffect(() => {
    if (!attachment) return;
    let cancelled = false;
    setAttachmentBusy(true);
    void (async () => {
      try {
        const ext = attachmentName.toLowerCase().endsWith('.png') ? 'png' : 'jpg';
        // S-6: declare the exact size — it is signed into the presigned URL,
        // and R2 rejects the PUT if the bytes sent differ from it.
        const bytes = decodeBase64(attachment);
        const { data, error } = await supabase.functions.invoke('r2-presign-upload', {
          body: {
            purpose: 'customer_request_photo',
            content_type: `image/${ext}`,
            file_ext: ext,
            size_bytes: bytes.byteLength,
          },
        });
        const presign = data as { upload_url?: string; object_key?: string } | null;
        if (error || !presign?.upload_url || !presign.object_key)
          throw error ?? new Error('no url');
        const put = await fetch(presign.upload_url, {
          method: 'PUT',
          headers: { 'Content-Type': `image/${ext}`, 'Content-Length': String(bytes.byteLength) },
          body: bytes,
        });
        if (!put.ok) throw new Error(`upload ${put.status}`);
        if (!cancelled) setAttachmentKey(presign.object_key);
      } catch {
        if (!cancelled) setAttachmentKey(null);
      } finally {
        if (!cancelled) setAttachmentBusy(false);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [attachment, attachmentName]);

  const canSubmit = itemText.trim().length >= 10 && state.phase !== 'submitting';

  const submit = async () => {
    if (!canSubmit) return;
    setState({ phase: 'submitting' });

    const subject = `Request-It: ${itemText.trim().slice(0, 80)}`;
    const description = [
      `Item: ${itemText.trim()}`,
      budgetText.trim() ? `Budget: ${budgetText.trim()}` : '',
      `Area: ${areaText.trim() || zone.city}`,
      // The operator needs a reference they can open. If the upload failed, say so
      // here — a ticket that quietly lost its photo reads as a customer who never
      // sent one.
      attachment
        ? attachmentKey
          ? `Photo: r2://${attachmentKey}`
          : 'Photo: the customer tried to attach one but the upload failed — ask for it in the thread'
        : '',
    ]
      .filter(Boolean)
      .join('\n');

    if (!isSupabaseConfigured()) {
      setState({ phase: 'error', message: OFFLINE_MESSAGE });
      return;
    }
    if (userId === null) {
      // A request with no owner is a ticket nobody will ever call back. Ask for
      // sign-in instead of showing a reference number that leads nowhere.
      setState({
        phase: 'error',
        message: t.reqSignInBody,
      });
      return;
    }

    const stamp = Date.now().toString(36).toUpperCase();
    const { data, error } = await supabase
      .from('support_tickets')
      .insert({
        ticket_number: `TKT-REQ-${stamp}`,
        user_id: userId,
        category: 'request_it',
        subject,
        description,
        priority: 'normal',
      })
      .select('ticket_number')
      .single();

    if (error) {
      setState({ phase: 'error', message: error.message });
      return;
    }
    setState({
      phase: 'done',
      ref: data?.ticket_number ?? `TKT-REQ-${stamp}`,
    });
  };

  if (state.phase === 'done') {
    return (
      <SafeAreaView
        style={[styles.safe, { backgroundColor: surface.canvasLowest }]}
        edges={['top', 'left', 'right']}
      >
        <View style={styles.doneWrap}>
          <View style={styles.doneIcon}>
            <Ionicons name="checkmark-circle" size={54} color={BRAND_COLORS.electricGreen} />
          </View>
          <Text style={[styles.doneTitle, { color: surface.textPrimary }]}>
            {t.reqReceivedTitle}
          </Text>
          <Text style={[styles.doneSub, { color: surface.textMuted }]}>
            Our team will source the item and send you a price quote. You will be notified when it
            is ready.
          </Text>
          <View style={[styles.refChip, { backgroundColor: surface.surface1 }]}>
            <Text style={[styles.refLabel, { color: surface.textMuted }]}>REFERENCE</Text>
            <Text style={[styles.refValue, { color: surface.textPrimary }]}>{state.ref}</Text>
          </View>
          <Pressable
            onPress={() => navigation.goBack()}
            accessibilityRole="button"
            accessibilityLabel={t.reqContinueShopping}
            style={({ pressed }) => [styles.doneBtn, { opacity: pressed ? 0.9 : 1 }]}
          >
            <LinearGradient
              colors={[BRAND_COLORS.goldenYellowLight, BRAND_COLORS.goldenYellow]}
              start={{ x: 0, y: 0 }}
              end={{ x: 1, y: 1 }}
              style={styles.doneBtnGradient}
            >
              <Text style={styles.doneBtnText}>{t.reqContinueShopping}</Text>
            </LinearGradient>
          </Pressable>
        </View>
      </SafeAreaView>
    );
  }

  return (
    <SafeAreaView
      style={[styles.safe, { backgroundColor: surface.canvasLowest }]}
      edges={['top', 'left', 'right']}
    >
      {/* Header */}
      <View style={[styles.header, { borderBottomColor: surface.border }]}>
        <Pressable
          onPress={() => navigation.goBack()}
          accessibilityRole="button"
          accessibilityLabel={t.a11yBack}
          style={styles.backBtn}
          hitSlop={{ top: 10, bottom: 10, left: 10, right: 10 }}
        >
          <Ionicons name="arrow-back" size={22} color={surface.textPrimary} />
        </Pressable>
        <View>
          <Text style={[styles.headerTitle, { color: surface.textPrimary }]}>Request-It</Text>
          <Text style={[styles.headerSub, { color: surface.textMuted }]}>
            Custom order · bulk · marble tools · special kirana
          </Text>
        </View>
        <View style={styles.headerBadge}>
          <Text style={styles.headerBadgeText}>SPECIAL</Text>
        </View>
      </View>

      <KeyboardAvoidingView
        style={{ flex: 1 }}
        behavior={Platform.OS === 'ios' ? 'padding' : undefined}
      >
        <ScrollView contentContainerStyle={styles.scroll} showsVerticalScrollIndicator={false}>
          {/* Hero strip */}
          <LinearGradient
            colors={['#121316', '#242018']}
            start={{ x: 0, y: 0 }}
            end={{ x: 1, y: 1 }}
            style={styles.hero}
          >
            <Ionicons name="cube-outline" size={20} color={BRAND_COLORS.goldenYellow} />
            <Text style={styles.heroText}>
              Anything not in the catalogue can still be sourced — we bring it directly from the
              Makrana market.
            </Text>
          </LinearGradient>

          {/*
            The photo that came with this request. Shown because the operator will
            see it too — and because "upload failed" has to be visible here, not
            discovered later by the person on the other end.
          */}
          {attachment ? (
            <View
              style={{
                flexDirection: 'row',
                alignItems: 'center',
                gap: 8,
                padding: 10,
                borderRadius: 12,
                backgroundColor: attachmentKey ? surface.greenChipBg : STATUS_COLORS.errorBgLight,
              }}
            >
              <Ionicons
                name={
                  attachmentBusy
                    ? 'cloud-upload-outline'
                    : attachmentKey
                      ? 'checkmark-circle'
                      : 'alert-circle'
                }
                size={16}
                color={attachmentKey ? surface.greenChipText : surface.dangerText}
              />
              <Text
                style={{
                  flex: 1,
                  fontSize: 12,
                  color: attachmentKey ? surface.greenChipText : surface.dangerText,
                }}
                numberOfLines={1}
              >
                {attachmentBusy
                  ? `Uploading ${attachmentName}…`
                  : attachmentKey
                    ? `Photo attached · ${attachmentName}`
                    : `Photo could not be attached — send it in the thread`}
              </Text>
            </View>
          ) : null}

          {/* Item */}
          <Text style={[styles.fieldLabel, { color: surface.textPrimary }]}>
            What would you like to order? *
          </Text>
          <TextInput
            value={itemText}
            onChangeText={setItemText}
            multiline
            numberOfLines={4}
            placeholder="e.g. 50 water bottles (1 L) for a wedding, or a 14-inch marble cutting blade"
            placeholderTextColor={surface.textMuted}
            style={[
              styles.input,
              styles.itemInput,
              {
                backgroundColor: surface.surface1,
                borderColor: surface.border,
                color: surface.textPrimary,
              },
            ]}
          />
          {itemText.trim().length > 0 && itemText.trim().length < 10 ? (
            <Text style={[styles.fieldHintError, { color: STATUS_COLORS.error }]}>
              Add a few details (at least 10 characters)
            </Text>
          ) : null}

          {/* Budget */}
          <Text style={[styles.fieldLabel, { color: surface.textPrimary }]}>
            Approx budget (optional)
          </Text>
          <TextInput
            value={budgetText}
            onChangeText={setBudgetText}
            keyboardType="numbers-and-punctuation"
            placeholder="e.g. ₹500-800"
            placeholderTextColor={surface.textMuted}
            style={[
              styles.input,
              {
                backgroundColor: surface.surface1,
                borderColor: surface.border,
                color: surface.textPrimary,
              },
            ]}
          />

          {/* Area */}
          <Text style={[styles.fieldLabel, { color: surface.textPrimary }]}>
            {t.reqDeliveryArea}
          </Text>
          <TextInput
            value={areaText}
            onChangeText={setAreaText}
            placeholder="Makrana"
            placeholderTextColor={surface.textMuted}
            style={[
              styles.input,
              {
                backgroundColor: surface.surface1,
                borderColor: surface.border,
                color: surface.textPrimary,
              },
            ]}
          />

          {state.phase === 'error' ? (
            <View style={styles.errorBox}>
              <Ionicons name="alert-circle" size={15} color={STATUS_COLORS.error} />
              <Text style={[styles.errorText, { color: STATUS_COLORS.error }]}>
                {state.message}
              </Text>
            </View>
          ) : null}

          <Pressable
            onPress={submit}
            disabled={!canSubmit}
            accessibilityState={{ disabled: !canSubmit }}
            accessibilityRole="button"
            accessibilityLabel={t.reqSubmitA11y}
            style={({ pressed }) => [
              styles.submitBtn,
              { opacity: !canSubmit ? 0.5 : pressed ? 0.9 : 1 },
            ]}
          >
            <LinearGradient
              colors={[BRAND_COLORS.goldenYellowLight, BRAND_COLORS.goldenYellow]}
              start={{ x: 0, y: 0 }}
              end={{ x: 1, y: 1 }}
              style={styles.submitGradient}
            >
              {state.phase === 'submitting' ? (
                <Text style={styles.submitText}>Submitting…</Text>
              ) : (
                <>
                  <Ionicons name="send" size={16} color={BRAND_COLORS.charcoalBlack} />
                  <Text style={styles.submitText}>{t.reqSend}</Text>
                </>
              )}
            </LinearGradient>
          </Pressable>

          <Text style={[styles.footNote, { color: surface.textMuted }]}>
            Our team sends a quote within one working day. An order is created only if you accept it
            — no advance payment.
          </Text>
        </ScrollView>
      </KeyboardAvoidingView>
    </SafeAreaView>
  );
};

const styles = StyleSheet.create({
  safe: { flex: 1 },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: SPACING.sm,
    paddingHorizontal: SPACING.lg,
    paddingVertical: SPACING.sm,
    borderBottomWidth: 1,
  },
  backBtn: { width: 36, height: 36, alignItems: 'center', justifyContent: 'center' },
  headerTitle: { fontSize: TYPOGRAPHY.titleMd.fontSize, fontWeight: '900' },
  headerSub: { fontSize: 11, marginTop: 1 },
  headerBadge: {
    marginLeft: 'auto',
    backgroundColor: BRAND_COLORS.goldenYellow,
    borderRadius: 8,
    paddingHorizontal: 8,
    paddingVertical: 3,
  },
  headerBadgeText: {
    fontSize: 11,
    fontWeight: '900',
    color: BRAND_FAMILY.onBrand,
    letterSpacing: 0.6,
  },
  scroll: { padding: SPACING.lg, paddingBottom: SPACING.xxl },
  hero: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: SPACING.sm,
    borderRadius: RADII.lg,
    padding: SPACING.md,
    marginBottom: SPACING.lg,
  },
  heroText: {
    flex: 1,
    fontSize: TYPOGRAPHY.bodyMd.fontSize,
    lineHeight: TYPOGRAPHY.bodyMd.lineHeight,
    fontWeight: '700',
    color: 'rgba(255,255,255,0.88)',
  },
  fieldLabel: {
    fontSize: TYPOGRAPHY.bodySm.fontSize,
    fontWeight: '800',
    marginBottom: 6,
    marginTop: SPACING.md,
  },
  fieldHintError: { fontSize: 11, marginTop: 5, fontWeight: '700' },
  input: {
    borderWidth: 1,
    borderRadius: RADII.md,
    paddingHorizontal: SPACING.md,
    paddingVertical: SPACING.sm,
    fontSize: TYPOGRAPHY.bodyMd.fontSize,
  },
  itemInput: { minHeight: 104, textAlignVertical: 'top' },
  errorBox: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    marginTop: SPACING.md,
  },
  errorText: { flex: 1, fontSize: TYPOGRAPHY.bodySm.fontSize, fontWeight: '700' },
  submitBtn: { marginTop: SPACING.lg },
  submitGradient: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
    borderRadius: RADII.md,
    paddingVertical: SPACING.md,
  },
  submitText: {
    fontSize: TYPOGRAPHY.titleMd.fontSize,
    fontWeight: '900',
    color: BRAND_COLORS.charcoalBlack,
  },
  footNote: {
    fontSize: TYPOGRAPHY.bodySm.fontSize,
    lineHeight: TYPOGRAPHY.bodySm.lineHeight,
    marginTop: SPACING.md,
    textAlign: 'center',
  },
  doneWrap: { flex: 1, alignItems: 'center', justifyContent: 'center', padding: SPACING.xl },
  doneIcon: { marginBottom: SPACING.md },
  doneTitle: { fontSize: TYPOGRAPHY.headlineLg.fontSize, fontWeight: '900', textAlign: 'center' },
  doneSub: {
    fontSize: TYPOGRAPHY.bodyMd.fontSize,
    lineHeight: TYPOGRAPHY.bodyMd.lineHeight,
    textAlign: 'center',
    marginTop: SPACING.sm,
  },
  refChip: {
    alignSelf: 'stretch',
    alignItems: 'center',
    borderRadius: RADII.md,
    paddingVertical: SPACING.md,
    marginTop: SPACING.lg,
  },
  refLabel: { fontSize: 11, fontWeight: '800', letterSpacing: 1 },
  refValue: { fontSize: TYPOGRAPHY.titleMd.fontSize, fontWeight: '900', marginTop: 3 },
  doneBtn: { alignSelf: 'stretch', marginTop: SPACING.lg },
  doneBtnGradient: {
    alignItems: 'center',
    borderRadius: RADII.md,
    paddingVertical: SPACING.md,
  },
  doneBtnText: {
    fontSize: TYPOGRAPHY.titleMd.fontSize,
    fontWeight: '900',
    color: BRAND_COLORS.charcoalBlack,
  },
});

export default RequestItScreen;
