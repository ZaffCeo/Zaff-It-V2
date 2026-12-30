import React, { useState } from 'react';
import { ActivityIndicator, Pressable, StyleSheet, View } from 'react-native';
import Ionicons from '@expo/vector-icons/Ionicons';
import { Text } from '@/components/LocalizedText';
import { isSupabaseConfigured, supabase } from '@/core/api/supabase';
import { RADII, SPACING, SURFACE_DARK, TOUCH_TARGETS, TYPOGRAPHY } from '@zaff-it/shared/tokens';

interface ExternalItemHit {
  name: string;
  brand: string | null;
  unit: string | null;
  gtin: string | null;
}

interface Props {
  query: string;
  disabled?: boolean;
  label: string;
  emptyLabel: string;
  onSelect: (picked: { name: string; unit: string }) => void;
}

export const CatalogLookupButton: React.FC<Props> = ({
  query,
  disabled = false,
  label,
  emptyLabel,
  onSelect,
}) => {
  const [busy, setBusy] = useState(false);
  const [hits, setHits] = useState<ExternalItemHit[]>([]);
  const [searchedEmpty, setSearchedEmpty] = useState(false);

  const canSearch = !busy && !disabled && query.trim().length >= 2 && isSupabaseConfigured();

  const handleLookup = async () => {
    if (!canSearch) return;
    setBusy(true);
    setSearchedEmpty(false);
    try {
      const { data, error } = await supabase.functions.invoke('catalog-lookup', {
        body: { query: query.trim() },
      });
      const list =
        !error && Array.isArray((data as { items?: unknown })?.items)
          ? ((data as { items: ExternalItemHit[] }).items ?? []).slice(0, 4)
          : [];
      setHits(list);
      if (list.length === 0) setSearchedEmpty(true);
    } catch {
      setSearchedEmpty(true);
    } finally {
      setBusy(false);
    }
  };

  return (
    <View style={styles.wrap}>
      <Pressable
        onPress={() => void handleLookup()}
        disabled={!canSearch}
        accessibilityState={{ disabled: !canSearch, busy }}
        accessibilityRole="button"
        accessibilityLabel={label}
        hitSlop={TOUCH_TARGETS.hitSlopDefault}
        style={[styles.btn, !canSearch ? styles.btnDisabled : null]}
      >
        {busy ? (
          <ActivityIndicator size="small" color={SURFACE_DARK.brandOnDark} />
        ) : (
          <Ionicons name="globe-outline" size={14} color={SURFACE_DARK.brandOnDark} />
        )}
        <Text style={styles.btnText}>{label}</Text>
      </Pressable>

      {hits.length > 0 ? (
        <View style={styles.hitList}>
          {hits.map((item, idx) => {
            const fullName = item.brand ? `${item.brand} ${item.name}`.trim() : item.name;
            return (
              <Pressable
                key={`${item.gtin ?? fullName}-${idx}`}
                onPress={() => {
                  onSelect({ name: fullName, unit: item.unit ?? '' });
                  setHits([]);
                }}
                accessibilityRole="button"
                accessibilityLabel={fullName}
                style={styles.hitRow}
              >
                <Text style={styles.hitName} numberOfLines={1}>
                  {fullName}
                </Text>
                {item.unit ? <Text style={styles.hitUnit}>{item.unit}</Text> : null}
              </Pressable>
            );
          })}
        </View>
      ) : null}

      {searchedEmpty ? <Text style={styles.emptyText}>{emptyLabel}</Text> : null}
    </View>
  );
};

const styles = StyleSheet.create({
  wrap: { marginTop: 6, marginBottom: SPACING.xs, gap: 6 },
  btn: {
    flexDirection: 'row',
    alignItems: 'center',
    alignSelf: 'flex-start',
    gap: 6,
    minHeight: 34,
    paddingHorizontal: 10,
    borderRadius: RADII.full,
    backgroundColor: SURFACE_DARK.surface2,
    borderWidth: 1,
    borderColor: SURFACE_DARK.borderStrong,
  },
  btnDisabled: { opacity: 0.45 },
  btnText: { ...TYPOGRAPHY.captionMin, color: SURFACE_DARK.brandOnDark, fontWeight: '700' },
  hitList: { gap: 4 },
  hitRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 8,
    minHeight: TOUCH_TARGETS.minSize,
    paddingHorizontal: 10,
    borderRadius: RADII.md,
    backgroundColor: SURFACE_DARK.surface2,
    borderWidth: 1,
    borderColor: SURFACE_DARK.border,
  },
  hitName: { ...TYPOGRAPHY.labelMd, color: SURFACE_DARK.textPrimary, flex: 1 },
  hitUnit: { ...TYPOGRAPHY.captionMin, color: SURFACE_DARK.textMuted },
  emptyText: { ...TYPOGRAPHY.captionMin, color: SURFACE_DARK.textMuted },
});
