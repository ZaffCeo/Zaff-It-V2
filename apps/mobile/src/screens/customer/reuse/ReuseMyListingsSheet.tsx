/**
 * "Your listings" — the seller's half of the 48-hour rule.
 *
 * A listing posted from the app goes active, and if nobody re-confirms it for 48 hours
 * the sweep pauses it (179, 208). Before this sheet the seller had no way to re-confirm
 * it and no way to close a sold item: the listing simply went quiet and the seller had
 * nothing to tap. Here the two honest verbs live, per listing:
 *
 *   * **Still available** — resets the freshness clock and revives a paused listing;
 *   * **Mark as sold** — closes it, so it leaves the shelf and takes no more offers.
 *
 * Closed listings stay visible (with no buttons) so the seller can see what they have
 * sold rather than watching rows vanish.
 */
import React, { useCallback, useEffect, useState } from 'react';
import { ActivityIndicator, Modal, Pressable, ScrollView, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Image } from 'expo-image';
import Ionicons from '@expo/vector-icons/Ionicons';
import { Text } from '@/components/LocalizedText';
import { WARM } from '@zaff-it/shared/warm';
import { firstAsset } from '@zaff-it/shared/media';
import { getTranslation } from '@/i18n';
import { useAppStore } from '@/store/useAppStore';
import {
  fetchMyListings,
  isOpenListing,
  markSoldPatch,
  stillAvailablePatch,
  updateMyListing,
  type MyListing,
  type MyListingStatus,
} from '@/core/reuse/myListings';
import { sellerStyles } from './reuseSellerStyles';

export type ReuseMyListingsSheetProps = {
  visible: boolean;
  userId: string | null;
  onClose: () => void;
  /** A row changed: the hub should reload so its shelf and count stay true. */
  onChanged: () => void;
  /** Confirmation or failure, shown in the hub's toast. */
  onToast: (message: string) => void;
};

export const ReuseMyListingsSheet: React.FC<ReuseMyListingsSheetProps> = ({
  visible,
  userId,
  onClose,
  onChanged,
  onToast,
}) => {
  const language = useAppStore((s) => s.language);
  const t = getTranslation(language);
  const [rows, setRows] = useState<MyListing[]>([]);
  const [loading, setLoading] = useState(false);
  const [failed, setFailed] = useState(false);
  const [busyId, setBusyId] = useState<string | null>(null);

  const load = useCallback(async () => {
    if (!userId) {
      setRows([]);
      return;
    }
    setLoading(true);
    setFailed(false);
    const result = await fetchMyListings(userId);
    setLoading(false);
    if (!result.ok) {
      setFailed(true);
      setRows([]);
      return;
    }
    setRows(result.rows);
  }, [userId]);

  useEffect(() => {
    if (!visible) return;
    void load();
  }, [visible, load]);

  const act = async (row: MyListing, action: 'still' | 'sold') => {
    if (!userId || busyId) return;
    setBusyId(row.id);
    const nowIso = new Date().toISOString();
    const patch = action === 'still' ? stillAvailablePatch(nowIso) : markSoldPatch(nowIso);
    const ok = await updateMyListing(userId, row.id, patch);
    setBusyId(null);
    if (!ok) {
      onToast(t.reuseMyListingFailed);
      return;
    }
    if (action === 'still') {
      setRows((prev) =>
        prev.map((r) => (r.id === row.id ? { ...r, status: 'active', confirmed_at: nowIso } : r)),
      );
      onToast(t.reuseStillAvailableOk);
    } else {
      setRows((prev) => prev.map((r) => (r.id === row.id ? { ...r, status: 'closed' } : r)));
      onToast(t.reuseMarkSoldOk);
    }
    onChanged();
  };

  const statusLabel = (status: MyListingStatus) =>
    status === 'active'
      ? t.reuseStatusLive
      : status === 'paused'
        ? t.reuseStatusPaused
        : t.reuseStatusSold;

  return (
    <Modal visible={visible} animationType="slide" onRequestClose={onClose}>
      <SafeAreaView style={sellerStyles.safe} edges={['top', 'bottom', 'left', 'right']}>
        <View style={sellerStyles.head}>
          <Text style={sellerStyles.headTitle}>{t.reuseMyListings}</Text>
          <Pressable
            onPress={onClose}
            accessibilityRole="button"
            accessibilityLabel={t.reuseClose}
            style={sellerStyles.iconBtn}
          >
            <Ionicons name="close" size={22} color={WARM.ink} />
          </Pressable>
        </View>

        {loading ? (
          <ActivityIndicator color={WARM.cta} style={{ marginTop: 32 }} />
        ) : failed ? (
          <View style={sellerStyles.empty}>
            <Text style={sellerStyles.emptyTitle}>{t.reuseMyListingsLoadFailed}</Text>
            <Pressable
              onPress={() => void load()}
              accessibilityRole="button"
              accessibilityLabel={t.retryBtn}
              style={sellerStyles.primaryBtn}
            >
              <Text style={sellerStyles.primaryBtnText}>{t.retryBtn}</Text>
            </Pressable>
          </View>
        ) : rows.length === 0 ? (
          <View style={sellerStyles.empty}>
            <Text style={sellerStyles.emptyTitle}>{t.reuseMyListingsEmpty}</Text>
          </View>
        ) : (
          <ScrollView contentContainerStyle={sellerStyles.scroll}>
            {rows.map((row) => {
              const photo = firstAsset(row.image_paths) ?? row.image_url;
              const open = isOpenListing(row.status);
              const busy = busyId === row.id;
              return (
                <View key={row.id} style={sellerStyles.row}>
                  <View style={sellerStyles.rowPhoto}>
                    {photo ? (
                      <Image
                        source={{ uri: photo }}
                        style={sellerStyles.rowPhotoImg}
                        contentFit="cover"
                        accessible={false}
                      />
                    ) : (
                      <Ionicons name="image-outline" size={20} color={WARM.faint} />
                    )}
                  </View>
                  <View style={sellerStyles.rowBody}>
                    <View style={sellerStyles.rowTop}>
                      <Text style={sellerStyles.rowTitle} numberOfLines={2}>
                        {row.title}
                      </Text>
                      <View
                        style={[
                          sellerStyles.pill,
                          row.status === 'active'
                            ? sellerStyles.pillLive
                            : row.status === 'paused'
                              ? sellerStyles.pillPaused
                              : sellerStyles.pillSold,
                        ]}
                      >
                        <Text
                          style={[
                            sellerStyles.pillText,
                            row.status === 'active'
                              ? sellerStyles.pillTextLive
                              : row.status === 'paused'
                                ? sellerStyles.pillTextPaused
                                : sellerStyles.pillTextSold,
                          ]}
                        >
                          {statusLabel(row.status)}
                        </Text>
                      </View>
                    </View>
                    {open ? (
                      <View style={sellerStyles.btnRow}>
                        <Pressable
                          onPress={() => void act(row, 'still')}
                          disabled={busy}
                          accessibilityState={{ disabled: busy, busy: busy }}
                          accessibilityRole="button"
                          accessibilityLabel={`${t.reuseStillAvailable} — ${row.title}`}
                          style={[
                            sellerStyles.primaryBtn,
                            busy ? sellerStyles.primaryBtnBusy : null,
                          ]}
                        >
                          <Text style={sellerStyles.primaryBtnText}>{t.reuseStillAvailable}</Text>
                        </Pressable>
                        <Pressable
                          onPress={() => void act(row, 'sold')}
                          disabled={busy}
                          accessibilityState={{ disabled: busy, busy: busy }}
                          accessibilityRole="button"
                          accessibilityLabel={`${t.reuseMarkSold} — ${row.title}`}
                          style={[sellerStyles.ghostBtn, busy ? sellerStyles.primaryBtnBusy : null]}
                        >
                          <Text style={sellerStyles.ghostBtnText}>{t.reuseMarkSold}</Text>
                        </Pressable>
                      </View>
                    ) : null}
                  </View>
                </View>
              );
            })}
          </ScrollView>
        )}
      </SafeAreaView>
    </Modal>
  );
};
