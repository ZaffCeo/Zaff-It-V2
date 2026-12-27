import React from 'react';
import { useAppStore } from '@/store/useAppStore';
import { translateTemplate } from '@/i18n/phrases';
import { Image } from 'expo-image';
import { Pressable, View } from 'react-native';
import { Text } from '@/components/LocalizedText';
import Ionicons from '@expo/vector-icons/Ionicons';

import { BRAND_COLORS, SURFACE_CREAM } from '@zaff-it/shared/tokens';
import { PARTNER_PILL_COLORS as PC } from './PartnerTheme';
import { styles } from './styles';
import { getTranslation } from '@/i18n';
import type { UserRole } from '@/store/useAppStore';
import type { PersonaRole } from '@/store/useAppStore';

type ProcT = ReturnType<typeof getTranslation>;

/**
 * "Partner with Zaff-It" — the merchant pitch AND the workspace switch, in one
 * section, showing exactly one of them.
 *
 * ── WHY THESE TWO MERGED ────────────────────────────────────────────────────
 * They were two blocks a screen apart: `PersonaWorkspace` rendered a green
 * "CUSTOMER · CURRENTLY ACTIVE" card for every signed-in user, and
 * `MerchantRecruitBanner` rendered a gradient "become a merchant" pitch beneath
 * it for everyone who was not one. A plain shopper therefore got a card telling
 * them they were a customer (which they knew) followed by a pitch (which they
 * may want). A merchant got the persona card and no pitch — correct — but the
 * "active" card still said what the tab already said.
 *
 * Both are answers to the same question: *what else is this account for?*
 *   - one role  → the answer is "more", so show the pitch
 *   - two+ roles → the answer is "switch", so show the switch
 * Never both, and never a card that only confirms the current state.
 *
 * ── WHAT THE SWITCH MUST NOT DO ─────────────────────────────────────────────
 * It is a view switch over roles the server already granted — it cannot grant
 * one. `setActivePersona` is guarded in the store by `personasFor(state.roles)`,
 * so a tampered value falls back to `customer`. The roles themselves come from
 * `user_roles` via RLS; nothing here can widen them.
 */
export interface PartnerSectionProps {
  t: ProcT;
  heldRoles: UserRole[];
  activeRole: PersonaRole;
  onSwitch: (role: PersonaRole) => void;
  onRegister: () => void;
  merchantName: string | null;
}

export const PartnerSection: React.FC<PartnerSectionProps> = ({
  t,
  heldRoles,
  activeRole,
  onSwitch,
  onRegister,
  merchantName,
}) => {
  const language = useAppStore((s) => s.language);
  const surface = SURFACE_CREAM;
  const isMerchant = heldRoles.includes('merchant');
  const isRider = heldRoles.includes('rider');
  const multiRole = isMerchant || isRider;

  const LOGO = require('../../../../assets/brand/zaff-infinity-mark.png');
  const MASCOT = require('../../../../assets/zaffy/zaffy-mascot.png');

  if (!multiRole) {
    /* Single-role (the normal case): capsule pill per locked spec. */
    const isPartner = heldRoles.includes('merchant') || heldRoles.includes('rider');
    return (
      <Pressable
        onPress={onRegister}
        accessibilityRole="button"
        accessibilityLabel={t.accPartnerTitle}
        style={({ pressed }) => [
          {
            height: 56,
            borderRadius: 28,
            backgroundColor: PC.bg,
            borderWidth: 1,
            borderColor: PC.border,
            paddingHorizontal: 16,
            flexDirection: 'row',
            alignItems: 'center',
            opacity: pressed ? 0.92 : 1,
            marginHorizontal: 16,
            marginVertical: 14,
          },
        ]}
      >
        <Image source={LOGO} style={{ width: 34, height: 20 }} contentFit="contain" />
        <View style={{ flex: 1, marginHorizontal: 12 }}>
          <Text style={{ fontSize: 15, fontWeight: '700', color: PC.title }} numberOfLines={1}>
            {isPartner ? 'Open Partner Dashboard →' : 'Partner With Zaff-It'}
          </Text>
          <Text style={{ fontSize: 11, color: PC.sub }} numberOfLines={1}>
            Business & Service · 100% Aapki Kamai
          </Text>
        </View>
        <Image source={MASCOT} style={{ width: 34, height: 44 }} contentFit="contain" />
        <Ionicons name="chevron-forward" size={18} color={PC.chevron} style={{ marginLeft: 8 }} />
      </Pressable>
    );
  }

  /* Multi-role: the switch. Each role is a segmented control, and the active one
   * is marked — not a card per role explaining what a merchant is to somebody
   * who already runs a shop. */
  const options: Array<{ role: PersonaRole; icon: keyof typeof Ionicons.glyphMap; label: string }> =
    [{ role: 'customer', icon: 'bag-handle-outline', label: t.perCustomer }];
  if (isMerchant)
    options.push({ role: 'merchant', icon: 'storefront-outline', label: t.perMerchant });
  if (isRider) options.push({ role: 'rider', icon: 'bicycle-outline', label: t.perRider });

  return (
    <View
      style={[
        styles.partnerSwitchCard,
        { backgroundColor: surface.surface2, borderColor: surface.border },
      ]}
    >
      <View style={styles.partnerSwitchHead}>
        <Ionicons name="swap-horizontal" size={15} color={surface.textMuted} />
        <Text style={[styles.partnerSwitchLabel, { color: surface.textMuted }]}>
          {t.accSwitchWorkspace.toUpperCase()}
        </Text>
      </View>
      <View style={styles.partnerSwitchRow}>
        {options.map((opt) => {
          const active = activeRole === opt.role;
          return (
            <Pressable
              key={opt.role}
              onPress={() => onSwitch(opt.role)}
              accessibilityRole="button"
              accessibilityState={{ selected: active }}
              accessibilityLabel={translateTemplate('Switch to {x0}', language, { x0: opt.label })}
              style={[
                styles.partnerSwitchOption,
                {
                  backgroundColor: active ? BRAND_COLORS.charcoalBlack : surface.surface1,
                  borderColor: active ? BRAND_COLORS.charcoalBlack : surface.border,
                },
              ]}
            >
              <Ionicons
                name={opt.icon}
                size={16}
                color={active ? BRAND_COLORS.goldenYellow : surface.textSecondary}
              />
              <Text
                numberOfLines={1}
                style={[
                  styles.partnerSwitchOptionText,
                  { color: active ? BRAND_COLORS.goldenYellow : surface.textPrimary },
                ]}
              >
                {opt.label}
              </Text>
            </Pressable>
          );
        })}
      </View>
      {/* The verified business name is the one piece of persona detail worth
       * keeping: it is how a multi-shop owner knows which shop the console will
       * open. The old card showed it only on the merchant tile. */}
      {isMerchant && merchantName !== null ? (
        <Text numberOfLines={1} style={[styles.partnerSwitchFoot, { color: surface.textMuted }]}>
          {merchantName}
        </Text>
      ) : null}
    </View>
  );
};
