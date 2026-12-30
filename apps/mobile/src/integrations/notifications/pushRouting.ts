export type PushNavigationTarget = {
  name: string;
  params?: Record<string, unknown>;
};

const asNonEmptyString = (value: unknown): string | null =>
  typeof value === 'string' && value.trim().length > 0 ? value.trim() : null;

/**
 * Pure push payload -> route mapper used when a customer taps a system notification.
 * Shares destination rules with NotificationCenterScreen so in-app taps and OS push taps
 * land on the exact same screen.
 */
export function extractPushNavigationTarget(
  rawData: unknown,
  title?: string | null,
): PushNavigationTarget | null {
  if (!rawData || typeof rawData !== 'object') return null;
  const data = rawData as Record<string, unknown>;

  const threadId = asNonEmptyString(data.thread_id);
  if (threadId) {
    return {
      name: 'ReUseChat',
      params: { threadId, listingTitle: asNonEmptyString(title) ?? 'Zaff ReUse' },
    };
  }

  const listingId = asNonEmptyString(data.listing_id);
  if (listingId) {
    return { name: 'ReUse', params: { listingId } };
  }

  const orderId = asNonEmptyString(data.order_id);
  if (orderId) {
    return { name: 'OrderTracking', params: { orderId } };
  }

  const screen = asNonEmptyString(data.screen);
  if (screen === 'OrdersTab') {
    return { name: 'CustomerTabs', params: { screen: 'TrackingTab' } };
  }
  if (screen === 'Wallet' || screen === 'NotificationCenter' || screen === 'OrderTracking') {
    return { name: screen };
  }

  return null;
}
