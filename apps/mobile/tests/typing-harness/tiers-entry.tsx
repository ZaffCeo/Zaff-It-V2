/**
 * Harness-only tier-math probe (TIERS_TEST=1). Pure functions from
 * src/utils/zCoinTiers.ts — no RN deps — rendered as DOM text for the driver
 * to assert. Never ships in the app bundle.
 */
import React from 'react';
import { Text, View } from 'react-native';
import { createRoot } from 'react-dom/client';
import {
  ZCOIN_TIERS,
  tierIndexFor,
  tierProgressFor,
  shouldCelebrate,
} from '../../src/utils/zCoinTiers';

const results: string[] = [];
const check = (name: string, ok: boolean, got: unknown) => {
  results.push(`${name}:${ok ? 'PASS' : 'FAIL'}(${String(got)})`);
};

// tier math
check('idx0', tierIndexFor(0) === 0, tierIndexFor(0));
check('idx-silver-edge', tierIndexFor(499) === 0, tierIndexFor(499));
check('idx-gold-edge', tierIndexFor(500) === 1, tierIndexFor(500));
check('idx-kohinoor-edge', tierIndexFor(2000) === 2, tierIndexFor(2000));
check('idx-beyond', tierIndexFor(99999) === 2, tierIndexFor(99999));

const p = tierProgressFor(1250); // between Gold 500 and Kohinoor 2000
check('progress-gold', p.current.name === 'Gold' && p.next?.name === 'Kohinoor', p.current.name);
check('progress-frac', Math.abs(p.progress - (1250 - 500) / 1500) < 1e-9, p.progress);
check('coins-to-next', p.coinsToNext === 750, p.coinsToNext);
const pMax = tierProgressFor(99999);
check('progress-max', pMax.progress === 1 && pMax.next === null && pMax.coinsToNext === 0, pMax.progress);

// celebration gate
check('cele-higher', shouldCelebrate(0, 1) === true, '0->1');
check('cele-same', shouldCelebrate(1, 1) === false, '1->1');
check('cele-lower', shouldCelebrate(2, 1) === false, '2->1');
check('cele-first', shouldCelebrate(-1, 0) === true, '-1->0');

// tier table shape (regression: thresholds match in-app FAQ copy)
check(
  'tiers-shape',
  ZCOIN_TIERS.length === 3 &&
    ZCOIN_TIERS[1].min === 500 &&
    ZCOIN_TIERS[2].min === 2000 &&
    ZCOIN_TIERS.every((t) => typeof t.perk === 'string' && t.perk.length > 5),
  ZCOIN_TIERS.map((t) => `${t.name}@${t.min}`).join(','),
);

const root = createRoot(document.getElementById('root')!);
root.render(
  <View testID="tiers-probe">
    {results.map((r) => (
      <Text key={r}>{r}</Text>
    ))}
  </View>,
);
