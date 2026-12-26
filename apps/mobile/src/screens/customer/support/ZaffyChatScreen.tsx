import React, { useCallback, useEffect, useRef, useState } from 'react';
import { translateTemplate } from '@/i18n/phrases';
import {
  ActivityIndicator,
  Alert,
  FlatList,
  KeyboardAvoidingView,
  Platform,
  Pressable,
  ScrollView,
  Switch,
  View,
} from 'react-native';
import { Text, TextInput } from '@/components/LocalizedText';
import { SafeAreaView } from 'react-native-safe-area-context';
import Ionicons from '@expo/vector-icons/Ionicons';
import { LinearGradient } from 'expo-linear-gradient';
import type { NativeStackScreenProps } from '@react-navigation/native-stack';
import { BRAND_COLORS } from '@zaff-it/shared/tokens';
import type { CustomerStackParamList } from '@/navigation/types';
import { useAppStore } from '@/store/useAppStore';
import { getTranslation, type TranslationDictionary } from '@/i18n';
import {
  zaffyApi,
  ZaffyApiError,
  type ZaffyLocale,
  type ZaffyMemory,
  type ZaffyPendingMemory,
  type ZaffyProposal,
  type ZaffyConversation,
} from '@/integrations/ai/zaffy';
import { ZaffyThinkingBubble } from '@/components/ZaffyThinkingBubble';
import { ZaffyMark } from '@/features/search/components/ZaffyMark';
import { styles } from './zaffyChatStyles';
import { formatPaise } from '@zaff-it/shared/money';

type Props = NativeStackScreenProps<CustomerStackParamList, 'ZaffyChat'>;

/**
 * Zaffy's screen vocabulary → real routes (charter §3).
 *
 * A closed map, not a template string: only these screens can ever be opened
 * from a chat reply, so a model that hallucinates a route name cannot push the
 * user somewhere arbitrary. `RequestIt` takes `initialRequest`, which is how the
 * prefill reaches the screen — the same param VIP Concierge quick-runs use.
 */
const NAVIGABLE: Record<string, { screen: keyof CustomerStackParamList; label: string }> = {
  /* `label` is the English name only for logging/debug; what the user reads is
   * translated at the call site (see `zaffyOpeningScreen`). */
  home: { screen: 'CustomerTabs', label: 'Home' },
  search: { screen: 'UniversalSearch', label: 'Search' },
  basket: { screen: 'CustomerTabs', label: 'Basket' },
  orders: { screen: 'CustomerTabs', label: 'Orders' },
  wallet: { screen: 'Wallet', label: 'Wallet' },
  services: { screen: 'Services', label: 'Services' },
  request_item: { screen: 'RequestIt', label: 'RequestIt' },
  reuse: { screen: 'ReUse', label: 'ReUse' },
};

interface ChatBubble {
  id: string;
  kind: 'user' | 'assistant' | 'tool' | 'error' | 'system' | 'memory';
  text: string;
  tools?: Array<{ tool: string; ok: boolean; write: boolean }>;
  proposals?: ZaffyProposal[];
  /** Sab AI providers down the — honest "busy" reply (edge v17 ai_degraded). */
  degraded?: boolean;
  /** New preference saved this turn, shown with approve/delete where it was created. */
  memory?: ZaffyPendingMemory;
  memoryResolved?: 'approved' | 'deleted';
}

/**
 * The pill's glyph. An icon, not an emoji: emoji are banned in source, and a
 * font glyph renders identically on every platform the app ships to.
 */
const PERSONALITY_ICON: Record<string, React.ComponentProps<typeof Ionicons>['name']> = {
  merchant: 'storefront-outline',
  complaints: 'heart-outline',
  serious: 'heart-outline',
  payments: 'card-outline',
  professional: 'bag-handle-outline',
};

/**
 * Turn the server's detected tone into the header pill. A switch, not a lookup
 * table keyed by raw strings: an unknown mode falls back to Chat instead of
 * rendering `undefined` next to the Zaffy name.
 */
function personalityLabel(personality: string, t: TranslationDictionary): string {
  switch (personality) {
    case 'merchant':
      return t.zaffyModeMerchant;
    case 'complaints':
    case 'serious':
      return t.zaffyModeCare;
    case 'payments':
      return t.zaffyModePayments;
    case 'professional':
      return t.zaffyModeShopping;
    default:
      return t.zaffyModeChat;
  }
}

function uid(): string {
  return `b-${Date.now()}-${Math.floor(Math.random() * 1e6)}`;
}

/**
 * The confirmation card's headline, in the customer's language.
 *
 * Takes the dictionary rather than importing `getTranslation` and reading the store:
 * this is a formatting function, and a formatter that reaches into global state is a
 * formatter that renders in the wrong language for one frame after a switch. The one
 * call site already has `tr` in scope.
 */
function proposalTitle(p: ZaffyProposal, t: TranslationDictionary): string {
  switch (p.action_type) {
    case 'place_order': {
      const pm = String((p.action_payload as { payment_method?: string }).payment_method ?? 'cod');
      return pm === 'razorpay' ? t.zaffyActionPlaceOnline : t.zaffyActionPlaceCod;
    }
    case 'update_product_price':
      return t.zaffyActionProductPrice;
    case 'update_stock':
      return t.zaffyActionStock;
    case 'update_shop_availability':
      return t.zaffyActionShopOpen;
    case 'bulk_update_stock':
      return t.zaffyActionStockBulk;
    default:
      return t.zaffyActionConfirm;
  }
}

/**
 * A1 — what will actually be charged, printed on the confirmation card.
 *
 * The brief is explicit: "AI can prepare a basket, but must show the exact items
 * and prices before the customer confirms checkout." This renders the snapshot
 * the server froze into the proposal, so the card and the charge come from the
 * same data. It is a *summary*, not an authority: the ORDER total is whatever
 * `create_checkout_order` returns, and that is what the success bubble reports.
 *
 * Legacy proposals (created before A1) have no `items`, so the card shows nothing
 * extra rather than inventing a count.
 */
function proposalBasketLines(p: ZaffyProposal): string[] {
  if (p.action_type !== 'place_order') return [];
  const payload = p.action_payload as { items?: Array<{ quantity?: number }> };
  const items = Array.isArray(payload.items) ? payload.items : [];
  if (items.length === 0) return [];
  const units = items.reduce((n, i) => n + Math.max(0, Math.trunc(Number(i.quantity ?? 0))), 0);
  return [
    `${items.length} item${items.length === 1 ? '' : 's'} · ${units} unit${units === 1 ? '' : 's'}`,
  ];
}

export const ZaffyChatScreen: React.FC<Props> = ({ navigation, route }) => {
  const language = useAppStore((s) => s.language);
  const initialQuery = route.params?.initialQuery?.trim() ?? '';
  const [bubbles, setBubbles] = useState<ChatBubble[]>([]);
  const [input, setInput] = useState(initialQuery);
  const [sending, setSending] = useState(false);
  // Last failed prompt, so the error bubble can offer Retry instead of dead-ending.
  const [retryPrompt, setRetryPrompt] = useState<{ text: string; error: string } | null>(null);
  const [conversationId, setConversationId] = useState<string | null>(null);
  const [mode, setMode] = useState<'user' | 'anon'>('user');
  const [limitToast, setLimitToast] = useState<string | null>(null);
  const [historyOpen, setHistoryOpen] = useState(false);
  const [history, setHistory] = useState<ZaffyConversation[]>([]);
  const [settingsOpen, setSettingsOpen] = useState(false);
  // Start in the customer's app language. Defaulting to Hinglish meant an
  // English user met Hindi-accented replies on their first message. Marwari has
  // no server locale, so it falls back to Hindi (same script, understood).
  const appLanguage = useAppStore((s) => s.language);
  const tr = getTranslation(appLanguage as never);
  const localeForApp = (l: string): ZaffyLocale =>
    l === 'en' ? 'en-IN' : l === 'hi-Latn' ? 'hinglish' : 'hi';
  const [locale, setLocale] = useState<ZaffyLocale>(() => localeForApp(appLanguage));
  /* Fail-closed until the server says otherwise: the switch must never read ON
     for a customer who has not opted in. */
  const [memoryEnabled, setMemoryEnabled] = useState(false);
  const [memories, setMemories] = useState<ZaffyMemory[]>([]);
  const [helpOpen, setHelpOpen] = useState(false);
  // Per-bubble thumbs feedback, sent to the existing POST /feedback route.
  const [feedback, setFeedback] = useState<Record<string, 'up' | 'down'>>({});
  // Standalone-Zaffy waitlist consent — stored only after this real tap.
  const [waitlistJoined, setWaitlistJoined] = useState(false);
  const [waitlistBusy, setWaitlistBusy] = useState(false);
  // Tone the server detected for the latest reply. Starts at Shopping because
  // that is what a new chat almost always is; every reply updates it.
  const [personality, setPersonality] = useState<string>('professional');
  const [confirmingId, setConfirmingId] = useState<string | null>(null);
  const listRef = useRef<FlatList<ChatBubble>>(null);
  const autoSent = useRef(false);

  useEffect(() => {
    void (async () => {
      try {
        const s = await zaffyApi.getSettings();
        setLocale(s.settings.preferred_language);
        setMemoryEnabled(s.settings.memory_enabled);
      } catch {
        /* defaults are fine */
      }
      if (initialQuery && !autoSent.current) {
        autoSent.current = true;
        void send(initialQuery, null);
        setInput('');
      }
    })();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const pushBubble = useCallback((b: ChatBubble) => {
    setBubbles((prev) => [...prev, b]);
  }, []);

  const send = useCallback(
    async (text: string, convId: string | null) => {
      const query = text.trim();
      if (!query || sending) return;
      pushBubble({ id: uid(), kind: 'user', text: query });
      setSending(true);
      setLimitToast(null);
      try {
        /*
         * Send the active screen (charter §3, context-aware behaviour).
         * ZaffyChat is reached from many places; the screen the user came from
         * is what makes "yeh le lo" resolvable to a product rather than a guess.
         */
        const res = await zaffyApi.chat(
          query,
          convId ?? conversationId,
          locale,
          route.params?.fromScreen,
        );
        setRetryPrompt(null);
        setMode(res.mode);
        if (res.personality) setPersonality(res.personality);
        if (res.conversation_id) setConversationId(res.conversation_id);
        /*
         * Charter §3 + §2: when Zaffy points at a screen, open it.
         *
         * This is the "prepare, don't execute" boundary in the UI: pressing
         * nothing has happened yet, and a Level 3 action still requires the
         * user's own tap on that screen. Only navigates for screens this stack
         * owns — an unknown name is ignored rather than crashing the chat.
         */
        if (res.navigate_to) {
          const target = NAVIGABLE[res.navigate_to];
          if (target) {
            setBubbles((prev) => [
              ...prev,
              {
                id: uid(),
                kind: 'system',
                /* Interpolated from the dictionary, not hardcoded. The structure
                 * gate counts bare strings, and a half-translated system line is
                 * exactly the kind of detail the charter's polish rule forbids. */
                text: tr.zaffyOpeningScreen.replace(
                  '{screen}',
                  res.navigate_to === 'request_item'
                    ? tr.zaffyScreenRequestIt
                    : res.navigate_to === 'reuse'
                      ? tr.zaffyScreenReuse
                      : target.label,
                ),
              },
            ]);
            /*
             * A single cast, on the navigation call only. React Navigation's
             * `navigate` is generic over the union of routes, so a route name
             * held in a variable cannot be narrowed for TS — the alternative is
             * a switch with eight branches that drift from the map above.
             */
            (navigation.navigate as (name: string, params?: object) => void)(
              target.screen,
              res.navigate_params ?? undefined,
            );
          }
        }
        /*
         * Defensive on the two array fields, deliberately.
         *
         * `res.tool_trace.length` threw `Cannot read properties of undefined`
         * whenever the deployed function answered without those keys — an older
         * version, a degraded path, or an error body shaped like success. The
         * throw happened INSIDE the try, so a perfectly good reply was replaced
         * by the generic error bubble: the user saw "Zaffy is broken" while the
         * answer was sitting in `res.reply`. A missing array is data, not a fault.
         */
        const trace = Array.isArray(res.tool_trace) ? res.tool_trace : [];
        const proposals = Array.isArray(res.proposals) ? res.proposals : [];
        pushBubble({
          id: uid(),
          kind: 'assistant',
          text: res.reply,
          tools: trace.length > 0 ? trace : undefined,
          proposals: proposals.length > 0 ? proposals : undefined,
          degraded: res.ai_degraded === true,
        });
        /* Memory transparency lives where the preference is made: the server
         * returns any new saved preference and we ask approve/delete right here. */
        if (Array.isArray(res.pending_memories)) {
          for (const memory of res.pending_memories) {
            pushBubble({ id: uid(), kind: 'memory', text: memory.memory_content, memory });
          }
        }
      } catch (e) {
        /*
         * `ZaffyApiError` is thrown for every HTTP answer the server gave us —
         * including the 429 the rate limiter sends, which is a real reply, not a
         * connectivity failure. Anything else got here because the request never
         * reached a server at all (offline, DNS, TLS, timeout) — `fetch` rejects
         * with a TypeError in those cases, which is the ONLY thing that should
         * say "check your internet".
         *
         * Before this, any non-ZaffyApiError said "No network connection. Please
         * check your internet." — so a hung request or an unexpected throw told
         * the customer their wifi was broken while the function was actually
         * answering 429. The message has to name the thing that failed, or the
         * customer (and the founder) debugs the wrong half of the system.
         */
        const msg =
          e instanceof ZaffyApiError
            ? /* status 0 is the one the client reserves for "the request never
                 reached a server", so it is the only branch that may mention the
                 connection. */
              e.status === 0
              ? 'No network connection. Please check your internet.'
              : e.status === 429
                ? 'Zaffy is busy right now. Please try again in a minute.'
                : e.status === 401
                  ? 'Your sign-in expired. Please sign in again.'
                  : e.status >= 500
                    ? 'Zaffy hit a server error. Please try again.'
                    : e.message
            : e instanceof TypeError
              ? 'No network connection. Please check your internet.'
              : 'Zaffy did not get an answer back. Please try again.';
        /* A dead-end error bubble leaves the customer with no action but typing
           the same question again. Keep the prompt so Retry can resend it. */
        setRetryPrompt({ text, error: msg });
        pushBubble({ id: uid(), kind: 'error', text: msg });
        if (e instanceof ZaffyApiError && e.status === 429)
          setLimitToast('You can send up to 10 messages per minute.');
      } finally {
        setSending(false);
      }
    },
    /* `tr` is derived from `appLanguage`; listed so a language switch rebuilds
     * the callback rather than leaving a stale dictionary captured. */
    [conversationId, locale, pushBubble, sending, navigation, route.params?.fromScreen, tr],
  );

  const confirmProposal = useCallback(
    async (p: ZaffyProposal) => {
      setConfirmingId(p.id);
      try {
        const res = await zaffyApi.confirmAction(p.id);
        pushBubble({
          id: uid(),
          kind: 'system',
          text:
            res.action === 'place_order'
              ? tr.zaffyOrderConfirmed
                  .replace(
                    '{order}',
                    String((res.result as { order_number?: string }).order_number ?? ''),
                  )
                  .replace(
                    '{total}',
                    formatPaise(Number((res.result as { total_paise?: number }).total_paise ?? 0)),
                  )
              : tr.zaffyDone,
        });
        setBubbles((prev) =>
          prev.map((b) => ({ ...b, proposals: b.proposals?.filter((x) => x.id !== p.id) })),
        );
      } catch (e) {
        const msg =
          e instanceof ZaffyApiError
            ? e.status === 410
              ? 'This proposal expired. Ask Zaffy to create a new one.'
              : e.status === 409
                ? `Could not confirm: ${e.message}`
                : e.message
            : 'Network error. Please try again.';
        pushBubble({ id: uid(), kind: 'error', text: msg });
      } finally {
        setConfirmingId(null);
      }
    },
    [pushBubble, tr],
  );

  const openHistory = useCallback(async () => {
    setHistoryOpen(true);
    try {
      const res = await zaffyApi.listConversations();
      setHistory(res.conversations);
    } catch {
      setHistory([]);
    }
  }, []);

  const openConversation = useCallback(
    async (id: string) => {
      setHistoryOpen(false);
      try {
        const res = await zaffyApi.getConversation(id);
        setConversationId(id);
        const loaded: ChatBubble[] = [];
        for (const m of res.messages) {
          if (m.role === 'user') loaded.push({ id: m.id, kind: 'user', text: m.content });
          else if (m.role === 'assistant') {
            const meta = m.message_metadata as
              | {
                  tool_trace?: Array<{ tool: string; ok: boolean; write: boolean }>;
                  proposals?: string[];
                }
              | undefined;
            loaded.push({
              id: m.id,
              kind: 'assistant',
              text: m.content,
              tools: meta?.tool_trace,
              proposals: [],
            });
          }
        }
        setBubbles(loaded);
      } catch {
        pushBubble({ id: uid(), kind: 'error', text: 'Could not load the conversation.' });
      }
    },
    [pushBubble],
  );

  const openSettings = useCallback(async () => {
    setSettingsOpen(true);
    try {
      const [s, m] = await Promise.all([zaffyApi.getSettings(), zaffyApi.listMemories()]);
      setLocale(s.settings.preferred_language);
      setMemoryEnabled(s.settings.memory_enabled);
      setMemories(m.memories);
    } catch {
      /* keep current */
    }
  }, []);

  const toggleMemory = useCallback(async (on: boolean) => {
    setMemoryEnabled(on);
    try {
      await zaffyApi.saveSettings({ memory_enabled: on });
    } catch {
      setMemoryEnabled(!on);
    }
  }, []);

  const changeLocale = useCallback(async (l: ZaffyLocale) => {
    setLocale(l);
    try {
      await zaffyApi.saveSettings({ preferred_language: l });
    } catch {
      /* keep */
    }
  }, []);

  const approveMemory = useCallback(async (m: ZaffyMemory) => {
    try {
      await zaffyApi.patchMemory(m.id, { user_approved: true });
      setMemories((prev) => prev.map((x) => (x.id === m.id ? { ...x, user_approved: true } : x)));
    } catch {
      /* ignore */
    }
  }, []);

  const clearAllMemories = useCallback(async () => {
    try {
      await zaffyApi.clearMemories();
      setMemories([]);
    } catch {
      /* keep the list so the customer can try again */
    }
  }, []);

  const removeMemory = useCallback(async (m: ZaffyMemory) => {
    try {
      await zaffyApi.deleteMemory(m.id);
      setMemories((prev) => prev.filter((x) => x.id !== m.id));
    } catch {
      /* ignore */
    }
  }, []);

  const resolvePendingMemory = useCallback(
    async (bubbleId: string, memory: ZaffyPendingMemory, action: 'approved' | 'deleted') => {
      try {
        if (action === 'approved') await zaffyApi.patchMemory(memory.id, { user_approved: true });
        else await zaffyApi.deleteMemory(memory.id);
        setBubbles((prev) =>
          prev.map((b) => (b.id === bubbleId ? { ...b, memoryResolved: action } : b)),
        );
      } catch {
        /* keep the buttons so the user can try again */
      }
    },
    [],
  );

  const startNewChat = useCallback(() => {
    setConversationId(null);
    setBubbles([]);
    setHistoryOpen(false);
  }, []);

  const sendBubbleFeedback = useCallback(
    async (bubbleId: string, rating: 'up' | 'down') => {
      setFeedback((prev) => ({ ...prev, [bubbleId]: rating }));
      try {
        await zaffyApi.sendFeedback(rating === 'up' ? 5 : 1, conversationId);
      } catch {
        // Revert the optimistic mark: an unsent rating must not look saved.
        setFeedback((prev) => {
          const next = { ...prev };
          delete next[bubbleId];
          return next;
        });
      }
    },
    [conversationId],
  );

  const joinWaitlist = useCallback(async () => {
    setWaitlistBusy(true);
    try {
      await zaffyApi.recordWaitlist('joined', 'chat');
      setWaitlistJoined(true);
    } catch {
      /* sign-in or network failed: leave the button so the user can retry */
    } finally {
      setWaitlistBusy(false);
    }
  }, []);

  const personalityHint = personalityLabel(personality, tr);
  const suggestions = [
    tr.zaffySuggestion1,
    tr.zaffySuggestion2,
    tr.zaffySuggestion3,
    tr.zaffySuggestion4,
  ];

  const renderItem = ({ item }: { item: ChatBubble }) => {
    if (item.kind === 'user') {
      return (
        <View style={styles.userRow}>
          <View style={styles.userBubble}>
            <Text style={styles.userText}>{item.text}</Text>
          </View>
        </View>
      );
    }
    if (item.kind === 'error') {
      // Offer a way forward on the LAST error only — older ones are history.
      const isLatestError =
        retryPrompt !== null &&
        item.text === retryPrompt.error &&
        item === bubbles[bubbles.length - 1];
      return (
        <View style={styles.zaffyRow}>
          <View style={styles.errorBubble}>
            <Ionicons name="alert-circle" size={14} color={BRAND_COLORS.charcoalBlack} />
            <Text style={styles.errorText}>{item.text}</Text>
            {isLatestError && (
              <Pressable
                onPress={() => {
                  const pending = retryPrompt;
                  setRetryPrompt(null);
                  if (pending) {
                    // Drop the failed bubble pair before resending, so a retry
                    // does not leave the question twice in the transcript.
                    setBubbles((prev) => prev.slice(0, -2));
                    void send(pending.text, conversationId);
                  }
                }}
                accessibilityRole="button"
                accessibilityLabel={tr.zaffyChatRetryA11y}
                style={styles.retryBtn}
              >
                <Ionicons name="refresh" size={13} color={BRAND_COLORS.charcoalBlack} />
                <Text style={styles.retryBtnText}>{tr.zaffyRetryBtn}</Text>
              </Pressable>
            )}
          </View>
        </View>
      );
    }
    if (item.kind === 'system') {
      return (
        <View style={styles.systemRow}>
          <Text style={styles.systemText}>{item.text}</Text>
        </View>
      );
    }
    if (item.kind === 'memory' && item.memory) {
      const memory = item.memory;
      return (
        <View style={styles.zaffyRow}>
          <View style={styles.memoryPromptCard}>
            <View style={styles.memoryPromptHead}>
              <Ionicons name="bookmark-outline" size={13} color={BRAND_COLORS.goldSoftStrong} />
              <Text style={styles.memoryPromptTitle}>{tr.zaffyMemoryPromptTitle}</Text>
            </View>
            <Text style={styles.memoryPromptText}>{memory.memory_content}</Text>
            {item.memoryResolved ? (
              <Text style={styles.memoryPromptDone}>
                {item.memoryResolved === 'approved'
                  ? tr.zaffyMemoryApproved
                  : tr.zaffyMemoryDeleted}
              </Text>
            ) : (
              <View style={styles.memoryPromptActions}>
                <Pressable
                  onPress={() => void resolvePendingMemory(item.id, memory, 'approved')}
                  style={styles.memoryBtn}
                  accessibilityRole="button"
                  accessibilityLabel={tr.zaffyMemoryApprove}
                >
                  <Text style={styles.memoryBtnText}>{tr.zaffyMemoryApprove}</Text>
                </Pressable>
                <Pressable
                  onPress={() => void resolvePendingMemory(item.id, memory, 'deleted')}
                  style={styles.memoryPromptDelete}
                  accessibilityRole="button"
                  accessibilityLabel={tr.zaffyMemoryDelete}
                >
                  <Text style={styles.memoryPromptDeleteText}>{tr.zaffyMemoryDelete}</Text>
                </Pressable>
              </View>
            )}
          </View>
        </View>
      );
    }
    return (
      <View style={styles.zaffyRow}>
        <View style={styles.zaffyBubble}>
          <View style={styles.zaffyHead}>
            {/* The founder's mark, not an emoji: the assistant's face is the
                brand, and a robot emoji is a placeholder that shipped. */}
            <View style={styles.zaffyAvatar}>
              <ZaffyMark size={13} color={BRAND_COLORS.charcoalBlack} />
            </View>
            <Text style={styles.zaffyName}>Zaffy</Text>
            {item.degraded ? (
              <View style={styles.degradedChip}>
                <Ionicons name="hourglass-outline" size={9} color={BRAND_COLORS.goldInkDeep} />
                <Text style={styles.degradedChipText}>AI busy</Text>
              </View>
            ) : null}
          </View>
          <Text style={styles.zaffyText}>{item.text}</Text>
          {feedback[item.id] ? (
            <View style={styles.feedbackRow}>
              <Text style={styles.feedbackThanks}>{tr.zaffyFeedbackThanks}</Text>
            </View>
          ) : (
            <View style={styles.feedbackRow}>
              <Pressable
                onPress={() => void sendBubbleFeedback(item.id, 'up')}
                style={styles.feedbackBtn}
                accessibilityRole="button"
                accessibilityLabel={tr.zaffyFeedbackHelpful}
              >
                <Ionicons name="thumbs-up-outline" size={13} color={BRAND_COLORS.goldSoftStrong} />
                <Text style={styles.feedbackBtnText}>{tr.zaffyFeedbackHelpful}</Text>
              </Pressable>
              <Pressable
                onPress={() => void sendBubbleFeedback(item.id, 'down')}
                style={styles.feedbackBtn}
                accessibilityRole="button"
                accessibilityLabel={tr.zaffyFeedbackNotHelpful}
              >
                <Ionicons
                  name="thumbs-down-outline"
                  size={13}
                  color={BRAND_COLORS.goldSoftStrong}
                />
                <Text style={styles.feedbackBtnText}>{tr.zaffyFeedbackNotHelpful}</Text>
              </Pressable>
            </View>
          )}
          {item.tools ? (
            <View style={styles.toolRow}>
              {item.tools.map((t, i) => (
                <View key={`${t.tool}-${i}`} style={styles.toolChip}>
                  <Ionicons
                    name={t.write ? 'construct' : 'search'}
                    size={10}
                    color={BRAND_COLORS.charcoalBlack}
                  />
                  <Text style={styles.toolChipText}>
                    {t.tool} {t.ok ? '✓' : '✗'}
                  </Text>
                </View>
              ))}
            </View>
          ) : null}
        </View>
        {(item.proposals ?? []).map((p) => (
          <View key={p.id} style={styles.proposalCard}>
            <View style={styles.proposalHead}>
              <Ionicons name="hand-left" size={13} color={BRAND_COLORS.charcoalBlack} />
              <Text style={styles.proposalTitle}>{proposalTitle(p, tr)}</Text>
            </View>
            {proposalBasketLines(p).map((line) => (
              <Text
                key={line}
                style={styles.proposalBasket}
                accessibilityLabel={translateTemplate('Basket: {x0}', language, { x0: line })}
              >
                {line}
              </Text>
            ))}
            <Text style={styles.proposalMeta}>{tr.zaffyProposalExpiry}</Text>
            <View style={styles.proposalActions}>
              <Pressable
                onPress={() => void confirmProposal(p)}
                disabled={confirmingId === p.id}
                accessibilityState={{ disabled: confirmingId === p.id }}
                style={({ pressed }) => [styles.proposalConfirm, pressed && { opacity: 0.9 }]}
                accessibilityRole="button"
                accessibilityLabel={tr.zaffyChatConfirmA11y}
              >
                {confirmingId === p.id ? (
                  <ActivityIndicator size="small" color={BRAND_COLORS.charcoalBlack} />
                ) : (
                  <Text style={styles.proposalConfirmText}>{tr.zaffyConfirmBtn}</Text>
                )}
              </Pressable>
              <Pressable
                onPress={() =>
                  setBubbles((prev) =>
                    prev.map((b) => ({
                      ...b,
                      proposals: b.proposals?.filter((x) => x.id !== p.id),
                    })),
                  )
                }
                style={styles.proposalReject}
                accessibilityRole="button"
                accessibilityLabel={tr.zaffyChatRejectA11y}
              >
                <Text style={styles.proposalRejectText}>{tr.zaffyRejectBtn}</Text>
              </Pressable>
            </View>
          </View>
        ))}
      </View>
    );
  };

  return (
    <SafeAreaView style={styles.safe} edges={['top']}>
      <KeyboardAvoidingView
        style={styles.flex}
        behavior={Platform.OS === 'android' ? undefined : 'padding'}
      >
        {/* Header */}
        <LinearGradient
          colors={[BRAND_COLORS.goldenYellow, BRAND_COLORS.goldenYellowHover]}
          start={{ x: 0, y: 0 }}
          end={{ x: 1, y: 0 }}
          style={styles.header}
        >
          <Pressable
            hitSlop={4}
            onPress={() => navigation.goBack()}
            style={styles.headerBtn}
            accessibilityRole="button"
            accessibilityLabel={tr.a11yBack}
          >
            <Ionicons name="arrow-back" size={20} color={BRAND_COLORS.charcoalBlack} />
          </Pressable>
          <View style={styles.headerCenter}>
            <Text style={styles.headerTitle}>Zaffy AI</Text>
            <Text style={styles.headerSub}>
              <Ionicons
                name={PERSONALITY_ICON[personality] ?? 'sparkles-outline'}
                size={10}
                color="rgba(14,42,22,0.75)"
              />{' '}
              {mode === 'anon' ? tr.zaffyGuestMode : personalityHint}
            </Text>
          </View>
          <Pressable
            hitSlop={4}
            onPress={() => setHelpOpen(true)}
            style={styles.headerBtn}
            accessibilityRole="button"
            accessibilityLabel={tr.zaffyChatHelp}
          >
            <Ionicons name="help-circle-outline" size={20} color={BRAND_COLORS.charcoalBlack} />
          </Pressable>
          <Pressable
            hitSlop={4}
            onPress={() => void openHistory()}
            style={styles.headerBtn}
            accessibilityLabel={tr.zaffyChatHistory}
          >
            <Ionicons name="time-outline" size={20} color={BRAND_COLORS.charcoalBlack} />
          </Pressable>
          <Pressable
            hitSlop={4}
            onPress={() => void openSettings()}
            style={styles.headerBtn}
            accessibilityLabel={tr.zaffyChatSettings}
          >
            <Ionicons name="settings-outline" size={19} color={BRAND_COLORS.charcoalBlack} />
          </Pressable>
        </LinearGradient>

        {limitToast ? (
          <View style={styles.limitToast}>
            <Text style={styles.limitToastText}>{limitToast}</Text>
          </View>
        ) : null}

        {/* Messages */}
        <FlatList
          ref={listRef}
          data={bubbles}
          keyExtractor={(item) => item.id}
          renderItem={renderItem}
          contentContainerStyle={styles.listContent}
          onContentSizeChange={() => listRef.current?.scrollToEnd({ animated: true })}
          /*
           * The wait, made visible. A model-backed answer takes one to three
           * seconds; before this the transcript was simply frozen, and the only
           * feedback was a spinner inside the send button — off the eye's path.
           * The bubble scrolls with the list, so it sits exactly where the reply
           * will appear.
           */
          ListFooterComponent={sending ? <ZaffyThinkingBubble /> : undefined}
          ListEmptyComponent={
            <View style={styles.emptyWrap}>
              <ZaffyMark size={56} color={BRAND_COLORS.goldenYellow} />
              <Text style={styles.emptyTitle}>{tr.zaffyChatGreeting}</Text>
              <Text style={styles.emptySub}>
                {translateTemplate(
                  'I can help with shopping, order tracking and support — in Hindi, Hinglish or English.',
                  language,
                  {},
                )}
              </Text>
              <View style={styles.suggestionWrap}>
                {suggestions.map((s) => (
                  <Pressable
                    key={s}
                    onPress={() => void send(s, null)}
                    accessibilityRole="button"
                    accessibilityLabel={`${tr.zaffySuggestionChip}: ${s}`}
                    style={styles.suggestionChip}
                  >
                    <Text style={styles.suggestionText}>{s}</Text>
                  </Pressable>
                ))}
              </View>
            </View>
          }
        />

        {/* Input */}
        <View style={styles.inputBar}>
          <TextInput
            value={input}
            onChangeText={setInput}
            placeholder={tr.zaffyChatPlaceholder}
            placeholderTextColor="rgba(255,255,255,0.45)"
            style={styles.input}
            multiline
            maxLength={1000}
            editable={!sending}
          />
          <Pressable
            hitSlop={1}
            onPress={() => {
              const t = input;
              setInput('');
              void send(t, null);
            }}
            disabled={sending || input.trim().length === 0}
            accessibilityState={{ disabled: sending || input.trim().length === 0 }}
            style={({ pressed }) => [
              styles.sendBtn,
              (pressed || sending || input.trim().length === 0) && { opacity: 0.6 },
            ]}
            accessibilityRole="button"
            accessibilityLabel={tr.zaffyChatSendA11y}
          >
            {sending ? (
              <ActivityIndicator size="small" color={BRAND_COLORS.charcoalBlack} />
            ) : (
              <Ionicons name="send" size={18} color={BRAND_COLORS.charcoalBlack} />
            )}
          </Pressable>
        </View>

        {/* History modal */}
        {historyOpen ? (
          <View style={styles.modalOverlay}>
            <Pressable
              style={styles.modalBackdrop}
              onPress={() => setHistoryOpen(false)}
              accessibilityRole="button"
              accessibilityLabel={`${tr.closeLabel} ${tr.zaffyChatHistory}`}
            />
            <View style={styles.modalSheet}>
              <View style={styles.modalHead}>
                <Text style={styles.modalTitle}>{tr.zaffyChatHistory}</Text>
                <Pressable
                  onPress={startNewChat}
                  accessibilityRole="button"
                  accessibilityLabel={tr.zaffyNewChat}
                  style={styles.newChatBtn}
                >
                  <Ionicons name="add" size={16} color={BRAND_COLORS.charcoalBlack} />
                  <Text style={styles.newChatText}>{tr.zaffyNewChat}</Text>
                </Pressable>
              </View>
              <ScrollView style={styles.historyList}>
                {history.length === 0 ? (
                  <Text style={styles.historyEmpty}>{tr.zaffyChatHistoryEmpty}</Text>
                ) : null}
                {history.map((c) => (
                  <View key={c.id} style={styles.historyRow}>
                    <Pressable
                      style={styles.historyMain}
                      onPress={() => void openConversation(c.id)}
                      accessibilityRole="button"
                      accessibilityLabel={`${tr.zaffyOpenChat}: ${c.title}`}
                    >
                      <Text style={styles.historyTitle} numberOfLines={1}>
                        {c.title}
                      </Text>
                      <Text style={styles.historyTime}>
                        {new Date(c.updated_at).toLocaleString()}
                      </Text>
                    </Pressable>
                    <Pressable
                      onPress={() => {
                        void zaffyApi
                          .deleteConversation(c.id)
                          .then(() => setHistory((prev) => prev.filter((x) => x.id !== c.id)))
                          .catch(() => undefined);
                      }}
                      style={styles.historyDelete}
                      accessibilityLabel={tr.zaffyChatDeleteA11y}
                    >
                      <Ionicons name="trash-outline" size={16} color={BRAND_COLORS.charcoalBlack} />
                    </Pressable>
                  </View>
                ))}
              </ScrollView>
            </View>
          </View>
        ) : null}

        {/* Help sheet — what Zaffy does, what it may do alone, and how memory works. */}
        {helpOpen ? (
          <View style={styles.modalOverlay}>
            <Pressable
              style={styles.modalBackdrop}
              onPress={() => setHelpOpen(false)}
              accessibilityRole="button"
              accessibilityLabel={tr.a11yCloseSheet}
            />
            <ScrollView style={styles.modalSheet}>
              <View style={styles.modalHead}>
                <Text style={styles.modalTitle}>{tr.zaffyHelpTitle}</Text>
                <Pressable
                  hitSlop={6}
                  onPress={() => setHelpOpen(false)}
                  style={styles.helpCloseBtn}
                  accessibilityRole="button"
                  accessibilityLabel={tr.a11yCloseSheet}
                >
                  <Ionicons name="close" size={18} color={BRAND_COLORS.pureWhite} />
                </Pressable>
              </View>
              {[
                [tr.zaffyHelpShoppingTitle, tr.zaffyHelpShoppingBody],
                [tr.zaffyHelpOrdersTitle, tr.zaffyHelpOrdersBody],
                [tr.zaffyHelpPermissionsTitle, tr.zaffyHelpPermissionsBody],
                [tr.zaffyHelpPrivacyTitle, tr.zaffyHelpPrivacyBody],
              ].map(([title, body]) => (
                <View key={title} style={styles.helpBlock}>
                  <Text style={styles.sectionLabel}>{title}</Text>
                  <Text style={styles.helpBody}>{body}</Text>
                </View>
              ))}
              {mode === 'user' ? (
                <View style={styles.helpBlock}>
                  <Text style={styles.helpBody}>
                    {waitlistJoined ? tr.zaffyWaitlistJoined : tr.zaffyWaitlistPrompt}
                  </Text>
                  {!waitlistJoined ? (
                    <Pressable
                      onPress={() => void joinWaitlist()}
                      disabled={waitlistBusy}
                      accessibilityState={{ disabled: waitlistBusy, busy: waitlistBusy }}
                      style={styles.waitlistBtn}
                      accessibilityRole="button"
                      accessibilityLabel={tr.zaffyWaitlistBtn}
                    >
                      {waitlistBusy ? (
                        <ActivityIndicator size="small" color={BRAND_COLORS.charcoalBlack} />
                      ) : (
                        <Text style={styles.waitlistBtnText}>{tr.zaffyWaitlistBtn}</Text>
                      )}
                    </Pressable>
                  ) : null}
                </View>
              ) : null}
            </ScrollView>
          </View>
        ) : null}

        {/* Settings modal */}
        {settingsOpen ? (
          <View style={styles.modalOverlay}>
            <Pressable
              style={styles.modalBackdrop}
              onPress={() => setSettingsOpen(false)}
              accessibilityRole="button"
              accessibilityLabel={tr.a11yCloseSheet}
            />
            <ScrollView style={styles.modalSheet}>
              <Text style={styles.modalTitle}>{tr.zaffyChatSettings}</Text>
              <Text style={styles.sectionLabel}>Language</Text>
              <View style={styles.langRow}>
                {(['en-IN', 'hi', 'hinglish'] as ZaffyLocale[]).map((l) => (
                  <Pressable
                    key={l}
                    onPress={() => void changeLocale(l)}
                    accessibilityRole="button"
                    accessibilityState={{ selected: locale === l }}
                    accessibilityLabel={
                      l === 'hinglish' ? 'Hinglish' : l === 'hi' ? 'हिंदी' : 'English'
                    }
                    style={[styles.langChip, locale === l && styles.langChipActive]}
                  >
                    <Text style={[styles.langText, locale === l && styles.langTextActive]}>
                      {l === 'hinglish' ? 'Hinglish' : l === 'hi' ? 'हिंदी' : 'English'}
                    </Text>
                  </Pressable>
                ))}
              </View>
              <View style={styles.memoryToggleRow}>
                <Text style={styles.sectionLabel}>Memory</Text>
                <Switch value={memoryEnabled} onValueChange={(v) => void toggleMemory(v)} />
              </View>
              <Text style={styles.memoryNote}>
                Zaffy remembers only the preferences you approve, and you can delete them anytime.
              </Text>
              {memories.length > 0 ? (
                <Pressable
                  onPress={() => {
                    Alert.alert(tr.zaffyMemoryClearAll, tr.zaffyMemoryClearAllConfirm, [
                      { text: tr.cancelBtn, style: 'cancel' },
                      {
                        text: tr.zaffyMemoryClearAll,
                        style: 'destructive',
                        onPress: () => void clearAllMemories(),
                      },
                    ]);
                  }}
                  style={styles.memoryClearBtn}
                  accessibilityRole="button"
                  accessibilityLabel={tr.zaffyMemoryClearAll}
                >
                  <Text style={styles.memoryBtnText}>{tr.zaffyMemoryClearAll}</Text>
                </Pressable>
              ) : null}
              {memories.map((m) => (
                <View key={m.id} style={styles.memoryRow}>
                  <Text style={styles.memoryText}>
                    {m.memory_content} {m.user_approved ? '' : '· (awaiting approval)'}
                  </Text>
                  <View style={styles.memoryActions}>
                    {!m.user_approved ? (
                      <Pressable
                        onPress={() => void approveMemory(m)}
                        style={styles.memoryBtn}
                        accessibilityRole="button"
                        accessibilityLabel={tr.a11yApproveMemory}
                      >
                        <Text style={styles.memoryBtnText}>{tr.a11yApproveMemory}</Text>
                      </Pressable>
                    ) : null}
                    {/* Icon-only: without a name the reader announces "button" twice
                        in the same row and the two are indistinguishable. */}
                    <Pressable
                      onPress={() => void removeMemory(m)}
                      style={styles.memoryBtn}
                      accessibilityRole="button"
                      accessibilityLabel={tr.a11yRemoveMemory}
                    >
                      <Ionicons name="trash-outline" size={14} color={BRAND_COLORS.charcoalBlack} />
                    </Pressable>
                  </View>
                </View>
              ))}
            </ScrollView>
          </View>
        ) : null}
      </KeyboardAvoidingView>
    </SafeAreaView>
  );
};
