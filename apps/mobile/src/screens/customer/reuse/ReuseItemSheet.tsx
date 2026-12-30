/**
 * The thing you tapped, opened.
 *
 * ## What this sheet is for
 *
 * A grid card can sell a price and a photograph. It cannot tell you that the mixer's
 * lids are all there, that the seller will let you check it at your door, or that the
 * floor under the price is ₹2,700 — so this sheet says those, and then offers exactly
 * three numbers to tap. Tap-to-Offer beats "is this available?" because it is a number
 * the seller can answer, and it beats a keyboard because a number typed on a bus is
 * usually a lowball.
 *
 * ## What it will not do
 *
 * It will not take money. The offer row says what the buyer will pay *in cash, in
 * person*; there is no payment rail behind a second-hand chair yet, and the line at the
 * bottom says so in the customer's words rather than pretending a hold exists. When the
 * Safe Pay Hold lands, this is the sheet that grows the three modes and the handshake.
 */
import React, { useEffect, useMemo, useState } from 'react';
import { Modal, Pressable, ScrollView, View } from 'react-native';
import { Image } from 'expo-image';
import Ionicons from '@expo/vector-icons/Ionicons';
import { Text } from '@/components/LocalizedText';
import { WARM } from '@zaff-it/shared/warm';
import { formatINR } from '@zaff-it/shared/money';
import { firstAsset } from '@zaff-it/shared/media';
import { getTranslation } from '@/i18n';
import { useAppStore } from '@/store/useAppStore';
import { isSupabaseConfigured, supabase } from '@/core/api/supabase';
import { withBusy } from '@/shared/utils/withBusy';
import {
  distanceLabel,
  offerPresets,
  postedDaysAgo,
  priceLine,
  type ReuseListing,
} from '@/core/reuse/reuseModel';
import {
  RENT_DAY_OPTIONS,
  RENT_START_OFFSETS,
  rentalProblem,
  rentalTotalPaise,
  startDateIso,
} from '@/core/reuse/final/reuseFinal';
import {
  canApplyForCertificate,
  certificateFeePaise,
  certificateTier,
  isCertifiableCategory,
} from '@/core/reuse/final/certificate';
import { ReuseSellerSheet } from './ReuseSellerSheet';
import { UgcSafetyBar } from '@/features/ugc/UgcSafetyControls';
import { ReuseCertAuditSheet } from './ReuseCertAuditSheet';
import { sheetStyles as styles } from './reuseStyles';

type Props = {
  listing: (ReuseListing & { km?: number | null }) | null;
  /** Is this listing in the customer's wishlist right now. */
  saved: boolean;
  onToggleSave: () => void;
  saveLabels: { save: string; saved: string };
  /** Opens (or reopens) the conversation with this seller. */
  onChat: () => void;
  /** The seller's other live listings, so one tap can cross-sell without a search. */
  others?: Array<ReuseListing & { km?: number | null }>;
  onPick?: (listing: ReuseListing & { km?: number | null }) => void;
  onClose: () => void;
  onDone: (message: string) => void;
};

export const ReuseItemSheet: React.FC<Props> = ({
  listing,
  saved,
  onToggleSave,
  saveLabels,
  onChat,
  others = [],
  onPick,
  onClose,
  onDone,
}) => {
  const language = useAppStore((s) => s.language);
  const userId = useAppStore((s) => s.userId);
  const t = getTranslation(language);
  const [busy, setBusy] = useState(false);
  const [sent, setSent] = useState<string | null>(null);
  const [reportOpen, setReportOpen] = useState(false);
  const [reportState, setReportState] = useState<'idle' | 'sending' | 'sent' | 'failed'>('idle');
  /* A rental needs dates before it can be reserved: start day and how many days. */
  const [rentDays, setRentDays] = useState<number>(3);
  const [rentStartOffset, setRentStartOffset] = useState<number>(0);
  const [sellerOpen, setSellerOpen] = useState(false);
  const [certBusy, setCertBusy] = useState(false);
  const [auditOpen, setAuditOpen] = useState(false);

  useEffect(() => {
    setBusy(false);
    setSent(null);
    setReportOpen(false);
    setReportState('idle');
    setRentDays(3);
    setRentStartOffset(0);
    setSellerOpen(false);
  }, [listing?.id]);

  const rupees = (paise: number) => formatINR(paise, { trimZeros: true });

  /* On the listing, which is the only thing that changes: `rupees` is a formatter, not
   * data, and the two day-rate templates are constants from the dictionary. */
  const price = useMemo(
    () => (listing ? priceLine(listing, rupees, t.reusePerDay, t.reuseDeposit) : null),
    [listing, t.reusePerDay, t.reuseDeposit],
  );

  if (!listing) return null;

  const asking = listing.price_paise ?? listing.rent_per_day_paise;
  const isRent = listing.deal === 'rent' && listing.rent_per_day_paise !== null;
  /* A rental is reserved by dates, never by a bare price chip. */
  const chips = isRent ? [] : offerPresets(listing);
  const rentStart = startDateIso(rentStartOffset);
  const rentTotal = isRent
    ? rentalTotalPaise(listing.rent_per_day_paise ?? 0, rentDays)
    : (asking ?? 0);
  const rentIssue = isRent ? rentalProblem(listing, rentDays, rentStart) : null;
  const photo = firstAsset(listing.image_paths) ?? listing.image_url;
  const km = distanceLabel(listing.km ?? null, t.reuseMetres, t.reuseKilometres);

  /*
   * Freshness, because on a hub whose rule is "re-confirmed within 48 hours" the age
   * *is* the trust signal: a chair listed this morning and one confirmed forty minutes
   * before the sweep are not the same offer. Three phrases, one line.
   */
  const age = postedDaysAgo(listing.created_at);
  const listed =
    age === null
      ? null
      : age === 0
        ? t.reusePostedToday
        : age === 1
          ? t.reusePostedYesterday
          : t.reusePostedDaysAgo.replace('{n}', String(age));

  /*
   * How the thing changes hands. The card cannot say it and the price does not imply
   * it: "doorstep check" means the buyer may refuse it at the door, "I will hand it
   * over" means a meeting, "needs a loader" means bring a tempo. It was in the table
   * the whole time and simply was not being shown anywhere.
   */
  const handover =
    listing.delivery_mode === undefined || listing.delivery_mode === null
      ? null
      : {
          doorstep_check: t.reuseDeliveryDoorstep,
          self_pickup: t.reuseDeliveryPickup,
          loader_addon: t.reuseDeliveryLoader,
        }[listing.delivery_mode];

  /* Report reasons mirror `reuse_reports.reuse_report_reason` (migration 252): a
   * fixed list of signal chips, not a free-text support ticket. */
  const sendReport = async (reason: 'sold' | 'wrong_photo' | 'no_answer' | 'scam') => {
    if (!isSupabaseConfigured() || !userId) {
      onDone(t.reuseSignIn);
      return;
    }
    setReportState('sending');
    const result = await withBusy(setBusy, async () =>
      supabase.from('reuse_reports').insert({
        listing_id: listing.id,
        reporter_id: userId,
        reason,
      }),
    );
    /* 23505 is the one-per-reason unique index: already flagged, which is a
     * success from the customer's point of view. */
    const ok = result.ok && (!result.value.error || result.value.error.code === '23505');
    setReportState(ok ? 'sent' : 'failed');
  };

  const applyCert = async () => {
    if (!isSupabaseConfigured() || !userId) {
      onDone(t.reuseSignIn);
      return;
    }
    const elig = canApplyForCertificate(listing, userId);
    if (!elig.ok) {
      if (elig.reason === 'not_electronics') onDone(t.reuseCertFailed);
      else if (elig.reason === 'already_certified') onDone(t.reuseCertBadge);
      else onDone(t.reuseSignIn);
      return;
    }
    const valuePaise = listing.price_paise ?? listing.rent_per_day_paise ?? 0;
    const result = await withBusy(setCertBusy, async () =>
      supabase.rpc('reuse_request_certificate', {
        p_listing_id: listing.id,
        p_value_paise: valuePaise,
      }),
    );
    const data =
      result.ok && !result.value.error ? (result.value.data as { ok?: boolean } | null) : null;
    if (!result.ok || result.value.error || !data?.ok) {
      onDone(t.reuseCertFailed);
      return;
    }
    onDone(t.reuseCertRequested);
  };

  const send = async (
    amountPaise: number,
    kind: 'offer' | 'reserve',
    rental?: { starts_on: string; days: number },
  ) => {
    if (!isSupabaseConfigured() || !userId) {
      onDone(t.reuseSignIn);
      return;
    }
    /* The INSERT policy re-checks the seller's floor; this sheet only promises not to
     * offer one. `withBusy` keeps the Send button alive when the insert rejects. */
    const result = await withBusy(setBusy, async () =>
      supabase.from('reuse_offers').insert({
        listing_id: listing.id,
        buyer_id: userId,
        amount_paise: amountPaise,
        kind,
        ...(rental ?? {}),
      }),
    );
    if (!result.ok || result.value.error) {
      onDone(t.reuseOfferFailed);
      return;
    }
    setSent(kind === 'reserve' ? t.reuseReserved : t.reuseOfferSent);
  };

  return (
    <Modal visible transparent animationType="slide" onRequestClose={onClose}>
      <View style={styles.backdrop}>
        <View style={styles.sheet}>
          <View style={styles.head}>
            <Text style={styles.title} numberOfLines={1}>
              {listing.title}
            </Text>
            {/* The same heart as the card, where a thumb already is. The sheet is where
                the customer reads the condition and decides, so it is the moment a
                wishlist actually gets used. */}
            <Pressable
              onPress={onToggleSave}
              accessibilityRole="button"
              accessibilityState={{ selected: saved }}
              accessibilityLabel={saved ? saveLabels.saved : saveLabels.save}
              hitSlop={12}
            >
              <Ionicons
                name={saved ? 'heart' : 'heart-outline'}
                size={22}
                color={saved ? WARM.cta : WARM.muted}
              />
            </Pressable>
            <Pressable
              onPress={onClose}
              accessibilityRole="button"
              accessibilityLabel={t.reuseClose}
              hitSlop={12}
            >
              <Ionicons name="close" size={22} color={WARM.muted} />
            </Pressable>
          </View>

          <ScrollView contentContainerStyle={styles.body}>
            <View style={styles.photoWrap}>
              {photo ? (
                <Image source={{ uri: photo }} style={styles.photo} contentFit="cover" />
              ) : (
                <Ionicons name="cube-outline" size={40} color={WARM.faint} />
              )}
            </View>

            <View style={styles.trustRow}>
              {listing.verified_neighbor ? (
                <View style={styles.trustPill}>
                  <Ionicons name="shield-checkmark" size={12} color={WARM.surface} />
                  <Text style={styles.trustText}>{t.reuseBadgeVerified}</Text>
                </View>
              ) : null}
              {listing.doorstep_check ? (
                <View style={styles.trustPill}>
                  <Ionicons name="home" size={12} color={WARM.surface} />
                  <Text style={styles.trustText}>{t.reuseBadgeDoorstep}</Text>
                </View>
              ) : null}
              {listing.certified ? (
                <View style={styles.trustPill}>
                  <Ionicons name="shield-checkmark" size={12} color={WARM.surface} />
                  <Text style={styles.trustText}>{t.reuseCertTested}</Text>
                </View>
              ) : null}
            </View>

            {price ? <Text style={styles.price}>{price.primary}</Text> : null}
            {price?.secondary ? <Text style={styles.priceAlt}>{price.secondary}</Text> : null}

            <Text style={styles.meta}>
              {[
                listing.area,
                km,
                {
                  new: t.reuseConditionNew,
                  like_new: t.reuseConditionLikeNew,
                  good: t.reuseConditionGood,
                  fair: t.reuseConditionFair,
                }[listing.condition],
              ]
                .filter(Boolean)
                .join(' · ')}
            </Text>

            {listed || handover ? (
              <Text style={styles.meta}>
                {[listed, handover ? `${t.reuseHandover}: ${handover}` : null]
                  .filter(Boolean)
                  .join(' · ')}
              </Text>
            ) : null}

            {listing.description ? (
              <Text style={styles.description}>{listing.description}</Text>
            ) : null}

            {sent ? (
              <View style={styles.sentBox}>
                <Ionicons name="checkmark-circle" size={18} color={WARM.cta} />
                <Text style={styles.sentText}>{sent}</Text>
              </View>
            ) : (
              <>
                {isRent ? (
                  <>
                    <Text style={styles.rentLabel}>{t.reuseRentPickStart}</Text>
                    <View style={styles.rentRow}>
                      {RENT_START_OFFSETS.map((offset) => {
                        const active = rentStartOffset === offset;
                        const label =
                          offset === 0 ? t.reuseRentStartToday : t.reuseRentStartTomorrow;
                        return (
                          <Pressable
                            key={offset}
                            onPress={() => setRentStartOffset(offset)}
                            accessibilityRole="button"
                            accessibilityState={{ selected: active }}
                            accessibilityLabel={label}
                            style={[styles.rentChip, active ? styles.rentChipActive : null]}
                          >
                            <Text
                              style={[
                                styles.rentChipText,
                                active ? styles.rentChipTextActive : null,
                              ]}
                            >
                              {label}
                            </Text>
                          </Pressable>
                        );
                      })}
                    </View>
                    <Text style={styles.rentLabel}>{t.reuseRentDaysLabel}</Text>
                    <View style={styles.rentRow}>
                      {RENT_DAY_OPTIONS.map((days) => {
                        const active = rentDays === days;
                        const label =
                          days === 1
                            ? t.reuseRentOneDay
                            : t.reuseRentDays.replace('{n}', String(days));
                        return (
                          <Pressable
                            key={days}
                            onPress={() => setRentDays(days)}
                            accessibilityRole="button"
                            accessibilityState={{ selected: active }}
                            accessibilityLabel={label}
                            style={[styles.rentChip, active ? styles.rentChipActive : null]}
                          >
                            <Text
                              style={[
                                styles.rentChipText,
                                active ? styles.rentChipTextActive : null,
                              ]}
                            >
                              {label}
                            </Text>
                          </Pressable>
                        );
                      })}
                    </View>
                    <View style={styles.rentTotalRow}>
                      <Text style={styles.rentTotalLabel}>{t.reuseRentTotalLabel}</Text>
                      <Text style={styles.rentTotalValue}>{rupees(rentTotal)}</Text>
                    </View>
                  </>
                ) : null}

                {chips.length > 0 ? (
                  <>
                    <Text style={styles.label}>{t.reuseOfferPrompt}</Text>
                    <View style={styles.chipRow}>
                      {chips.map((paise) => (
                        <Pressable
                          key={paise}
                          disabled={busy}
                          accessibilityState={{ disabled: busy, busy: busy }}
                          onPress={() => void send(paise, 'offer')}
                          accessibilityRole="button"
                          accessibilityLabel={`${t.reuseOfferAt} ${rupees(paise)}`}
                          style={styles.offerChip}
                        >
                          <Text style={styles.offerChipText}>{rupees(paise)}</Text>
                        </Pressable>
                      ))}
                    </View>
                  </>
                ) : null}

                {asking !== null ? (
                  <Pressable
                    disabled={busy || (isRent && rentIssue !== null)}
                    accessibilityState={{
                      disabled: busy || (isRent && rentIssue !== null),
                      busy: busy,
                    }}
                    onPress={() =>
                      void send(
                        rentTotal,
                        'reserve',
                        isRent ? { starts_on: rentStart, days: rentDays } : undefined,
                      )
                    }
                    accessibilityRole="button"
                    accessibilityLabel={isRent ? t.reuseReserve : t.reuseBuyNow}
                    style={styles.primaryButton}
                  >
                    <Text style={styles.primaryText}>
                      {isRent ? t.reuseReserve : t.reuseBuyNow}
                    </Text>
                    <Text style={styles.primaryAmount}>{rupees(rentTotal)}</Text>
                  </Pressable>
                ) : null}
              </>
            )}

            {/*
              Chat sits *under* the offer chips and above the small print.

              The chips are the fast path — a number the seller can answer — and the
              conversation is what a customer wants when the answer is not a number:
              "does it come with the lid", "can I see it Sunday". Putting it first would
              push the numbers below the fold on a 390dp phone, which is where an offer
              stops being one tap.
            */}
            <Pressable
              onPress={onChat}
              accessibilityRole="button"
              accessibilityLabel={t.reuseChatStart}
              style={styles.chatButton}
            >
              <Ionicons name="chatbubble-ellipses-outline" size={18} color={WARM.cta} />
              <Text style={styles.chatButtonText}>{t.reuseChatStart}</Text>
            </Pressable>

            {listing.seller_id !== userId ? (
              <Pressable
                onPress={() => setSellerOpen(true)}
                accessibilityRole="button"
                accessibilityLabel={t.reuseSellerView}
                style={styles.sellerLink}
              >
                <Ionicons name="person-circle-outline" size={20} color={WARM.cta} />
                <Text style={styles.sellerLinkText}>{t.reuseSellerView}</Text>
                <Ionicons name="chevron-forward" size={16} color={WARM.muted} />
              </Pressable>
            ) : null}

            {userId &&
            listing.seller_id === userId &&
            isCertifiableCategory(listing.category_slug) &&
            !listing.certified ? (
              <>
                <Text style={styles.certTitle}>{t.reuseCertApplyTitle}</Text>
                <Text style={styles.certBody}>{t.reuseCertApplyBody}</Text>
                <Text style={styles.certFee}>
                  {certificateTier(listing.price_paise ?? listing.rent_per_day_paise) === 'low'
                    ? t.reuseCertFeeLow
                    : t.reuseCertFeeHigh}
                </Text>
                <Pressable
                  disabled={certBusy}
                  accessibilityState={{ disabled: certBusy, busy: certBusy }}
                  onPress={() => void applyCert()}
                  accessibilityRole="button"
                  accessibilityLabel={t.reuseCertGet}
                  style={styles.primaryButton}
                >
                  <Ionicons name="shield-checkmark-outline" size={18} color={WARM.surface} />
                  <Text style={styles.primaryText}>{t.reuseCertGet}</Text>
                  <Text style={styles.primaryAmount}>
                    {formatINR(
                      certificateFeePaise(listing.price_paise ?? listing.rent_per_day_paise),
                      {
                        trimZeros: true,
                      },
                    )}
                  </Text>
                </Pressable>
              </>
            ) : null}

            {listing.certified ? (
              <Pressable
                onPress={() => setAuditOpen(true)}
                accessibilityRole="button"
                accessibilityLabel={t.reuseCertViewAudit}
                style={styles.sellerLink}
              >
                <Ionicons name="document-text-outline" size={20} color={WARM.cta} />
                <Text style={styles.sellerLinkText}>{t.reuseCertViewAudit}</Text>
                <Ionicons name="chevron-forward" size={16} color={WARM.muted} />
              </Pressable>
            ) : null}

            {others.length > 0 && onPick ? (
              <>
                <Text style={styles.label}>
                  {t.reuseSellerOthers.replace('{count}', String(others.length))}
                </Text>
                <ScrollView
                  horizontal
                  showsHorizontalScrollIndicator={false}
                  contentContainerStyle={styles.sellerRail}
                >
                  {others.map((other) => {
                    const otherPhoto = firstAsset(other.image_paths) ?? other.image_url;
                    const otherPrice = priceLine(other, rupees, t.reusePerDay, t.reuseDeposit);
                    return (
                      <Pressable
                        key={other.id}
                        onPress={() => onPick(other)}
                        accessibilityRole="button"
                        accessibilityLabel={other.title}
                        style={styles.sellerCard}
                      >
                        {otherPhoto ? (
                          <Image
                            source={{ uri: otherPhoto }}
                            style={styles.sellerPhoto}
                            contentFit="cover"
                          />
                        ) : (
                          <View style={styles.sellerPhoto} />
                        )}
                        <Text style={styles.sellerTitle} numberOfLines={1}>
                          {other.title}
                        </Text>
                        <Text style={styles.sellerPrice} numberOfLines={1}>
                          {otherPrice?.primary ?? ''}
                        </Text>
                      </Pressable>
                    );
                  })}
                </ScrollView>
              </>
            ) : null}

            {/* Report sits under Chat: quiet, one tap, never a primary action. A seller
                cannot report their own listing (the database refuses it too). */}
            {userId && listing.seller_id !== userId ? (
              reportState === 'sent' ? (
                <Text style={styles.reportSent}>{t.reuseReportSent}</Text>
              ) : reportOpen ? (
                <View style={styles.reportRow}>
                  {(
                    [
                      ['sold', t.reuseReportSold],
                      ['wrong_photo', t.reuseReportWrongPhoto],
                      ['no_answer', t.reuseReportNoAnswer],
                      ['scam', t.reuseReportScam],
                    ] as Array<['sold' | 'wrong_photo' | 'no_answer' | 'scam', string]>
                  ).map(([reason, label]) => (
                    <Pressable
                      key={reason}
                      disabled={reportState === 'sending'}
                      accessibilityState={{ disabled: reportState === 'sending' }}
                      onPress={() => void sendReport(reason)}
                      accessibilityRole="button"
                      accessibilityLabel={label}
                      style={styles.reportChip}
                    >
                      <Text style={styles.reportChipText}>{label}</Text>
                    </Pressable>
                  ))}
                </View>
              ) : (
                <Pressable
                  onPress={() => setReportOpen(true)}
                  accessibilityRole="button"
                  accessibilityLabel={t.reuseReportListing}
                  hitSlop={12}
                >
                  <Text style={styles.reportLink}>{t.reuseReportListing}</Text>
                </Pressable>
              )
            ) : null}
            {reportState === 'failed' ? (
              <Text style={styles.reportError}>{t.reuseReportFailed}</Text>
            ) : null}

            {userId && listing.seller_id !== userId ? (
              <UgcSafetyBar
                surface="reuse_listing"
                targetRefId={listing.id}
                targetUserId={listing.seller_id}
                compact
                onBlocked={onClose}
              />
            ) : null}

            <Text style={styles.note}>{t.reuseCashNote}</Text>
          </ScrollView>
        </View>
      </View>
      <ReuseSellerSheet
        visible={sellerOpen}
        sellerId={listing.seller_id}
        onClose={() => setSellerOpen(false)}
        onPick={(next) => {
          setSellerOpen(false);
          onPick?.(next);
        }}
      />
      <ReuseCertAuditSheet
        visible={auditOpen}
        listingId={listing.id}
        onClose={() => setAuditOpen(false)}
      />
    </Modal>
  );
};
