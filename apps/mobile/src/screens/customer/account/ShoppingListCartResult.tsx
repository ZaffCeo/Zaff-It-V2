import React from 'react';
import { Pressable, View } from 'react-native';
import { Text } from '@/components/LocalizedText';
import Ionicons from '@expo/vector-icons/Ionicons';
import { BRAND_COLORS } from '@zaff-it/shared/tokens';
import type { getTranslation } from '@/i18n';
import { shoppingListStyles as s } from './shoppingListStyles';

export type FillResult = {
  ok: boolean;
  store: string | null;
  added: Array<{ name: string; qty: number; price_paise: number | null }>;
  missing: Array<{ name: string; reason: 'not_found' | 'out_of_stock' | 'other_store' }>;
};

type Props = {
  result: FillResult;
  t: ReturnType<typeof getTranslation>;
  onSeeCart: () => void;
  onDismiss: () => void;
};

/**
 * What happened when the list became a cart.
 *
 * The three miss reasons are kept apart on purpose: "not in the catalogue" means
 * change the words, "out of stock" means wait, "only at another shop" means one
 * more trip. Collapsing them into "some items could not be added" would tell the
 * customer nothing they can act on.
 */
export const ShoppingListCartResult: React.FC<Props> = ({ result, t, onSeeCart, onDismiss }) => {
  const groups = [
    { reason: 'not_found' as const, label: t.shoppingListReasonNotFound },
    { reason: 'out_of_stock' as const, label: t.shoppingListReasonOutOfStock },
    { reason: 'other_store' as const, label: t.shoppingListReasonOtherStore },
  ];
  return (
    <View style={s.resultCard}>
      <View style={s.resultHead}>
        <Ionicons
          name={result.added.length > 0 ? 'checkmark-circle' : 'information-circle'}
          size={20}
          color={BRAND_COLORS.charcoalBlack}
        />
        <Text style={s.resultTitle}>
          {result.added.length > 0
            ? t.shoppingListCartDone
                .replace('{n}', String(result.added.length))
                .replace('{store}', result.store ?? '')
            : t.shoppingListNothingAdded}
        </Text>
      </View>

      {groups.map((group) => {
        const names = result.missing
          .filter((line) => line.reason === group.reason)
          .map((line) => line.name)
          .join(', ');
        if (names === '') return null;
        return (
          <Text key={group.reason} style={s.resultLine}>
            {group.label}: {names}
          </Text>
        );
      })}

      <View style={s.resultActions}>
        {result.added.length > 0 ? (
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={t.shoppingListSeeCart}
            onPress={onSeeCart}
            style={s.resultPrimary}
          >
            <Text style={s.resultPrimaryText}>{t.shoppingListSeeCart}</Text>
          </Pressable>
        ) : null}
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={t.shoppingListDismiss}
          onPress={onDismiss}
          style={s.resultSecondary}
        >
          <Text style={s.resultSecondaryText}>{t.shoppingListDismiss}</Text>
        </Pressable>
      </View>
    </View>
  );
};
