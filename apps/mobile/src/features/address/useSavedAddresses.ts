/**
 * The customer's addresses, and the two ways to change one from the header.
 *
 * ## Why this is a hook and not three lines in the header
 *
 * Selecting an address is not a header concern: it changes the store's
 * `selectedAddressId`/`selectedAddressLabel`, recomputes the delivery zone from the
 * pin (serviceability is a circle test against `service_zones`, not a city string),
 * and has to behave for a guest who has no addresses at all. That is four
 * decisions. The header should only be able to *draw* the result and call
 * `select`/`useGps`.
 *
 * ## Real rows or nothing
 *
 * `addresses` is read with the same uuid guard the address book uses, because a
 * demo/dev id is not a uuid and would make Postgres throw rather than return empty.
 * A guest gets `[]` — the header then shows "Add New Address" and nothing else. It
 * never invents a "Home, Station Road" for somebody who has not saved one: the
 * reference screenshot has one because that account has one.
 *
 * ## GPS
 *
 * `expo-location` is the only source, and every failure is spoken out loud through
 * `onNotice` rather than silently doing nothing: a permission prompt that is denied
 * is the single most common way this button "does not work", and a button that does
 * nothing is worse than one that explains itself.
 *
 * ## Its weight, stated honestly
 *
 * `expo-location` is ~36 KB of module and the header is on the cold-start path, so
 * it lands in the entry chunk (Metro's web export inlines dynamic imports, so a
 * lazy `await import()` buys nothing today — measured, not assumed). That cost is
 * accounted for in `scripts/verify-export.mjs` next to the feature it pays for,
 * rather than hidden in a route nobody opens.
 */
import { useCallback, useEffect, useState } from 'react';
import * as Location from 'expo-location';
import { isSupabaseConfigured, supabase } from '@/core/api/supabase';
import { useAppStore, type MakranaZoneInfo } from '@/store/useAppStore';
import { isMakranaServiceable, zoneForPoint } from '@/shared/utils/serviceability';
import { confirmPermissionDisclosure } from '@/shared/utils/permissionDisclosure';
import type { SavedAddress } from './addressTypes';
import { formatAddressLabel } from './addressLabel';

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/** The columns the header actually prints — not the whole row. */
const COLUMNS = 'id, label, line1, city, pincode, lat, lng, is_default';

export interface SavedAddressSummary {
  id: string;
  label: string;
  line1: string;
  city: string;
  pincode: string;
  lat: number;
  lng: number;
  isDefault: boolean;
}

function toSummary(row: SavedAddress | SavedAddressSummary): SavedAddressSummary {
  return {
    id: row.id,
    label: row.label,
    line1: row.line1,
    city: row.city,
    pincode: row.pincode ?? '',
    lat: Number(row.lat),
    lng: Number(row.lng),
    isDefault: 'isDefault' in row ? row.isDefault : Boolean((row as SavedAddress).is_default),
  };
}

/** The zone a point belongs to, as the store's shape. Null when outside every zone. */
export function zoneForAddress(
  address: { city: string; pincode: string; lat: number; lng: number },
  current: MakranaZoneInfo,
): MakranaZoneInfo | null {
  const serviceable = isMakranaServiceable(address);
  if (!serviceable) return { ...current, city: address.city, serviceable: false };

  const zone = zoneForPoint(address.lat, address.lng);
  if (!zone) return { ...current, city: address.city, serviceable: false };

  return {
    ...current,
    id: zone.code,
    name: zone.name,
    city: address.city || current.city,
    serviceable: true,
    baseDeliveryFeePaise: zone.baseDeliveryFeePaise,
    freeDeliveryThresholdPaise: zone.freeDeliveryThresholdPaise,
    formattedAddress: `${address.city}`,
  };
}

export interface UseSavedAddresses {
  addresses: SavedAddressSummary[];
  loading: boolean;
  /** Selects a saved address: store label + zone, so the whole app follows. */
  select: (address: SavedAddressSummary) => void;
  /** Resolves the device's position and uses it. Returns a notice when it cannot. */
  useGps: () => Promise<void>;
  usingGps: boolean;
  /** Re-reads the table — the header calls this when the address book closes. */
  reload: () => void;
}

export function useSavedAddresses(notice: (message: string) => void): UseSavedAddresses {
  const userId = useAppStore((state) => state.userId);
  const zone = useAppStore((state) => state.zone);
  const setSelectedAddress = useAppStore((state) => state.setSelectedAddress);
  const setZone = useAppStore((state) => state.setZone);

  const [rows, setRows] = useState<SavedAddressSummary[]>([]);
  const [loading, setLoading] = useState(false);
  const [reloadTick, setReloadTick] = useState(0);
  const [usingGps, setUsingGps] = useState(false);

  useEffect(() => {
    let alive = true;
    if (!isSupabaseConfigured() || userId === null || !UUID.test(userId)) {
      setRows([]);
      return () => {
        alive = false;
      };
    }

    setLoading(true);
    supabase
      .from('addresses')
      .select(COLUMNS)
      .eq('user_id', userId)
      .order('is_default', { ascending: false })
      .order('created_at', { ascending: false })
      .then(
        ({ data, error }) => {
          if (!alive) return;
          setRows(error ? [] : ((data ?? []) as SavedAddress[]).map(toSummary));
          setLoading(false);
        },
        () => {
          /*
           * The rejection handler, as `then`'s second argument: a Supabase query builder is
           * a `PromiseLike`, so it has `then` and no `catch`.
           *
           * A rejected read used to leave `loading` true, which put the address menu's
           * spinner in place of the rows and kept it there — the menu looked like it was
           * fetching forever. Error or rejection, the honest end state is the same: no
           * rows, not loading, and "Add New Address" still reachable.
           */
          if (!alive) return;
          setRows([]);
          setLoading(false);
        },
      );

    return () => {
      alive = false;
    };
  }, [userId, reloadTick]);

  const select = useCallback(
    (address: SavedAddressSummary) => {
      const label = formatAddressLabel(address);
      setSelectedAddress(address.id, label);
      const next = zoneForAddress(address, zone);
      if (next) setZone(next);
    },
    [setSelectedAddress, setZone, zone],
  );

  const useGps = useCallback(async () => {
    setUsingGps(true);
    try {
      const existing = await Location.getForegroundPermissionsAsync();
      let permission = existing;
      if (!existing.granted) {
        const ok = await confirmPermissionDisclosure(
          'location_customer',
          useAppStore.getState().language,
        );
        if (!ok) {
          notice('LOCATION_DENIED');
          return;
        }
        permission = await Location.requestForegroundPermissionsAsync();
      }
      if (!permission.granted) {
        notice('LOCATION_DENIED');
        return;
      }

      const position = await Location.getCurrentPositionAsync({
        accuracy: Location.Accuracy.Balanced,
      });
      const lat = Number(position.coords.latitude.toFixed(6));
      const lng = Number(position.coords.longitude.toFixed(6));

      /* Reverse geocoding exists on device but not on web; when it fails the label
         falls back to coordinates we actually have rather than to a street name we
         would be inventing. */
      let line1 = '';
      try {
        const [place] = await Location.reverseGeocodeAsync({ latitude: lat, longitude: lng });
        line1 = [place?.street, place?.district ?? place?.subregion]
          .filter((part): part is string => Boolean(part && part.trim()))
          .join(', ');
      } catch {
        line1 = '';
      }

      const city = 'Makrana';
      const zoneInfo = zoneForAddress({ city, pincode: '', lat, lng }, zone);
      const label = line1 ? `GPS • ${line1}` : `GPS • ${lat.toFixed(4)}, ${lng.toFixed(4)}`;

      setSelectedAddress(null, label);
      if (zoneInfo) setZone(zoneInfo);

      if (!zoneInfo?.serviceable) notice('LOCATION_OUTSIDE');
    } catch {
      notice('LOCATION_FAILED');
    } finally {
      setUsingGps(false);
    }
  }, [notice, setSelectedAddress, setZone, zone]);

  const reload = useCallback(() => setReloadTick((tick) => tick + 1), []);

  return {
    addresses: rows,
    loading,
    select,
    useGps,
    usingGps,
    reload,
  };
}

/** Exported for the "which one is chosen" tick in the menu. */
export const isActiveAddress = (address: SavedAddressSummary, selectedId: string | null) =>
  selectedId !== null && address.id === selectedId;
