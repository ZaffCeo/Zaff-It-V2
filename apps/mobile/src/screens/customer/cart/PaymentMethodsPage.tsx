/**
 * The dedicated ZAFF-IT Payment Page opened at checkout.
 *
 * Collects the exact payment rail (`upi_intent`, `upi_collect`, `card`,
 * `netbanking`, `wallet`, or `cod`), lets customers apply/remove Zaff Coins
 * with live server total feedback, validates inline `@upi` IDs right inside
 * the UPI block, and binds the bottom Obsidian & Gold CTA directly to the
 * currently selected rail.
 */
import React, { useEffect, useMemo, useRef, useState } from 'react';
import { ActivityIndicator, Image, Modal, Pressable, ScrollView, Switch, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { LinearGradient } from 'expo-linear-gradient';
import Ionicons from '@expo/vector-icons/Ionicons';

import { Text, TextInput } from '@/components/LocalizedText';
import {
  BRAND_COLORS,
  BRAND_GRADIENTS,
  SURFACE_CREAM,
  TOUCH_TARGETS,
} from '@zaff-it/shared/tokens';
import { WARM } from '@zaff-it/shared/warm';
import { getTranslation } from '@/i18n';
import { useZaffyPaymentLine, zaffyLanguageFor } from '@/features/payment/zaffyPaymentLines';
import { useAppStore } from '@/store/useAppStore';

import { AnyUpiMark, type UpiApp } from './upiAppMarks';
import { isValidVpa } from './vpa';
import type { WalletId } from './upiMarksTheme';
import type { PaymentMethod } from './PaymentSelector';
import { paymentPageStyles as styles } from './paymentMethodsPageStyles';

type T = ReturnType<typeof getTranslation>;

export type { WalletId };

export type PaymentChoice =
  | { method: 'cod' }
  | { method: 'razorpay'; rail: 'upi_intent'; app: UpiApp }
  | { method: 'razorpay'; rail: 'upi_collect'; vpa: string }
  | { method: 'razorpay'; rail: 'wallet'; wallet: WalletId }
  | { method: 'razorpay'; rail: 'card' }
  | { method: 'razorpay'; rail: 'netbanking' };

export const WALLETS: ReadonlyArray<{ id: WalletId; brand: string }> = [
  { id: 'amazonpay', brand: 'Zaff Quick Wallet' },
  { id: 'mobikwik', brand: 'Prepaid Cash Wallet' },
  { id: 'freecharge', brand: 'Rewards Balance' },
  { id: 'airtelmoney', brand: 'Digital Account' },
];

const INK = SURFACE_CREAM.textPrimary;
const INK_MUTED = SURFACE_CREAM.textMuted;

type UpiTile = {
  key: 'instant' | 'scan' | 'app' | 'id';
  app: UpiApp;
  labelKey: 'payTileInstant' | 'payTileScan' | 'payTileApp' | 'payTileId';
};

const UPI_TILES: ReadonlyArray<UpiTile> = [
  { key: 'instant', app: 'googlepay', labelKey: 'payTileInstant' },
  { key: 'scan', app: 'other', labelKey: 'payTileScan' },
  { key: 'app', app: 'paytm', labelKey: 'payTileApp' },
  { key: 'id', app: 'other', labelKey: 'payTileId' },
];

type SelectedOptionKey =
  'instant' | 'scan' | 'app' | 'id' | 'cod' | 'card' | 'netbanking' | 'wallet';

type Props = {
  visible: boolean;
  amountLabel: string;
  selectedMethod?: PaymentMethod;
  codEnabled: boolean;
  codBlockedReason?: string | null;
  submitting?: boolean;
  updatingTotal?: boolean;
  t: T;
  /** Zaff Coins, when checkout has a balance to spend. */
  coins?: { availableLabel: string; applied: boolean; onToggle: (applied: boolean) => void };
  onClose: () => void;
  onChoose: (choice: PaymentChoice) => void;
};

export function PaymentMethodsPage({
  visible,
  amountLabel,
  selectedMethod = 'razorpay',
  codEnabled,
  codBlockedReason,
  submitting = false,
  updatingTotal = false,
  t,
  coins,
  onClose,
  onChoose,
}: Props) {
  const [vpa, setVpa] = useState('');
  const [vpaExpanded, setVpaExpanded] = useState(false);
  const [vpaErrorShown, setVpaErrorShown] = useState(false);
  const [selectedKey, setSelectedKey] = useState<SelectedOptionKey>('instant');
  const [selectedWallet, setSelectedWallet] = useState<WalletId>(WALLETS[0].id);
  const [walletOpen, setWalletOpen] = useState(false);
  const [moreOpen, setMoreOpen] = useState(false);
  const vpaInputRef = useRef<TextInput | null>(null);

  const zaffy = useZaffyPaymentLine(zaffyLanguageFor(useAppStore((state) => state.language)));
  const vpaValid = useMemo(() => isValidVpa(vpa), [vpa]);
  const busy = submitting || updatingTotal;

  useEffect(() => {
    if (!visible) return;
    setSelectedKey(selectedMethod === 'cod' && codEnabled ? 'cod' : 'instant');
    setVpaErrorShown(false);
  }, [visible, selectedMethod, codEnabled]);

  const close = () => {
    if (submitting) return;
    onClose();
  };

  const choose = (choice: PaymentChoice) => {
    if (busy) return;
    onChoose(choice);
  };

  const selectUpiTile = (tile: UpiTile) => {
    if (busy) return;
    setSelectedKey(tile.key);
    setVpaErrorShown(false);
    if (tile.key === 'id') {
      setVpaExpanded(true);
      setTimeout(() => vpaInputRef.current?.focus(), 60);
    }
  };

  const submitCurrentChoice = () => {
    if (busy) return;
    if (selectedKey === 'cod') {
      if (codEnabled) choose({ method: 'cod' });
      return;
    }
    if (selectedKey === 'card') {
      choose({ method: 'razorpay', rail: 'card' });
      return;
    }
    if (selectedKey === 'netbanking') {
      choose({ method: 'razorpay', rail: 'netbanking' });
      return;
    }
    if (selectedKey === 'wallet') {
      choose({ method: 'razorpay', rail: 'wallet', wallet: selectedWallet });
      return;
    }
    if (selectedKey === 'id') {
      if (!vpaValid) {
        setVpaExpanded(true);
        setVpaErrorShown(true);
        setTimeout(() => vpaInputRef.current?.focus(), 60);
        return;
      }
      choose({ method: 'razorpay', rail: 'upi_collect', vpa: vpa.trim() });
      return;
    }
    const activeTile = UPI_TILES.find((tile) => tile.key === selectedKey) ?? UPI_TILES[0];
    choose({ method: 'razorpay', rail: 'upi_intent', app: activeTile.app });
  };

  const isUpiSelected =
    selectedKey === 'instant' ||
    selectedKey === 'scan' ||
    selectedKey === 'app' ||
    selectedKey === 'id';

  const ctaTitle = submitting
    ? t.payProcessingCta
    : selectedKey === 'cod'
      ? t.payPlaceCodCta
      : t.payNowCta;

  const ctaMethodLabel = (() => {
    switch (selectedKey) {
      case 'cod':
        return t.paySheetCod;
      case 'card':
        return t.payCardEmi;
      case 'netbanking':
        return t.payNetBanking;
      case 'wallet':
        return WALLETS.find((w) => w.id === selectedWallet)?.brand ?? t.paySheetWallets;
      case 'id':
        return vpaValid ? vpa.trim() : t.payTileId;
      case 'scan':
        return t.payTileScan;
      case 'app':
        return t.payTileApp;
      default:
        return t.payTileInstant;
    }
  })();

  return (
    <Modal visible={visible} animationType="slide" onRequestClose={close}>
      <SafeAreaView style={styles.page} edges={['top', 'bottom']}>
        <View style={styles.header}>
          <Pressable
            onPress={close}
            hitSlop={TOUCH_TARGETS.hitSlopDefault}
            accessibilityRole="button"
            accessibilityLabel={t.paySheetDismiss}
            style={({ pressed }) => [styles.backBtn, pressed && styles.pressed]}
          >
            <Ionicons name="arrow-back" size={20} color={INK} />
          </Pressable>
          <View style={styles.brand}>
            <Image
              source={require('../../../../assets/payment/ic-infinity.webp')}
              style={styles.brandMark}
              resizeMode="contain"
              accessibilityIgnoresInvertColors
            />
            <Text style={styles.brandText}>ZAFF-IT</Text>
          </View>
          <View style={styles.headerTagPill}>
            <Text style={styles.headerTag}>{t.payPageTag}</Text>
          </View>
        </View>

        <ScrollView
          showsVerticalScrollIndicator={false}
          keyboardShouldPersistTaps="handled"
          contentContainerStyle={styles.scroll}
        >
          {/* Hero banner with live Zaffy line and authoritative payable total */}
          <View style={styles.hero}>
            <Image
              source={require('../../../../assets/payment/hero-payment.webp')}
              style={styles.heroArt}
              resizeMode="cover"
              accessibilityIgnoresInvertColors
            />
            <Pressable
              onPress={zaffy.shuffle}
              accessibilityRole="button"
              accessibilityLabel={zaffy.line}
              style={({ pressed }) => [styles.bubble, pressed && styles.pressed]}
            >
              <Text style={styles.bubbleText} numberOfLines={2} adjustsFontSizeToFit>
                {zaffy.line}
              </Text>
            </Pressable>

            <View style={styles.board}>
              <Text style={styles.boardLabel}>{t.payTotalToPay}</Text>
              <Text numberOfLines={1} adjustsFontSizeToFit style={styles.boardAmount}>
                {amountLabel}
              </Text>
              {updatingTotal ? (
                <View style={styles.updatingChip}>
                  <ActivityIndicator size="small" color={BRAND_COLORS.goldPressedText} />
                  <Text style={styles.updatingText}>{t.payUpdatingTotal}</Text>
                </View>
              ) : (
                <View style={styles.safeChip}>
                  <Image
                    source={require('../../../../assets/payment/ic-shield.webp')}
                    style={styles.safeChipIcon}
                    accessibilityIgnoresInvertColors
                  />
                  <Text style={styles.safeChipText}>{t.paySecurePayments}</Text>
                </View>
              )}
            </View>
          </View>

          {/* Zaff Coins toggle */}
          {coins ? (
            <>
              <View style={styles.coinsRow}>
                <Image
                  source={require('../../../../assets/payment/ic-coin.webp')}
                  style={styles.coinDisc}
                  resizeMode="contain"
                  accessibilityIgnoresInvertColors
                />
                <Text style={styles.coinsText} numberOfLines={1} adjustsFontSizeToFit>
                  {t.payUseCoins} • {coins.availableLabel} {t.payAvailable}
                </Text>
                <Switch
                  value={coins.applied}
                  onValueChange={coins.onToggle}
                  disabled={busy}
                  trackColor={{ false: SURFACE_CREAM.borderStrong, true: BRAND_COLORS.goldSoft }}
                  thumbColor={coins.applied ? BRAND_COLORS.goldenYellow : SURFACE_CREAM.surface1}
                  accessibilityLabel={t.payUseCoins}
                />
              </View>
              {coins.applied ? (
                <View style={styles.coinsNote}>
                  <Image
                    source={require('../../../../assets/payment/ic-offer.webp')}
                    style={styles.noteIcon}
                    accessibilityIgnoresInvertColors
                  />
                  <Text style={styles.coinsNoteText}>
                    {t.payCoinsSavingPrefix} {coins.availableLabel} · {t.payCoinsSavingTail}
                  </Text>
                </View>
              ) : null}
            </>
          ) : null}

          {/* Primary UPI block with inline UPI ID entry */}
          <View style={[styles.upiBlock, isUpiSelected && styles.upiBlockActive]}>
            <View style={styles.upiHead}>
              <View style={styles.upiMark}>
                <Text style={styles.upiWord}>UPI</Text>
                <View style={styles.upiWordBar} />
              </View>
              <View style={styles.upiHeadText}>
                <Text style={styles.blockTitle}>{t.payUpiTitle}</Text>
                <Text style={styles.blockMeta}>{t.payUpiMeta}</Text>
              </View>
              <View style={styles.popularBadge}>
                <Text style={styles.popularText}>{t.payUpiPopular}</Text>
              </View>
              {isUpiSelected ? (
                <View style={styles.checkDisc} accessibilityElementsHidden>
                  <Ionicons name="checkmark" size={14} color={WARM.ink} />
                </View>
              ) : (
                <View style={styles.radioEmpty} accessibilityElementsHidden />
              )}
            </View>

            <View style={styles.appRow}>
              {UPI_TILES.map((tile) => {
                const tileLabel = t[tile.labelKey];
                const active = selectedKey === tile.key;
                return (
                  <Pressable
                    key={tile.key}
                    disabled={busy}
                    onPress={() => selectUpiTile(tile)}
                    accessibilityRole="button"
                    accessibilityState={{ selected: active, disabled: busy, busy }}
                    accessibilityLabel={tileLabel}
                    style={({ pressed }) => [
                      styles.appTile,
                      active && styles.appTileActive,
                      pressed && styles.pressed,
                    ]}
                  >
                    {tile.key === 'instant' ? (
                      <Ionicons name="flash-outline" size={22} color={INK} />
                    ) : null}
                    {tile.key === 'scan' ? (
                      <Ionicons name="qr-code-outline" size={22} color={INK} />
                    ) : null}
                    {tile.key === 'app' ? <AnyUpiMark size={22} color={INK} /> : null}
                    {tile.key === 'id' ? (
                      <Ionicons name="at-outline" size={22} color={INK} />
                    ) : null}
                    <Text style={styles.appTileText} numberOfLines={2}>
                      {tileLabel}
                    </Text>
                  </Pressable>
                );
              })}
            </View>

            {vpaExpanded || selectedKey === 'id' ? (
              <View style={styles.vpaWrap}>
                <Text style={styles.vpaLabel}>{t.paySheetVpaLabel}</Text>
                <View style={styles.vpaRow}>
                  <TextInput
                    ref={vpaInputRef}
                    value={vpa}
                    onChangeText={(next) => {
                      setVpa(next);
                      setSelectedKey('id');
                      if (vpaErrorShown) setVpaErrorShown(false);
                    }}
                    placeholder={t.paySheetVpaPlaceholder}
                    placeholderTextColor={INK_MUTED}
                    autoCapitalize="none"
                    autoCorrect={false}
                    keyboardType="email-address"
                    style={[
                      styles.vpaInput,
                      (vpaErrorShown || (vpa.length > 0 && !vpaValid)) && styles.vpaInputError,
                    ]}
                    accessibilityLabel={t.paySheetVpaLabel}
                    onSubmitEditing={() =>
                      vpaValid &&
                      choose({ method: 'razorpay', rail: 'upi_collect', vpa: vpa.trim() })
                    }
                  />
                  <Pressable
                    disabled={!vpaValid || busy}
                    onPress={() =>
                      choose({ method: 'razorpay', rail: 'upi_collect', vpa: vpa.trim() })
                    }
                    accessibilityRole="button"
                    accessibilityLabel={t.payVerify}
                    accessibilityState={{ disabled: !vpaValid || busy }}
                    style={({ pressed }) => [
                      styles.verifyBtn,
                      (!vpaValid || busy) && styles.verifyOff,
                      pressed && vpaValid && styles.pressed,
                    ]}
                  >
                    <Text style={[styles.verifyText, (!vpaValid || busy) && styles.verifyTextOff]}>
                      {t.payVerify}
                    </Text>
                  </Pressable>
                </View>
                {(vpa.length > 0 && !vpaValid) || (vpaErrorShown && !vpaValid) ? (
                  <Text style={styles.vpaHint}>{t.paySheetVpaBad}</Text>
                ) : null}
              </View>
            ) : null}
          </View>

          {/* Cash on Delivery */}
          <Pressable
            disabled={busy || !codEnabled}
            onPress={() => setSelectedKey('cod')}
            accessibilityRole="radio"
            accessibilityLabel={t.paySheetCod}
            accessibilityState={{
              checked: selectedKey === 'cod' && codEnabled,
              disabled: busy || !codEnabled,
            }}
            style={({ pressed }) => [
              styles.codRow,
              selectedKey === 'cod' && codEnabled && styles.codRowActive,
              (!codEnabled || busy) && styles.dim,
              pressed && codEnabled && styles.pressed,
            ]}
          >
            <Image
              source={require('../../../../assets/payment/ic-cod.webp')}
              style={styles.codIcon}
              accessibilityIgnoresInvertColors
            />
            <View style={styles.codTextCol}>
              <Text style={styles.codTitle}>{t.paySheetCod}</Text>
              <Text style={styles.codMeta}>
                {codEnabled ? t.paySheetCodMeta : (codBlockedReason ?? t.paySheetCodOff)}
              </Text>
            </View>
            {selectedKey === 'cod' && codEnabled ? (
              <View style={styles.radioSelected} accessibilityElementsHidden>
                <Ionicons name="checkmark" size={14} color={WARM.surface} />
              </View>
            ) : (
              <View style={styles.radioEmpty} accessibilityElementsHidden />
            )}
          </Pressable>

          {/* More Payment Options: Cards, Net Banking, Wallets, Pay Later */}
          <Pressable
            disabled={busy}
            onPress={() => setMoreOpen((open) => !open)}
            accessibilityRole="button"
            accessibilityState={{ expanded: moreOpen, disabled: busy, busy }}
            accessibilityLabel={t.payMoreWays}
            style={({ pressed }) => [styles.moreRow, pressed && styles.pressed]}
          >
            <Image
              source={require('../../../../assets/payment/ic-cards.webp')}
              style={styles.moreIcon}
              accessibilityIgnoresInvertColors
            />
            <Image
              source={require('../../../../assets/payment/ic-netbanking.webp')}
              style={styles.moreIcon}
              accessibilityIgnoresInvertColors
            />
            <Text style={styles.moreText}>{t.payMoreWays}</Text>
            <Ionicons name={moreOpen ? 'chevron-up' : 'chevron-down'} size={18} color={INK} />
          </Pressable>

          {moreOpen ? (
            <>
              <View style={styles.grid}>
                <Pressable
                  disabled={busy}
                  onPress={() => {
                    setSelectedKey('wallet');
                    setWalletOpen((open) => !open);
                  }}
                  accessibilityRole="button"
                  accessibilityState={{
                    selected: selectedKey === 'wallet',
                    expanded: walletOpen,
                    disabled: busy,
                    busy,
                  }}
                  accessibilityLabel={t.paySheetWallets}
                  style={({ pressed }) => [
                    styles.tile,
                    selectedKey === 'wallet' && styles.tileActive,
                    pressed && styles.pressed,
                  ]}
                >
                  <View style={styles.tileHeaderRow}>
                    <Image
                      source={require('../../../../assets/payment/ic-wallet.webp')}
                      style={styles.tileIcon}
                      accessibilityIgnoresInvertColors
                    />
                    {selectedKey === 'wallet' ? (
                      <View style={styles.checkDisc} accessibilityElementsHidden>
                        <Ionicons name="checkmark" size={13} color={WARM.ink} />
                      </View>
                    ) : null}
                  </View>
                  <Text style={styles.tileTitle}>{t.paySheetWallets}</Text>
                  <Text style={styles.tileMeta}>{t.payWalletsMeta}</Text>
                </Pressable>

                <Pressable
                  disabled={busy}
                  onPress={() => setSelectedKey('card')}
                  accessibilityRole="button"
                  accessibilityState={{ selected: selectedKey === 'card', disabled: busy, busy }}
                  accessibilityLabel={t.payCardEmi}
                  style={({ pressed }) => [
                    styles.tile,
                    selectedKey === 'card' && styles.tileActive,
                    pressed && styles.pressed,
                  ]}
                >
                  <View style={styles.tileHeaderRow}>
                    <Image
                      source={require('../../../../assets/payment/ic-cards.webp')}
                      style={styles.tileIcon}
                      accessibilityIgnoresInvertColors
                    />
                    {selectedKey === 'card' ? (
                      <View style={styles.checkDisc} accessibilityElementsHidden>
                        <Ionicons name="checkmark" size={13} color={WARM.ink} />
                      </View>
                    ) : null}
                  </View>
                  <Text style={styles.tileTitle}>{t.payCardEmi}</Text>
                  <Text style={styles.tileMeta}>{t.payCardsMeta}</Text>
                </Pressable>

                <View style={[styles.tile, styles.dim]}>
                  <View style={styles.tileHeaderRow}>
                    <Image
                      source={require('../../../../assets/payment/ic-paylater.webp')}
                      style={styles.tileIcon}
                      accessibilityIgnoresInvertColors
                    />
                  </View>
                  <Text style={styles.tileTitle}>{t.payLater}</Text>
                  <Text style={styles.tileMeta}>{t.payLaterSoon}</Text>
                </View>

                <Pressable
                  disabled={busy}
                  onPress={() => setSelectedKey('netbanking')}
                  accessibilityRole="button"
                  accessibilityState={{
                    selected: selectedKey === 'netbanking',
                    disabled: busy,
                    busy,
                  }}
                  accessibilityLabel={t.payNetBanking}
                  style={({ pressed }) => [
                    styles.tile,
                    selectedKey === 'netbanking' && styles.tileActive,
                    pressed && styles.pressed,
                  ]}
                >
                  <View style={styles.tileHeaderRow}>
                    <Image
                      source={require('../../../../assets/payment/ic-netbanking.webp')}
                      style={styles.tileIcon}
                      accessibilityIgnoresInvertColors
                    />
                    {selectedKey === 'netbanking' ? (
                      <View style={styles.checkDisc} accessibilityElementsHidden>
                        <Ionicons name="checkmark" size={13} color={WARM.ink} />
                      </View>
                    ) : null}
                  </View>
                  <Text style={styles.tileTitle}>{t.payNetBanking}</Text>
                  <Text style={styles.tileMeta}>{t.payBanksMeta}</Text>
                </Pressable>
              </View>

              {walletOpen ? (
                <View style={styles.walletList}>
                  {WALLETS.map((wallet) => {
                    const active = selectedKey === 'wallet' && selectedWallet === wallet.id;
                    return (
                      <Pressable
                        key={wallet.id}
                        disabled={busy}
                        onPress={() => {
                          setSelectedKey('wallet');
                          setSelectedWallet(wallet.id);
                        }}
                        accessibilityRole="button"
                        accessibilityState={{ selected: active, disabled: busy, busy }}
                        accessibilityLabel={wallet.brand}
                        style={({ pressed }) => [
                          styles.walletRow,
                          active && styles.walletRowActive,
                          pressed && styles.pressed,
                        ]}
                      >
                        <View style={styles.walletDot} />
                        <Text style={styles.walletLabel}>{wallet.brand}</Text>
                        {active ? (
                          <View style={styles.checkDisc} accessibilityElementsHidden>
                            <Ionicons name="checkmark" size={13} color={WARM.ink} />
                          </View>
                        ) : (
                          <Ionicons name="chevron-forward" size={16} color={INK_MUTED} />
                        )}
                      </Pressable>
                    );
                  })}
                </View>
              ) : null}
            </>
          ) : null}
        </ScrollView>

        {/* Pinned trust strip and active-method Obsidian + Gold CTA */}
        <View style={styles.footer}>
          <View style={styles.trustCard}>
            <View style={styles.trustCol}>
              <Image
                source={require('../../../../assets/payment/ic-shield.webp')}
                style={styles.trustIcon}
                accessibilityIgnoresInvertColors
              />
              <View style={styles.trustColBody}>
                <Text style={styles.trustTitle}>{t.payTrustSecureTitle}</Text>
                <Text style={styles.trustMeta}>{t.cartSafeGuarantee}</Text>
              </View>
            </View>
            <View style={styles.trustDivider} />
            <View style={styles.trustCol}>
              <Image
                source={require('../../../../assets/payment/ic-bolt.webp')}
                style={styles.trustIcon}
                accessibilityIgnoresInvertColors
              />
              <View style={styles.trustColBody}>
                <Text style={styles.trustTitle} numberOfLines={1}>
                  {t.payTrustFastTitle}
                </Text>
                <Text style={styles.trustMeta}>{t.payTrustFastMeta}</Text>
              </View>
            </View>
          </View>

          <Pressable
            testID="payment-pay-cta"
            disabled={busy}
            onPress={submitCurrentChoice}
            accessibilityRole="button"
            accessibilityState={{ disabled: busy, busy }}
            accessibilityLabel={`${ctaTitle} ${amountLabel} · ${ctaMethodLabel}`}
            style={({ pressed }) => [
              styles.cta,
              busy && styles.ctaDisabled,
              pressed && !busy && styles.pressed,
            ]}
          >
            <LinearGradient
              colors={[...BRAND_GRADIENTS.goldWarm]}
              start={{ x: 0, y: 0 }}
              end={{ x: 1, y: 1 }}
              style={styles.ctaLeadDisc}
            >
              {busy ? (
                <ActivityIndicator size="small" color={WARM.ink} />
              ) : (
                <Ionicons
                  name={selectedKey === 'cod' ? 'cash-outline' : 'shield-checkmark'}
                  size={18}
                  color={WARM.ink}
                />
              )}
            </LinearGradient>

            <View style={styles.ctaCenter}>
              <Text numberOfLines={1} style={styles.ctaText}>
                {ctaTitle}
              </Text>
              <Text numberOfLines={1} style={styles.ctaSub}>
                {ctaMethodLabel}
              </Text>
            </View>

            <LinearGradient
              colors={[...BRAND_GRADIENTS.goldWarm]}
              start={{ x: 0, y: 0 }}
              end={{ x: 1, y: 0 }}
              style={styles.ctaAmountPill}
            >
              <Text numberOfLines={1} style={styles.ctaAmountText}>
                {amountLabel}
              </Text>
              <Ionicons name="arrow-forward" size={15} color={WARM.ink} />
            </LinearGradient>
          </Pressable>

          <View style={styles.footLine}>
            <Ionicons name="lock-closed" size={11} color={INK_MUTED} />
            <Text style={styles.trustText}>{t.payTrustLine}</Text>
            <View style={styles.footDivider} />
            <Image
              source={require('../../../../assets/payment/ic-zaffy.webp')}
              style={styles.footMark}
              resizeMode="contain"
              accessibilityIgnoresInvertColors
            />
            <Text numberOfLines={1} style={styles.trustText}>
              {t.authLegalEntity}
            </Text>
          </View>
        </View>
      </SafeAreaView>
    </Modal>
  );
}
