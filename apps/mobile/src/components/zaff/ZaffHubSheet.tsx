import React, { useEffect, useRef, useState } from 'react';
import {
  BackHandler,
  Platform,
  Pressable,
  ScrollView,
  View,
  useWindowDimensions,
} from 'react-native';
import { Image } from 'expo-image';
import Animated, {
  useAnimatedStyle,
  useSharedValue,
  withSpring,
  withTiming,
} from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import Ionicons from '@expo/vector-icons/Ionicons';
import { formatPaise } from '@zaff-it/shared/money';
import { BRAND_COLORS, SURFACE_CREAM } from '@zaff-it/shared/tokens';
import { Text, TextInput } from '@/components/LocalizedText';
import { PressableScale } from '@/shared/ui';
import { ZaffyMark } from '@/features/search/components/ZaffyMark';
import { usePrefersReducedMotion } from '@/shared/hooks/usePrefersReducedMotion';
import { getTranslation } from '@/i18n';
import { translateTemplate } from '@/i18n/phrases';
import { useAppStore } from '@/store/useAppStore';
import { ZAFF_HUB_COLORS as C } from './ZaffHubTheme';
import { zaffHubStyles as styles } from './ZaffHubStyles';
import {
  ZAFF_HUB_INVITE_REWARD_PAISE,
  ZAFF_HUB_QUICK_CHIPS,
  ZAFF_HUB_SERVICES,
  type ZaffHubDestination,
  type ZaffHubTileTone,
} from './zaffHubData';

const LOGO = require('../../../assets/brand/zaff-infinity-mark.png');
const EXIT_MS = 190;
const REDUCED_EXIT_MS = 120;

export interface ZaffHubSheetProps {
  visible: boolean;
  onClose: () => void;
  onOpenPartner?: () => void;
  onNavigate?: (destination: ZaffHubDestination) => void;
}

function tileIconContainerStyle(tone: ZaffHubTileTone) {
  if (tone === 'mint') return styles.gridIconMint;
  if (tone === 'amber') return styles.gridIconAmber;
  if (tone === 'gold') return styles.gridIconGold;
  return undefined;
}

function tileIconColor(tone: ZaffHubTileTone): string {
  if (tone === 'mint') return SURFACE_CREAM.greenChipText;
  if (tone === 'amber') return SURFACE_CREAM.amberChipText;
  return C.gridTitle;
}

export function ZaffHubSheet({
  visible,
  onClose,
  onOpenPartner,
  onNavigate,
}: ZaffHubSheetProps): React.ReactElement | null {
  const language = useAppStore((s) => s.language);
  const t = getTranslation(language);
  const insets = useSafeAreaInsets();
  const { height: screenHeight } = useWindowDimensions();
  const reduced = usePrefersReducedMotion();

  const [rendered, setRendered] = useState(visible);
  const [askQuery, setAskQuery] = useState('');
  const unmountTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  const sheetHeight = Math.min(Math.max(screenHeight * 0.78, 460), 660);
  const translateY = useSharedValue(visible ? 0 : screenHeight);
  const backdrop = useSharedValue(visible ? 0.44 : 0);

  useEffect(() => {
    if (unmountTimerRef.current) {
      clearTimeout(unmountTimerRef.current);
      unmountTimerRef.current = null;
    }

    if (visible) {
      setRendered(true);
      backdrop.value = withTiming(0.44, { duration: reduced ? REDUCED_EXIT_MS : 180 });
      translateY.value = reduced
        ? withTiming(0, { duration: REDUCED_EXIT_MS })
        : withSpring(0, { damping: 22, stiffness: 240, mass: 0.9 });
      return;
    }

    if (!rendered) return;

    const exitDuration = reduced ? REDUCED_EXIT_MS : EXIT_MS;
    backdrop.value = withTiming(0, { duration: exitDuration });
    translateY.value = withTiming(screenHeight, { duration: exitDuration });
    unmountTimerRef.current = setTimeout(() => {
      setRendered(false);
    }, exitDuration);

    return () => {
      if (unmountTimerRef.current) {
        clearTimeout(unmountTimerRef.current);
        unmountTimerRef.current = null;
      }
    };
  }, [visible, rendered, reduced, screenHeight, backdrop, translateY]);

  useEffect(() => {
    if (!visible) setAskQuery('');
  }, [visible]);

  useEffect(() => {
    if (!visible) return;
    const sub = BackHandler.addEventListener('hardwareBackPress', () => {
      onClose();
      return true;
    });
    return () => sub.remove();
  }, [visible, onClose]);

  useEffect(() => {
    if (!visible || Platform.OS !== 'web' || typeof window === 'undefined') return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        onClose();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [visible, onClose]);

  const backdropStyle = useAnimatedStyle(() => ({ opacity: backdrop.value }));
  const sheetStyle = useAnimatedStyle(() => ({ transform: [{ translateY: translateY.value }] }));

  if (!rendered) return null;

  const rewardAmount = formatPaise(ZAFF_HUB_INVITE_REWARD_PAISE, { trimZeros: true });
  const inviteTitle = translateTemplate(t.zaffHubInviteTitle, language, { amount: rewardAmount });
  const inviteSub = translateTemplate(t.zaffHubInviteSub, language, { amount: rewardAmount });

  const handleDestination = (dest: ZaffHubDestination) => {
    if (dest.kind === 'partner') {
      if (onOpenPartner) {
        onOpenPartner();
      } else {
        onClose();
        onNavigate?.(dest);
      }
      return;
    }
    onClose();
    onNavigate?.(dest);
  };

  const openZaffy = () =>
    handleDestination({
      kind: 'route',
      route: 'ZaffyChat',
      params: { fromScreen: 'home' },
    });

  const submitAsk = () => {
    const query = askQuery.trim();
    setAskQuery('');
    handleDestination({
      kind: 'route',
      route: 'ZaffyChat',
      params: query ? { initialQuery: query, fromScreen: 'home' } : { fromScreen: 'home' },
    });
  };

  return (
    <View style={StyleSheetAbs.fill} pointerEvents={visible ? 'box-none' : 'none'}>
      <Animated.View style={[styles.backdrop, backdropStyle]}>
        <Pressable
          style={StyleSheetAbs.fill}
          onPress={onClose}
          accessibilityRole="button"
          accessibilityLabel={t.zaffHubCloseA11y}
        />
      </Animated.View>

      <Animated.View
        testID="zaff-hub-sheet"
        accessibilityViewIsModal
        style={[
          styles.sheet,
          { height: sheetHeight, paddingBottom: Math.max(insets.bottom, 12) + 8 },
          sheetStyle,
        ]}
      >
        <View style={styles.handle} />
        <ScrollView
          showsVerticalScrollIndicator={false}
          bounces={false}
          contentContainerStyle={styles.scrollContent}
        >
          {/* Section A: Header */}
          <View style={styles.headerRow}>
            <View style={styles.headerLeft}>
              <View style={styles.logoBadge}>
                <Image
                  source={LOGO}
                  style={styles.logo}
                  contentFit="contain"
                  accessibilityIgnoresInvertColors
                  accessible={false}
                />
              </View>
              <View style={styles.headerTitleCol}>
                <Text style={styles.hubTitle} numberOfLines={1}>
                  {t.zaffHubTitle}
                </Text>
                <Text style={styles.hubSub} numberOfLines={1}>
                  {t.zaffHubCity}
                </Text>
              </View>
            </View>
            <View style={styles.headerActions}>
              <PressableScale
                testID="zaff-hub-account"
                onPress={() => handleDestination({ kind: 'account' })}
                containerStyle={styles.accountChip}
                accessibilityRole="button"
                accessibilityLabel={t.zaffHubAccountChipA11y}
              >
                <Ionicons name="person-circle-outline" size={18} color={C.headerTitle} />
                <Text style={styles.accountChipText}>{t.zaffHubAccountChip}</Text>
              </PressableScale>
              <Pressable
                testID="zaff-hub-close"
                onPress={onClose}
                style={styles.closeBtn}
                accessibilityRole="button"
                accessibilityLabel={t.zaffHubCloseA11y}
              >
                <Ionicons name="close" size={20} color={C.closeIcon} />
              </Pressable>
            </View>
          </View>

          {/* Section B: Ask Zaffy AI + Quick-Ask Chips */}
          <View style={styles.askCard}>
            <View style={styles.askTopRow}>
              <View style={styles.askBrandRow}>
                <ZaffyMark size={16} color={C.eyebrow} />
                <Text style={styles.eyebrow}>{t.zaffHubAskEyebrow}</Text>
              </View>
              <View style={styles.liveBadge}>
                <View style={styles.liveDot} />
                <Text style={styles.liveBadgeText}>{t.zaffHubAskLive}</Text>
              </View>
            </View>

            <View testID="zaff-hub-ask-input" style={styles.inputBar}>
              <TextInput
                testID="zaff-hub-ask-field"
                value={askQuery}
                onChangeText={setAskQuery}
                placeholder={t.zaffHubAskPlaceholder}
                placeholderTextColor={C.placeholder}
                style={styles.inputField}
                returnKeyType="search"
                onSubmitEditing={submitAsk}
                accessibilityLabel={t.zaffHubAskA11y}
                autoCorrect={false}
              />
              <Ionicons
                name="pulse-outline"
                size={16}
                color={C.headerSub}
                style={styles.waveIcon}
              />
              <PressableScale
                testID="zaff-hub-ask-action"
                onPress={askQuery.trim() ? submitAsk : openZaffy}
                hitSlop={6}
                containerStyle={styles.micBtn}
                accessibilityRole="button"
                accessibilityLabel={askQuery.trim() ? t.zaffyChatSendA11y : t.zaffHubAskA11y}
              >
                <Ionicons
                  name={askQuery.trim() ? 'arrow-up' : 'mic'}
                  size={15}
                  color={BRAND_COLORS.charcoalBlack}
                />
              </PressableScale>
            </View>

            <ScrollView
              horizontal
              showsHorizontalScrollIndicator={false}
              contentContainerStyle={styles.chipsRow}
            >
              {ZAFF_HUB_QUICK_CHIPS.map((chip) => {
                const label = t[chip.labelKey];
                return (
                  <PressableScale
                    key={chip.id}
                    testID={`zaff-hub-chip-${chip.id}`}
                    onPress={() => handleDestination(chip.destination)}
                    hitSlop={4}
                    style={styles.chipWrap}
                    containerStyle={
                      chip.highlight ? [styles.chip, styles.chipHighlight] : styles.chip
                    }
                    accessibilityRole="button"
                    accessibilityLabel={label}
                  >
                    <Ionicons name={chip.icon} size={14} color={C.chipText} />
                    <Text style={styles.chipText}>{label}</Text>
                  </PressableScale>
                );
              })}
            </ScrollView>
          </View>

          {/* Section C: Services & Verticals Grid */}
          <Text style={styles.sectionLabel}>{t.zaffHubServicesLabel}</Text>
          <View style={styles.grid}>
            {ZAFF_HUB_SERVICES.map((svc) => {
              const title = t[svc.titleKey];
              const sub = t[svc.subKey];
              const isPartner = svc.tone === 'gold';
              return (
                <PressableScale
                  key={svc.id}
                  testID={`zaff-hub-service-${svc.id}`}
                  onPress={() => handleDestination(svc.destination)}
                  style={styles.gridItemWrap}
                  accessibilityRole="button"
                  accessibilityLabel={`${title}, ${sub}`}
                >
                  <View style={[styles.gridCard, isPartner && styles.gridCardPartner]}>
                    <View style={[styles.gridIcon, tileIconContainerStyle(svc.tone)]}>
                      <Ionicons name={svc.icon} size={19} color={tileIconColor(svc.tone)} />
                    </View>
                    <Text
                      style={styles.gridTitle}
                      numberOfLines={1}
                      adjustsFontSizeToFit
                      minimumFontScale={0.85}
                    >
                      {title}
                    </Text>
                    <Text style={styles.gridSub} numberOfLines={1}>
                      {sub}
                    </Text>
                  </View>
                </PressableScale>
              );
            })}
          </View>

          {/* Section D: Invite & Earn Banner */}
          <PressableScale
            testID="zaff-hub-invite"
            onPress={() => handleDestination({ kind: 'route', route: 'Invite' })}
            containerStyle={styles.referral}
            accessibilityRole="button"
            accessibilityLabel={`${inviteTitle}. ${inviteSub}`}
          >
            <View style={styles.referralIconCircle}>
              <Ionicons name="gift-outline" size={20} color={C.gift} />
            </View>
            <View style={styles.referralCopy}>
              <Text style={styles.refTitle} numberOfLines={1}>
                {inviteTitle}
              </Text>
              <Text style={styles.refSub} numberOfLines={1}>
                {inviteSub}
              </Text>
            </View>
            <View style={styles.inviteBtn}>
              <Text style={styles.inviteText}>{t.zaffHubInviteCta}</Text>
              <Ionicons name="arrow-forward" size={14} color={C.inviteText} />
            </View>
          </PressableScale>
        </ScrollView>
      </Animated.View>
    </View>
  );
}

const StyleSheetAbs = {
  fill: {
    position: 'absolute' as const,
    top: 0,
    left: 0,
    right: 0,
    bottom: 0,
  },
};
