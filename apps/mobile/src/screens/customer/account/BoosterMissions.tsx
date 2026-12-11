/**
 * EARN Z-COINS BOOSTER MISSIONS — the four action cards on the Wallet screen.
 *
 * Extracted from `WalletScreen` in Pass 16 (structure pass; the screen was at its
 * 1,050-line cap). Four repeats of one card design became one card rendered from
 * a list, for the same reason the persona cards did: a design copied four times
 * is a design that drifts four ways.
 *
 * **The card's shape is fixed, its content is not.** Three missions are static
 * copy with a different icon, tint and button; only mission 3 (order from three
 * shops) carries live progress, so `progress` is optional and the fill track only
 * renders when a mission supplies it.
 *
 * **Where the actions live:** `onAction` is a callback, not a navigation call.
 * Mission 3 goes home, mission 1 goes to the account tab with a toast, mission 4
 * opens the Parchi sheet through a store tick. That is three different kinds of
 * "do it", and none of them belong in a presentational card.
 */
import React from 'react';
import { Text } from '@/components/LocalizedText';
import { Pressable, View } from 'react-native';
import Ionicons from '@expo/vector-icons/Ionicons';
import { BRAND_COLORS } from '@zaff-it/shared/tokens';
import { styles } from './walletStyles';

export type MissionId = 'rate' | 'refer' | 'threeStores' | 'parchi';

export interface MissionSpec {
  id: MissionId;
  icon: keyof typeof Ionicons.glyphMap;
  iconColor: string;
  /** Tint behind the icon; the four missions use three different colours. */
  iconBg: string;
  title: string;
  subtitle: string;
  cta: string;
  /** Button that reads as a brand action (WhatsApp invite) instead of a plain chip. */
  darkCta?: boolean;
  /** WhatsApp glyph on the invite button. */
  ctaIcon?: keyof typeof Ionicons.glyphMap;
  ctaIconColor?: string;
  /** Filled track + "2 of 3 completed" line; only the three-shops mission has it. */
  progress?: { done: number; total: number };
}

interface Props {
  missions: readonly MissionSpec[];
  onAction: (id: MissionId) => void;
  tapHint: string;
  surface: {
    surface1: string;
    surface3: string;
    border: string;
    textPrimary: string;
    textMuted: string;
  };
}

export const BoosterMissions: React.FC<Props> = ({ missions, onAction, tapHint, surface }) => (
  <>
    <View style={styles.sectionHeadRow}>
      <Text style={[styles.sectionTitle, { color: surface.textPrimary }]}>
        Earn Z-Coins Booster Missions
      </Text>
      <View style={styles.missionHintChip}>
        <Text style={styles.missionHintText}>{tapHint}</Text>
      </View>
    </View>

    {missions.map((m) => (
      <View
        key={m.id}
        style={[
          styles.missionCard,
          { backgroundColor: surface.surface1, borderColor: surface.border },
        ]}
      >
        <View style={[styles.missionIcon, { backgroundColor: m.iconBg }]}>
          <Ionicons name={m.icon} size={18} color={m.iconColor} />
        </View>
        <View style={styles.missionMid}>
          <Text style={[styles.missionTitle, { color: surface.textPrimary }]}>{m.title}</Text>
          <Text style={[styles.missionSub, { color: surface.textMuted }]}>
            {m.progress
              ? `${Math.min(m.progress.done, m.progress.total)} of ${m.progress.total} completed${
                  m.progress.done < m.progress.total ? ' · Need more' : ' — done!'
                }`
              : m.subtitle}
          </Text>
          {m.progress && (
            <View style={[styles.missionTrack, { backgroundColor: surface.surface3 }]}>
              <View
                style={[
                  styles.missionFill,
                  {
                    width: `${Math.min(100, Math.round((m.progress.done / m.progress.total) * 100))}%`,
                    backgroundColor: BRAND_COLORS.goldenYellow,
                  },
                ]}
              />
            </View>
          )}
        </View>
        <Pressable
          onPress={() => onAction(m.id)}
          accessibilityRole="button"
          accessibilityLabel={m.cta}
          style={[styles.missionBtn, m.darkCta && { backgroundColor: BRAND_COLORS.charcoalBlack }]}
        >
          {m.ctaIcon && (
            <Ionicons name={m.ctaIcon} size={13} color={m.ctaIconColor ?? BRAND_COLORS.pureWhite} />
          )}
          <Text style={[styles.missionBtnText, m.darkCta && { color: BRAND_COLORS.pureWhite }]}>
            {m.cta}
          </Text>
        </Pressable>
      </View>
    ))}
  </>
);
