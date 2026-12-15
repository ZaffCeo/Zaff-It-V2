/**
 * Rider application — how somebody becomes a rider, from inside the rider app.
 *
 * ## The hole this fills
 *
 * Until now the rider app had one gate: `role === 'rider'`. Anyone without the
 * role got `LoginOtpScreen` — the sign-in screen — while already signed in. A
 * rider who had just downloaded the APK could type their number, get an OTP, sign
 * in, and land back on the same screen for ever. There was no "you are not a
 * rider", no way to apply, and no way out except uninstalling.
 *
 * ## Where the truth lives
 *
 * Approving a `verification_requests` row of kind `rider` grants the `rider` role
 * — `admin_decide_verification` does the insert into `user_roles`, so nothing here
 * grants anything. This hook only *asks*: one pending request per person per kind,
 * `my_verification_requests()` reads the decision back, and the app refreshes
 * `my_roles()` once the admin has decided.
 *
 * ## What is not collected
 *
 * No Aadhaar, no PAN, no full licence number. `submit_verification_request`
 * strips those keys defensively, and the form does not offer them: DPDP says do
 * not store document numbers you do not need, and a pilot with three riders needs
 * a name, a phone and a vehicle. The DL is captured as its **last four
 * characters** — enough for an admin to match a document held offline, useless to
 * a leak.
 */
import { useCallback, useEffect, useRef, useState } from 'react';

import { isSupabaseConfigured, supabase } from '@/core/api/supabase';

export type RiderApplicationStatus = 'none' | 'pending' | 'approved' | 'rejected';
export type RiderApplicationLoad = 'loading' | 'ready' | 'error' | 'offline';

export interface RiderApplication {
  status: RiderApplicationStatus;
  reviewNote: string | null;
  submittedAt: string | null;
}

export type SubmitError = 'name' | 'phone' | 'already_pending' | 'offline' | 'auth' | 'generic';

export interface RiderApplicationState extends RiderApplication {
  load: RiderApplicationLoad;
  submit: (input: {
    name: string;
    vehicleNumber?: string;
    dlLast4?: string;
    city?: string;
  }) => Promise<SubmitError | null>;
  refresh: () => Promise<void>;
}

const EMPTY: RiderApplication = { status: 'none', reviewNote: null, submittedAt: null };

type VerificationRow = {
  id: string;
  kind: string;
  status: string;
  review_note: string | null;
  submitted_at: string | null;
  reviewed_at: string | null;
};

/** Admin vocabulary → the four states this screen renders. */
function toStatus(row: VerificationRow | undefined): RiderApplicationStatus {
  if (!row) return 'none';
  switch (row.status) {
    case 'approved':
    case 'verified':
      return 'approved';
    case 'rejected':
      return 'rejected';
    default:
      // pending / submitted / in_review all mean the same thing to a rider: wait.
      return 'pending';
  }
}

export function useRiderApplication(enabled = true): RiderApplicationState {
  const [application, setApplication] = useState<RiderApplication>(EMPTY);
  const [load, setLoad] = useState<RiderApplicationLoad>('loading');
  const mounted = useRef(true);

  useEffect(() => {
    mounted.current = true;
    return () => {
      mounted.current = false;
    };
  }, []);

  const fetchLatest = useCallback(async () => {
    if (!isSupabaseConfigured()) {
      setApplication(EMPTY);
      setLoad('offline');
      return;
    }
    try {
      const { data, error } = await supabase.rpc('my_verification_requests');
      if (error) throw new Error(error.message);
      const rows = (Array.isArray(data) ? data : []) as VerificationRow[];
      const mine = rows.filter((r) => r?.kind === 'rider');
      /*
       * Newest first. `my_verification_requests` already orders by `created_at
       * DESC`, but sorting here means a server-side ordering change cannot make
       * a rejected application from last year shadow the pending one.
       */
      mine.sort((a, b) => String(b.submitted_at ?? '').localeCompare(String(a.submitted_at ?? '')));
      const latest = mine[0];
      if (!mounted.current) return;
      setApplication({
        status: toStatus(latest),
        reviewNote: latest?.review_note ?? null,
        submittedAt: latest?.submitted_at ?? null,
      });
      setLoad('ready');
    } catch (err) {
      if (!mounted.current) return;
      const message = err instanceof Error ? err.message : '';
      /*
       * A signed-out caller is not an error state to shout about — the gate above
       * shows the login screen in that case. Everything else is surfaced.
       */
      setLoad(/auth|jwt|session/i.test(message) ? 'offline' : 'error');
    }
  }, []);

  useEffect(() => {
    if (!enabled) return;
    void fetchLatest();
  }, [enabled, fetchLatest]);

  const submit = useCallback<RiderApplicationState['submit']>(
    async (input) => {
      const name = input.name.trim();
      if (name.length < 2) return 'name';

      const session = await currentSession();
      if (!session.signedIn) return 'auth';
      if (!session.phone) return 'phone';
      const phone = session.phone;

      if (!isSupabaseConfigured()) return 'offline';

      const payload: Record<string, string> = { city: input.city?.trim() || 'Makrana' };
      const vehicle = input.vehicleNumber?.trim().toUpperCase();
      if (vehicle) payload.vehicle_number = vehicle;
      const dl = input.dlLast4?.trim().toUpperCase();
      if (dl) payload.dl_last4 = dl;

      try {
        const { error } = await supabase.rpc('submit_verification_request', {
          p_kind: 'rider',
          p_display_name: name,
          p_phone: phone,
          p_payload: payload,
          p_note:
            [vehicle ? `Vehicle: ${vehicle}` : null, dl ? `DL ending ${dl}` : null]
              .filter(Boolean)
              .join(' · ') || null,
        });
        if (error) {
          if (/pending/i.test(error.message)) {
            /* Not a failure: the row is already there. Show it, don't shout. */
            await fetchLatest();
            return 'already_pending';
          }
          if (/auth|jwt|session/i.test(error.message)) return 'auth';
          return 'generic';
        }
        await fetchLatest();
        return null;
      } catch {
        return 'offline';
      }
    },
    [fetchLatest],
  );

  const refresh = useCallback(async () => {
    setLoad((prev) => (prev === 'ready' ? prev : 'loading'));
    await fetchLatest();
  }, [fetchLatest]);

  return { ...application, load, submit, refresh };
}

/**
 * The session and the phone the request is filed against.
 *
 * Read from the session, never typed: `submit_verification_request` stores it, and
 * a rider whose application carries a different number than the one they sign in
 * with is a support ticket waiting to happen. `auth.getUser()` is the source of
 * truth; the store's copy is only a cache.
 *
 * "No phone" and "no session" are different failures — an SMS-only pilot can have
 * a session with no phone attached, and telling that person to apply again would
 * be a lie.
 */
async function currentSession(): Promise<{ signedIn: boolean; phone: string | null }> {
  try {
    const { data } = await supabase.auth.getUser();
    if (!data?.user) return { signedIn: false, phone: null };
    const phone = (data.user.phone ?? '').trim();
    return { signedIn: true, phone: phone.length > 0 ? phone : null };
  } catch {
    return { signedIn: false, phone: null };
  }
}
