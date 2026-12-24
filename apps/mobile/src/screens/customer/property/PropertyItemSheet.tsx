/**
 * One property, opened.
 *
 * The order on this sheet is the order of the questions a renter actually asks:
 * what does it cost per month, what deposit, what brokerage, where, when is it
 * free, what is inside — and only then "can I see it". So price leads, the three
 * money lines stay separate, and the one action at the bottom is a visit, because
 * a property cannot be bought from a phone in v1: it can only be looked at.
 *
 * What it refuses to print: an "ownership verified" badge (no such column), a
 * rating, or a booking button. The RERA line says who typed the number and that
 * we did not check it — the disclaimer sits next to the number, not in a footer.
 */
import React, { useMemo, useState } from 'react';
import { Modal, Pressable, ScrollView, View } from 'react-native';
import Ionicons from '@expo/vector-icons/Ionicons';
import { Image } from 'expo-image';
import { formatINR } from '@zaff-it/shared/money';
import { WARM } from '@zaff-it/shared/warm';

import { Text } from '@/components/LocalizedText';
import { getTranslation } from '@/i18n';
import { useAppStore } from '@/store/useAppStore';

import {
  availableLabel,
  moneyLines,
  reraState,
  specLine,
  type PropertyListing,
} from '@/features/property/propertyModel';
import { raiseLead } from '@/features/property/useProperties';

import { propertyStyles as styles } from './propertyStyles';

interface Props {
  listing: PropertyListing | null;
  onClose: () => void;
}

export const PropertyItemSheet: React.FC<Props> = ({ listing, onClose }) => {
  const language = useAppStore((s) => s.language);
  const t = getTranslation(language);
  const [visitState, setVisitState] = useState<'idle' | 'sending' | 'sent' | 'failed'>('idle');

  const lines = useMemo(
    () => (listing ? moneyLines(listing, formatINR, t.propertyRentSuffix) : null),
    [listing, t.propertyRentSuffix],
  );

  const spec = useMemo(
    () =>
      listing
        ? specLine(listing, {
            bhk: t.propertyBhkLabel,
            sqft: t.propertySqft,
            floor: t.propertyFloor,
            flat: t.propertyTypeFlat,
            house: t.propertyTypeHouse,
            room: t.propertyTypeRoom,
            pg: t.propertyTypePg,
            shop: t.propertyTypeShop,
            office: t.propertyTypeOffice,
            godown: t.propertyTypeGodown,
            plot: t.propertyTypePlot,
            workshop: t.propertyTypeWorkshop,
            unfurnished: t.propertyFurnishUnfurnished,
            semi: t.propertyFurnishSemi,
            furnished: t.propertyFurnishFurnished,
          })
        : '',
    [listing, t],
  );

  if (!listing || !lines) return null;
  const rera = reraState(listing);

  const askVisit = async () => {
    if (visitState === 'sending') return;
    setVisitState('sending');
    const result = await raiseLead({ listingId: listing.id, kind: 'visit', note: null });
    setVisitState(result.ok ? 'sent' : 'failed');
  };

  return (
    <Modal visible transparent animationType="slide" onRequestClose={onClose}>
      <View style={styles.backdrop}>
        <View style={styles.sheet}>
          <View style={styles.grabber} />
          <View style={styles.sheetTopRow}>
            <View style={styles.intentPill}>
              <Text style={styles.intentPillText}>
                {listing.intent === 'sale'
                  ? t.propertyIntentSale
                  : listing.intent === 'commercial'
                    ? t.propertyIntentCommercial
                    : t.propertyIntentRent}
              </Text>
            </View>
            <Pressable
              onPress={onClose}
              accessibilityRole="button"
              accessibilityLabel={t.propertyClose}
              hitSlop={12}
            >
              <Ionicons name="close" size={22} color={WARM.muted} />
            </Pressable>
          </View>

          <ScrollView contentContainerStyle={styles.sheetBody}>
            <View style={styles.photoWrap}>
              {listing.photo_urls[0] ? (
                <Image
                  source={{ uri: listing.photo_urls[0] }}
                  style={styles.photo}
                  contentFit="cover"
                  cachePolicy="memory-disk"
                  transition={null}
                />
              ) : (
                <Ionicons name="home-outline" size={40} color={WARM.faint} />
              )}
            </View>

            <Text style={styles.sheetTitle}>{listing.title}</Text>
            <Text style={styles.price}>{lines.primary}</Text>
            <View style={styles.moneyRow}>
              {lines.deposit ? (
                <Text style={styles.moneyLine}>{`${t.propertyDeposit} ${lines.deposit}`}</Text>
              ) : null}
              <Text style={styles.moneyLine}>{`${t.propertyBrokerage} ${lines.brokerage}`}</Text>
            </View>

            <Text style={styles.meta}>{spec}</Text>
            <Text style={styles.meta}>
              {[listing.locality, listing.address_hint].filter(Boolean).join(' · ')}
            </Text>
            {listing.available_from ? (
              <Text style={styles.meta}>
                {`${t.propertyAvailableFrom} ${availableLabel(listing.available_from)}`}
              </Text>
            ) : null}

            {listing.description ? (
              <Text style={styles.description}>{listing.description}</Text>
            ) : null}

            {listing.amenities.length > 0 ? (
              <View style={styles.amenityRow}>
                {listing.amenities.map((amenity) => (
                  <View key={amenity} style={styles.amenityChip}>
                    <Text style={styles.amenityText}>{amenity}</Text>
                  </View>
                ))}
              </View>
            ) : null}

            {rera !== 'none' ? (
              <View style={styles.reraBox}>
                <Text style={styles.reraNumber}>
                  {`${rera === 'verified' ? t.propertyReraVerified : t.propertyReraClaimed} · ${listing.rera_number}`}
                </Text>
                <Text style={styles.reraNote}>{t.propertyReraDisclaimer}</Text>
              </View>
            ) : null}

            {visitState === 'sent' ? (
              <View style={styles.sentBox}>
                <Ionicons name="checkmark-circle" size={18} color={WARM.cta} />
                <Text style={styles.sentText}>{t.propertyVisitSent}</Text>
              </View>
            ) : (
              <Pressable
                onPress={() => void askVisit()}
                disabled={visitState === 'sending'}
                accessibilityRole="button"
                accessibilityLabel={t.propertyVisitAsk}
                style={styles.primaryButton}
              >
                <Text style={styles.primaryText}>{t.propertyVisitAsk}</Text>
              </Pressable>
            )}
            {visitState === 'failed' ? (
              <Text style={styles.errorText}>{t.propertyVisitFailed}</Text>
            ) : null}

            <Text style={styles.note}>{t.propertyNoMoneyNote}</Text>
          </ScrollView>
        </View>
      </View>
    </Modal>
  );
};
