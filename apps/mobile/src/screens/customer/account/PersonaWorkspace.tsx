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
import Ionicons from '@expo/vector-icons/Ionicons';
import { BRAND_COLORS } from '@zaff-it/shared/tokens';
import { SectionCard } from '@/components/Chrome';
import type { ChromeMode } from '@/components/Chrome';
import { styles } from './styles';

/*
 * Re-exported from the store rather than redefined.
 *
 * This file used to own its own four-value union including `admin`. Admin is not
 * a phone persona — the console is a web app — so the store's narrower type is
 * now the single definition, and this component can only ever be handed a
 * persona the app can actually render. The admin card is rendered from role
 * *data*, not from this union, so nothing is lost.
 */
import type { PersonaRole } from '@/store/useAppStore';
export type { PersonaRole };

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

const personas = (t: ReturnType<typeof getTranslation>): PersonaCardSpec[] => [
  {
    role: 'customer',
    icon: 'home-outline',
    iconColor: '', // filled in from the surface at render time
    title: t.perCustomerTitle,
    description:
      t.perCustomerDesc,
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
    title: t.perMerchantTitle,
    /**
     * The merchant card is the only one that shows live data — the store name and
     * whether it is open right now. It also has a *second* sub-line (the verified
     * name) that the other three cards do not have.
     */
    description: ({ store }) =>
      store
        ? `${store.name} · ${store.isOpen ? t.perOpen : t.perClosed}${
            store.opensAt && store.closesAt ? ` · ${store.opensAt}–${store.closesAt}` : ''
          }`
        : t.perMerchantPending,
    switchLabel: t.perMerchantSwitch,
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
    title: t.perRiderTitle,
    description: t.perRiderDesc,
    switchLabel: t.perRiderSwitch,
    accent: {
      active: BRAND_COLORS.electricGreenSurface,
      border: BRAND_COLORS.electricGreen,
      pill: BRAND_COLORS.electricGreen,
      pillText: BRAND_COLORS.pureWhite,
    },
    switchStyle: { bg: BRAND_COLORS.electricGreen, fg: BRAND_COLORS.pureWhite },
  },
  /*
   * The admin card is gone.
   *
   * It offered a "switch to admin" button that could never work: the admin
   * console is a web app, its functions are gated by `is_admin()` in Postgres,
   * and no phone variant renders the admin tree. A card whose button leads
   * nowhere is worse than no card — it is the exact shape of the bug this whole
   * persona layer exists to remove.
   *
   * Staff are told where to go instead, from the same card the roles live on.
   */
];

import type { getTranslation } from '@/i18n';

interface Props {
  mode: ChromeMode;
  /** The active dictionary — the cards are data, their words are the customer's. */
  t: ReturnType<typeof getTranslation>;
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
  t,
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

      {personas(t).map((p) => {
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
                      {t.perActive}
                    </Text>
                  </View>
                ) : p.role === 'merchant' ? (
                  /* Only the merchant card carries a sub-line when it is not active:
                     the verified business name. */
                  <Text style={[styles.personaSub, { color: surface.textSecondary }]}>
                    {merchantName ?? t.perVerified}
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
