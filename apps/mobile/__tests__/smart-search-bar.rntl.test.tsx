/**
 * The smart search bar, as a customer meets it.
 *
 * ## What only a mounted test can answer
 *
 * The pure logic is specced in `smart-search.test.ts`, but three of the bar's
 * promises are about the screen, not about a function:
 *
 *  1. **The pill says what the search will do.** "Products 2.4k" must be a number
 *     that came from the same array the suggestions come from — a badge that is one
 *     render behind the list is invisible in a unit test and obvious to a customer.
 *  2. **The filter narrows the suggestions while you type**, not only after you
 *     submit. That is the whole reason the pills sit under the field.
 *  3. **A press reaches the right callback with the right arguments.** The home
 *     header routes a selection and opens `UniversalSearch` with the active filter;
 *     a bar that submits `{"query","all"}` when the customer is in Shops sends them
 *     to the wrong screen.
 *
 * ## Why the catalogue is deliberately tiny
 *
 * Every extra row is another element RNTL has to mount, and the interesting cases
 * are "does the badge abbreviate" (needs 2,400 count) and "does the filter narrow"
 * (needs three types). The 2,400-count case is asserted through the pure
 * `formatCountLabel` spec instead of by mounting 2,400 elements — the component
 * only has to prove it *prints* what the function returns.
 *
 * Run with: npm run test:component
 */
import { render, userEvent } from '@testing-library/react-native';

import SearchBar, { type SearchItem } from '@/components/SearchBar';

const catalogue: SearchItem[] = [
  {
    id: 'p-aloo',
    title: 'Aloo 1kg',
    subtitle: 'Zaff Mart',
    type: 'product',
    keywords: ['आलू', 'potato'],
    isAvailable: true,
    distanceKm: 1.2,
  },
  {
    id: 'p-pyaaz',
    title: 'Pyaaz 500g',
    subtitle: 'Zaff Mart',
    type: 'product',
    keywords: ['onion'],
    isAvailable: true,
    distanceKm: 1.2,
  },
  {
    id: 's-kirana',
    title: 'Makrana Super Kirana',
    subtitle: 'Kirana',
    type: 'shop',
    distanceKm: 0.8,
  },
  { id: 'v-plumber', title: 'Plumber', subtitle: 'Home service', type: 'service' },
];

function mount() {
  const onSearch = jest.fn();
  const onSelectItem = jest.fn();
  const onVoicePress = jest.fn();
  const onParchiPress = jest.fn();
  const onZaffyPress = jest.fn();

  return {
    onSearch,
    onSelectItem,
    onVoicePress,
    onParchiPress,
    onZaffyPress,
    // The render is awaited by the caller; RNTL v14's `render` is async.
    view: render(
      <SearchBar
        searchItems={catalogue}
        onSearch={onSearch}
        onSelectItem={onSelectItem}
        onVoicePress={onVoicePress}
        onParchiPress={onParchiPress}
        onZaffyPress={onZaffyPress}
      />,
    ),
  };
}

describe('SearchBar', () => {
  it('opens with the localised rotating prompt and All selected', async () => {
    const { view } = mount();
    const rendered = await view;

    expect(rendered.getByLabelText('Search Zaff-It')).toBeOnTheScreen();
    /*
     * The prompt is its own layer now, so it is text rather than a `placeholder`
     * prop. The first curated line is what a guest sees before the first beat.
     */
    expect(rendered.getByText('Search anything...')).toBeOnTheScreen();
    // All is the default and the only fill in the row, so it is the selected one.
    expect(rendered.getByLabelText(/All, \d+ results/)).toBeOnTheScreen();
  });

  it('prints real catalogue counts on the pills, not decoration', async () => {
    const { view } = mount();
    const rendered = await view;

    /* Two products, one shop, one service — and the badges are the same numbers the
       filters would return. "All" keeps everything, so it carries all four. */
    expect(rendered.getByLabelText('Products, 2 results')).toBeOnTheScreen();
    expect(rendered.getByLabelText('Shops, 1 results')).toBeOnTheScreen();
    expect(rendered.getByLabelText('Zaff Services, 1 results')).toBeOnTheScreen();
    expect(rendered.getAllByText('2').length).toBeGreaterThanOrEqual(1);
  });

  it('suggests matches while typing, across scripts', async () => {
    const { view } = mount();
    const rendered = await view;
    const user = userEvent.setup();

    await user.type(rendered.getByLabelText('Search Zaff-It'), 'आलू');

    expect(rendered.getByText('Aloo 1kg')).toBeOnTheScreen();
    expect(rendered.queryByText('Pyaaz 500g')).toBeNull();
  });

  it('narrows the suggestions to the active filter', async () => {
    const { view } = mount();
    const rendered = await view;
    const user = userEvent.setup();

    await user.type(rendered.getByLabelText('Search Zaff-It'), 'makrana');
    expect(rendered.getByText('Makrana Super Kirana')).toBeOnTheScreen();

    await user.press(rendered.getByLabelText('Products, 2 results'));

    // The same query, the other filter: the shop is gone, and the empty state says so.
    expect(rendered.queryByText('Makrana Super Kirana')).toBeNull();
    expect(rendered.getByText('No matching results. Try another spelling.')).toBeOnTheScreen();
  });

  it('hands a selection to the screen, which does the routing', async () => {
    const { view, onSelectItem, onSearch } = mount();
    const rendered = await view;
    const user = userEvent.setup();

    await user.type(rendered.getByLabelText('Search Zaff-It'), 'pyaaz');
    await user.press(rendered.getByText('Pyaaz 500g'));

    expect(onSelectItem).toHaveBeenCalledTimes(1);
    expect(onSelectItem.mock.calls[0][0]).toMatchObject({ id: 'p-pyaaz' });
    /* Selecting a row is not a search: the home header routes a row itself, and
       firing both would open two screens. */
    expect(onSearch).not.toHaveBeenCalled();
  });

  it('submits with the active filter, which is what opens UniversalSearch', async () => {
    const { view, onSearch } = mount();
    const rendered = await view;
    const user = userEvent.setup();

    await user.press(rendered.getByLabelText('Shops, 1 results'));
    await user.type(rendered.getByLabelText('Search Zaff-It'), 'kirana');
    await user.press(rendered.getByLabelText(/See all results for .?kirana/));

    expect(onSearch).toHaveBeenCalledWith('kirana', 'shop');
  });

  it('exposes voice, scan and the assistant as labelled controls', async () => {
    const { view, onVoicePress, onParchiPress, onZaffyPress } = mount();
    const rendered = await view;
    const user = userEvent.setup();

    await user.press(rendered.getByLabelText('Voice search'));
    await user.press(rendered.getByLabelText('Scan shopping list'));
    await user.press(rendered.getByLabelText('Ask Zaffy'));

    expect(onVoicePress).toHaveBeenCalledTimes(1);
    expect(onParchiPress).toHaveBeenCalledTimes(1);
    expect(onZaffyPress).toHaveBeenCalledTimes(1);
  });
});
