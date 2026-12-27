import React, { useCallback, useMemo, useState } from 'react';
import { translateTemplate } from '@/i18n/phrases';
import { Alert, Pressable, ScrollView, View } from 'react-native';
import { Text, TextInput } from '@/components/LocalizedText';
import { SafeAreaView } from 'react-native-safe-area-context';
import Ionicons from '@expo/vector-icons/Ionicons';
import { useNavigation } from '@react-navigation/native';
import { BRAND_COLORS, STATUS_COLORS, SURFACE_CREAM } from '@zaff-it/shared/tokens';
import { getTranslation } from '@/i18n';
import { useAppStore } from '@/store/useAppStore';
import { isSupabaseConfigured, supabase } from '@/core/api/supabase';
import { useAsyncData } from '@/shared/hooks/useAsyncData';
import { MAKRANA_CENTER, isMakranaServiceable } from '@/shared/utils/serviceability';
import {
  EmptyState,
  ErrorRetryBanner,
  LoadingSkeleton,
  PrimaryButton,
} from '@/components/StateViews';
import { styles } from './addressBookStyles';
import type { GeoResult, SavedAddress } from './addressBookTypes';
import type { HandoverPreference } from '@/features/address/addressTypes';

/**
 * The three handover choices, in the order a customer thinks about them.
 *
 * Labels are the English sources: `LocalizedText` looks them up in the phrase
 * catalogue, so the chip is Hindi/Marwari on a Hindi/Marwari session without this
 * array knowing anything about languages.
 */
type HandoverCopyKey = 'handoverHandToMe' | 'handoverLeaveAtGate' | 'handoverCallOnArrival';

const HANDOVER_CHOICES: ReadonlyArray<{ value: HandoverPreference; copyKey: HandoverCopyKey }> = [
  { value: 'hand_to_me', copyKey: 'handoverHandToMe' },
  { value: 'leave_at_gate', copyKey: 'handoverLeaveAtGate' },
  { value: 'call_on_arrival', copyKey: 'handoverCallOnArrival' },
];
import { AddAddressModal } from './AddAddressModal';
import { validateAddressDraft } from './addressValidation';

function formatAddressLabel(
  addr: Pick<SavedAddress, 'label' | 'line1' | 'city' | 'pincode'>,
): string {
  return `${addr.label} • ${addr.line1}, ${addr.city} ${addr.pincode}`.trim();
}

export const AddressBookScreen: React.FC = () => {
  const language = useAppStore((s) => s.language);
  const t = getTranslation(language);
  const navigation = useNavigation();
  const userId = useAppStore((s) => s.userId);
  const phone = useAppStore((s) => s.phone);
  const zone = useAppStore((s) => s.zone);
  const selectedAddressId = useAppStore((s) => s.selectedAddressId);
  const setSelectedAddress = useAppStore((s) => s.setSelectedAddress);
  const setZone = useAppStore((s) => s.setZone);

  const surface = SURFACE_CREAM; // W29: customer surfaces = light-cream

  const [deliveryInstructions, setDeliveryInstructions] = useState('');
  /**
   * Where the parcel should go. Three values and no prose, because a rider reads
   * this at the gate — and because a value can be honoured, while a paragraph has
   * to be interpreted at 40 seconds per stop. `hand_to_me` is the default: it is
   * the only choice whose failure mode is "the customer is asked".
   */
  const [handoverPreference, setHandoverPreference] = useState<HandoverPreference>('hand_to_me');

  // Add Address Modal + OSM Nominatim Search
  const [addModalOpen, setAddModalOpen] = useState(false);
  const [searchQuery, setSearchQuery] = useState('');
  const [searchingGeo, setSearchingGeo] = useState(false);
  const [geoResults, setGeoResults] = useState<GeoResult[]>([]);
  const [geoError, setGeoError] = useState<string | null>(null);

  const [newLabel, setNewLabel] = useState<'Home' | 'Work' | 'Other'>('Home');
  const [newRecipient, setNewRecipient] = useState('');
  const [newPhone, setNewPhone] = useState(phone ?? '');
  const [newLine1, setNewLine1] = useState('');
  const [newLandmark, setNewLandmark] = useState('');
  const [newCity, setNewCity] = useState('Makrana');
  const [newState, setNewState] = useState('Rajasthan');
  const [newPincode, setNewPincode] = useState('341505');
  const [newLat, setNewLat] = useState(MAKRANA_CENTER.lat);
  const [newLng, setNewLng] = useState(MAKRANA_CENTER.lng);
  const [newInstructions, setNewInstructions] = useState('');
  const [saving, setSaving] = useState(false);

  /**
   * The book loads as one list, and a failed read must leave it EMPTY rather
   * than show demo rows — a customer would otherwise think a stranger's address
   * is their saved one. `initial: []` plus a throw gives exactly that: an error
   * never sits next to entries that do not belong to this account.
   */
  const book = useAsyncData<SavedAddress[]>({
    initial: [],
    load: useCallback(async () => {
      // Guest / unconfigured: an empty book, never demo rows. Pre-loading a fake
      // "Home" with +91 9876543210 tells a first-time visitor we already know
      // where they live — and a signed-in customer with zero addresses saw the
      // same phantom entries instead of the add-address prompt.
      if (!isSupabaseConfigured() || userId === null) return [];

      // AUDIT B3: demo/dev ids never reach uuid-filtered queries.
      const uuidOk = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(userId);
      const { data } = await supabase
        .from('addresses')
        .select(
          'id, label, recipient_name, phone, line1, line2, landmark, city, state, pincode, lat, lng, is_default',
        )
        .eq('user_id', uuidOk ? userId : '00000000-0000-0000-0000-000000000000')
        .order('is_default', { ascending: false })
        .order('created_at', { ascending: false })
        .throwOnError();

      // Real account with no saved address yet arrives as [] here — the empty
      // state, not demo data.
      return (data ?? []) as SavedAddress[];
    }, [userId]),
  });
  const addresses = book.data;
  const loading = book.loading;
  const errorMsg = book.error;
  const { setData: setAddresses } = book;
  const loadAddresses = book.reload;

  const handleSelectAddress = (addr: SavedAddress) => {
    const serviceable = isMakranaServiceable({
      city: addr.city,
      pincode: addr.pincode,
      lat: addr.lat,
      lng: addr.lng,
    });
    const labelWithInstructions =
      deliveryInstructions.trim().length > 0
        ? `${formatAddressLabel(addr)} (${deliveryInstructions.trim()})`
        : formatAddressLabel(addr);

    setSelectedAddress(addr.id, labelWithInstructions);
    setZone({
      ...zone,
      city: addr.city,
      serviceable,
      formattedAddress: `${addr.line1}, ${addr.city}, ${addr.state} ${addr.pincode}`,
    });

    if (navigation.canGoBack()) {
      navigation.goBack();
    }
  };

  const handleSearchNominatim = async () => {
    const trimmed = searchQuery.trim();
    if (trimmed.length < 3) {
      setGeoError(t.addrErrSearchShort);
      return;
    }

    setSearchingGeo(true);
    setGeoError(null);
    try {
      // geocode-makrana edge fn: server-side OSM Nominatim (proper UA, Makrana-bounded,
      // 30-day cache) + fallback to our own verified stores — browser CORS/rate-limit safe.
      const { data, error } = await supabase.functions.invoke('geocode-makrana', {
        body: { query: trimmed },
      });
      if (error) {
        throw new Error(error.message ?? 'search failed');
      }
      const res = (data ?? {}) as { results?: GeoResult[] };
      setGeoResults(res.results ?? []);
      if (!res.results || res.results.length === 0) {
        setGeoError(t.addrErrNoMatch);
      }
    } catch {
      setGeoError(t.addrErrLookupDown);
      setGeoResults([]);
    } finally {
      setSearchingGeo(false);
    }
  };

  const applyGeoResult = (item: GeoResult) => {
    setNewLine1(item.name);
    setNewCity('Makrana');
    setNewState('Rajasthan');
    setNewLat(Number(item.lat.toFixed(6)));
    setNewLng(Number(item.lng.toFixed(6)));
    setGeoResults([]);
  };

  const newAddressServiceable = useMemo(
    () => isMakranaServiceable({ city: newCity, pincode: newPincode, lat: newLat, lng: newLng }),
    [newCity, newPincode, newLat, newLng],
  );

  // Unsaved-changes guard for the add-address modal.
  const dirtyAddressForm =
    newLine1.trim() !== '' ||
    newRecipient.trim() !== '' ||
    newLandmark.trim() !== '' ||
    newInstructions.trim() !== '' ||
    newPhone.trim() !== (phone ?? '').trim();

  const handleCloseAddModal = useCallback(() => {
    if (dirtyAddressForm) {
      Alert.alert(
        'Discard changes?',
        'You have unsaved changes. Discard them?',
        [
          { text: 'Cancel', style: 'cancel' },
          {
            text: 'Discard',
            style: 'destructive',
            onPress: () => {
              setAddModalOpen(false);
              setNewLine1('');
              setNewLandmark('');
              setNewInstructions('');
              setNewRecipient('');
            },
          },
        ],
      );
      return;
    }
    setAddModalOpen(false);
  }, [dirtyAddressForm]);

  const handleSaveNewAddress = async () => {
    const invalid = validateAddressDraft({
      line1: newLine1,
      phone: newPhone,
      pincode: newPincode,
    });
    if (invalid !== null) {
      setGeoError(
        invalid === 'line1'
          ? t.addrErrLine1
          : invalid === 'phone'
            ? t.addrErrPhone
            : t.addrErrPincode,
      );
      return;
    }
    setSaving(true);
    setGeoError(null);

    const localCandidate: SavedAddress = {
      id: `addr_${Date.now()}`,
      label: newLabel,
      recipient_name: newRecipient.trim().length > 0 ? newRecipient.trim() : 'Customer',
      phone: newPhone.trim(),
      line1: newLine1.trim(),
      line2: null,
      landmark: newLandmark.trim().length > 0 ? newLandmark.trim() : null,
      city: newCity.trim() || 'Makrana',
      state: newState.trim() || 'Rajasthan',
      pincode: newPincode.trim() || '341505',
      lat: newLat,
      lng: newLng,
      is_default: addresses.length === 0,
      delivery_instructions: newInstructions.trim().length > 0 ? newInstructions.trim() : null,
      handover_preference: handoverPreference,
    };

    try {
      if (isSupabaseConfigured() && userId !== null) {
        const { data, error } = await supabase
          .from('addresses')
          .insert({
            user_id: userId,
            label: localCandidate.label,
            recipient_name: localCandidate.recipient_name,
            phone: localCandidate.phone,
            line1: localCandidate.line1,
            landmark: localCandidate.landmark,
            city: localCandidate.city,
            state: localCandidate.state,
            pincode: localCandidate.pincode,
            lat: localCandidate.lat,
            lng: localCandidate.lng,
            is_default: localCandidate.is_default,
            /* Before 200 these two lived only in React state: the note was patched
             * back onto the row after the insert and vanished with the screen. The
             * columns exist now, so the note is stored like any other fact. */
            handover_preference: localCandidate.handover_preference,
            delivery_instructions: localCandidate.delivery_instructions,
          })
          .select(
            'id, label, recipient_name, phone, line1, line2, landmark, city, state, pincode, lat, lng, is_default, handover_preference, delivery_instructions',
          )
          .single();

        if (error) {
          setGeoError(error.message);
          setSaving(false);
          return;
        }
        if (data) {
          const inserted = data as SavedAddress;
          setAddresses((prev) => [inserted, ...prev]);
          setSelectedAddress(inserted.id, formatAddressLabel(inserted));
        }
      } else {
        setAddresses((prev) => [localCandidate, ...prev]);
        setSelectedAddress(localCandidate.id, formatAddressLabel(localCandidate));
      }

      if (newInstructions.trim().length > 0) {
        setDeliveryInstructions(newInstructions.trim());
      }
      setAddModalOpen(false);
      setNewLine1('');
      setNewLandmark('');
      setNewInstructions('');
      setHandoverPreference('hand_to_me');
      setSearchQuery('');
    } catch {
      setGeoError(t.addrErrSave);
    } finally {
      setSaving(false);
    }
  };

  return (
    <SafeAreaView
      style={[styles.safe, { backgroundColor: surface.background }]}
      edges={['top', 'left', 'right']}
    >
      <View style={[styles.header, { borderBottomColor: surface.border }]}>
        <View style={styles.headerRow}>
          {navigation.canGoBack() ? (
            <Pressable
              hitSlop={3}
              onPress={() => navigation.goBack()}
              accessibilityRole="button"
              accessibilityLabel="Go back"
              style={[styles.backBtn, { borderColor: surface.border }]}
            >
              <Ionicons name="arrow-back" size={20} color={surface.textPrimary} />
            </Pressable>
          ) : null}
          <View style={styles.headerTextWrap}>
            <Text style={[styles.headerTitle, { color: surface.textPrimary }]}>{t.abTitle}</Text>
            <Text style={[styles.headerSub, { color: surface.textMuted }]}>
              Makrana Pilot Zone • 20–30 min delivery
            </Text>
          </View>
          <Pressable
            onPress={() => setAddModalOpen(true)}
            accessibilityRole="button"
            accessibilityLabel={t.abAddNew}
            style={styles.addTopBtn}
          >
            <Ionicons name="add" size={18} color={BRAND_COLORS.charcoalBlack} />
            <Text style={styles.addTopBtnText}>Add</Text>
          </Pressable>
        </View>
      </View>

      <ScrollView contentContainerStyle={styles.scrollContent}>
        {errorMsg !== null ? (
          <ErrorRetryBanner
            message={errorMsg}
            retryLabel={t.retryBtn}
            onRetry={loadAddresses}
            mode="light"
          />
        ) : null}

        {/* Delivery Instructions Card */}
        <View
          style={[styles.card, { backgroundColor: surface.surface1, borderColor: surface.border }]}
        >
          <Text style={[styles.sectionLabel, { color: surface.textPrimary }]}>
            {t.handoverTitle}
          </Text>
          {/* Three chips, not a text box: the choice is the part a rider can act
           * on. The note below stays for the things a choice cannot say — "gate ke
           * paas cycle hai" — and never overrides the chip. */}
          <View style={styles.handoverRow}>
            {HANDOVER_CHOICES.map((choice) => {
              const selected = handoverPreference === choice.value;
              return (
                <Pressable
                  key={choice.value}
                  onPress={() => setHandoverPreference(choice.value)}
                  accessibilityRole="radio"
                  accessibilityState={{ selected }}
                  accessibilityLabel={t[choice.copyKey]}
                  style={[
                    styles.handoverChip,
                    {
                      borderColor: selected ? BRAND_COLORS.goldenYellow : surface.border,
                      backgroundColor: selected ? BRAND_COLORS.goldenYellow : surface.surface2,
                    },
                  ]}
                >
                  <Text
                    style={[
                      styles.handoverChipText,
                      { color: selected ? BRAND_COLORS.charcoalBlack : surface.textPrimary },
                    ]}
                  >
                    {t[choice.copyKey]}
                  </Text>
                </Pressable>
              );
            })}
          </View>
          <Text style={[styles.sectionLabel, { color: surface.textPrimary }]}>
            Delivery Instructions (Optional)
          </Text>
          <TextInput
            value={deliveryInstructions}
            onChangeText={setDeliveryInstructions}
            placeholder="e.g. Call on arrival, leave at gate, near Jama Masjid"
            placeholderTextColor={surface.textMuted}
            maxLength={300}
            style={[
              styles.input,
              {
                backgroundColor: surface.surface2,
                borderColor: surface.border,
                color: surface.textPrimary,
              },
            ]}
          />
        </View>

        {loading ? (
          <LoadingSkeleton rows={3} mode="light" />
        ) : addresses.length === 0 ? (
          <EmptyState
            icon="location-outline"
            title="No saved addresses yet"
            subtitle="Add your home or shop address in Makrana to start ordering."
            ctaLabel="Add Address"
            onCtaPress={() => setAddModalOpen(true)}
            mode="light"
          />
        ) : (
          addresses.map((addr) => {
            const isSelected = selectedAddressId === addr.id;
            const serviceable = isMakranaServiceable({
              city: addr.city,
              pincode: addr.pincode,
              lat: addr.lat,
              lng: addr.lng,
            });
            return (
              <View
                key={addr.id}
                style={[
                  styles.card,
                  {
                    backgroundColor: surface.surface1,
                    borderColor: isSelected ? BRAND_COLORS.electricGreen : surface.border,
                    borderWidth: isSelected ? 2 : 1,
                  },
                ]}
              >
                <View style={styles.addrTopRow}>
                  <View style={styles.addrLabelRow}>
                    <Ionicons
                      name={
                        addr.label.toLowerCase() === 'work' ? 'briefcase-outline' : 'home-outline'
                      }
                      size={18}
                      color={BRAND_COLORS.charcoalBlack}
                    />
                    <Text style={[styles.addrLabel, { color: surface.textPrimary }]}>
                      {addr.label}
                    </Text>
                    {addr.is_default ? (
                      <View style={styles.defaultPill}>
                        <Text style={styles.defaultPillText}>DEFAULT</Text>
                      </View>
                    ) : null}
                  </View>

                  <View
                    style={[
                      styles.serviceBadge,
                      {
                        backgroundColor: serviceable
                          ? STATUS_COLORS.successBgLight
                          : STATUS_COLORS.warningBgLight,
                      },
                    ]}
                  >
                    <Ionicons
                      name={serviceable ? 'checkmark-circle' : 'alert-circle'}
                      size={14}
                      color={
                        serviceable
                          ? STATUS_COLORS.successTextLight
                          : STATUS_COLORS.warningTextLight
                      }
                    />
                    <Text
                      style={[
                        styles.serviceBadgeText,
                        {
                          color: serviceable
                            ? STATUS_COLORS.successTextLight
                            : STATUS_COLORS.warningTextLight,
                        },
                      ]}
                    >
                      {serviceable ? 'Serviceable' : 'Outside Zone'}
                    </Text>
                  </View>
                </View>

                <Text style={[styles.addrLine, { color: surface.textPrimary }]}>
                  {addr.line1}
                  {addr.line2 !== null && addr.line2 !== '' ? `, ${addr.line2}` : ''}
                </Text>
                {addr.landmark !== null && addr.landmark !== '' ? (
                  <Text style={[styles.addrMeta, { color: surface.textMuted }]}>
                    Landmark: {addr.landmark}
                  </Text>
                ) : null}
                <Text style={[styles.addrMeta, { color: surface.textMuted }]}>
                  {addr.city}, {addr.state} — {addr.pincode} • {addr.phone}
                </Text>

                <Pressable
                  onPress={() => handleSelectAddress(addr)}
                  accessibilityRole="button"
                  accessibilityLabel={translateTemplate('Select {x0} address', language, {
                    x0: addr.label,
                  })}
                  style={({ pressed }) => [
                    styles.selectBtn,
                    {
                      backgroundColor: isSelected
                        ? BRAND_COLORS.electricGreen
                        : BRAND_COLORS.goldenYellow,
                      opacity: pressed ? 0.88 : 1,
                    },
                  ]}
                >
                  <Ionicons
                    name={isSelected ? 'checkmark-done' : 'location-sharp'}
                    size={18}
                    color={isSelected ? BRAND_COLORS.pureWhite : BRAND_COLORS.charcoalBlack}
                  />
                  <Text
                    style={[
                      styles.selectBtnText,
                      {
                        color: isSelected ? BRAND_COLORS.pureWhite : BRAND_COLORS.charcoalBlack,
                      },
                    ]}
                  >
                    {isSelected ? 'Selected for Delivery' : 'Deliver Here'}
                  </Text>
                </Pressable>
              </View>
            );
          })
        )}

        <PrimaryButton
          label="Add New Makrana Address"
          onPress={() => setAddModalOpen(true)}
          variant="outline"
          icon="add-circle-outline"
          mode="light"
        />
      </ScrollView>

      <AddAddressModal
        visible={addModalOpen}
        onClose={handleCloseAddModal}
        form={{
          label: newLabel,
          setLabel: setNewLabel,
          recipient: newRecipient,
          setRecipient: setNewRecipient,
          phone: newPhone,
          setPhone: setNewPhone,
          line1: newLine1,
          setLine1: setNewLine1,
          landmark: newLandmark,
          setLandmark: setNewLandmark,
          city: newCity,
          setCity: setNewCity,
          pincode: newPincode,
          setPincode: setNewPincode,
          instructions: newInstructions,
          setInstructions: setNewInstructions,
        }}
        query={searchQuery}
        onQuery={setSearchQuery}
        onSearch={handleSearchNominatim}
        searching={searchingGeo}
        results={geoResults}
        onPickResult={applyGeoResult}
        error={geoError}
        saving={saving}
        serviceable={newAddressServiceable}
        onSave={handleSaveNewAddress}
        surface={surface}
      />
    </SafeAreaView>
  );
};
