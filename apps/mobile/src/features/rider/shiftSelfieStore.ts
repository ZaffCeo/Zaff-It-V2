import AsyncStorage from '@react-native-async-storage/async-storage';

export const SHIFT_SELFIE_STORAGE_KEY = '@zaff_shift_selfie_v1';

export type StoredShiftSelfie = {
  riderId: string;
  dateKey: string;
  timestamp: string;
};

/** Local IST YYYY-MM-DD key so shift verification expires after midnight IST. */
export function getShiftDateKey(nowMs: number = Date.now()): string {
  const ist = new Date(nowMs + 5.5 * 60 * 60 * 1000);
  const y = ist.getUTCFullYear();
  const m = String(ist.getUTCMonth() + 1).padStart(2, '0');
  const d = String(ist.getUTCDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

export function parseShiftSelfieRecord(
  raw: string | null,
  expectedRiderId: string,
  expectedDateKey: string,
): string | null {
  if (!raw || !expectedRiderId || !expectedDateKey) return null;
  try {
    const parsed = JSON.parse(raw) as Partial<StoredShiftSelfie> | null;
    if (!parsed || typeof parsed !== 'object') return null;
    if (parsed.riderId !== expectedRiderId || parsed.dateKey !== expectedDateKey) return null;
    if (typeof parsed.timestamp !== 'string' || parsed.timestamp.trim().length === 0) return null;
    return parsed.timestamp;
  } catch {
    return null;
  }
}

export async function loadTodayShiftSelfie(riderId: string): Promise<string | null> {
  if (!riderId) return null;
  try {
    const raw = await AsyncStorage.getItem(SHIFT_SELFIE_STORAGE_KEY);
    return parseShiftSelfieRecord(raw, riderId, getShiftDateKey());
  } catch {
    return null;
  }
}

export async function saveTodayShiftSelfie(riderId: string, timestamp: string): Promise<void> {
  if (!riderId || !timestamp) return;
  const record: StoredShiftSelfie = {
    riderId,
    dateKey: getShiftDateKey(),
    timestamp,
  };
  await AsyncStorage.setItem(SHIFT_SELFIE_STORAGE_KEY, JSON.stringify(record)).catch(
    () => undefined,
  );
}
