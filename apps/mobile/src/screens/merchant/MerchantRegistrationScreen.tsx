/**
 * Merchant Registration — self-serve storefront + KYC onboarding.
 *
 * Shared by BOTH `CustomerApp` (Profile -> Partner with Zaff-It) and
 * `SellerApp` (`LinkShop` -> `MerchantRegister`), so a shopkeeper who downloads
 * ZAFF-IT Seller directly can register a brand-new shop without switching apps.
 *
 * Backend:
 *  - `register_as_merchant` (037): creates merchant (`kyc_status='pending'`) +
 *    storefront (`is_open=false`) + grants `'merchant'` role in `user_roles`.
 *  - `submit_verification_request('seller', ...)` (043): queues owner & payout
 *    refs (masked PAN last-4, GSTIN, FSSAI, payout UPI VPA) for Admin Approvals.
 *  - Calls `useHeldRoles().refresh()` so `roles` includes `'merchant'` right away.
 */
import React, { useEffect, useState } from 'react';
import {
  ActivityIndicator,
  KeyboardAvoidingView,
  Platform,
  Pressable,
  ScrollView,
  View,
} from 'react-native';
import { Text, TextInput } from '@/components/LocalizedText';
import { SafeAreaView } from 'react-native-safe-area-context';
import Ionicons from '@expo/vector-icons/Ionicons';
import { useNavigation } from '@react-navigation/native';
import { LinearGradient } from 'expo-linear-gradient';

import {
  BRAND_COLORS,
  BRAND_GRADIENTS,
  STATUS_COLORS,
  SURFACE_LIGHT,
} from '@zaff-it/shared/tokens';
import { getTranslation } from '@/i18n';
import { useAppStore } from '@/store/useAppStore';
import { APP_VARIANT } from '@/core/config/variant';
import { isSupabaseConfigured, supabase } from '@/core/api/supabase';
import { withTimeout } from '@/core/api/withTimeout';
import { useHeldRoles } from '@/features/persona/useHeldRoles';
import { humanizeError } from '@/core/errors/userFacingErrors';

import { styles } from './merchantRegistrationStyles';

interface ServiceZoneRow {
  id: string;
  name: string;
  city: string;
}

const DEFAULT_PHONE_PREFIX = '+91';

function formatPhoneInput(raw: string | null): string {
  if (!raw) return DEFAULT_PHONE_PREFIX;
  const digits = raw.replace(/\D/g, '').slice(-10);
  return digits.length === 10 ? `+91${digits}` : raw;
}

function cleanLast4(raw: string): string {
  return raw
    .replace(/[^a-zA-Z0-9]/g, '')
    .slice(0, 4)
    .toUpperCase();
}

export const MerchantRegistrationScreen: React.FC = () => {
  const navigation = useNavigation<any>();
  const language = useAppStore((s) => s.language);
  const t = getTranslation(language);
  const surface = SURFACE_LIGHT;

  const userPhone = useAppStore((s) => s.phone);
  const userId = useAppStore((s) => s.userId);
  const setRole = useAppStore((s) => s.setRole);
  const setActivePersona = useAppStore((s) => s.setActivePersona);
  const { refresh: refreshRoles } = useHeldRoles();

  const [ownerName, setOwnerName] = useState('');
  const [businessName, setBusinessName] = useState('');
  const [storeName, setStoreName] = useState('');
  const [phone, setPhone] = useState(() => formatPhoneInput(userPhone));
  const [address, setAddress] = useState('');
  const [pincode, setPincode] = useState('341505');
  const [zones, setZones] = useState<ServiceZoneRow[]>([]);
  const [zonesLoading, setZonesLoading] = useState(true);
  const [zoneId, setZoneId] = useState<string>('');

  // Optional KYC & payout refs (masked PAN last-4 only — never full PAN/Aadhaar)
  const [gstin, setGstin] = useState('');
  const [fssai, setFssai] = useState('');
  const [panLast4, setPanLast4] = useState('');
  const [upiId, setUpiId] = useState('');

  const [submitting, setSubmitting] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [registered, setRegistered] = useState<{ storeId: string } | null>(null);

  useEffect(() => {
    let active = true;
    const loadZones = async () => {
      if (!isSupabaseConfigured()) {
        if (active) setZonesLoading(false);
        return;
      }
      try {
        const { data } = await withTimeout(
          supabase
            .from('service_zones')
            .select('id, name, city')
            .eq('is_active', true)
            .order('name', { ascending: true }),
        );
        if (!active) return;
        const rows = (data ?? []) as ServiceZoneRow[];
        setZones(rows);
        if (rows.length > 0 && !zoneId) {
          setZoneId(rows[0].id);
        }
      } catch {
        // Non-fatal: user sees empty zone list and clear validation error on submit
      } finally {
        if (active) setZonesLoading(false);
      }
    };
    void loadZones();
    return () => {
      active = false;
    };
  }, [zoneId]);

  const handleSubmit = async () => {
    setErrorMsg(null);
    const biz = businessName.trim();
    const str = storeName.trim();
    const owner = ownerName.trim();
    const ph = phone.trim();
    const addr = address.trim();
    const pin = pincode.replace(/\D/g, '').slice(0, 6);

    if (biz.length < 2 || str.length < 2 || owner.length < 2 || ph.length < 10 || addr.length < 4) {
      setErrorMsg(t.mrErrFields);
      return;
    }
    if (!/^[0-9]{6}$/.test(pin)) {
      setErrorMsg(t.mrErrPincode);
      return;
    }
    if (!zoneId) {
      setErrorMsg(t.mrErrZone);
      return;
    }
    if (!isSupabaseConfigured() || !userId) {
      setErrorMsg(t.mrErrGeneric);
      return;
    }

    setSubmitting(true);
    try {
      const { data, error } = await withTimeout(
        supabase.rpc('register_as_merchant', {
          p_business_name: biz,
          p_store_name: str,
          p_phone: ph,
          p_zone_id: zoneId,
          p_address_line1: addr,
          p_pincode: pin,
        }),
      );
      if (error) throw new Error(error.message);

      const res = (data ?? {}) as { ok?: boolean; merchant_id?: string; store_id?: string };
      if (!res.ok || !res.store_id) {
        throw new Error(t.mrErrGeneric);
      }

      const cleanGstin = gstin.trim().toUpperCase();
      const cleanFssai = fssai.replace(/\D/g, '');
      const cleanPan4 = cleanLast4(panLast4);
      const cleanUpi = upiId.trim();

      // Persist optional GSTIN / FSSAI on the merchant record (allowed by 219 guard)
      if (res.merchant_id && (cleanGstin || cleanFssai)) {
        await supabase
          .from('merchants')
          .update({
            ...(cleanGstin ? { gstin: cleanGstin } : {}),
            ...(cleanFssai ? { fssai_license: cleanFssai } : {}),
          })
          .eq('id', res.merchant_id);
      }

      const selectedZone = zones.find((z) => z.id === zoneId);
      const payload: Record<string, string> = {
        business_name: biz,
        store_name: str,
        pincode: pin,
        city: selectedZone?.city ?? 'Makrana',
        zone: selectedZone?.name ?? '',
      };
      if (cleanGstin) payload.gstin = cleanGstin;
      if (cleanFssai) payload.fssai = cleanFssai;
      if (cleanPan4.length === 4) payload.pan_last4 = cleanPan4;
      if (cleanUpi.includes('@')) payload.upi_id = cleanUpi;

      // Best-effort verification submission: a repeat submit may hit unique pending constraint safely
      try {
        await supabase.rpc('submit_verification_request', {
          p_kind: 'seller',
          p_display_name: owner,
          p_phone: ph,
          p_payload: payload,
          p_note: `${str} (${pin})`,
        });
      } catch {
        // Non-fatal if pending verification request already exists
      }

      await refreshRoles();
      setRole('merchant');
      setActivePersona('merchant');
      setRegistered({ storeId: res.store_id });
    } catch (e) {
      setErrorMsg(humanizeError(e, t.mrErrGeneric));
    } finally {
      setSubmitting(false);
    }
  };

  const openDashboard = () => {
    try {
      if (APP_VARIANT === 'seller') {
        (navigation.navigate as (r: string) => void)('SellerTabs');
      } else {
        // CustomerApp has CustomerTabs -> BusinessTab; SellerApp swaps stacks automatically on roles refresh
        navigation.navigate('CustomerTabs', { screen: 'BusinessTab' });
      }
    } catch {
      if (navigation.canGoBack()) navigation.goBack();
    }
  };

  return (
    <SafeAreaView style={[styles.safe, { backgroundColor: surface.background }]} edges={['top']}>
      <View style={[styles.header, { borderBottomColor: surface.border }]}>
        <Pressable
          onPress={() => {
            if (navigation.canGoBack()) {
              navigation.goBack();
              return;
            }
            const fallbackRoute = APP_VARIANT === 'seller' ? 'LinkShop' : 'CustomerTabs';
            (navigation.navigate as (r: string) => void)(fallbackRoute);
          }}
          accessibilityRole="button"
          accessibilityLabel={t.a11yGoBackRegistration}
          hitSlop={4}
          style={[styles.backBtn, { backgroundColor: surface.surface2 }]}
        >
          <Ionicons name="arrow-back" size={20} color={surface.textPrimary} />
        </Pressable>
        <Text style={[styles.headerTitle, { color: surface.textPrimary }]} numberOfLines={1}>
          {t.mrTitle}
        </Text>
        <View style={styles.headerSpacer} />
      </View>

      <KeyboardAvoidingView
        style={styles.safe}
        behavior={Platform.OS === 'ios' ? 'padding' : undefined}
      >
        <ScrollView contentContainerStyle={styles.scroll} keyboardShouldPersistTaps="handled">
          <LinearGradient colors={[...BRAND_GRADIENTS.goldWarm]} style={styles.hero}>
            <Text style={[styles.heroTitle, { color: BRAND_COLORS.charcoalBlack }]}>
              {t.mrTitle}
            </Text>
            <Text style={[styles.heroSub, { color: BRAND_COLORS.charcoalBlack }]}>
              {t.mrSubtitle}
            </Text>
          </LinearGradient>

          {registered !== null ? (
            <View
              style={[
                styles.doneCard,
                {
                  backgroundColor: surface.surface1,
                  borderColor: STATUS_COLORS.success,
                  borderWidth: 1,
                },
              ]}
            >
              <Ionicons name="checkmark-circle" size={44} color={STATUS_COLORS.success} />
              <Text style={[styles.doneTitle, { color: surface.textPrimary }]}>
                {t.mrDoneTitle}
              </Text>
              <Text style={[styles.doneSub, { color: surface.textSecondary }]}>{t.mrDoneBody}</Text>
              <Text style={[styles.doneNote, { color: surface.textMuted }]}>{t.mrKycNote}</Text>
              <Pressable
                onPress={openDashboard}
                accessibilityRole="button"
                accessibilityLabel={t.mrOpenDashboard}
                style={[styles.doneBtn, { backgroundColor: BRAND_COLORS.charcoalBlack }]}
              >
                <Text style={[styles.doneBtnText, { color: BRAND_COLORS.goldenYellow }]}>
                  {t.mrOpenDashboard}
                </Text>
                <Ionicons name="arrow-forward" size={16} color={BRAND_COLORS.goldenYellow} />
              </Pressable>
            </View>
          ) : (
            <View style={styles.form}>
              <Text style={[styles.label, { color: surface.textMuted }]}>{t.mrOwnerName}</Text>
              <TextInput
                value={ownerName}
                onChangeText={setOwnerName}
                placeholder={t.mrOwnerPlaceholder}
                placeholderTextColor={surface.textMuted}
                autoCapitalize="words"
                accessibilityLabel={t.mrOwnerName}
                style={[
                  styles.input,
                  {
                    backgroundColor: surface.surface1,
                    borderColor: surface.border,
                    color: surface.textPrimary,
                  },
                ]}
              />

              <Text style={[styles.label, { color: surface.textMuted }]}>{t.mrBizName}</Text>
              <TextInput
                value={businessName}
                onChangeText={setBusinessName}
                placeholder={t.mrBizPlaceholder}
                placeholderTextColor={surface.textMuted}
                autoCapitalize="words"
                accessibilityLabel={t.mrBizName}
                style={[
                  styles.input,
                  {
                    backgroundColor: surface.surface1,
                    borderColor: surface.border,
                    color: surface.textPrimary,
                  },
                ]}
              />

              <Text style={[styles.label, { color: surface.textMuted }]}>{t.mrStoreName}</Text>
              <TextInput
                value={storeName}
                onChangeText={setStoreName}
                placeholder={t.mrStorePlaceholder}
                placeholderTextColor={surface.textMuted}
                autoCapitalize="words"
                accessibilityLabel={t.mrStoreName}
                style={[
                  styles.input,
                  {
                    backgroundColor: surface.surface1,
                    borderColor: surface.border,
                    color: surface.textPrimary,
                  },
                ]}
              />

              <Text style={[styles.label, { color: surface.textMuted }]}>{t.mrPhone}</Text>
              <TextInput
                value={phone}
                onChangeText={setPhone}
                placeholder={t.mrPhonePlaceholder}
                placeholderTextColor={surface.textMuted}
                keyboardType="phone-pad"
                accessibilityLabel={t.mrPhone}
                style={[
                  styles.input,
                  {
                    backgroundColor: surface.surface1,
                    borderColor: surface.border,
                    color: surface.textPrimary,
                  },
                ]}
              />
              <Text style={[styles.helperHint, { color: surface.textMuted }]}>{t.mrPhoneHint}</Text>

              <Text style={[styles.label, { color: surface.textMuted }]}>{t.mrZone}</Text>
              {zonesLoading ? (
                <View style={styles.zoneLoadingRow}>
                  <ActivityIndicator size="small" color={BRAND_COLORS.goldInkDeep} />
                </View>
              ) : (
                <View style={styles.zoneRow}>
                  {zones.map((z) => {
                    const selected = z.id === zoneId;
                    return (
                      <Pressable
                        key={z.id}
                        onPress={() => setZoneId(z.id)}
                        accessibilityRole="button"
                        accessibilityState={{ selected }}
                        accessibilityLabel={z.name}
                        style={[
                          styles.zoneChip,
                          {
                            backgroundColor: selected
                              ? BRAND_COLORS.charcoalBlack
                              : surface.surface1,
                            borderColor: selected ? BRAND_COLORS.charcoalBlack : surface.border,
                          },
                        ]}
                      >
                        <Text
                          style={[
                            styles.zoneChipText,
                            {
                              color: selected ? BRAND_COLORS.goldenYellow : surface.textPrimary,
                            },
                          ]}
                        >
                          {z.name}
                        </Text>
                      </Pressable>
                    );
                  })}
                </View>
              )}

              <Text style={[styles.label, { color: surface.textMuted }]}>{t.mrAddress}</Text>
              <TextInput
                value={address}
                onChangeText={setAddress}
                placeholder={t.mrAddressPlaceholder}
                placeholderTextColor={surface.textMuted}
                accessibilityLabel={t.mrAddress}
                style={[
                  styles.input,
                  {
                    backgroundColor: surface.surface1,
                    borderColor: surface.border,
                    color: surface.textPrimary,
                  },
                ]}
              />

              <Text style={[styles.label, { color: surface.textMuted }]}>{t.mrPincode}</Text>
              <TextInput
                value={pincode}
                onChangeText={(txt) => setPincode(txt.replace(/\D/g, '').slice(0, 6))}
                placeholder="341505"
                placeholderTextColor={surface.textMuted}
                keyboardType="number-pad"
                maxLength={6}
                accessibilityLabel={t.mrPincode}
                style={[
                  styles.input,
                  {
                    backgroundColor: surface.surface1,
                    borderColor: surface.border,
                    color: surface.textPrimary,
                  },
                ]}
              />

              <View
                style={[
                  styles.kycBox,
                  { backgroundColor: surface.surface2, borderColor: surface.border },
                ]}
              >
                <Text style={[styles.kycSectionHeader, { color: surface.textPrimary }]}>
                  {t.mrKycSection}
                </Text>
                <Text style={[styles.helperHint, { color: surface.textMuted }]}>
                  {t.mrKycSectionHint}
                </Text>

                <View style={styles.inputRow}>
                  <View style={styles.rowCol}>
                    <Text style={[styles.label, { color: surface.textMuted }]}>{t.mrGstin}</Text>
                    <TextInput
                      value={gstin}
                      onChangeText={(txt) => setGstin(txt.toUpperCase().slice(0, 15))}
                      placeholder="08ABCDE1234F1Z5"
                      placeholderTextColor={surface.textMuted}
                      autoCapitalize="characters"
                      accessibilityLabel={t.mrGstin}
                      style={[
                        styles.input,
                        {
                          backgroundColor: surface.surface1,
                          borderColor: surface.border,
                          color: surface.textPrimary,
                        },
                      ]}
                    />
                  </View>
                  <View style={styles.rowCol}>
                    <Text style={[styles.label, { color: surface.textMuted }]}>{t.mrPanLast4}</Text>
                    <TextInput
                      value={panLast4}
                      onChangeText={(txt) => setPanLast4(cleanLast4(txt))}
                      placeholder="123K"
                      placeholderTextColor={surface.textMuted}
                      autoCapitalize="characters"
                      maxLength={4}
                      accessibilityLabel={t.mrPanLast4}
                      style={[
                        styles.input,
                        {
                          backgroundColor: surface.surface1,
                          borderColor: surface.border,
                          color: surface.textPrimary,
                        },
                      ]}
                    />
                  </View>
                </View>

                <Text style={[styles.label, { color: surface.textMuted }]}>{t.mrFssai}</Text>
                <TextInput
                  value={fssai}
                  onChangeText={(txt) => setFssai(txt.replace(/\D/g, '').slice(0, 14))}
                  placeholder="12224012000123"
                  placeholderTextColor={surface.textMuted}
                  keyboardType="number-pad"
                  maxLength={14}
                  accessibilityLabel={t.mrFssai}
                  style={[
                    styles.input,
                    {
                      backgroundColor: surface.surface1,
                      borderColor: surface.border,
                      color: surface.textPrimary,
                    },
                  ]}
                />

                <Text style={[styles.label, { color: surface.textMuted }]}>{t.mrUpi}</Text>
                <TextInput
                  value={upiId}
                  onChangeText={setUpiId}
                  placeholder={t.mrUpiPlaceholder}
                  placeholderTextColor={surface.textMuted}
                  autoCapitalize="none"
                  accessibilityLabel={t.mrUpi}
                  style={[
                    styles.input,
                    {
                      backgroundColor: surface.surface1,
                      borderColor: surface.border,
                      color: surface.textPrimary,
                    },
                  ]}
                />
              </View>

              {errorMsg !== null ? (
                <View style={[styles.errBox, { backgroundColor: STATUS_COLORS.errorBgLight }]}>
                  <Ionicons name="alert-circle" size={18} color={STATUS_COLORS.error} />
                  <Text style={[styles.errText, { color: STATUS_COLORS.error }]}>{errorMsg}</Text>
                </View>
              ) : null}

              <Pressable
                onPress={() => void handleSubmit()}
                disabled={submitting}
                accessibilityState={{ disabled: submitting, busy: submitting }}
                accessibilityRole="button"
                accessibilityLabel={t.a11ySubmitRegistration}
                style={({ pressed }) => [
                  styles.submitBtn,
                  {
                    backgroundColor: BRAND_COLORS.charcoalBlack,
                    opacity: submitting || pressed ? 0.85 : 1,
                  },
                ]}
              >
                {submitting ? (
                  <>
                    <ActivityIndicator size="small" color={BRAND_COLORS.goldenYellow} />
                    <Text style={[styles.submitText, { color: BRAND_COLORS.goldenYellow }]}>
                      {t.mrSubmitting}
                    </Text>
                  </>
                ) : (
                  <>
                    <Ionicons name="storefront" size={18} color={BRAND_COLORS.goldenYellow} />
                    <Text style={[styles.submitText, { color: BRAND_COLORS.goldenYellow }]}>
                      {t.mrRegisterCta}
                    </Text>
                  </>
                )}
              </Pressable>

              <Text style={[styles.disclaimer, { color: surface.textMuted }]}>{t.mrKycNote}</Text>
            </View>
          )}
        </ScrollView>
      </KeyboardAvoidingView>
    </SafeAreaView>
  );
};

export default MerchantRegistrationScreen;
