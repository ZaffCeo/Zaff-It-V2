/**
 * Zaff ReUse — a neighbour's chair, a cycle by the month, a mixer that works.
 *
 * ## What this screen is, and what it refuses to be
 *
 * The founder's feature: buy, sell and rent, in one place. Three verbs over one list,
 * so the list is the screen and the verb is a tab. Every card is a real person's
 * thing with a price they set.
 *
 * It refuses to take money. There is no "Pay now" here — not because payments are
 * hard, but because a second-hand sale is agreed by two people who meet and a rental
 * is a promise about a thing coming back. Charging for either without a condition
 * report, a deposit contract and a return flow would be theatre, and the one thing
 * this app must never do is take money for something it cannot deliver or refund. The
 * line at the bottom of the list says so in plain words.
 *
 * ## Posting
 *
 * The sheet asks for what the table needs and nothing more: a name, what it is, sell
 * or rent or both, a price (or a day rate, or both), the condition, and the area. The
 * same rules the database enforces are checked here first so a seller reads "enter a
 * price of at least ₹10" instead of an error they cannot act on.
 */
import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  ActivityIndicator,
  Modal,
  Pressable,
  RefreshControl,
  ScrollView,
  View,
} from 'react-native';
import { Text, TextInput } from '@/components/LocalizedText';
import { SafeAreaView } from 'react-native-safe-area-context';
import Ionicons from '@expo/vector-icons/Ionicons';
import { SPACING } from '@zaff-it/shared/tokens';
import { WARM } from '@zaff-it/shared/warm';
import { formatINR } from '@zaff-it/shared/money';
import { useAppStore } from '@/store/useAppStore';
import { getTranslation } from '@/i18n';
import { isSupabaseConfigured, supabase } from '@/core/api/supabase';
import { styles } from './reuseStyles';
import {
  EMPTY_DRAFT,
  REUSE_CATEGORIES,
  REUSE_CONDITIONS,
  draftToRow,
  filterListings,
  priceLine,
  validateDraft,
  type ReuseCategory,
  type ReuseCondition,
  type ReuseDeal,
  type ReuseDraft,
  type ReuseListing,
  type ReuseTab,
} from './reuseModel';

const COLUMNS =
  'id, seller_id, title, description, category_slug, deal, area, condition, price_paise, rent_per_day_paise, deposit_paise, image_url, created_at';

const CATEGORY_ICON: Record<string, React.ComponentProps<typeof Ionicons>['name']> = {
  furniture: 'bed-outline',
  appliances: 'tv-outline',
  electronics: 'phone-portrait-outline',
  books: 'book-outline',
  clothing: 'shirt-outline',
  kitchen: 'restaurant-outline',
  kids: 'happy-outline',
  tools: 'hammer-outline',
  sports: 'bicycle-outline',
  other: 'cube-outline',
};

export const ReUseScreen: React.FC = () => {
  const language = useAppStore((s) => s.language);
  const userId = useAppStore((s) => s.userId);
  const zone = useAppStore((s) => s.zone);
  const t = getTranslation(language);

  const [tab, setTab] = useState<ReuseTab>('all');
  const [listings, setListings] = useState<ReuseListing[]>([]);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [composing, setComposing] = useState(false);
  const [draft, setDraft] = useState<ReuseDraft>(EMPTY_DRAFT);
  const [errors, setErrors] = useState<ReturnType<typeof validateDraft>>({});
  const [posting, setPosting] = useState(false);
  const [toast, setToast] = useState<string | null>(null);

  const load = useCallback(async () => {
    if (!isSupabaseConfigured()) {
      setLoading(false);
      return;
    }
    const { data } = await supabase
      .from('reuse_listings')
      .select(COLUMNS)
      .eq('status', 'active')
      .order('created_at', { ascending: false })
      .limit(60);
    setListings((data ?? []) as unknown as ReuseListing[]);
    setLoading(false);
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  const visible = useMemo(() => filterListings(listings, tab), [listings, tab]);

  const categoryLabel = (slug: string) => {
    const map = t as unknown as Record<string, string>;
    return map[`reuseCat_${slug}`] ?? slug;
  };
  const conditionLabel = (condition: ReuseCondition) =>
    ({
      new: t.reuseConditionNew,
      like_new: t.reuseConditionLikeNew,
      good: t.reuseConditionGood,
      fair: t.reuseConditionFair,
    })[condition];

  const post = async () => {
    const messages = {
      title: t.reuseErrTitle,
      price: t.reuseErrPrice,
      rent: t.reuseErrRent,
      deposit: t.reuseErrDeposit,
      description: t.reuseErrDescription,
    };
    const found = validateDraft(draft, messages);
    setErrors(found);
    if (Object.keys(found).length > 0) return;
    if (!isSupabaseConfigured() || !userId) {
      setToast(t.reuseSignIn);
      return;
    }
    setPosting(true);
    const { error } = await supabase
      .from('reuse_listings')
      .insert(draftToRow(draft, userId, zone?.id ?? null));
    setPosting(false);
    if (error) {
      setToast(t.reuseCouldNotPost);
      return;
    }
    setComposing(false);
    setDraft(EMPTY_DRAFT);
    setToast(t.reusePostedOk);
    setLoading(true);
    await load();
  };

  const tabButton = (value: ReuseTab, label: string) => {
    const active = tab === value;
    return (
      <Pressable
        key={value}
        onPress={() => setTab(value)}
        accessibilityRole="tab"
        accessibilityState={{ selected: active }}
        style={[styles.tab, active ? styles.tabActive : null]}
      >
        <Text style={[styles.tabText, active ? styles.tabTextActive : null]}>{label}</Text>
      </Pressable>
    );
  };

  return (
    <SafeAreaView style={styles.safe} edges={['top', 'left', 'right']}>
      <View style={styles.header}>
        <Text style={styles.title}>{t.reuseTitle}</Text>
        <Text style={styles.subtitle}>{t.reuseSubtitle}</Text>
      </View>

      <View style={styles.tabs} accessibilityRole="tablist">
        {tabButton('all', t.reuseTabAll)}
        {tabButton('buy', t.reuseTabBuy)}
        {tabButton('rent', t.reuseTabRent)}
      </View>

      {toast ? (
        <Pressable onPress={() => setToast(null)} accessibilityRole="button">
          <Text style={styles.toast}>{toast}</Text>
        </Pressable>
      ) : null}

      <ScrollView
        contentContainerStyle={styles.list}
        refreshControl={
          <RefreshControl
            refreshing={refreshing}
            onRefresh={async () => {
              setRefreshing(true);
              await load();
              setRefreshing(false);
            }}
            tintColor={WARM.cta}
          />
        }
      >
        {loading ? (
          <ActivityIndicator color={WARM.cta} style={{ marginTop: SPACING.xl }} />
        ) : visible.length === 0 ? (
          <View style={styles.empty}>
            <Ionicons name="repeat-outline" size={30} color={WARM.faint} />
            <Text style={styles.emptyTitle}>{t.reuseEmpty}</Text>
            <Text style={styles.emptyBody}>{t.reuseCashNote}</Text>
          </View>
        ) : (
          visible.map((listing) => {
            /* `trimZeros`: a neighbour's chair is ₹3,200, not ₹3,200.00 — the
             * document form of this formatter belongs on an invoice. */
            const price = priceLine(
              listing,
              (paise) => formatINR(paise, { trimZeros: true }),
              t.reusePerDay,
              t.reuseDeposit,
            );
            return (
              <View key={listing.id} style={styles.card}>
                <View style={styles.cardIcon}>
                  <Ionicons
                    name={CATEGORY_ICON[listing.category_slug] ?? 'cube-outline'}
                    size={22}
                    color={WARM.cta}
                  />
                </View>
                <View style={styles.cardBody}>
                  <Text style={styles.cardTitle} numberOfLines={1}>
                    {listing.title}
                  </Text>
                  <Text style={styles.cardMeta} numberOfLines={1}>
                    {[
                      conditionLabel(listing.condition),
                      categoryLabel(listing.category_slug),
                      listing.area,
                    ]
                      .filter(Boolean)
                      .join(' · ')}
                  </Text>
                  {price ? (
                    <View style={styles.priceRow}>
                      <Text style={styles.price}>{price.primary}</Text>
                      {price.secondary ? (
                        <Text style={styles.priceAlt}>{price.secondary}</Text>
                      ) : null}
                    </View>
                  ) : null}
                </View>
              </View>
            );
          })
        )}
        <Text style={styles.note}>{t.reuseCashNote}</Text>
      </ScrollView>

      <Pressable
        onPress={() => {
          setDraft(EMPTY_DRAFT);
          setErrors({});
          setComposing(true);
        }}
        accessibilityRole="button"
        accessibilityLabel={t.reusePost}
        style={styles.postButton}
      >
        <Ionicons name="add" size={20} color={WARM.surface} />
        <Text style={styles.postButtonText}>{t.reusePost}</Text>
      </Pressable>

      <Modal
        visible={composing}
        animationType="slide"
        transparent
        onRequestClose={() => setComposing(false)}
      >
        <View style={styles.sheetBackdrop}>
          <View style={styles.sheet}>
            <View style={styles.sheetHead}>
              <Text style={styles.sheetTitle}>{t.reuseFormTitle}</Text>
              <Pressable
                onPress={() => setComposing(false)}
                accessibilityRole="button"
                accessibilityLabel={t.reuseClose}
                hitSlop={10}
              >
                <Ionicons name="close" size={22} color={WARM.muted} />
              </Pressable>
            </View>

            <ScrollView contentContainerStyle={{ gap: SPACING.md, paddingBottom: SPACING.xl }}>
              <TextInput
                value={draft.title}
                onChangeText={(title) => setDraft((d) => ({ ...d, title }))}
                placeholder={t.reuseFormNamePlaceholder}
                placeholderTextColor={WARM.faint}
                style={[styles.input, errors.title ? styles.inputError : null]}
                maxLength={80}
              />
              {errors.title ? <Text style={styles.error}>{errors.title}</Text> : null}

              <Text style={styles.label}>{t.reuseFormCategory}</Text>
              <View style={styles.chips}>
                {REUSE_CATEGORIES.map((slug) => (
                  <Pressable
                    key={slug}
                    onPress={() => setDraft((d) => ({ ...d, category: slug as ReuseCategory }))}
                    accessibilityRole="button"
                    accessibilityState={{ selected: draft.category === slug }}
                    style={[styles.chip, draft.category === slug ? styles.chipActive : null]}
                  >
                    <Text
                      style={[
                        styles.chipText,
                        draft.category === slug ? styles.chipTextActive : null,
                      ]}
                    >
                      {categoryLabel(slug)}
                    </Text>
                  </Pressable>
                ))}
              </View>

              <Text style={styles.label}>{t.reuseFormDeal}</Text>
              <View style={styles.chips}>
                {(
                  [
                    ['sell', t.reuseDealSell],
                    ['rent', t.reuseDealRent],
                    ['both', t.reuseDealBoth],
                  ] as Array<[ReuseDeal, string]>
                ).map(([value, label]) => (
                  <Pressable
                    key={value}
                    onPress={() => setDraft((d) => ({ ...d, deal: value }))}
                    accessibilityRole="button"
                    accessibilityState={{ selected: draft.deal === value }}
                    style={[styles.chip, draft.deal === value ? styles.chipActive : null]}
                  >
                    <Text
                      style={[styles.chipText, draft.deal === value ? styles.chipTextActive : null]}
                    >
                      {label}
                    </Text>
                  </Pressable>
                ))}
              </View>

              {draft.deal !== 'rent' ? (
                <View>
                  <Text style={styles.label}>{t.reuseFormPrice}</Text>
                  <TextInput
                    value={draft.priceRupees}
                    onChangeText={(priceRupees) => setDraft((d) => ({ ...d, priceRupees }))}
                    keyboardType="number-pad"
                    placeholder="1200"
                    placeholderTextColor={WARM.faint}
                    style={[styles.input, errors.priceRupees ? styles.inputError : null]}
                  />
                  {errors.priceRupees ? (
                    <Text style={styles.error}>{errors.priceRupees}</Text>
                  ) : null}
                </View>
              ) : null}

              {draft.deal !== 'sell' ? (
                <View>
                  <Text style={styles.label}>{t.reuseFormRent}</Text>
                  <TextInput
                    value={draft.rentRupees}
                    onChangeText={(rentRupees) => setDraft((d) => ({ ...d, rentRupees }))}
                    keyboardType="number-pad"
                    placeholder="50"
                    placeholderTextColor={WARM.faint}
                    style={[styles.input, errors.rentRupees ? styles.inputError : null]}
                  />
                  {errors.rentRupees ? <Text style={styles.error}>{errors.rentRupees}</Text> : null}
                  <Text style={styles.label}>{t.reuseFormDeposit}</Text>
                  <TextInput
                    value={draft.depositRupees}
                    onChangeText={(depositRupees) => setDraft((d) => ({ ...d, depositRupees }))}
                    keyboardType="number-pad"
                    placeholder="500"
                    placeholderTextColor={WARM.faint}
                    style={[styles.input, errors.depositRupees ? styles.inputError : null]}
                  />
                  {errors.depositRupees ? (
                    <Text style={styles.error}>{errors.depositRupees}</Text>
                  ) : null}
                </View>
              ) : null}

              <Text style={styles.label}>{t.reuseFormCondition}</Text>
              <View style={styles.chips}>
                {REUSE_CONDITIONS.map((value) => (
                  <Pressable
                    key={value}
                    onPress={() => setDraft((d) => ({ ...d, condition: value }))}
                    accessibilityRole="button"
                    accessibilityState={{ selected: draft.condition === value }}
                    style={[styles.chip, draft.condition === value ? styles.chipActive : null]}
                  >
                    <Text
                      style={[
                        styles.chipText,
                        draft.condition === value ? styles.chipTextActive : null,
                      ]}
                    >
                      {conditionLabel(value)}
                    </Text>
                  </Pressable>
                ))}
              </View>

              <Text style={styles.label}>{t.reuseFormArea}</Text>
              <TextInput
                value={draft.area}
                onChangeText={(area) => setDraft((d) => ({ ...d, area }))}
                placeholder={t.reuseFormAreaPlaceholder}
                placeholderTextColor={WARM.faint}
                style={styles.input}
                maxLength={40}
              />

              <Text style={styles.note}>{t.reuseCashNote}</Text>

              <Pressable
                onPress={post}
                disabled={posting}
                accessibilityRole="button"
                accessibilityLabel={t.reusePublish}
                style={[styles.publish, posting ? styles.publishBusy : null]}
              >
                {posting ? (
                  <ActivityIndicator color={WARM.surface} />
                ) : (
                  <Text style={styles.publishText}>{t.reusePublish}</Text>
                )}
              </Pressable>
            </ScrollView>
          </View>
        </View>
      </Modal>
    </SafeAreaView>
  );
};
