import assert from 'node:assert/strict';
import test from 'node:test';

import { extractPushNavigationTarget } from '../src/integrations/notifications/pushRouting.ts';

test('extractPushNavigationTarget routes order pushes to OrderTracking with orderId', () => {
  assert.deepEqual(
    extractPushNavigationTarget({
      order_id: 'ord-123',
      status: 'out_for_delivery',
      screen: 'OrderTracking',
    }),
    { name: 'OrderTracking', params: { orderId: 'ord-123' } },
  );
  // Even when SQL enrich sets screen = OrdersTab, order_id always lands directly on tracking.
  assert.deepEqual(
    extractPushNavigationTarget({
      order_id: 'ord-456',
      screen: 'OrdersTab',
    }),
    { name: 'OrderTracking', params: { orderId: 'ord-456' } },
  );
});

test('extractPushNavigationTarget routes ReUse threads, listings, and safe fallback screens', () => {
  assert.deepEqual(extractPushNavigationTarget({ thread_id: 'thr-1' }, 'Marble Mixer'), {
    name: 'ReUseChat',
    params: { threadId: 'thr-1', listingTitle: 'Marble Mixer' },
  });
  assert.deepEqual(extractPushNavigationTarget({ listing_id: 'lst-9' }), {
    name: 'ReUse',
    params: { listingId: 'lst-9' },
  });
  assert.deepEqual(extractPushNavigationTarget({ screen: 'OrdersTab' }), {
    name: 'CustomerTabs',
    params: { screen: 'TrackingTab' },
  });
  assert.equal(extractPushNavigationTarget(null), null);
  assert.equal(extractPushNavigationTarget({ screen: 'AdminVault' }), null);
});
