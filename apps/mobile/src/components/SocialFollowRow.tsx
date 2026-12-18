/**
 * "Follow Zaff-It" — the social row, in two shapes.
 *
 * ## One component, two densities
 *
 * The same presence appears in two very different rooms:
 *
 *   `variant="footer"` — under the welcome tagline, on a near-black surface,
 *   beside a big yellow CTA. It must be quiet: small circular icons, no labels,
 *   no heading shouting for attention next to "Get started".
 *
 *   `variant="list"` — inside Account, under Legal & Safety, on cream. Here it
 *   is a settings row like Privacy and Terms: full-width, labelled, tappable
 *   across the whole width, because that is what everything around it is.
 *
 * Building these as two components is how they drift (one gets a new icon, the
 * other does not). Building one component with a `variant` switch keeps the
 * order, the handles and the null-handling in exactly one place.
 *
 * ## The empty case renders NOTHING
 *
 * If no channel has a URL, this returns `null`. No placeholder, no disabled
 * icons, no "follow us soon". See `core/config/social.ts` for why.
 *
 * ## Accessibility
 *
 * Each icon is 44×44 — the touch minimum this app's audit found 24 violations
 * of — and carries an explicit label that includes the network name, because
 * "Instagram" read alone from a screen reader is not enough context; it says
 * "Follow Zaff-It on Instagram".
 */
import React, { useCallback } from 'react';
import { useAppStore } from '@/store/useAppStore';
import { translateTemplate } from '@/i18n/phrases';
import { Pressable, StyleSheet, View, Linking } from 'react-native';
import { Text } from '@/components/LocalizedText';
import Ionicons from '@expo/vector-icons/Ionicons';
import { BRAND_COLORS, RADII, SPACING, TYPOGRAPHY } from '@zaff-it/shared/tokens';
import { liveSocialChannels, type SocialChannel } from '@/core/config/social';

export type SocialFollowRowProps = {
  /** `footer` for the welcome screen, `list` for Account. */
  variant: 'footer' | 'list';
  /** Surface the row sits on — the footer is dark, the list is cream. */
  mode: 'dark' | 'light';
};

export const SocialFollowRow: React.FC<SocialFollowRowProps> = ({ variant, mode }) => {
  const language = useAppStore((s) => s.language);
  const channels = liveSocialChannels();

  const open = useCallback(async (channel: SocialChannel) => {
    if (channel.url === null) return;
    /*
     * `canOpenURL` is deliberately not checked. On Android it returns false for
     * most https URLs unless the app declares a query intent, so checking it
     * would hide every link on a normal phone. `openURL` with a catch is the
     * honest version: if there is no browser, nothing happens and the app keeps
     * running.
     */
    try {
      await Linking.openURL(channel.url);
    } catch {
      // No browser, or the OS refused. Silence is correct here: the user
      // tapped a logo, not a payment button.
    }
  }, []);

  if (channels.length === 0) return null;

  const dark = mode === 'dark';

  if (variant === 'footer') {
    return (
      <View style={styles.footerWrap}>
        <Text
          style={[
            styles.footerLabel,
            { color: dark ? BRAND_COLORS.slateMuted : BRAND_COLORS.goldInkDeep },
          ]}
        >
          FOLLOW ZAFF-IT
        </Text>
        <View style={styles.footerIcons}>
          {channels.map((c) => (
            <Pressable
              key={c.key}
              onPress={() => void open(c)}
              accessibilityRole="link"
              accessibilityLabel={translateTemplate('Follow Zaff-It on {x0}', language, {
                x0: c.label,
              })}
              style={({ pressed }) => [
                styles.footerIconBtn,
                {
                  backgroundColor: dark ? 'rgba(255,255,255,0.08)' : BRAND_COLORS.pureWhite,
                  borderColor: dark ? 'rgba(255,255,255,0.14)' : BRAND_COLORS.goldBorder,
                  opacity: pressed ? 0.6 : 1,
                },
              ]}
            >
              <Ionicons
                name={c.icon as never}
                size={18}
                color={dark ? BRAND_COLORS.goldenYellow : BRAND_COLORS.charcoalBlack}
              />
            </Pressable>
          ))}
        </View>
      </View>
    );
  }

  // variant === 'list'
  return (
    <View style={styles.listWrap}>
      {channels.map((c, i) => (
        <Pressable
          key={c.key}
          onPress={() => void open(c)}
          accessibilityRole="link"
          accessibilityLabel={translateTemplate('Follow Zaff-It on {x0}', language, {
            x0: c.label,
          })}
          style={({ pressed }) => [
            styles.listRow,
            {
              borderBottomColor: dark ? 'rgba(255,255,255,0.08)' : BRAND_COLORS.goldBorder,
              borderBottomWidth: i === channels.length - 1 ? 0 : StyleSheet.hairlineWidth,
              opacity: pressed ? 0.55 : 1,
            },
          ]}
        >
          <View style={styles.listIconWrap}>
            <Ionicons name={c.icon as never} size={17} color={BRAND_COLORS.charcoalBlack} />
          </View>
          <View style={styles.listTextCol}>
            <Text
              style={[
                styles.listLabel,
                { color: dark ? BRAND_COLORS.pureWhite : BRAND_COLORS.charcoalBlack },
              ]}
            >
              {c.label}
            </Text>
            {c.handle !== null ? <Text style={styles.listHandle}>{c.handle}</Text> : null}
          </View>
          <Ionicons name="open-outline" size={15} color={BRAND_COLORS.slateMuted} />
        </Pressable>
      ))}
    </View>
  );
};

const styles = StyleSheet.create({
  /* ── footer (welcome screen) ───────────────────────────────────────────── */
  footerWrap: {
    alignItems: 'center',
    gap: 10,
    paddingTop: SPACING.lg,
  },
  footerLabel: {
    fontSize: 11,
    fontWeight: '800',
    letterSpacing: 1.4,
  },
  footerIcons: {
    flexDirection: 'row',
    gap: 10,
  },
  footerIconBtn: {
    width: 44, // audit finding #4: never below 44
    height: 44,
    borderRadius: RADII.full,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },

  /* ── list (Account → Legal & Safety) ──────────────────────────────────── */
  listWrap: {
    marginTop: SPACING.sm,
  },
  listRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    minHeight: 52, // comfortable row height, matches LinkRow above it
    paddingVertical: 10,
  },
  listIconWrap: {
    width: 34,
    height: 34,
    borderRadius: RADII.sm,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: BRAND_COLORS.goldSoft,
  },
  listTextCol: { flex: 1 },
  listLabel: {
    fontSize: TYPOGRAPHY.bodySm.fontSize,
    fontWeight: '700',
  },
  listHandle: {
    fontSize: 11,
    color: BRAND_COLORS.slateMuted,
    marginTop: 1,
  },
});
