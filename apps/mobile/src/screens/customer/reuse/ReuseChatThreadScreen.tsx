/**
 * One ReUse conversation: the buyer asking about the thing, the seller answering.
 *
 * ## Why this screen exists at all
 *
 * Chat shipped in 179 *inside* a deal — anchored to a `deal_id` that only exists after an
 * offer is accepted. That made the commonest marketplace question ("bhai, cycle abhi
 * hai?") impossible to ask. Migration 194 added `reuse_threads`: one row per (listing,
 * buyer), and this is the screen for it.
 *
 * ## The masking rule, and where it is enforced
 *
 * Phone numbers, links and QR payloads are replaced with `[hidden]` **before** the row is
 * written (`maskMessage`), so the raw text never exists in the table. The reason is not
 * etiquette: two strangers who exchange a number have left the app, and everything Zaff-It
 * can promise — a handshake, a record of what was agreed, a refund — stops existing the
 * moment they do. The notice under the title says so in the customer's words, because a
 * silently rewritten message reads as a bug.
 *
 * ## What it will not do
 *
 * It will not claim delivery it cannot prove: a failed insert says so in place, the
 * optimistic bubble is removed, and the draft stays in the box so nothing typed is lost.
 * There is no "typing…", no read receipt and no unread count — this app has no read model
 * for them yet, and a number that means nothing is worse than no number.
 */
import React, { useEffect, useRef, useState } from 'react';
import {
  ActivityIndicator,
  KeyboardAvoidingView,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  TextInput as RNTextInput,
  View,
  type ScrollViewInstance,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import Ionicons from '@expo/vector-icons/Ionicons';
import { Text } from '@/components/LocalizedText';
import { RADII, SPACING, TYPOGRAPHY } from '@zaff-it/shared/tokens';
import { WARM } from '@zaff-it/shared/warm';
import { useNavigation, useRoute, type RouteProp } from '@react-navigation/native';
import type { NativeStackNavigationProp } from '@react-navigation/native-stack';
import { useAppStore } from '@/store/useAppStore';
import { getTranslation } from '@/i18n';
import { isSupabaseConfigured, supabase } from '@/core/api/supabase';
import { withTimeout } from '@/core/api/withTimeout';
import { maskMessage } from '@/core/reuse/maskedChat';
import { appendMessage, canSend, type ThreadMessage } from '@/core/reuse/threads';
import type { CustomerStackParamList } from '@/navigation/types';

/** The conversation so far, oldest first. Offline or signed out is an empty list. */
async function fetchMessages(threadId: string): Promise<ThreadMessage[]> {
  if (!isSupabaseConfigured()) return [];
  const reply = await withTimeout(
    supabase
      .from('reuse_chat_messages')
      .select('id, sender_id, body, created_at')
      .eq('thread_id', threadId)
      .order('created_at', { ascending: true })
      .limit(300),
  ).catch(() => null);
  if (!reply || reply.error) return [];
  return (reply.data ?? []) as unknown as ThreadMessage[];
}

export const ReuseChatThreadScreen: React.FC = () => {
  const language = useAppStore((s) => s.language);
  const userId = useAppStore((s) => s.userId);
  const t = getTranslation(language);
  const navigation = useNavigation<NativeStackNavigationProp<CustomerStackParamList>>();
  const route = useRoute<RouteProp<CustomerStackParamList, 'ReUseChat'>>();
  const { threadId } = route.params;

  const [messages, setMessages] = useState<ThreadMessage[]>([]);
  const [draft, setDraft] = useState('');
  const [loading, setLoading] = useState(true);
  const [sending, setSending] = useState(false);
  const [failed, setFailed] = useState(false);
  const scrollRef = useRef<ScrollViewInstance>(null);

  useEffect(() => {
    /* Fetch, then set: nothing calls setState synchronously inside the effect, which is
     * what keeps a conversation opening from cascading a render. */
    let alive = true;
    void (async () => {
      const rows = await fetchMessages(threadId);
      if (!alive) return;
      setMessages(rows);
      setLoading(false);
      /* A conversation opens at the bottom, where the last thing said is. */
      setTimeout(() => scrollRef.current?.scrollToEnd({ animated: false }), 50);
    })();
    return () => {
      alive = false;
    };
  }, [threadId]);

  const send = async () => {
    if (!canSend(draft) || sending) return;
    if (!isSupabaseConfigured() || !userId) return;

    const masked = maskMessage(draft.trim());
    const optimistic: ThreadMessage = {
      id: `pending-${Date.now()}`,
      sender_id: userId,
      body: masked.body,
      created_at: new Date().toISOString(),
      pending: true,
    };

    setFailed(false);
    setSending(true);
    setMessages((current) => appendMessage(current, optimistic));
    setDraft('');

    const { data, error } = await supabase
      .from('reuse_chat_messages')
      .insert({
        thread_id: threadId,
        sender_id: userId,
        body: masked.body,
        masked_count: masked.masked,
      })
      .select('id, sender_id, body, created_at')
      .single();

    setSending(false);

    if (error || !data) {
      /* The draft goes back in the box: a message that failed is still the customer's
       * words, and asking them to type it again is how a chat screen loses trust. */
      setMessages((current) => current.filter((m) => m.id !== optimistic.id));
      setDraft(draft);
      setFailed(true);
      return;
    }

    const saved = data as unknown as ThreadMessage;
    setMessages((current) => current.map((m) => (m.id === optimistic.id ? saved : m)));
    setTimeout(() => scrollRef.current?.scrollToEnd({ animated: true }), 50);
  };

  const mine = (message: ThreadMessage) => message.sender_id === userId;
  const time = (iso: string) => {
    const d = new Date(iso);
    const hh = String(d.getHours()).padStart(2, '0');
    const mm = String(d.getMinutes()).padStart(2, '0');
    return `${hh}:${mm}`;
  };

  return (
    <SafeAreaView style={styles.safe} edges={['top', 'left', 'right']}>
      <View style={styles.head}>
        <Pressable
          onPress={() =>
            navigation.canGoBack() ? navigation.goBack() : navigation.navigate('ReUse')
          }
          accessibilityRole="button"
          accessibilityLabel={t.reuseBack}
          hitSlop={10}
          style={styles.back}
        >
          <Ionicons name="chevron-back" size={22} color={WARM.ink} />
        </Pressable>
        <View style={styles.headBody}>
          <Text style={styles.headTitle} numberOfLines={1}>
            {route.params.listingTitle}
          </Text>
          <Text style={styles.headSub} numberOfLines={2}>
            {t.reuseChatHint}
          </Text>
        </View>
      </View>

      <KeyboardAvoidingView
        style={styles.flex}
        behavior={Platform.OS === 'ios' ? 'padding' : undefined}
      >
        {loading ? (
          <ActivityIndicator color={WARM.cta} style={{ marginTop: SPACING.xl }} />
        ) : (
          <ScrollView
            ref={scrollRef}
            style={styles.flex}
            contentContainerStyle={styles.messages}
            keyboardShouldPersistTaps="handled"
          >
            {messages.length === 0 ? <Text style={styles.empty}>{t.reuseChatEmpty}</Text> : null}
            {messages.map((message) => (
              <View
                key={message.id}
                style={[styles.bubbleRow, mine(message) ? styles.rowMine : null]}
              >
                <View style={[styles.bubble, mine(message) ? styles.bubbleMine : null]}>
                  <Text style={[styles.body, mine(message) ? styles.bodyMine : null]}>
                    {message.body}
                  </Text>
                  <Text style={[styles.meta, mine(message) ? styles.metaMine : null]}>
                    {message.pending ? t.reuseChatSending : time(message.created_at)}
                  </Text>
                </View>
              </View>
            ))}
          </ScrollView>
        )}

        {failed ? <Text style={styles.failed}>{t.reuseChatFailed}</Text> : null}

        <View style={styles.composer}>
          <RNTextInput
            value={draft}
            onChangeText={setDraft}
            placeholder={t.reuseChatPlaceholder}
            placeholderTextColor={WARM.faint}
            style={styles.input}
            multiline
            maxLength={1000}
            accessibilityLabel={t.reuseChatPlaceholder}
          />
          <Pressable
            onPress={() => void send()}
            disabled={!canSend(draft) || sending}
            accessibilityRole="button"
            accessibilityLabel={t.reuseChatSend}
            style={[styles.send, !canSend(draft) || sending ? styles.sendOff : null]}
          >
            <Ionicons name="send" size={18} color={WARM.surface} />
          </Pressable>
        </View>
      </KeyboardAvoidingView>
    </SafeAreaView>
  );
};

const styles = StyleSheet.create({
  safe: { flex: 1, backgroundColor: WARM.canvas },
  flex: { flex: 1 },
  head: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: SPACING.sm,
    paddingHorizontal: SPACING.screenPadding,
    paddingVertical: SPACING.sm,
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: WARM.sandBorder,
  },
  back: { width: 40, height: 40, alignItems: 'center', justifyContent: 'center' },
  headBody: { flex: 1 },
  headTitle: { ...TYPOGRAPHY.titleMd, color: WARM.ink },
  headSub: { ...TYPOGRAPHY.captionMin, color: WARM.muted, fontWeight: '400' },
  messages: { padding: SPACING.screenPadding, gap: SPACING.sm, paddingBottom: SPACING.xl },
  empty: {
    ...TYPOGRAPHY.bodySm,
    color: WARM.muted,
    textAlign: 'center',
    marginTop: SPACING.xl,
  },
  bubbleRow: { flexDirection: 'row' },
  rowMine: { justifyContent: 'flex-end' },
  bubble: {
    maxWidth: '82%',
    backgroundColor: WARM.surface,
    borderRadius: RADII.md + 4,
    paddingHorizontal: SPACING.md,
    paddingVertical: SPACING.sm,
    gap: 2,
  },
  bubbleMine: { backgroundColor: WARM.cta },
  body: { ...TYPOGRAPHY.bodySm, color: WARM.ink },
  bodyMine: { color: WARM.surface },
  meta: { ...TYPOGRAPHY.captionMin, color: WARM.muted, alignSelf: 'flex-end' },
  metaMine: { color: WARM.surface, opacity: 0.8 },
  failed: {
    ...TYPOGRAPHY.captionMin,
    color: WARM.cta,
    paddingHorizontal: SPACING.screenPadding,
    paddingBottom: SPACING.xs,
  },
  composer: {
    flexDirection: 'row',
    alignItems: 'flex-end',
    gap: SPACING.sm,
    padding: SPACING.screenPadding,
    borderTopWidth: StyleSheet.hairlineWidth,
    borderTopColor: WARM.sandBorder,
    backgroundColor: WARM.surface,
  },
  input: {
    flex: 1,
    minHeight: 44,
    maxHeight: 120,
    borderRadius: RADII.md + 6,
    backgroundColor: WARM.canvas,
    paddingHorizontal: SPACING.md,
    paddingVertical: SPACING.sm,
    ...TYPOGRAPHY.bodySm,
    color: WARM.ink,
  },
  send: {
    width: 44,
    height: 44,
    borderRadius: RADII.full,
    backgroundColor: WARM.cta,
    alignItems: 'center',
    justifyContent: 'center',
  },
  sendOff: { opacity: 0.4 },
});
