import React, { Suspense, lazy, useCallback, useEffect, useMemo, useState } from 'react';
import { translateTemplate } from '@/i18n/phrases';
import { FlatList, RefreshControl, TouchableOpacity, View } from 'react-native';
import { Text, TextInput } from '@/components/LocalizedText';
import { SafeAreaView } from 'react-native-safe-area-context';
import { lookupBarcodeMasterFirst } from '@/features/catalogue/services/catalogueBarcode';
import { proposeScannedBarcode } from '@/features/catalogue/services/catalogueProposalsApi';
import {
  EMPTY_PHOTOS,
  photosAfterScan,
  photosAfterUpload,
  type PhotoState,
} from '@/features/catalogue/services/photoAttribution';
import { BRAND_COLORS, STATUS_COLORS, SURFACE_DARK, TOUCH_TARGETS } from '@zaff-it/shared/tokens';
import { styles } from './merchantInventoryStyles';
import { getTranslation } from '@/i18n';
import { ScreenBackChip } from '@/components/Chrome';
import { useMerchantInventory } from '@/features/merchant/hooks/useMerchantInventory';

import { useAppStore } from '@/store/useAppStore';

/*
 * The photo flow is the only part of this screen that needs the image encoder,
 * the file-system bridge and a hashing implementation — roughly 50 KB that a
 * customer's cold start must never parse. Splitting it here is the difference
 * between "a merchant feature" and "everyone pays for a merchant feature":
 * `verify:export` budgets the entry chunk for exactly this reason.
 */
const InventoryPhotoSlot = lazy(async () => {
  const mod = await import('@/features/zise/InventoryPhotoSlot');
  return { default: mod.InventoryPhotoSlot };
});

/**
 * The add-product form is the same story one step further: a shop opens it maybe
 * twice a week, and it carries its own inputs, validation and rupee conversion.
 * On the customer build this whole tree is reachable (the persona switch mounts
 * `BusinessTabs`), so a static import would put a merchant form in every
 * customer's cold start — `verify:export` caught exactly that at +24 KB.
 */
const AddProductSheet = lazy(async () => {
  const mod = await import('@/features/merchant/components/AddProductSheet');
  return { default: mod.AddProductSheet };
});

export type InventoryLoadState = 'ready' | 'loading' | 'empty' | 'error';
// Shared with the data layer (features -> screens would be a cycle).
export type { StockFilter, StoreProductItem } from '@/features/merchant/types';
import type { StockFilter, StoreProductItem } from '@/features/merchant/types';
import { formatPaise } from '@zaff-it/shared/money';

export interface MerchantInventoryScreenProps {
  /** Dictionary — presentational view, no store read inside. */
  t: ReturnType<typeof getTranslation>;
  initialState?: InventoryLoadState;
  initialProducts?: StoreProductItem[];
  onAdjustStock?: (productId: string, nextOnHand: number) => Promise<void> | void;
  onRefresh?: () => Promise<StoreProductItem[] | void> | void;
}

function formatPaiseToINR(paise: number): string {
  return formatPaise(paise);
}

/**
 * Presentational view — prop-driven so its filter/empty/error states stay
 * reachable without a backend.
 */
export const MerchantInventoryView: React.FC<MerchantInventoryScreenProps> = ({
  t,
  initialState = 'ready',
  initialProducts = [],
  onAdjustStock,
  onRefresh,
}) => {
  const language = useAppStore((s) => s.language);
  const [loadState, setLoadState] = useState<InventoryLoadState>(initialState);
  const [products, setProducts] = useState<StoreProductItem[]>(initialProducts);
  const [searchQuery, setSearchQuery] = useState('');
  const [activeFilter, setActiveFilter] = useState<StockFilter>('all');
  const [refreshing, setRefreshing] = useState(false);
  const [barcodeInput, setBarcodeInput] = useState('');
  const [barcodeLoading, setBarcodeLoading] = useState(false);
  const [barcodeStatus, setBarcodeStatus] = useState<string | null>(null);
  /**
   * Photos uploaded during this session, keyed by product.
   *
   * Deliberately session-local: until the catalogue API can attach an asset to a
   * store product, remembering the URL here is honest — the picture really is in
   * storage and really is the one the merchant just chose. Persisting it to
   * `store_products` needs a column that does not exist yet, and inventing one
   * from the client would be the kind of fake integration this repo does not do.
   */
  /* Photo URLs and their credits move as one: the credit used to sit in
   * `barcodeStatus`, which the next scan overwrites, while the photograph stayed on
   * the row. `photoAttribution.ts` owns that rule and is tested without a screen. */
  const [photos, setPhotos] = useState<PhotoState>(EMPTY_PHOTOS);
  /** The add-product sheet: the one write this screen can perform on the shelf. */
  const [addOpen, setAddOpen] = useState(false);

  // Follow the feed when it resolves after mount; local stock edits remain in
  // place until the parent supplies a newer product list.
  useEffect(() => {
    setLoadState(initialState);
    setProducts(initialProducts);
  }, [initialState, initialProducts]);
  const handlePhotoUploaded = useCallback((productId: string, url: string | null) => {
    setPhotos((prev) => photosAfterUpload(prev, productId, url));
  }, []);

  const handleBarcodeLookup = useCallback(async () => {
    const code = barcodeInput.trim();
    if (!code) return;
    setBarcodeLoading(true);
    setBarcodeStatus(null);
    try {
      const found = await lookupBarcodeMasterFirst(code);
      if (!found) {
        setBarcodeStatus('Barcode not found in the master catalogue or Food Facts. Add manually.');
      } else {
        const nextItem: StoreProductItem = {
          id: `sp_off_${found.barcode}`,
          sku: `EAN-${found.barcode}`,
          name: `${found.brand} ${found.name}`.trim(),
          unitLabel: found.unitLabel,
          pricePaise: 0,
          on_hand: 10,
          reserved: 0,
          lowStockThreshold: 3,
        };
        setProducts((prev) => [nextItem, ...prev.filter((p) => p.id !== nextItem.id)]);
        /* The packet's own photo goes straight onto the shelf row, so the merchant
         * recognises what the scan found instead of reading a name back. It is the
         * OFF photograph until the mirror upload exists, which is why the credit is
         * printed above it — CC-BY-SA requires the credit wherever the photo is
         * shown, not only where it is stored. */
        setPhotos((prev) => photosAfterScan(prev, nextItem.id, found));
        const where =
          found.source === 'master' ? 'from the master catalogue' : 'from Open Food Facts';
        /* The credit is part of the answer, not a footnote: ODbL and CC-BY-SA
         * require it wherever an imported row or photo is shown. A curated row
         * carries none, which is also how the operator can tell the two apart. */
        setBarcodeStatus(
          [
            `Auto-filled: ${nextItem.name} (${nextItem.unitLabel}) — ${where}; set selling price`,
            found.credit ? `Credit: ${found.credit}` : null,
          ]
            .filter(Boolean)
            .join('\n'),
        );
        setBarcodeInput('');
        /* A packet the catalogue does not know is a catalogue question, not the
         * merchant's: queue it (197) so ops can attach it to a real master row. Silent
         * and unawaited on purpose — the merchant is standing in an aisle and the
         * shelf edit they asked for must not wait on a review queue. */
        if (found.source !== 'master') void proposeScannedBarcode(found);
      }
    } catch (err) {
      setBarcodeStatus(err instanceof Error ? err.message : 'Barcode lookup failed.');
    } finally {
      setBarcodeLoading(false);
    }
  }, [barcodeInput]);

  const handleRefresh = useCallback(async () => {
    setRefreshing(true);
    try {
      if (onRefresh) {
        const updated = await onRefresh();
        if (updated) setProducts(updated);
      }
      setLoadState('ready');
    } catch {
      setLoadState('error');
    } finally {
      setRefreshing(false);
    }
  }, [onRefresh]);

  const handleStepStock = useCallback(
    (productId: string, delta: number) => {
      setProducts((prev) =>
        prev.map((item) => {
          if (item.id !== productId) return item;
          const nextOnHand = Math.max(item.reserved, item.on_hand + delta);
          if (onAdjustStock) {
            void onAdjustStock(productId, nextOnHand);
          }
          return { ...item, on_hand: nextOnHand };
        }),
      );
    },
    [onAdjustStock],
  );

  const filteredProducts = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return products.filter((item) => {
      const availableToSell = Math.max(0, item.on_hand - item.reserved);
      if (activeFilter === 'out_of_stock' && availableToSell > 0) return false;
      if (
        activeFilter === 'low_stock' &&
        (availableToSell === 0 || availableToSell > item.lowStockThreshold)
      ) {
        return false;
      }
      if (!q) return true;
      return item.name.toLowerCase().includes(q) || item.sku.toLowerCase().includes(q);
    });
  }, [activeFilter, products, searchQuery]);

  if (loadState === 'loading') {
    return (
      <SafeAreaView style={styles.safeArea} edges={['top', 'bottom']}>
        <ScreenBackChip fallback={() => useAppStore.getState().setRole('customer')} />
        <View style={styles.container}>
          <View style={styles.skeletonBar} />
          <View style={styles.skeletonCard} />
          <View style={styles.skeletonCard} />
          <View style={styles.skeletonCard} />
        </View>
      </SafeAreaView>
    );
  }

  if (loadState === 'error') {
    return (
      <SafeAreaView style={styles.safeArea} edges={['top', 'bottom']}>
        <ScreenBackChip fallback={() => useAppStore.getState().setRole('customer')} />
        <View style={styles.stateContainer}>
          <Text style={styles.stateTitle}>{t.miSyncFailed}</Text>
          <Text style={styles.stateBody}>
            Could not load store_products catalog. Please check network connectivity and retry.
          </Text>
          <TouchableOpacity
            style={styles.retryBtn}
            onPress={handleRefresh}
            accessibilityRole="button"
          >
            <Text style={styles.retryBtnText}>{t.miRetryCatalog}</Text>
          </TouchableOpacity>
        </View>
      </SafeAreaView>
    );
  }

  return (
    <SafeAreaView style={styles.safeArea} edges={['top', 'bottom']}>
      <ScreenBackChip fallback={() => useAppStore.getState().setRole('customer')} />
      <View style={styles.headerBlock}>
        <View style={styles.titleRow}>
          <Text style={styles.screenTitle}>{t.miStoreInventory}</Text>
          <TouchableOpacity
            style={styles.addBtn}
            onPress={() => setAddOpen(true)}
            accessibilityRole="button"
            accessibilityLabel={t.miAddProduct}
          >
            <Text style={styles.addBtnText}>+ {t.miAddProduct}</Text>
          </TouchableOpacity>
        </View>
        <Text style={styles.screenSubtitle}>
          Tap + / - to adjust on-hand stock. Available = On Hand − Reserved.
        </Text>

        <TextInput
          style={styles.searchInput}
          value={searchQuery}
          onChangeText={setSearchQuery}
          placeholder={t.miSearchPlaceholder}
          placeholderTextColor={SURFACE_DARK.textMuted}
          returnKeyType="search"
          accessibilityLabel={t.miSearchProductsA11y}
        />

        <View style={styles.barcodeRow}>
          <TextInput
            style={styles.barcodeInput}
            value={barcodeInput}
            onChangeText={setBarcodeInput}
            placeholder={t.miEanPlaceholder}
            placeholderTextColor={SURFACE_DARK.textMuted}
            keyboardType="number-pad"
            accessibilityLabel={t.miEanA11y}
          />
          <TouchableOpacity
            style={styles.barcodeBtn}
            onPress={handleBarcodeLookup}
            disabled={barcodeLoading}
            accessibilityRole="button"
          >
            <Text style={styles.barcodeBtnText}>{barcodeLoading ? '...' : 'Auto-Fill'}</Text>
          </TouchableOpacity>
        </View>
        {barcodeStatus ? <Text style={styles.barcodeStatusText}>{barcodeStatus}</Text> : null}

        <View style={styles.filterRow}>
          {(
            [
              { key: 'all', label: t.miAllSkus },
              { key: 'low_stock', label: t.miLowStock },
              { key: 'out_of_stock', label: t.miOutOfStock },
            ] as const
          ).map((chip) => {
            const selected = activeFilter === chip.key;
            return (
              <TouchableOpacity
                key={chip.key}
                style={[styles.filterChip, selected && styles.filterChipActive]}
                onPress={() => setActiveFilter(chip.key)}
                accessibilityRole="button"
                accessibilityState={{ selected }}
              >
                <Text style={[styles.filterChipText, selected && styles.filterChipTextActive]}>
                  {chip.label}
                </Text>
              </TouchableOpacity>
            );
          })}
        </View>
      </View>

      {loadState === 'empty' || filteredProducts.length === 0 ? (
        <View style={styles.stateContainer}>
          <Text style={styles.stateTitle}>{t.miNoProducts}</Text>
          <Text style={styles.stateBody}>
            {searchQuery || activeFilter !== 'all'
              ? 'Try clearing your search or stock filter.'
              : 'No store_products are mapped to your store yet.'}
          </Text>
          {(searchQuery.length > 0 || activeFilter !== 'all') && (
            <TouchableOpacity
              style={styles.retryBtn}
              onPress={() => {
                setSearchQuery('');
                setActiveFilter('all');
              }}
              accessibilityRole="button"
            >
              <Text style={styles.retryBtnText}>{t.miResetFilters}</Text>
            </TouchableOpacity>
          )}
        </View>
      ) : (
        <FlatList
          data={filteredProducts}
          keyExtractor={(item) => item.id}
          contentContainerStyle={styles.listContent}
          refreshControl={
            <RefreshControl
              refreshing={refreshing}
              onRefresh={handleRefresh}
              tintColor={BRAND_COLORS.goldenYellow}
            />
          }
          renderItem={({ item }) => {
            const availableToSell = Math.max(0, item.on_hand - item.reserved);
            const isOutOfStock = availableToSell === 0;
            const isLowStock = !isOutOfStock && availableToSell <= item.lowStockThreshold;
            const canDecrement = item.on_hand > item.reserved;

            return (
              <View style={styles.productCard}>
                <View style={styles.productTopRow}>
                  <Suspense fallback={<View style={styles.photoSlotFallback} />}>
                    <InventoryPhotoSlot
                      productId={item.id}
                      productName={item.name}
                      existingUrl={photos.urls[item.id] ?? null}
                      onUploaded={handlePhotoUploaded}
                    />
                  </Suspense>
                  <View style={styles.productInfoCol}>
                    <Text style={styles.skuText}>{item.sku}</Text>
                    <Text style={styles.productName}>{item.name}</Text>
                    <Text style={styles.unitPriceText}>
                      {item.unitLabel} · {formatPaiseToINR(item.pricePaise)}
                    </Text>
                    {photos.credits[item.id] ? (
                      <Text style={styles.photoCreditText} numberOfLines={2}>
                        {photos.credits[item.id]}
                      </Text>
                    ) : null}
                  </View>

                  <View
                    style={[
                      styles.stockBadge,
                      isOutOfStock
                        ? { backgroundColor: STATUS_COLORS.errorBgDark }
                        : isLowStock
                          ? { backgroundColor: STATUS_COLORS.warningBgDark }
                          : { backgroundColor: STATUS_COLORS.successBgDark },
                    ]}
                  >
                    <Text
                      style={[
                        styles.stockBadgeText,
                        {
                          color: isOutOfStock
                            ? STATUS_COLORS.errorBright
                            : isLowStock
                              ? STATUS_COLORS.warningBright
                              : BRAND_COLORS.electricGreenLight,
                        },
                      ]}
                    >
                      {isOutOfStock ? 'OUT OF STOCK' : isLowStock ? 'LOW STOCK' : 'IN STOCK'}
                    </Text>
                  </View>
                </View>

                <View style={styles.metricsAndStepperRow}>
                  <View style={styles.stockMetricsRow}>
                    <View style={styles.metricCell}>
                      <Text style={styles.metricLabel}>On Hand</Text>
                      <Text style={styles.metricValue}>{item.on_hand}</Text>
                    </View>
                    <View style={styles.metricCell}>
                      <Text style={styles.metricLabel}>Reserved</Text>
                      <Text style={styles.metricValue}>{item.reserved}</Text>
                    </View>
                    <View style={styles.metricCell}>
                      <Text style={styles.metricLabel}>{t.miAvailable}</Text>
                      <Text
                        style={[
                          styles.metricValue,
                          {
                            color: isOutOfStock
                              ? STATUS_COLORS.errorBright
                              : BRAND_COLORS.electricGreenLight,
                          },
                        ]}
                      >
                        {availableToSell}
                      </Text>
                    </View>
                  </View>

                  {/* >=44dp (48dp) Stepper Touch Targets */}
                  <View style={styles.stepperGroup}>
                    <TouchableOpacity
                      style={[styles.stepperBtn, !canDecrement && styles.stepperBtnDisabled]}
                      onPress={() => handleStepStock(item.id, -1)}
                      disabled={!canDecrement}
                      hitSlop={TOUCH_TARGETS.hitSlopDefault}
                      accessibilityRole="button"
                      accessibilityLabel={translateTemplate('Decrease stock for {x0}', language, {
                        x0: item.name,
                      })}
                    >
                      <Text style={styles.stepperBtnText}>−</Text>
                    </TouchableOpacity>
                    <TouchableOpacity
                      style={[styles.stepperBtn, styles.stepperBtnPlus]}
                      onPress={() => handleStepStock(item.id, 1)}
                      hitSlop={TOUCH_TARGETS.hitSlopDefault}
                      accessibilityRole="button"
                      accessibilityLabel={translateTemplate('Increase stock for {x0}', language, {
                        x0: item.name,
                      })}
                    >
                      <Text style={[styles.stepperBtnText, styles.stepperBtnPlusText]}>+</Text>
                    </TouchableOpacity>
                  </View>
                </View>
              </View>
            );
          }}
        />
      )}

      {addOpen && (
        <Suspense fallback={null}>
          <AddProductSheet
            visible={addOpen}
            t={t}
            onClose={() => setAddOpen(false)}
            onSaved={() => {
              /* Reload through the same path pull-to-refresh uses, so the new row
                 arrives with its real ids instead of a client-side guess. */
              void handleRefresh();
            }}
          />
        </Suspense>
      )}
    </SafeAreaView>
  );
};

/**
 * The screen the navigator mounts.
 *
 * `MerchantInventoryView` renders whatever shelf it is handed. Nothing ever
 * handed it one, so it fell back to `DEFAULT_PRODUCTS` — eight invented SKUs
 * (Amul Taaza ₹27, Aashirvaad Atta ₹245, expiry dates, barcodes) that a shop
 * owner could step up and down and believe were their own stock.
 */
export const MerchantInventoryScreen: React.FC = () => {
  const t = getTranslation(useAppStore((st) => st.language));
  const feed = useMerchantInventory();

  return (
    <MerchantInventoryView
      t={t}
      initialState={
        feed.loading
          ? 'loading'
          : feed.error !== null
            ? 'error'
            : feed.products.length === 0
              ? 'empty'
              : 'ready'
      }
      initialProducts={feed.products}
      onAdjustStock={async (inventoryId, nextOnHand) => {
        await feed.adjustStock(inventoryId, nextOnHand);
      }}
      onRefresh={async () => {
        await feed.reload();
      }}
    />
  );
};

export default MerchantInventoryScreen;
