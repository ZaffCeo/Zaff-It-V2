/**
 * Where the "notify me" list lives between launches: one AsyncStorage key, read
 * once and then held in memory.
 *
 * The debounce is the same reasoning as `stockMemoryStore`: a tap toggles state
 * immediately, and the write follows, so the button never waits on the disk.
 */
import AsyncStorage from '@react-native-async-storage/async-storage';
import { clearAlert, hasAlert, pruneAlerts, setAlert, type RestockAlert } from './restockAlert';

const KEY = 'zaff-restock-alerts-v1';
const WRITE_DEBOUNCE_MS = 600;

let cache: RestockAlert[] | null = null;
let timer: ReturnType<typeof setTimeout> | null = null;

export async function loadAlerts(): Promise<RestockAlert[]> {
  if (cache) return cache;
  try {
    const raw = await AsyncStorage.getItem(KEY);
    const parsed = raw ? (JSON.parse(raw) as RestockAlert[]) : [];
    cache = Array.isArray(parsed) ? pruneAlerts(parsed, Date.now()) : [];
  } catch {
    cache = [];
  }
  return cache;
}

export function isAlerted(productId: string): boolean {
  return hasAlert(cache ?? [], productId, Date.now());
}

function scheduleWrite(next: RestockAlert[]): void {
  cache = next;
  if (timer) clearTimeout(timer);
  timer = setTimeout(() => {
    timer = null;
    void AsyncStorage.setItem(KEY, JSON.stringify(next)).catch(() => undefined);
  }, WRITE_DEBOUNCE_MS);
}

export async function raiseAlert(productId: string, qtyThen: number): Promise<RestockAlert[]> {
  const alerts = await loadAlerts();
  const next = setAlert(alerts, { productId, qtyThen, at: Date.now() }, Date.now());
  scheduleWrite(next);
  return next;
}

export async function dropAlert(productId: string): Promise<RestockAlert[]> {
  const alerts = await loadAlerts();
  const next = clearAlert(alerts, productId, Date.now());
  scheduleWrite(next);
  return next;
}
