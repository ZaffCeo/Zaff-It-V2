/**
 * The three components this round added, mounted for real.
 *
 * They exist because ZaffCoin needed a funding UI, and all three of them sit on
 * a path a customer or an admin actually walks: the wallet card is the first
 * thing on the wallet screen, the vault tab is one tap from the admin dock, and
 * the composer is what opens a campaign. A render crash in any of them is a
 * blank screen in the hand, which is what a "crash body" report looks like from
 * the outside.
 *
 * What is asserted here is deliberately narrow: that each one *mounts* with the
 * props it will really receive, including the hostile ones (a null summary, a
 * huge balance, an empty campaign list). Type-checking proves the shapes match at
 * compile time; this proves the components survive being rendered, which is a
 * different question — a `styles.foo` that no longer exists is a runtime crash
 * that `tsc` cannot see, and that is exactly the failure mode a refactor
 * introduces.
 */
import { readFileSync, readdirSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { fireEvent, render } from '@testing-library/react-native';

import { CoinHeroCard } from '@/screens/customer/account/CoinHeroCard';
import { CampaignComposer } from '@/features/zaffcoin/components/CampaignComposer';
import { AdminCoinVaultScreen } from '@/screens/admin/AdminCoinVaultScreen';
import { SURFACE_CREAM } from '@zaff-it/shared/tokens';

// AdminCoinVaultScreen imports from `@/shared/ui` (which re-exports PremiumKit / Reanimated);
// Reanimated's package mock pulls native worklets in Node unless stubbed like infinity-slider.
jest.mock('react-native-reanimated', () => {
  const { Text, View } = jest.requireActual('react-native');
  return {
    __esModule: true,
    default: { View, Text, ScrollView: View, Image: View },
    Extrapolation: { CLAMP: 'clamp', EXTEND: 'extend', IDENTITY: 'identity' },
    interpolate: (value: number) => value,
    interpolateColor: (value: number) => `rgba(0,0,0,${String(value)})`,
    runOnJS: (fn: () => void) => fn,
    useAnimatedStyle: (factory: () => object) => factory(),
    useSharedValue: (initial: unknown) => ({ value: initial }),
    withSpring: (to: unknown) => to,
    withTiming: (to: unknown) => to,
  };
});

jest.mock(
  'react-native-safe-area-context',
  () => jest.requireActual('react-native-safe-area-context/jest/mock').default,
);

/*
 * The styles that moved out of walletStyles.ts and into CoinHeroCard. If a key
 * did not survive the move, React Native throws on the undefined style object at
 * render time — so mounting the component is a real assertion, not a smoke test.
 */
const labels = {
  zaffCoin: 'ZaffCoin',
  howToEarn: 'How to earn',
  redeemA11y: 'Redeem coins',
  howToEarnA11y: 'How to earn coins',
};

const noop = () => {};

describe('CoinHeroCard', () => {
  it('mounts with a null summary — the state every customer is in before the fetch lands', async () => {
    const view = await render(
      <CoinHeroCard
        balance={0}
        coinSummary={null}
        autoApply={false}
        onToggleAutoApply={noop}
        onRedeem={noop}
        onHowToEarn={noop}
        labels={labels}
      />,
    );
    expect(view.getByText('Coins')).toBeOnTheScreen();
  });

  it('mounts with a funded summary and shows the split only when it differs', async () => {
    const view = await render(
      <CoinHeroCard
        balance={1000}
        coinSummary={{
          balance_coins: 1000,
          funded_coins: 300,
          expiring_coins: 120,
          next_expiry_at: null,
          active_campaigns: [],
        }}
        autoApply
        onToggleAutoApply={noop}
        onRedeem={noop}
        onHowToEarn={noop}
        labels={labels}
      />,
    );
    /*
     * 300 coins = 30 rupees. The card must say 30, not 100 or 300 — it is the
     * rupee value of the funded part, which is the number the customer can act
     * on. A paise/rupee slip here would be invisible in review and wrong by 100x.
     */
    expect(view.getByText(/30/)).toBeOnTheScreen();
    expect(view.getByText(/120 coins expiring/)).toBeOnTheScreen();
  });

  it('passes the switch through instead of owning the state', async () => {
    const seen: boolean[] = [];
    const view = await render(
      <CoinHeroCard
        balance={425}
        coinSummary={null}
        autoApply={false}
        onToggleAutoApply={(v) => seen.push(v)}
        onRedeem={noop}
        onHowToEarn={noop}
        labels={labels}
      />,
    );
    const sw = view.getByRole('switch');
    await fireEvent(sw, 'valueChange', true);
    expect(seen).toEqual([true]);
  });
});

describe('CampaignComposer', () => {
  it('starts collapsed and opens on tap', async () => {
    const view = await render(<CampaignComposer surface={SURFACE_CREAM} onCreated={noop} />);
    expect(view.getByText('New campaign')).toBeOnTheScreen();
    await fireEvent.press(view.getByLabelText('New campaign'));
    expect(view.getByLabelText('Budget (₹)')).toBeOnTheScreen();
  });

  it('previews what the budget buys, and refuses to promise zero rewards', async () => {
    const view = await render(<CampaignComposer surface={SURFACE_CREAM} onCreated={noop} />);
    await fireEvent.press(view.getByLabelText('New campaign'));

    // 10 coins = 1 rupee, so 50 coins = 5 rupees. 500 / 5 = 100 rewards.
    await fireEvent.changeText(view.getByLabelText('Budget (₹)'), '500');
    await fireEvent.changeText(view.getByLabelText('Reward per order (coins)'), '50');
    expect(view.getByText(/buys 100 rewards of 5 each/)).toBeOnTheScreen();

    // 1 rupee cannot fund a 10-coin (1 rupee) reward... it can fund exactly one.
    // 0.5 rupees cannot fund anything, and the preview says so before submit.
    await fireEvent.changeText(view.getByLabelText('Budget (₹)'), '0.5');
    await fireEvent.changeText(view.getByLabelText('Reward per order (coins)'), '10');
    expect(view.getByText(/cannot pay for a single reward/)).toBeOnTheScreen();
  });
});

/*
 * The vault screen itself — the tab a crash report would most likely point at.
 *
 * It runs two async effects on mount, one of which is a Supabase query. In the
 * test environment Supabase is not configured (`isSupabaseConfigured()` returns
 * false because there are no env vars), so both bail on their first line. That
 * makes this a pure mount test: if it renders here, the crash is not in the
 * component's first render, and the remaining failure modes are network ones.
 */
describe('AdminCoinVaultScreen', () => {
  it('mounts and shows the funding rule it exists to enforce', async () => {
    const view = await render(<AdminCoinVaultScreen />);
    expect(view.getByText('ZaffCoin Control Center')).toBeOnTheScreen();
    /*
     * The sentence is the feature. If it ever disappears because the screen was
     * trimmed for space, an admin could believe this screen creates coins — and
     * nothing else in the UI would correct them.
     */
    expect(view.getByText(/Rewards are funded before they are issued/)).toBeOnTheScreen();
    expect(view.getByText('New campaign')).toBeOnTheScreen();
  });
});

/*
 * A guard, not a ZaffCoin test — it lives here because this is the file that
 * mounts the navigation chrome.
 *
 * `useAnimatedValue` is exported by `react-native` as a **getter** since 0.88,
 * and `react-native-web` does not implement it at all. Importing it from
 * `react-native` therefore produces a bundle where the web build calls
 * `undefined` during the first render of the tab bar or the splash screen —
 * `TypeError: (0, d.useAnimatedValue) is not a function` — and because that
 * happens inside `ErrorBoundary`, every route shows "Something went wrong" and
 * the app looks completely dead while the bundle and the data are fine.
 *
 * The fix is `@/core/navigation/useAnimatedValue`, which reimplements the hook's
 * nine lines against `Animated.Value` and works on both platforms. This test
 * fails if anyone imports the RN export again, which is the only way this bug
 * can come back.
 */
describe('useAnimatedValue', () => {
  it('is not imported from react-native anywhere in the app', () => {
    const offenders: string[] = [];
    const walk = (dir: string): void => {
      for (const entry of readdirSync(dir)) {
        const full = join(dir, entry);
        if (statSync(full).isDirectory()) {
          walk(full);
          continue;
        }
        if (!/\.tsx?$/.test(entry)) continue;
        const src = readFileSync(full, 'utf8');
        const rnImport = /import\s*\{[^}]*\buseAnimatedValue\b[^}]*\}\s*from\s*'react-native'/s;
        if (rnImport.test(src)) offenders.push(full);
      }
    };
    walk(join(process.cwd(), 'src'));

    expect(offenders).toEqual([]);
  });
});
