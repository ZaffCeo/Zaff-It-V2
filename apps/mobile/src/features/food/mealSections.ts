/**
 * The menu, grouped the way a person eats it: by meal, with the meal the clock is
 * in first.
 *
 * A flat list of fourteen dishes makes the customer read all fourteen to find
 * breakfast at 8am. The sections do not hide anything — every dish still appears
 * — they only put the timely one where the eye lands, which is the same rule
 * `comboRail.ts` already applies to combos.
 *
 * Pure and alias-free so `node --test` can import it directly, like `comboRail.ts`.
 */
import { inMealWindow } from './comboRail.ts';
import type { FoodDish, FoodMeal } from './types.ts';

/** Canonical order — the fallback when no meal window applies. */
export const MEAL_ORDER: readonly FoodMeal[] = [
  'breakfast',
  'lunch',
  'dinner',
  'snack',
  'sweet',
  'drink',
];

/** i18n key for each meal, so the screen never maps a label itself. */
export const MEAL_TITLE_KEYS: Record<FoodMeal, string> = {
  breakfast: 'foodMealBreakfast',
  lunch: 'foodMealLunch',
  dinner: 'foodMealDinner',
  snack: 'foodMealSnack',
  sweet: 'foodMealSweet',
  drink: 'foodMealDrink',
};

export interface MealSection {
  meal: FoodMeal;
  dishes: FoodDish[];
}

/**
 * Sections for the menu. Empty sections are dropped: a heading with nothing under
 * it is a promise the catalogue cannot keep today.
 *
 * `inStockOnly` drops dishes no shop holds — the screen's "Full menu" keeps them
 * (greyed, with "Not available yet") because the catalogue is the promise, but a
 * meal section is a menu, and a menu of things nobody sells is noise.
 */
export function groupByMeal(
  dishes: readonly FoodDish[],
  options: { hour: number; inStockOnly?: boolean },
): MealSection[] {
  const sections = MEAL_ORDER.map((meal) => ({
    meal,
    dishes: dishes.filter(
      (dish) => dish.meal === meal && (!options.inStockOnly || dish.listings.length > 0),
    ),
  })).filter((section) => section.dishes.length > 0);

  /* Stable partition: the meal window leads, everything else keeps MEAL_ORDER. */
  return [
    ...sections.filter((section) => inMealWindow(section.meal, options.hour)),
    ...sections.filter((section) => !inMealWindow(section.meal, options.hour)),
  ];
}
