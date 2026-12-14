/**
 * The kill switches an operator can see, and how three-way state is derived.
 *
 * Pure on purpose: no Supabase, no aliases, no React. `node --test` imports this
 * file directly, which is how the "the console can only offer switches the app can
 * honour" rule is enforced — a switch the customer app does not read is a row that
 * changes nothing, and a console that offers it is worse than no console.
 *
 * ── WHY THE CONTROL HAS THREE STATES AND NOT TWO ────────────────────────────
 * A zone either has its own decision or follows the platform one. A two-state
 * toggle cannot say "follow the platform again", and `set_zone_feature_flag` can
 * only write a boolean — so the third state is not a UI nicety, it is the only way
 * back from an override. It maps to `clear_zone_feature_flag` (migration 126).
 */

/** Every switch the console may flip. Flag names must exist in `flagNames.ts`. */
export const KILL_SWITCHES = [
  { flag: 'payments.cod', titleKey: 'killSwitchCodTitle', bodyKey: 'killSwitchCodBody' },
  { flag: 'zaffy.chat', titleKey: 'killSwitchChatTitle', bodyKey: 'killSwitchChatBody' },
  {
    flag: 'orders.substitutions',
    titleKey: 'killSwitchSubsTitle',
    bodyKey: 'killSwitchSubsBody',
  },
  {
    flag: 'catalog.flash_sales',
    titleKey: 'killSwitchFlashTitle',
    bodyKey: 'killSwitchFlashBody',
  },
] as const;

export type KillSwitchFlag = (typeof KILL_SWITCHES)[number]['flag'];

/** What an operator picks. `inherit` means "no zone row — use the platform row". */
export type SwitchChoice = 'inherit' | 'on' | 'off';

/** One row as `zone_feature_flags_for()` returns it (126 adds `scope` and `note`). */
export interface FlagRow {
  flag: string;
  enabled: boolean;
  scope: 'platform' | 'zone';
  note?: string | null;
}

export interface SwitchState {
  /** What the platform row says. Absence means on, the same rule the app uses. */
  platform: boolean;
  /** What this zone does. `inherit` when the zone has no row of its own. */
  choice: SwitchChoice;
  /** The reason recorded with the zone row, if there is one. */
  note: string | null;
}

/**
 * Read one switch out of the rows for a zone.
 *
 * Two rules, both inherited from the SQL rather than invented here:
 *   * a missing platform row means ON (`COALESCE(..., true)` in 125);
 *   * a zone row wins over the platform row, and its absence is `inherit`.
 */
export function switchStateFor(rows: readonly FlagRow[], flag: string): SwitchState {
  const platformRow = rows.find((row) => row.flag === flag && row.scope === 'platform');
  const zoneRow = rows.find((row) => row.flag === flag && row.scope === 'zone');
  return {
    platform: platformRow?.enabled ?? true,
    choice: zoneRow === undefined ? 'inherit' : zoneRow.enabled ? 'on' : 'off',
    note: zoneRow?.note ?? null,
  };
}

/** What the endpoint's `enabled` field must be for a choice. `null` = clear. */
export function enabledForChoice(choice: SwitchChoice): boolean | null {
  if (choice === 'inherit') return null;
  return choice === 'on';
}

/** The effective answer a customer would get, for the panel's summary line. */
export function effectiveFor(state: SwitchState): boolean {
  return state.choice === 'inherit' ? state.platform : state.choice === 'on';
}
