/**
 * Rider Zaffy — a small, rider-only entry point into the Zaffy assistant.
 *
 * Why its own screen instead of mounting the customer chat:
 * the rider app must not pull in the customer UI tree (variant isolation in
 * `RiderApp.tsx` and `__tests__/variant-isolation.test.ts`). This screen is
 * therefore a plain two-speaker transcript with no proposals, memory cards,
 * history sheet or customer navigation.
 *
 * What it can do is decided by the server, not here: `zaffy-ai-assistant`
 * resolves the role from `user_roles`, and for a rider it exposes only the two
 * read-only tools (`get_my_delivery_tasks`, `get_my_rider_earnings`). Task
 * writes and cash deposit stay buttons on the Duty / Handover / Earnings tabs.
 */
import React, { useCallback, useRef, useState } from 'react';
import {
  ActivityIndicator,
  FlatList,
  KeyboardAvoidingView,
  Platform,
  Pressable,
  View,
} from 'react-native';
import { Text, TextInput } from '@/components/LocalizedText';
import { SafeAreaView, useSafeAreaInsets } from 'react-native-safe-area-context';
import Ionicons from '@expo/vector-icons/Ionicons';
import type { NativeStackScreenProps } from '@react-navigation/native-stack';
import { BRAND_COLORS, BRAND_FAMILY, SPACING, SURFACE_DARK } from '@zaff-it/shared/tokens';
import type { RiderStackParamList } from '@/navigation/types';
import { useAppStore } from '@/store/useAppStore';
import { getTranslation } from '@/i18n';
import { zaffyApi, ZaffyApiError, type ZaffyLocale } from '@/integrations/ai/zaffy';
import { styles } from './riderZaffyStyles';

type Props = NativeStackScreenProps<RiderStackParamList, 'RiderZaffy'>;

interface RiderBubble {
  id: string;
  kind: 'user' | 'assistant' | 'error';
  text: string;
}

function uid(): string {
  return `rb-${Date.now()}-${Math.floor(Math.random() * 1e6)}`;
}

export const RiderZaffyScreen: React.FC<Props> = ({ navigation }) => {
  const insets = useSafeAreaInsets();
  const language = useAppStore((s) => s.language);
  const t = getTranslation(language);
  /* Marwari has no server locale; it reads Hindi (same script). */
  const locale: ZaffyLocale =
    language === 'en' ? 'en-IN' : language === 'hi-Latn' ? 'hinglish' : 'hi';
  const [bubbles, setBubbles] = useState<RiderBubble[]>([]);
  const [input, setInput] = useState('');
  const [sending, setSending] = useState(false);
  const [conversationId, setConversationId] = useState<string | null>(null);
  const listRef = useRef<FlatList<RiderBubble>>(null);

  const send = useCallback(
    async (text: string) => {
      const query = text.trim();
      if (!query || sending) return;
      setInput('');
      setBubbles((prev) => [...prev, { id: uid(), kind: 'user', text: query }]);
      setSending(true);
      try {
        /* The role is read from the signed-in user's `user_roles` on the server.
         * No screen hint is sent: this chat is always rider context. */
        const res = await zaffyApi.chat(query, conversationId, locale);
        if (res.conversation_id) setConversationId(res.conversation_id);
        setBubbles((prev) => [...prev, { id: uid(), kind: 'assistant', text: res.reply }]);
      } catch (e) {
        const msg =
          e instanceof ZaffyApiError
            ? e.status === 0
              ? t.rzErrorNetwork
              : e.status === 401
                ? t.rzErrorSignIn
                : e.status === 429
                  ? t.rzErrorBusy
                  : t.rzErrorGeneric
            : e instanceof TypeError
              ? t.rzErrorNetwork
              : t.rzErrorGeneric;
        setBubbles((prev) => [...prev, { id: uid(), kind: 'error', text: msg }]);
      } finally {
        setSending(false);
      }
    },
    [conversationId, locale, sending, t],
  );

  const renderItem = ({ item }: { item: RiderBubble }) => {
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
      return (
        <View style={styles.zaffyRow}>
          <View style={styles.errorBubble}>
            <Text style={styles.errorText}>{item.text}</Text>
          </View>
        </View>
      );
    }
    return (
      <View style={styles.zaffyRow}>
        <View style={styles.zaffyBubble}>
          <Text style={styles.zaffyName}>Zaffy</Text>
          <Text style={styles.zaffyText}>{item.text}</Text>
        </View>
      </View>
    );
  };

  return (
    <SafeAreaView style={styles.safe} edges={['top']}>
      <KeyboardAvoidingView
        style={styles.flex}
        behavior={Platform.OS === 'android' ? undefined : 'padding'}
      >
        <View style={styles.header}>
          <Pressable
            onPress={() => navigation.goBack()}
            style={styles.headerBtn}
            accessibilityRole="button"
            accessibilityLabel={t.rzBackA11y}
          >
            <Ionicons name="arrow-back" size={20} color={BRAND_COLORS.charcoalBlack} />
          </Pressable>
          <View style={styles.headerCenter}>
            <Text style={styles.headerTitle}>{t.rzTitle}</Text>
            <Text style={styles.headerSub}>{t.rzSubtitle}</Text>
          </View>
        </View>

        <FlatList
          ref={listRef}
          data={bubbles}
          keyExtractor={(item) => item.id}
          renderItem={renderItem}
          contentContainerStyle={styles.listContent}
          onContentSizeChange={() => listRef.current?.scrollToEnd({ animated: true })}
          ListEmptyComponent={
            <View style={styles.emptyWrap}>
              <Text style={styles.emptyTitle}>{t.rzGreeting}</Text>
              <Text style={styles.emptySub}>{t.rzHint}</Text>
              <View style={styles.suggestionWrap}>
                {[t.rzSuggestionTasks, t.rzSuggestionPayout].map((s) => (
                  <Pressable
                    key={s}
                    onPress={() => void send(s)}
                    accessibilityRole="button"
                    accessibilityLabel={s}
                    style={styles.suggestionChip}
                  >
                    <Text style={styles.suggestionText}>{s}</Text>
                  </Pressable>
                ))}
              </View>
            </View>
          }
        />

        <View style={[styles.inputBar, { paddingBottom: Math.max(SPACING.sm, insets.bottom) }]}>
          <TextInput
            value={input}
            onChangeText={setInput}
            placeholder={t.rzPlaceholder}
            placeholderTextColor={SURFACE_DARK.textMuted}
            style={styles.input}
            multiline
            maxLength={500}
            editable={!sending}
          />
          <Pressable
            onPress={() => void send(input)}
            disabled={sending || input.trim().length === 0}
            accessibilityState={{ disabled: sending || input.trim().length === 0 }}
            style={({ pressed }) => [
              styles.sendBtn,
              (pressed || sending || input.trim().length === 0) && { opacity: 0.6 },
            ]}
            accessibilityRole="button"
            accessibilityLabel={t.rzSendA11y}
          >
            {sending ? (
              <ActivityIndicator size="small" color={BRAND_COLORS.charcoalBlack} />
            ) : (
              <Ionicons name="send" size={18} color={BRAND_FAMILY.onBrand} />
            )}
          </Pressable>
        </View>
      </KeyboardAvoidingView>
    </SafeAreaView>
  );
};

export default RiderZaffyScreen;
