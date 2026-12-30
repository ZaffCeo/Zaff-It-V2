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
import {
  dealStrip,
  roleOf,
  type DealStrip,
  type LiveDeal,
  type PendingOffer,
  type ThreadParty,
} from '@/core/reuse/deal';
import { formatPaise } from '@/store/useAppStore';
import { ReuseHandoverStrip } from './ReuseHandoverStrip';
import { ReuseReviewStrip } from './ReuseReviewStrip';
import { UgcSafetyBar } from '@/features/ugc/UgcSafetyControls';
import { useUserBlocksStore } from '@/features/ugc/userBlocksStore';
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

/**
 * The deal half of a conversation plus the peer user id (for UGC safety controls).
 */
async function fetchDealStrip(
  threadId: string,
  userId: string | null,
): Promise<{ strip: DealStrip; otherUserId: string | null }> {
  if (!isSupabaseConfigured() || !userId) return { strip: { kind: 'none' }, otherUserId: null };

  const threadReply = await supabase
    .from('reuse_threads')
    .select('listing_id, buyer_id, seller_id')
    .eq('id', threadId)
    .maybeSingle();
  const thread = (threadReply.data ?? null) as (ThreadParty & { listing_id: string }) | null;
  const role = roleOf(thread, userId);
  const otherUserId =
    thread && role !== 'none'
      ? thread.buyer_id === userId
        ? thread.seller_id
        : thread.buyer_id
      : null;
  if (!thread || role === 'none') return { strip: { kind: 'none' }, otherUserId: null };

  const dealReply = await supabase
    .from('reuse_deals')
    .select('id, amount_paise, status, deal_kind, deposit_paise')
    .eq('listing_id', thread.listing_id)
    .eq('buyer_id', thread.buyer_id)
    .order('created_at', { ascending: false })
    .limit(1)
    .maybeSingle();

  let deal = (dealReply.data ?? null) as LiveDeal | null;
  if (deal && deal.deal_kind === 'rent') {
    const rentalReply = await supabase
      .from('reuse_rentals')
      .select('starts_on, days')
      .eq('deal_id', deal.id)
      .maybeSingle();
    const rental = (rentalReply.data ?? null) as { starts_on?: string; days?: number } | null;
    if (rental) {
      deal = { ...deal, starts_on: rental.starts_on ?? null, days: rental.days ?? null };
    }
  }

  const offerReply = await supabase
    .from('reuse_offers')
    .select('id, amount_paise, status')
    .eq('listing_id', thread.listing_id)
    .eq('buyer_id', thread.buyer_id)
    .order('created_at', { ascending: false })
    .limit(1)
    .maybeSingle();

  return {
    strip: dealStrip({
      role,
      offer: (offerReply.data ?? null) as PendingOffer | null,
      deal,
    }),
    otherUserId,
  };
}

export const ReuseChatThreadScreen: React.FC = () => {
  const language = useAppStore((s) => s.language);
  const userId = useAppStore((s) => s.userId);
  const t = getTranslation(language);
  const navigation = useNavigation<NativeStackNavigationProp<CustomerStackParamList>>();
  const route = useRoute<RouteProp<CustomerStackParamList, 'ReUseChat'>>();
  const { threadId } = route.params;
  const blockedUserIds = useUserBlocksStore((s) => s.blockedUserIds);

  const [messages, setMessages] = useState<ThreadMessage[]>([]);
  const [draft, setDraft] = useState('');
  const [loading, setLoading] = useState(true);
  const [sending, setSending] = useState(false);
  const [failed, setFailed] = useState(false);
  const [strip, setStrip] = useState<DealStrip>({ kind: 'none' });
  const [otherUserId, setOtherUserId] = useState<string | null>(null);
  const [accepting, setAccepting] = useState(false);
  const [acceptFailed, setAcceptFailed] = useState(false);
  const scrollRef = useRef<ScrollViewInstance>(null);

  useEffect(() => {
    /* Fetch, then set: nothing calls setState synchronously inside the effect, which is
     * what keeps a conversation opening from cascading a render. */
    let alive = true;
    void (async () => {
      const rows = await fetchMessages(threadId);
      const next = await fetchDealStrip(threadId, userId);
      if (!alive) return;
      setMessages(rows);
      setStrip(next.strip);
      setOtherUserId(next.otherUserId);
      setLoading(false);
      /* A conversation opens at the bottom, where the last thing said is. */
      setTimeout(() => scrollRef.current?.scrollToEnd({ animated: false }), 50);
    })();
    return () => {
      alive = false;
    };
  }, [threadId, userId]);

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

  const refreshStrip = async () => {
    const next = await fetchDealStrip(threadId, userId);
    setStrip(next.strip);
    setOtherUserId(next.otherUserId);
  };
  const refreshStripRef = useRef(refreshStrip);
  useEffect(() => {
    refreshStripRef.current = refreshStrip;
  });

  /* A handover that is still held is only visible to the other side once they reopen
   * the chat. Poll the deal while it is held so the buyer and the seller both see the
   * release without having to leave and come back: the confirming side already
   * refreshes, and this covers the side that did not. */
  const isDealSettled = strip.kind === 'deal' && strip.settled;
  useEffect(() => {
    if (strip.kind !== 'deal' || isDealSettled) return;
    const id = setInterval(() => {
      void refreshStripRef.current();
    }, 5000);
    return () => clearInterval(id);
  }, [strip.kind, isDealSettled, threadId, userId]);

  /**
   * Say yes. The RPC owns every rule — seller-only, pending-only, unexpired — so this
   * sends one id and then re-reads the strip rather than assuming what happened. The
   * optimistic path is deliberately absent: money agreeing is not a thing to fake.
   */
  const accept = async () => {
    if (strip.kind !== 'accept' || accepting) return;
    setAcceptFailed(false);
    setAccepting(true);
    const { error } = await supabase.rpc('reuse_accept_offer', { p_offer_id: strip.offerId });
    setAccepting(false);
    if (error) {
      setAcceptFailed(true);
      return;
    }
    await refreshStrip();
  };

  const mine = (message: ThreadMessage) => message.sender_id === userId;
  const time = (iso: string) => {
    const d = new Date(iso);
    const hh = String(d.getHours()).padStart(2, '0');
    const mm = String(d.getMinutes()).padStart(2, '0');
    return `${hh}:${mm}`;
  };

  const isPeerBlocked = Boolean(otherUserId && blockedUserIds.includes(otherUserId));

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

      {otherUserId ? (
        <View style={styles.safetyStrip}>
          <UgcSafetyBar
            surface="reuse_chat"
            targetRefId={threadId}
            targetUserId={otherUserId}
            compact
            onBlocked={() =>
              navigation.canGoBack() ? navigation.goBack() : navigation.navigate('ReUse')
            }
          />
        </View>
      ) : null}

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

        {strip.kind === 'accept' ? (
          <View style={styles.dealStrip}>
            <View style={styles.dealBody}>
              <Text style={styles.dealAmount} allowFontScaling={false}>
                {formatPaise(strip.amountPaise, { trimZeros: true })}
              </Text>
              <Text style={styles.dealNote} numberOfLines={2}>
                {acceptFailed ? t.reuseDealFailed : t.reuseDealNote}
              </Text>
            </View>
            <Pressable
              onPress={() => void accept()}
              disabled={accepting}
              accessibilityState={{ disabled: accepting }}
              accessibilityRole="button"
              accessibilityLabel={t.reuseDealAccept}
              style={[styles.dealBtn, accepting ? styles.dealBtnOff : null]}
            >
              <Text style={styles.dealBtnText}>{t.reuseDealAccept}</Text>
            </Pressable>
          </View>
        ) : strip.kind === 'waiting' ? (
          <View style={styles.dealStrip}>
            <Text style={styles.dealAmount} allowFontScaling={false}>
              {formatPaise(strip.amountPaise, { trimZeros: true })}
            </Text>
            <Text style={styles.dealNote} numberOfLines={2}>
              {t.reuseDealWaiting}
            </Text>
          </View>
        ) : strip.kind === 'deal' ? (
          <>
            <ReuseHandoverStrip
              dealId={strip.dealId}
              amountPaise={strip.amountPaise}
              role={strip.role}
              settled={strip.settled}
              dealKind={strip.dealKind}
              depositPaise={strip.depositPaise}
              startsOn={strip.startsOn}
              rentalDays={strip.rentalDays}
              onRefresh={refreshStrip}
            />
            {strip.settled ? <ReuseReviewStrip dealId={strip.dealId} /> : null}
          </>
        ) : null}

        {failed ? <Text style={styles.failed}>{t.reuseChatFailed}</Text> : null}

        {!isPeerBlocked ? (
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
              accessibilityState={{ disabled: !canSend(draft) || sending }}
              accessibilityRole="button"
              accessibilityLabel={t.reuseChatSend}
              style={[styles.send, !canSend(draft) || sending ? styles.sendOff : null]}
            >
              <Ionicons name="send" size={18} color={WARM.surface} />
            </Pressable>
          </View>
        ) : null}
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
  safetyStrip: {
    paddingHorizontal: SPACING.screenPadding,
    paddingVertical: SPACING.xs,
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: WARM.sandBorder,
    backgroundColor: WARM.surface,
  },
  back: { width: 44, height: 44, alignItems: 'center', justifyContent: 'center' },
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
    borderRadius: RADII.lg,
    paddingHorizontal: SPACING.md,
    paddingVertical: SPACING.sm,
    gap: 2,
  },
  bubbleMine: { backgroundColor: WARM.cta },
  body: { ...TYPOGRAPHY.bodySm, color: WARM.ink },
  bodyMine: { color: WARM.surface },
  meta: { ...TYPOGRAPHY.captionMin, color: WARM.muted, alignSelf: 'flex-end' },
  metaMine: { color: WARM.surface, opacity: 0.8 },
  dealStrip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: SPACING.sm,
    marginHorizontal: SPACING.screenPadding,
    marginBottom: SPACING.sm,
    paddingHorizontal: SPACING.md,
    paddingVertical: SPACING.sm,
    borderRadius: RADII.lg,
    backgroundColor: WARM.surface,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: WARM.sandBorder,
  },
  dealBody: { flex: 1, gap: 1 },
  dealAmount: { ...TYPOGRAPHY.titleMd, color: WARM.ink, fontVariant: ['tabular-nums'] },
  dealNote: { ...TYPOGRAPHY.captionMin, color: WARM.muted, fontWeight: '400' },
  dealBtn: {
    minHeight: 44,
    paddingHorizontal: SPACING.md,
    borderRadius: RADII.full,
    backgroundColor: WARM.cta,
    alignItems: 'center',
    justifyContent: 'center',
  },
  dealBtnOff: { opacity: 0.5 },
  dealBtnText: { ...TYPOGRAPHY.labelMd, color: WARM.surface },
  failed: {
    ...TYPOGRAPHY.captionMin,
    color: WARM.danger,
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
    borderRadius: RADII.lg,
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
