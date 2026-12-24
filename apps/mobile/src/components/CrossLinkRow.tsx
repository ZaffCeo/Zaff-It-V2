/**
 * One horizontal row of "iske saath kaam aaye" chips.
 *
 * Deliberately not a section of its own: these are exits to another app inside
 * Zaff-It, not content. The row sits at the bottom of a screen, scrolls sideways so
 * it never wraps into a wall, and renders nothing at all when the context has no
 * honest link — an empty heading would be a bug the customer can see.
 */
import React from 'react';
import { Pressable, ScrollView, StyleSheet, View } from 'react-native';
import Ionicons from '@expo/vector-icons/Ionicons';
import { useNavigation } from '@react-navigation/native';
import type { NativeStackNavigationProp } from '@react-navigation/native-stack';
import { RADII, SPACING, TYPOGRAPHY } from '@zaff-it/shared/tokens';
import { WARM } from '@zaff-it/shared/warm';

import { Text } from '@/components/LocalizedText';
import type { CrossLink } from '@/features/verticals/crossLinks';
import { getTranslation } from '@/i18n';
import type { CustomerStackParamList } from '@/navigation/types';
import { useAppStore } from '@/store/useAppStore';

type NavLike = { navigate: (route: string, params?: Record<string, unknown>) => void };

interface Props {
  links: CrossLink[];
}

export const CrossLinkRow: React.FC<Props> = ({ links }) => {
  const language = useAppStore((s) => s.language);
  const t = getTranslation(language);
  const navigation = useNavigation<NativeStackNavigationProp<CustomerStackParamList>>();

  if (links.length === 0) return null;

  return (
    <View style={styles.wrap}>
      <Text style={styles.title}>{t.crossLinkTitle}</Text>
      <ScrollView
        horizontal
        showsHorizontalScrollIndicator={false}
        contentContainerStyle={styles.row}
      >
        {links.map((link) => {
          const label = (t as unknown as Record<string, string>)[link.labelKey] ?? '';
          return (
            <Pressable
              key={link.id}
              onPress={() =>
                /* The registry stores route + params as data, which the stack's
                 * per-route overloads cannot type; the ids are pinned by
                 * `__tests__/verticals.test.ts` instead of by generics. */
                (navigation as unknown as NavLike).navigate(link.route, link.params)
              }
              accessibilityRole="button"
              accessibilityLabel={label}
              style={styles.chip}
            >
              <Ionicons name={link.icon as never} size={16} color={WARM.ink} />
              <Text style={styles.chipText}>{label}</Text>
              <Ionicons name="chevron-forward" size={13} color={WARM.faint} />
            </Pressable>
          );
        })}
      </ScrollView>
    </View>
  );
};

const styles = StyleSheet.create({
  wrap: { marginTop: SPACING.md, gap: 6 },
  title: { ...TYPOGRAPHY.labelMd, color: WARM.muted },
  row: { gap: SPACING.xs },
  chip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    paddingHorizontal: SPACING.sm,
    paddingVertical: 9,
    borderRadius: RADII.full,
    backgroundColor: WARM.surface,
    borderWidth: 1,
    borderColor: WARM.sandBorder,
  },
  chipText: { ...TYPOGRAPHY.labelMd, color: WARM.ink },
});
