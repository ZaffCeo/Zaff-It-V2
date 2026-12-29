import React, { useCallback, useState } from 'react';
import { FlatList, KeyboardAvoidingView, Platform, Pressable, TextInput, View } from 'react-native';
import { Text } from '@/components/LocalizedText';
import { SafeAreaView } from 'react-native-safe-area-context';
import Ionicons from '@expo/vector-icons/Ionicons';
import { useNavigation } from '@react-navigation/native';
import { BRAND_COLORS } from '@zaff-it/shared/tokens';
import { getTranslation } from '@/i18n';
import { useAppStore } from '@/store/useAppStore';
import { EmptyState, ErrorRetryBanner, LoadingSkeleton } from '@/components/StateViews';
import { ConfirmSheet } from '@/shared/ui';
import { useAsyncData } from '@/shared/hooks/useAsyncData';
import { zaffyApi } from '@/integrations/ai/zaffy';
import type { ZaffyListItem } from '@/integrations/ai/zaffy';
import { log } from '@/core/logging/logger';
import { ShoppingListCartResult, type FillResult } from './ShoppingListCartResult';
import { shoppingListStyles as s } from './shoppingListStyles';

/**
 * The shopping list the customer keeps, separate from the cart.
 */
export const ShoppingListScreen: React.FC = () => {
  const navigation = useNavigation();
  const language = useAppStore((state) => state.language);
  const t = getTranslation(language);
  const [draft, setDraft] = useState('');
  const [busy, setBusy] = useState(false);
  const [filling, setFilling] = useState(false);
  const [fill, setFill] = useState<FillResult | null>(null);
  const [actionError, setActionError] = useState<string | null>(null);
  const [confirmClearOpen, setConfirmClearOpen] = useState(false);
  const [refreshing, setRefreshing] = useState(false);

  const load = useCallback(async () => (await zaffyApi.getShoppingList()).items, []);
  const { data, loading, error, reload, setData } = useAsyncData<ZaffyListItem[]>({
    load,
    initial: [],
  });

  const handleRefresh = useCallback(async () => {
    setRefreshing(true);
    try {
      await reload();
    } finally {
      setRefreshing(false);
    }
  }, [reload]);

  const remaining = data.filter((item) => !item.checked).length;

  const makeCart = useCallback(async () => {
    if (filling) return;
    setFilling(true);
    setActionError(null);
    try {
      setFill(await zaffyApi.fillCartFromList());
    } catch (err) {
      log.warn('shopping list: cart fill failed', { err: String(err) });
      setActionError(t.shoppingListError);
    } finally {
      setFilling(false);
    }
  }, [filling, t.shoppingListError]);

  const add = useCallback(async () => {
    const name = draft.trim();
    if (name === '' || busy) return;
    setBusy(true);
    setActionError(null);
    try {
      const { item } = await zaffyApi.addListItem({ name });
      setData((prev) => [...prev, item]);
      setDraft('');
    } catch (err) {
      log.warn('shopping-list', 'add failed', err);
      setActionError(t.shoppingListError);
    } finally {
      setBusy(false);
    }
  }, [busy, draft, setData, t.shoppingListError]);

  const toggle = useCallback(
    async (item: ZaffyListItem) => {
      const next = !item.checked;
      setActionError(null);
      setData((prev) => prev.map((row) => (row.id === item.id ? { ...row, checked: next } : row)));
      try {
        await zaffyApi.patchListItem(item.id, { checked: next });
      } catch (err) {
        log.warn('shopping-list', 'tick failed', err);
        setData((prev) =>
          prev.map((row) => (row.id === item.id ? { ...row, checked: item.checked } : row)),
        );
      }
    },
    [setData],
  );

  const remove = useCallback(
    async (item: ZaffyListItem) => {
      const before = data;
      setActionError(null);
      setData((prev) => prev.filter((row) => row.id !== item.id));
      try {
        await zaffyApi.deleteListItem(item.id);
      } catch (err) {
        log.warn('shopping-list', 'delete failed', err);
        setData(before);
        setActionError(t.shoppingListError);
      }
    },
    [data, setData, t.shoppingListError],
  );

  const clearAll = useCallback(() => {
    setConfirmClearOpen(true);
  }, []);

  const confirmClearAll = useCallback(() => {
    const before = data;
    setConfirmClearOpen(false);
    setActionError(null);
    setData([]);
    void zaffyApi.clearShoppingList().catch((err) => {
      log.warn('shopping-list', 'clear failed', err);
      setData(before);
      setActionError(t.shoppingListError);
    });
  }, [data, setData, t.shoppingListError]);

  const renderItem = useCallback(
    ({ item }: { item: ZaffyListItem }) => (
      <View style={s.row}>
        <Pressable
          accessibilityRole="checkbox"
          accessibilityState={{ checked: item.checked }}
          accessibilityLabel={item.name}
          hitSlop={8}
          onPress={() => void toggle(item)}
          style={[s.check, item.checked ? s.checkOn : null]}
        >
          {item.checked ? (
            <Ionicons name="checkmark" size={18} color={BRAND_COLORS.pureWhite} />
          ) : null}
        </Pressable>
        <View style={s.rowBody}>
          <Text style={[s.rowName, item.checked ? s.rowNameDone : null]}>{item.name}</Text>
          <Text style={s.rowQty}>
            {item.qty}
            {item.unit ? ` ${item.unit}` : ''}
          </Text>
        </View>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={`${t.shoppingListRemove} ${item.name}`}
          onPress={() => void remove(item)}
          style={s.deleteButton}
        >
          <Ionicons name="close" size={20} color={BRAND_COLORS.charcoalBlack} />
        </Pressable>
      </View>
    ),
    [remove, t.shoppingListRemove, toggle],
  );

  return (
    <SafeAreaView style={s.screen} edges={['top', 'bottom']}>
      <View style={s.header}>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel="Go back"
          style={s.backButton}
          onPress={() => {
            if (navigation.canGoBack()) navigation.goBack();
            else navigation.navigate('CustomerTabs' as never);
          }}
        >
          <Ionicons name="chevron-back" size={24} color={BRAND_COLORS.charcoalBlack} />
        </Pressable>
        <Text style={s.headerTitle}>{t.shoppingListTitle}</Text>
        {data.length > 0 ? (
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={t.shoppingListClearAll}
            onPress={clearAll}
            style={s.clearButton}
          >
            <Text style={s.clearText}>{t.shoppingListClearAll}</Text>
          </Pressable>
        ) : null}
      </View>

      <KeyboardAvoidingView
        style={{ flex: 1 }}
        behavior={Platform.OS === 'ios' ? 'padding' : undefined}
      >
        <View style={s.addRow}>
          <TextInput
            value={draft}
            onChangeText={setDraft}
            placeholder={t.shoppingListAddPlaceholder}
            placeholderTextColor={BRAND_COLORS.charcoalBlack + '66'}
            style={s.input}
            returnKeyType="done"
            onSubmitEditing={() => void add()}
            maxLength={80}
          />
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={t.shoppingListAdd}
            onPress={() => void add()}
            disabled={draft.trim() === '' || busy}
            accessibilityState={{ disabled: draft.trim() === '' || busy }}
            style={[s.addButton, draft.trim() === '' || busy ? s.addButtonDisabled : null]}
          >
            <Ionicons name="add" size={26} color={BRAND_COLORS.charcoalBlack} />
          </Pressable>
        </View>

        {error || actionError ? (
          <ErrorRetryBanner
            message={error ?? actionError ?? ''}
            retryLabel={t.retryBtn}
            onRetry={() => {
              setActionError(null);
              void reload();
            }}
          />
        ) : null}

        {loading && data.length === 0 ? (
          <LoadingSkeleton rows={4} />
        ) : (
          <FlatList
            data={data}
            keyExtractor={(item) => item.id}
            renderItem={renderItem}
            contentContainerStyle={s.list}
            ListEmptyComponent={
              <EmptyState
                icon="list-outline"
                title={t.shoppingListEmpty}
                subtitle={t.shoppingListEmptyHint}
              />
            }
            ListFooterComponent={
              data.length > 0 ? (
                <View style={s.footer}>
                  <Text style={s.count}>
                    {remaining} / {data.length} {t.shoppingListLeft}
                  </Text>
                  {fill ? (
                    <ShoppingListCartResult
                      result={fill}
                      t={t}
                      onSeeCart={() => navigation.navigate('CartTab' as never)}
                      onDismiss={() => setFill(null)}
                    />
                  ) : remaining > 0 ? (
                    <Pressable
                      accessibilityRole="button"
                      accessibilityLabel={t.shoppingListMakeCart}
                      onPress={() => void makeCart()}
                      disabled={filling}
                      accessibilityState={{ disabled: filling }}
                      style={[s.cartButton, filling ? s.cartButtonOff : null]}
                    >
                      <Ionicons name="cart-outline" size={20} color={BRAND_COLORS.charcoalBlack} />
                      <Text style={s.cartButtonText}>
                        {filling ? t.shoppingListFilling : t.shoppingListMakeCart}
                      </Text>
                    </Pressable>
                  ) : null}
                </View>
              ) : undefined
            }
            onRefresh={() => void handleRefresh()}
            refreshing={refreshing}
          />
        )}
      </KeyboardAvoidingView>

      <ConfirmSheet
        visible={confirmClearOpen}
        mode="light"
        tone="danger"
        title={t.shoppingListClearAll}
        body={t.shoppingListClearAllConfirm}
        confirmLabel={t.shoppingListClear}
        cancelLabel={t.cancelBtn}
        closeLabel={t.a11yCloseSheet}
        onConfirm={confirmClearAll}
        onCancel={() => setConfirmClearOpen(false)}
      />
    </SafeAreaView>
  );
};
