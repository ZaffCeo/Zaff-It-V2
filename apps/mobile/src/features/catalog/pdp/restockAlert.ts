/**
 * "Notify me" as this app can honestly deliver it.
 *
 * There is no push pipeline for restocks — no `restock_alerts` table, no job that
 * watches a shelf and sends anything. A button that says "we'll text you" would
 * therefore be a promise made by a UI, which is the exact failure this codebase
 * keeps writing comments about.
 *
 * So the alert is real but small: this device remembers that you asked. The next
 * time you open the product and it is back, the page says so and the alert
 * clears itself. That is a true statement, delivered by code that exists.
 *
 * The rules are pure so the expiry behaviour can be tested without AsyncStorage.
 */

export type RestockAlert = {
  productId: string;
  /** When the customer asked. */
  at: number;
  /** Stock that was on the shelf when they asked (0 in practice). */
  qtyThen: number;
};

/** Alerts older than this stop being checked — a 3-week-old "notify me" on a
 * seasonal fruit is noise, not a favour. */
export const RESTOCK_ALERT_TTL_MS = 30 * 24 * 60 * 60 * 1000;

/** One device does not need to remember more than this. */
export const RESTOCK_ALERT_MAX = 60;

export const restockKey = (productId: string): string => productId.trim();

/** Drop expired alerts and cap the list to the newest entries. */
export function pruneAlerts(alerts: readonly RestockAlert[], now: number): RestockAlert[] {
  const live = alerts.filter((a) => {
    const age = now - a.at;
    return age >= 0 && age < RESTOCK_ALERT_TTL_MS && Boolean(a.productId);
  });
  return live.slice(0, RESTOCK_ALERT_MAX);
}

export function setAlert(
  alerts: readonly RestockAlert[],
  alert: RestockAlert,
  now: number,
): RestockAlert[] {
  const key = restockKey(alert.productId);
  const rest = pruneAlerts(alerts, now).filter((a) => restockKey(a.productId) !== key);
  return pruneAlerts([alert, ...rest], now);
}

export function clearAlert(
  alerts: readonly RestockAlert[],
  productId: string,
  now: number,
): RestockAlert[] {
  const key = restockKey(productId);
  return pruneAlerts(alerts, now).filter((a) => restockKey(a.productId) !== key);
}

export function hasAlert(alerts: readonly RestockAlert[], productId: string, now: number): boolean {
  const key = restockKey(productId);
  return pruneAlerts(alerts, now).some((a) => restockKey(a.productId) === key);
}
