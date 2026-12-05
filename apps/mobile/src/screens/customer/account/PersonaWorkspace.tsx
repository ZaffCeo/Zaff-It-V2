/**
 * PERSONA WORKSPACE — the four role cards on the Account screen.
 *
 * Extracted from `AccountComplianceScreen` in Pass 15: that file was 1,146 lines
 * and the largest in the app. What this block actually was, once read closely,
 * was **one card design repeated four times** with a different icon, colour and
 * two conditional blocks. Four copies of anything is where a design drifts, so
 * this file describes the card **once** as data and renders it in a loop.
 *
 * Two things stay in the screen, deliberately:
 *
 * - **Which roles exist.** `myRoles` comes from the profile query; this file is
 *   handed the list and shows what is in it.
 * - **Switching.** `setRole` is a store action. The cards call `onSwitch(role)`
 *   and the screen decides what that means. A card that talks to the store
 *   directly would be a second place that knows how a persona changes.
 *
 * The customer card is always present and has no switch button — you cannot
 * "switch to" being a normal customer, you already are one.
 */
import React from 'react';
import { Pressable, Text, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { BRAND_COLORS } from '@zaff-it/shared/tokens';
import { SectionCard } from '@/components/Chrome';
import type { ChromeMode } from '@/components/Chrome';
import { styles } from './styles';

export type PersonaRole = 'customer' | 'merchant' | 'rider' | 'admin';

interface PersonaCardSpec {
  role: PersonaRole;
  icon: keyof typeof Ionicons.glyphMap;
  iconColor: string;
  title: string;
  /** Body copy, or a function of the live data when the card shows real state. */
  description: string | ((ctx: PersonaContext) => string);
  /** Text on the "switch" button; `null` means the card has no switch. */
  switchLabel: string | null;
  /** Colours for the active state (card fill, card border, pill, pill text). */
  accent: { active: string; border: string; pill: string; pillText: string };
  /** Colours for the switch button, when there is one. */
  switchStyle: { bg: string; fg: string };
}

interface PersonaContext {
  role: PersonaRole;
  merchantName: string | null;
  store: { name: string; isOpen: boolean; opensAt: string; closesAt: string } | null;
}

const PERSONAS: PersonaCardSpec[] = [
  {
    role: 'customer',
    icon: 'home-outline',
    iconColor: '', // filled in from the surface at render time
    title: 'Customer / Personal Mode',
    description:
      'Daily groceries and errands from Makrana stores in 25–30 minutes — Zaff Kwick delivery, doorstep riders and Request-It errands.',
    switchLabel: null,
    accent: {
      active: BRAND_COLORS.electricGreenSurface,
      border: BRAND_COLORS.electricGreen,
      pill: BRAND_COLORS.electricGreen,
      pillText: BRAND_COLORS.pureWhite,
    },
    switchStyle: { bg: BRAND_COLORS.electricGreen, fg: BRAND_COLORS.pureWhite },
  },
  {
    role: 'merchant',
    icon: 'storefront-outline',
    iconColor: BRAND_COLORS.goldenYellow,
    title: 'Business and store partner',
    /**
     * The merchant card is the only one that shows live data — the store name and
     * whether it is open right now. It also has a *second* sub-line (the verified
     * name) that the other three cards do not have.
     */
    description: ({ store }) =>
      store
        ? `${store.name} · ${store.isOpen ? 'OPEN' : 'CLOSED'}${
            store.opensAt && store.closesAt ? ` · ${store.opensAt}–${store.closesAt}` : ''
          }`
        : 'Store setup pending — add your details in the Store tab.',
    switchLabel: 'Switch in the merchant app',
    accent: {
      active: BRAND_COLORS.goldSoft,
      border: BRAND_COLORS.goldBorder,
      pill: BRAND_COLORS.goldenYellow,
      pillText: BRAND_COLORS.charcoalBlack,
    },
    switchStyle: { bg: BRAND_COLORS.goldenYellow, fg: BRAND_COLORS.charcoalBlack },
  },
  {
    role: 'rider',
    icon: 'bicycle-outline',
    iconColor: '',
    title: 'Delivery Partner / Rider',
    description: 'Handle trip dispatches, per-drop incentives and COD vault reconciliation.',
    switchLabel: 'Switch in rider mode',
    accent: {
      active: BRAND_COLORS.electricGreenSurface,
      border: BRAND_COLORS.electricGreen,
      pill: BRAND_COLORS.electricGreen,
      pillText: BRAND_COLORS.pureWhite,
    },
    switchStyle: { bg: BRAND_COLORS.electricGreen, fg: BRAND_COLORS.pureWhite },
  },
  {
    role: 'admin',
    icon: 'shield-checkmark-outline',
    iconColor: '',
    title: 'Admin Control Tower',
    description: 'Approvals, payouts and the full city console.',
    switchLabel: 'Open admin console',
    accent: {
      active: BRAND_COLORS.electricGreenSurface,
      border: BRAND_COLORS.electricGreen,
      pill: BRAND_COLORS.electricGreen,
      pillText: BRAND_COLORS.pureWhite,
    },
    switchStyle: { bg: BRAND_COLORS.charcoalBlack, fg: BRAND_COLORS.goldenYellow },
  },
];

interface Props {
  mode: ChromeMode;
  /** Roles the signed-in account actually holds. The customer card ignores it. */
  heldRoles: readonly string[];
  activeRole: PersonaRole;
  onSwitch: (role: PersonaRole) => void;
  merchantName: string | null;
  store: { name: string; isOpen: boolean; opensAt: string; closesAt: string } | null;
  surface: {
    surface2: string;
    surface3: string;
    borderStrong: string;
    textPrimary: string;
    textSecondary: string;
    textMuted: string;
  };
}

export const PersonaWorkspace: React.FC<Props> = ({
  mode,
  heldRoles,
  activeRole,
  onSwitch,
  merchantName,
  store,
  surface,
}) => {
  const ctx: PersonaContext = { role: activeRole, merchantName, store };

  return (
    <SectionCard mode={mode} style={styles.groupCard}>
      <Text style={[styles.groupTitle, { color: surface.textMuted }]}>PERSONA WORKSPACE</Text>

      {PERSONAS.map((p) => {
        // The customer persona is always shown; the rest only if actually held.
        if (p.role !== 'customer' && !heldRoles.includes(p.role)) return null;
        const isActive = activeRole === p.role;
        const body = typeof p.description === 'function' ? p.description(ctx) : p.description;

        return (
          <View
            key={p.role}
            style={[
              styles.personaCard,
              {
                backgroundColor: isActive ? p.accent.active : surface.surface2,
                borderColor: isActive ? p.accent.border : surface.borderStrong,
              },
            ]}
          >
            <View style={styles.personaTopRow}>
              <View style={[styles.personaIconWrap, { backgroundColor: surface.surface3 }]}>
                <Ionicons
                  name={p.icon}
                  size={18}
                  color={p.iconColor || surface.textPrimary}
                />
              </View>
              <View style={styles.personaTitleCol}>
                <Text style={[styles.personaTitle, { color: surface.textPrimary }]}>{p.title}</Text>
                {isActive ? (
                  <View style={[styles.activePill, { backgroundColor: p.accent.pill }]}>
                    <Ionicons name="checkmark" size={11} color={p.accent.pillText} />
                    <Text style={[styles.activePillText, { color: p.accent.pillText }]}>
                      CURRENTLY ACTIVE
                    </Text>
                  </View>
                ) : p.role === 'merchant' ? (
                  /* Only the merchant card carries a sub-line when it is not active:
                     the verified business name. */
                  <Text style={[styles.personaSub, { color: surface.textSecondary }]}>
                    {merchantName ?? 'Verified'}
                  </Text>
                ) : null}
              </View>
            </View>

            <Text style={[styles.personaDesc, { color: surface.textSecondary }]}>{body}</Text>

            {!isActive && p.switchLabel !== null && (
              <Pressable
                onPress={() => onSwitch(p.role)}
                accessibilityRole="button"
                accessibilityLabel={p.switchLabel}
                style={[styles.personaSwitchBtn, { backgroundColor: p.switchStyle.bg }]}
              >
                <Ionicons name="swap-horizontal" size={15} color={p.switchStyle.fg} />
                <Text style={[styles.personaSwitchText, { color: p.switchStyle.fg }]}>
                  {p.switchLabel}
                </Text>
              </Pressable>
            )}
          </View>
        );
      })}
    </SectionCard>
  );
};
