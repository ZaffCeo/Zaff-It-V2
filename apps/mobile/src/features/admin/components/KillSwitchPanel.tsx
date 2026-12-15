/**
 * KillSwitchPanel — the operator's four switches, with the reason attached.
 *
 * ── WHAT THIS PANEL IS FOR ──────────────────────────────────────────────────
 * During a festival rush a payment path can break, a discount can be abused, or a
 * supplier can vanish — and the founder needs one lever, now, without a deploy. The
 * database side of that lever already exists and is tested (125 reader, 126 COD
 * trigger, 126 audit, `clear_zone_feature_flag`). This is the hand on it.
 *
 * ── WHY THREE PILLS AND NOT A SWITCH ────────────────────────────────────────
 * `Off` alone would make an override permanent: `set_zone_feature_flag` writes a
 * boolean, so once a zone has a row there is no way back to "follow the platform"
 * from a two-state control. `Platform` is therefore a state, not a reset in a menu,
 * and it maps to `clear_zone_feature_flag`.
 *
 * ── WHAT IT REFUSES TO DO ───────────────────────────────────────────────────
 * It does not compute the effective answer locally for anything but a label. The
 * write goes to the endpoint, the endpoint calls the function, the database decides,
 * and the panel re-reads. A console that shows what it hoped it did is how an
 * operator ends up believing a switch is off when it is on.
 */
import React, { useState } from 'react';
import { ActivityIndicator, Pressable, StyleSheet, TextInput, View } from 'react-native';
import Ionicons from '@expo/vector-icons/Ionicons';
import {
  BRAND_COLORS,
  RADII,
  SPACING,
  SURFACE_DARK,
  SURFACE_LIGHT,
  TYPOGRAPHY,
} from '@zaff-it/shared/tokens';
import { Text } from '@/components/LocalizedText';
import { SectionCard, type ChromeMode } from '@/components/Chrome';
import { useAppStore } from '@/store/useAppStore';
import type { TranslationDictionary, TranslationKey } from '@/i18n/types';

import { KILL_SWITCHES, switchStateFor, type SwitchChoice } from '../killSwitches';
import { useKillSwitches } from '../hooks/useKillSwitches';

const CHOICES: SwitchChoice[] = ['inherit', 'on', 'off'];

export interface KillSwitchZone {
  id: string;
  code: string;
}

export const KillSwitchPanel: React.FC<{
  mode: ChromeMode;
  zones: KillSwitchZone[];
  t: TranslationDictionary;
}> = ({ mode, zones, t }) => {
  const colorScheme = useAppStore((s) => s.colorScheme);
  const surface = colorScheme === 'dark' ? SURFACE_DARK : SURFACE_LIGHT;
  const [pickedZoneId, setPickedZoneId] = useState<string | null>(null);
  const [note, setNote] = useState('');

  /* Zones load after the screen mounts, so the panel derives its target instead of
   * writing one into state from an effect. */
  const zoneId =
    pickedZoneId !== null && zones.some((z) => z.id === pickedZoneId)
      ? pickedZoneId
      : (zones[0]?.id ?? null);
  const feed = useKillSwitches(zoneId);

  const copy = (key: string): string => t[key as TranslationKey] ?? key;

  return (
    <SectionCard mode={mode} style={styles.card}>
      <View style={styles.head}>
        <Ionicons name="options" size={16} color={BRAND_COLORS.goldenYellow} />
        <Text style={[styles.title, { color: surface.textPrimary }]}>
          {copy('killSwitchTitle')}
        </Text>
      </View>
      <Text style={[styles.body, { color: surface.textMuted }]}>{copy('killSwitchBody')}</Text>

      {zones.length > 1 ? (
        <View style={styles.zoneRow}>
          <Text style={[styles.zoneLabel, { color: surface.textMuted }]}>
            {copy('killSwitchZonePicker')}
          </Text>
          {zones.map((zone) => {
            const active = zone.id === zoneId;
            return (
              <Pressable
                key={zone.id}
                onPress={() => setPickedZoneId(zone.id)}
                accessibilityRole="button"
                accessibilityLabel={`${copy('killSwitchZonePicker')} ${zone.code}`}
                accessibilityState={{ selected: active }}
                style={[
                  styles.zoneChip,
                  {
                    backgroundColor: active ? BRAND_COLORS.goldenYellow : surface.surface2,
                    borderColor: surface.border,
                  },
                ]}
              >
                <Text
                  style={[
                    styles.zoneChipText,
                    { color: active ? BRAND_COLORS.charcoalBlack : surface.textPrimary },
                  ]}
                >
                  {zone.code}
                </Text>
              </Pressable>
            );
          })}
        </View>
      ) : null}

      <TextInput
        value={note}
        onChangeText={setNote}
        placeholder={copy('killSwitchReason')}
        placeholderTextColor={surface.textMuted}
        maxLength={200}
        style={[styles.noteInput, { color: surface.textPrimary, borderColor: surface.border }]}
      />

      {KILL_SWITCHES.map((sw) => {
        const state = switchStateFor(feed.rows, sw.flag);
        const busy = feed.saving === sw.flag;
        return (
          <View key={sw.flag} style={[styles.switchRow, { borderColor: surface.border }]}>
            <View style={styles.switchHead}>
              <Text style={[styles.switchTitle, { color: surface.textPrimary }]}>
                {copy(sw.titleKey)}
              </Text>
              <Text style={[styles.switchBody, { color: surface.textMuted }]}>
                {copy(sw.bodyKey)}
              </Text>
              <Text style={[styles.platformLine, { color: surface.textMuted }]}>
                {copy(state.platform ? 'killSwitchPlatformOn' : 'killSwitchPlatformOff')}
              </Text>
              {state.note !== null && state.note.trim() !== '' ? (
                <Text style={[styles.noteLine, { color: surface.textMuted }]}>{state.note}</Text>
              ) : null}
            </View>
            {busy ? (
              <ActivityIndicator color={BRAND_COLORS.goldenYellow} />
            ) : (
              <View style={styles.pills}>
                {CHOICES.map((choice) => {
                  const active = state.choice === choice;
                  return (
                    <Pressable
                      key={choice}
                      onPress={() => void feed.setChoice(sw.flag, choice, note)}
                      accessibilityRole="button"
                      accessibilityLabel={`${copy(sw.titleKey)}: ${copy(
                        choice === 'inherit'
                          ? 'killSwitchInherit'
                          : choice === 'on'
                            ? 'killSwitchOn'
                            : 'killSwitchOff',
                      )}`}
                      accessibilityState={{ selected: active }}
                      style={[
                        styles.pill,
                        {
                          backgroundColor: active ? BRAND_COLORS.goldenYellow : surface.surface2,
                          borderColor: surface.border,
                        },
                      ]}
                    >
                      <Text
                        style={[
                          styles.pillText,
                          { color: active ? BRAND_COLORS.charcoalBlack : surface.textPrimary },
                        ]}
                      >
                        {copy(
                          choice === 'inherit'
                            ? 'killSwitchInherit'
                            : choice === 'on'
                              ? 'killSwitchOn'
                              : 'killSwitchOff',
                        )}
                      </Text>
                    </Pressable>
                  );
                })}
              </View>
            )}
          </View>
        );
      })}

      {feed.load === 'error' ? (
        <Text style={[styles.error, { color: surface.textPrimary }]}>
          {copy('killSwitchFailed')}
        </Text>
      ) : null}
      {feed.error !== null ? (
        <Text style={[styles.error, { color: surface.textPrimary }]}>{feed.error}</Text>
      ) : null}
    </SectionCard>
  );
};

const styles = StyleSheet.create({
  card: {
    gap: SPACING.sm,
  },
  head: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  title: {
    ...TYPOGRAPHY.titleMd,
    fontWeight: '800',
  },
  body: {
    ...TYPOGRAPHY.bodySm,
  },
  zoneRow: {
    flexDirection: 'row',
    alignItems: 'center',
    flexWrap: 'wrap',
    gap: SPACING.xs,
  },
  zoneLabel: {
    ...TYPOGRAPHY.captionMin,
    fontWeight: '700',
  },
  zoneChip: {
    borderRadius: RADII.full,
    borderWidth: 1,
    paddingHorizontal: 10,
    paddingVertical: 4,
  },
  zoneChipText: {
    ...TYPOGRAPHY.captionMin,
    fontWeight: '800',
  },
  noteInput: {
    ...TYPOGRAPHY.bodySm,
    borderWidth: 1,
    borderRadius: RADII.md,
    paddingHorizontal: SPACING.sm,
    paddingVertical: 8,
  },
  switchRow: {
    borderTopWidth: StyleSheet.hairlineWidth,
    paddingTop: SPACING.sm,
    gap: SPACING.xs,
  },
  switchHead: {
    gap: 2,
  },
  switchTitle: {
    ...TYPOGRAPHY.bodyMd,
    fontWeight: '800',
  },
  switchBody: {
    ...TYPOGRAPHY.captionMin,
  },
  platformLine: {
    ...TYPOGRAPHY.captionMin,
    fontWeight: '700',
  },
  noteLine: {
    ...TYPOGRAPHY.captionMin,
    fontStyle: 'italic',
  },
  pills: {
    flexDirection: 'row',
    gap: SPACING.xs,
  },
  pill: {
    flex: 1,
    alignItems: 'center',
    borderRadius: RADII.full,
    borderWidth: 1,
    paddingVertical: 6,
  },
  pillText: {
    ...TYPOGRAPHY.captionMin,
    fontWeight: '800',
  },
  error: {
    ...TYPOGRAPHY.bodySm,
    fontWeight: '700',
  },
});
