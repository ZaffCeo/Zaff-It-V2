/**
 * Rider earnings vocabulary and the rules the rider screen needs.
 *
 * ## Where the numbers come from
 *
 * `my_rider_earnings()` (`032_w_rider_payouts_cod.sql`) is the only source: it
 * sums `delivery_tasks.rider_payout_paise` for the signed-in rider, counts today's
 * deliveries, and lists COD cash the rider is still holding. The app does not
 * compute a payout — the payout is decided when the task is priced, and a second
 * implementation in the client would be the first place the two disagree.
 *
 * ## Why the deposit selection is checked here
 *
 * `submit_cod_deposit(p_order_ids, p_amount_paise)` rejects the whole deposit
 * unless the amount equals the server's own sum of the selected orders, exactly.
 * A rider holding ₹1,240 for four orders cannot deposit ₹1,000 and "owe the rest"
 * — the server has no partial state. So the screen may never offer an amount field:
 * it offers a selection, the total is derived, and `depositCheck()` decides whether
 * the tap is allowed before the network is touched.
 *
 * Pure module: no React, no Supabase, so `node --test` can pin the arithmetic.
 */

/** One COD order the rider is carrying cash for. */
export type CodOrder = {
  orderId: string;
  orderNumber: string;
  codPaise: number;
  /** ISO timestamp from `delivery_tasks.delivered_at`; null when unknown. */
  deliveredAt: string | null;
};

export type CodDepositStatus = 'pending' | 'verified' | 'rejected';

/** One submitted cash deposit, as ops sees it. */
export type CodDeposit = {
  id: string;
  status: CodDepositStatus;
  amountPaise: number;
  /** How many COD orders this deposit covers. */
  orders: number;
  depositDate: string | null;
  createdAt: string;
  verifiedAt: string | null;
  note: string | null;
};

export type RiderEarnings = {
  todayPayoutPaise: number;
  todayTasks: number;
  weekPayoutPaise: number;
  totalPayoutPaise: number;
  pendingCodPaise: number;
  codOrders: CodOrder[];
  deposits: CodDeposit[];
  /** True when a COD deposit is past its window — the rider is blocked from new COD. */
  overdueCod: boolean;
};

export type EarningsLoadState = 'loading' | 'ready' | 'empty' | 'error';

export const EMPTY_EARNINGS: RiderEarnings = {
  todayPayoutPaise: 0,
  todayTasks: 0,
  weekPayoutPaise: 0,
  totalPayoutPaise: 0,
  pendingCodPaise: 0,
  codOrders: [],
  deposits: [],
  overdueCod: false,
};

/* ── parsing ──────────────────────────────────────────────────────────────────
 * The payload is `jsonb` built by SQL, so every field arrives as `unknown`. A
 * rider screen that renders `NaN` for a payout is a support ticket, and one that
 * renders a *plausible* wrong number is worse: the rider budgets against it.
 */
const num = (value: unknown): number =>
  typeof value === 'number' && Number.isFinite(value) ? Math.trunc(value) : 0;

const str = (value: unknown): string => (typeof value === 'string' ? value : '');

const strOrNull = (value: unknown): string | null =>
  typeof value === 'string' && value.length > 0 ? value : null;

const asDepositStatus = (value: unknown): CodDepositStatus => {
  switch (value) {
    case 'verified':
    case 'approved':
      return 'verified';
    case 'rejected':
      return 'rejected';
    default:
      // pending / submitted / anything new ops adds: the rider is waiting.
      return 'pending';
  }
};

function parseCodOrder(row: unknown): CodOrder | null {
  if (typeof row !== 'object' || row === null) return null;
  const r = row as Record<string, unknown>;
  const orderId = str(r['order_id']);
  if (orderId === '') return null;
  const codPaise = num(r['cod_paise']);
  return {
    orderId,
    orderNumber: str(r['order_number']) || orderId.slice(0, 8),
    codPaise: Math.max(0, codPaise),
    deliveredAt: strOrNull(r['delivered_at']),
  };
}

function parseDeposit(row: unknown): CodDeposit | null {
  if (typeof row !== 'object' || row === null) return null;
  const r = row as Record<string, unknown>;
  const id = str(r['id']);
  if (id === '') return null;
  return {
    id,
    status: asDepositStatus(r['status']),
    amountPaise: Math.max(0, num(r['amount_paise'])),
    orders: Math.max(0, num(r['orders'])),
    depositDate: strOrNull(r['deposit_date']),
    createdAt: str(r['created_at']),
    verifiedAt: strOrNull(r['verified_at']),
    note: strOrNull(r['note']),
  };
}

/** Reads the RPC payload into the shape the screen renders. Never throws. */
export function parseRiderEarnings(raw: unknown): RiderEarnings {
  if (typeof raw !== 'object' || raw === null) return EMPTY_EARNINGS;
  const r = raw as Record<string, unknown>;

  const codOrders = Array.isArray(r['cod_orders'])
    ? r['cod_orders'].map(parseCodOrder).filter((o): o is CodOrder => o !== null)
    : [];
  const deposits = Array.isArray(r['deposits'])
    ? r['deposits'].map(parseDeposit).filter((d): d is CodDeposit => d !== null)
    : [];

  /* The deposit sum, not the row count, is what the rider must hand over, so the
   * pending figure is recomputed from the orders rather than trusted from the
   * payload — if the two ever disagree, the rider needs the number ops will ask
   * for, and the orders are the itemised truth. */
  const pendingCodPaise = codOrders.reduce((sum, o) => sum + o.codPaise, 0);

  return {
    todayPayoutPaise: num(r['today_payout_paise']),
    todayTasks: num(r['today_tasks']),
    weekPayoutPaise: num(r['week_payout_paise']),
    totalPayoutPaise: num(r['total_payout_paise']),
    pendingCodPaise,
    codOrders,
    deposits,
    overdueCod: r['overdue_cod'] === true,
  };
}

/* ── what the rider can do next ──────────────────────────────────────────────── */

/**
 * Why a deposit tap is blocked. `none` means "nothing selected" — a distinct case
 * from `invalid`, because the screen must not show an error for a state the rider
 * has not tried yet.
 */
export type DepositCheck =
  | { ok: true; amountPaise: number; orderIds: string[] }
  | { ok: false; reason: 'none' | 'invalid'; amountPaise: number };

/**
 * Validates a deposit selection against the orders the rider is holding.
 *
 * Selection is by id, order is preserved, and only orders that are actually in
 * the pending list count — a stale id left in a Set after a refresh cannot be
 * deposited.
 */
export function depositCheck(orders: CodOrder[], selectedIds: Iterable<string>): DepositCheck {
  const selected = new Set(selectedIds);
  const chosen = orders.filter((o) => selected.has(o.orderId));
  const amountPaise = chosen.reduce((sum, o) => sum + o.codPaise, 0);
  if (chosen.length === 0) return { ok: false, reason: 'none', amountPaise: 0 };
  /* A zero-value COD order cannot happen (COD orders carry a total), but if one
   * appeared the server would reject the deposit for an amount mismatch, so it is
   * rejected here with a reason the rider can act on. */
  if (amountPaise <= 0) return { ok: false, reason: 'invalid', amountPaise };
  return { ok: true, amountPaise, orderIds: chosen.map((o) => o.orderId) };
}

/** Cash block state: nothing owed, owed, or owed and late. */
export function codState(e: RiderEarnings): 'none' | 'owed' | 'overdue' {
  if (e.pendingCodPaise <= 0) return 'none';
  return e.overdueCod ? 'overdue' : 'owed';
}

/** Average payout per delivery today; null when there were no deliveries. */
export function perDeliveryPaise(e: RiderEarnings): number | null {
  if (e.todayTasks <= 0) return null;
  return Math.round(e.todayPayoutPaise / e.todayTasks);
}

/** True when there is nothing worth showing a spinner for. */
export function isEmptyEarnings(e: RiderEarnings): boolean {
  return (
    e.todayPayoutPaise === 0 &&
    e.weekPayoutPaise === 0 &&
    e.totalPayoutPaise === 0 &&
    e.codOrders.length === 0 &&
    e.deposits.length === 0
  );
}

/** Deposits a rider is still waiting on, newest first — what ops has not closed yet. */
export function openDeposits(e: RiderEarnings): CodDeposit[] {
  return e.deposits.filter((d) => d.status === 'pending');
}

/**
 * How long a COD deposit has been waiting, in whole days.
 *
 * `deposited_at` is the submit time; a rider who deposited last night should see
 * "yesterday", not a date they have to interpret on a phone at a doorstep.
 */
export function daysWaiting(deposit: CodDeposit, now: number): number {
  const submitted = Date.parse(deposit.createdAt);
  if (Number.isNaN(submitted)) return 0;
  const ms = now - submitted;
  return ms <= 0 ? 0 : Math.floor(ms / 86_400_000);
}

/**
 * The ops-side view of the cash the rider is carrying (`my_cash_position`, 087).
 *
 * ## Why a second read when `my_rider_earnings` already lists COD orders
 *
 * They answer different questions, and only one of them is about the rider's own
 * arithmetic:
 *
 *   `my_rider_earnings().cod_orders`   the orders whose cash the rider holds
 *   `my_cash_position()`               what OPS says, including a **shortfall** —
 *                                      cash the platform expected and did not collect
 *
 * The shortfall is not derivable from the order list: it lives on
 * `shield_cod_collections.status = 'shortfall'` and is decided during reconciliation.
 * Before this read, a rider with ₹200 under review saw a screen that said everything
 * was fine.
 */
export type CashPosition = {
  cashInHandPaise: number;
  openShortfallPaise: number;
  undepositedOrders: number;
  /** Server-authored sentence; kept for logs and a11y, never parsed. */
  message: string;
};

export const EMPTY_CASH_POSITION: CashPosition = {
  cashInHandPaise: 0,
  openShortfallPaise: 0,
  undepositedOrders: 0,
  message: '',
};

const nonNegative = (value: unknown): number => {
  const n = typeof value === 'number' ? value : Number(value);
  if (!Number.isFinite(n) || n < 0) return 0;
  return Math.trunc(n);
};

/**
 * Parse `my_cash_position()`.
 *
 * Anything that is not a well-formed object reads as empty — a failed or absent read
 * must not invent a shortfall. The screen only ever shows this when
 * `openShortfallPaise > 0`, so "unknown" and "nothing owed" are the same thing to the
 * rider, which is the safe direction to be wrong in.
 */
export function parseCashPosition(raw: unknown): CashPosition {
  if (typeof raw !== 'object' || raw === null) return EMPTY_CASH_POSITION;
  const r = raw as Record<string, unknown>;
  return {
    cashInHandPaise: nonNegative(r['cash_in_hand_paise']),
    openShortfallPaise: nonNegative(r['open_shortfall_paise']),
    undepositedOrders: nonNegative(r['undeposited_orders']),
    message: typeof r['message'] === 'string' ? r['message'] : '',
  };
}

/**
 * The shortfall line, or `null` when there is nothing to say.
 *
 * Separate from the parse because the *rule* is what tests should pin: a shortfall of
 * one paisa is still a shortfall; zero is silence; and an unknown read is silence.
 */
export function shortfallNotice(
  position: CashPosition | null | undefined,
): { amountPaise: number } | null {
  if (position === null || position === undefined) return null;
  if (!Number.isFinite(position.openShortfallPaise) || position.openShortfallPaise <= 0) {
    return null;
  }
  return { amountPaise: Math.trunc(position.openShortfallPaise) };
}
