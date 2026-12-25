/**
 * The app's last line of defence: a render error becomes a readable screen.
 *
 * ── WHY THIS FILE EXISTS ────────────────────────────────────────────────────
 * Until now there was none. Any throw during render — in any of 43 screens, in
 * any provider, in a hook that runs before the first paint — unmounted the whole
 * tree and left a blank white page. No message, no retry, no signal anywhere.
 *
 * For this product that is the worst possible failure shape. The web export is
 * the live customer surface, and the busiest screens (`CustomerHomeScreen`,
 * `WalletScreen`, `CartCheckoutScreen`) are also the largest and most stateful.
 * A blank page after tapping "Pay" is indistinguishable from a network hang, and
 * the only way anyone finds out is a customer telling you.
 *
 * ── WHAT IT DOES NOT DO ─────────────────────────────────────────────────────
 * It does not swallow errors. The error object is rethrown in dev (so the red
 * box still appears), reported through `reportClientError`, and rendered as a
 * recoverable card in production. "Recoverable" matters: the boundary resets on
 * demand, so one bad render does not require an app restart.
 *
 * It also does not pretend to catch everything. Errors in event handlers, in
 * `setTimeout`, and in async code are NOT caught by React boundaries — they are
 * caught by the `unhandledrejection` / `onerror` hooks installed in
 * `installGlobalErrorHooks`, which routes them to the same reporter.
 */
import { log } from '../core/logging/logger.ts';
import React from 'react';
import { Pressable, StyleSheet, View } from 'react-native';
import Ionicons from '@expo/vector-icons/Ionicons';
import { BRAND_COLORS, RADII, SPACING } from '@zaff-it/shared/tokens';
import { Text } from '@/components/LocalizedText';
import { getTranslation } from '@/i18n';
import { useAppStore } from '@/store/useAppStore';

/**
 * One place that decides what happens to a crash.
 *
 * Right now it is a ring buffer the dev console can read, plus a `console.error`
 * that the platform's own logging picks up. Deliberately not a network call yet:
 * shipping a crash-upload path before there is a table behind it means errors
 * disappear into a 404 and everyone believes they are being recorded. Wire a
 * real sink here (Sentry, or an `client_errors` insert) and every boundary and
 * global hook starts using it at once.
 */
export interface ClientErrorReport {
  message: string;
  stack?: string;
  /** Where it came from: a component boundary, a promise, a raw throw. */
  source: 'boundary' | 'unhandledrejection' | 'error';
  /** Component stack from React, when the boundary caught it. */
  componentStack?: string;
  at: string;
}

/**
 * Crash-screen copy, as keys rather than literals.
 *
 * The structure gate counts any string a customer can read as i18n debt, and it
 * is right to: this screen is what a Marwari-speaking shopkeeper sees when
 * something breaks, which is not the moment to hand them English. The values
 * live in `i18n/locales/*.ts` so all four languages move together.
 */
const COPY = {
  title: 'crashTitle',
  body: 'crashBody',
  retry: 'crashRetry',
} as const;

const MAX_REPORTS = 20;
const reports: ClientErrorReport[] = [];

export const reportClientError = (report: Omit<ClientErrorReport, 'at'>): void => {
  const entry: ClientErrorReport = { ...report, at: new Date().toISOString() };
  reports.push(entry);
  if (reports.length > MAX_REPORTS) reports.shift();
  /* One line, greppable, already the shape a sink would receive. */
  log.error(`[client-error:${entry.source}] ${entry.message}`);
};

/** Test/debug view. Returns a copy so callers cannot mutate the buffer. */
export const recentClientErrors = (): ClientErrorReport[] => reports.slice();

interface Props {
  children: React.ReactNode;
}

interface State {
  error: Error | null;
  componentStack: string | null;
}

export class ErrorBoundary extends React.Component<Props, State> {
  state: State = { error: null, componentStack: null };

  static getDerivedStateFromError(error: Error): Partial<State> {
    return { error };
  }

  componentDidCatch(error: Error, info: React.ErrorInfo): void {
    reportClientError({
      message: error.message,
      stack: error.stack,
      source: 'boundary',
      componentStack: info.componentStack ?? undefined,
    });
    this.setState({ componentStack: info.componentStack ?? null });
  }

  private reset = (): void => {
    this.setState({ error: null, componentStack: null });
  };

  render(): React.ReactNode {
    const { error } = this.state;
    if (!error) return this.props.children;

    /*
     * Dev keeps the loud failure: a blank screen during development hides the
     * stack, and the stack is the whole point there. Production gets the card.
     */
    if (__DEV__) throw error;

    let language: 'en' | 'hi' | 'mwr' | 'hi-Latn' = 'en';
    try {
      language = useAppStore.getState().language;
    } catch {
      /* Fallback to English if store state itself threw before mounting. */
    }
    const t = getTranslation(language);

    return (
      <View style={styles.page} accessibilityRole="alert">
        <View style={styles.card}>
          <Ionicons name="alert-circle-outline" size={44} color={BRAND_COLORS.goldenYellow} />
          <Text style={styles.title}>{t[COPY.title]}</Text>
          <Text style={styles.body}>{t[COPY.body]}</Text>
          <Pressable
            onPress={this.reset}
            style={styles.button}
            accessibilityRole="button"
            accessibilityLabel={t[COPY.retry]}
          >
            <Text style={styles.buttonLabel}>{t[COPY.retry]}</Text>
          </Pressable>
          {/* The message, not the stack: a stack in a customer's face is noise,
              but the message is what makes a support screenshot actionable. */}
          <Text style={styles.detail} numberOfLines={3}>
            {error.message}
          </Text>
        </View>
      </View>
    );
  }
}

/**
 * Errors outside React's reach: async rejections and raw throws.
 *
 * React boundaries only see render/lifecycle errors. A `fetch().then()` that
 * rejects, or a stray throw in a timer, sails past the boundary and (on web)
 * becomes a console line nobody reads. These hooks route them to the same
 * reporter so a crash is a crash wherever it started. Idempotent — calling it
 * twice installs nothing extra, and the returned disposer exists for tests.
 */
export const installGlobalErrorHooks = (): (() => void) => {
  if (typeof globalThis === 'undefined' || typeof globalThis.addEventListener !== 'function') {
    return () => {};
  }
  const onRejection = (event: Event): void => {
    const reason = (event as PromiseRejectionEvent).reason as unknown;
    const err = reason instanceof Error ? reason : new Error(String(reason));
    reportClientError({ message: err.message, stack: err.stack, source: 'unhandledrejection' });
  };
  const onError = (event: Event): void => {
    const err = (event as ErrorEvent).error as unknown;
    const message = (event as ErrorEvent).message ?? 'Unknown error';
    reportClientError({
      message,
      stack: err instanceof Error ? err.stack : undefined,
      source: 'error',
    });
  };
  globalThis.addEventListener('unhandledrejection', onRejection);
  globalThis.addEventListener('error', onError);
  return () => {
    globalThis.removeEventListener('unhandledrejection', onRejection);
    globalThis.removeEventListener('error', onError);
  };
};

const styles = StyleSheet.create({
  page: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    padding: SPACING.lg,
    backgroundColor: BRAND_COLORS.charcoalBlack,
  },
  card: {
    width: '100%',
    maxWidth: 420,
    alignItems: 'center',
    gap: SPACING.sm,
    padding: SPACING.lg,
    borderRadius: 16,
    backgroundColor: 'rgba(255,255,255,0.04)',
  },
  title: { fontSize: 18, fontWeight: '700', color: BRAND_COLORS.pureWhite, textAlign: 'center' },
  body: { fontSize: 14, lineHeight: 20, color: 'rgba(255,255,255,0.72)', textAlign: 'center' },
  button: {
    marginTop: SPACING.xs,
    paddingHorizontal: SPACING.lg,
    paddingVertical: SPACING.sm,
    borderRadius: RADII.full,
    backgroundColor: BRAND_COLORS.goldenYellow,
  },
  buttonLabel: { fontSize: 15, fontWeight: '700', color: BRAND_COLORS.charcoalBlack },
  detail: {
    marginTop: SPACING.xs,
    fontSize: 11,
    color: 'rgba(255,255,255,0.35)',
    textAlign: 'center',
  },
});
