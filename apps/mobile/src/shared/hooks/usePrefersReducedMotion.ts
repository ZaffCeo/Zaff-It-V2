/**
 * Accessibility: user-level "reduce motion" preference (OS setting).
 * Founder perf rule (2026-12-01): every micro-effect must degrade to a
 * static, crisp state when the user has animations disabled.
 * Uses RN AccessibilityInfo (works native + web) — no runtime deps.
 */
import { useEffect, useState } from 'react';
import { AccessibilityInfo } from 'react-native';

export function usePrefersReducedMotion(): boolean {
  const [reduced, setReduced] = useState(false);

  useEffect(() => {
    let mounted = true;
    const reduceMotionChanged = (v: boolean) => {
      if (mounted) setReduced(v);
    };
    AccessibilityInfo.isReduceMotionEnabled?.()
      .then((v) => {
        if (mounted) setReduced(!!v);
      })
      .catch(() => undefined);
    const sub = AccessibilityInfo.addEventListener?.(
      'reduceMotionChanged',
      reduceMotionChanged,
    );
    return () => {
      mounted = false;
      sub?.remove();
    };
  }, []);

  return reduced;
}
