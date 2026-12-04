/**
 * Admin ops-board vocabulary — shared by AdminOpsBoardScreen and useOpsBoard.
 * Lives here so the hook does not import from screens/ (arch guard: cycle).
 */
export type AdminLoadState = 'ready' | 'loading' | 'empty' | 'error';
export type ExceptionSeverity = 'critical' | 'warning';

export interface OrderExceptionItem {
  id: string;
  orderCode: string;
  type: 'SLA_BREACH' | 'RIDER_UNASSIGNED' | 'MERCHANT_REJECT' | 'COD_DISCREPANCY';
  severity: ExceptionSeverity;
  locality: string;
  elapsedMinutes: number;
  summary: string;
}

export interface MakranaZoneRules {
  zoneName: string;
  centerLat: string;
  centerLng: string;
  serviceRadiusKm: string;
  etaMinMinutes: string;
  etaMaxMinutes: string;
  baseDeliveryFeePaise: string;
  freeDeliveryThresholdPaise: string;
  surgeMultiplier: string;
}

export interface DarkStoreReadiness {
  currentDailyOrders: number;
  targetDailyOrders: number; // 500 orders/day trigger
  activeMerchantsCount: number;
  activeRidersCount: number;
  enableDarkStore: boolean;
  enableP1Verticals: boolean;
}

