/**
 * Opening Zaffy with a prompt already in the box.
 *
 * Three taps on the home screen wanted it (the mascot, a shelf header, the empty
 * state), each with three lines of `navigation.navigate('ZaffyChat', ...)`. The
 * route name is a string that TypeScript cannot check across files, so it lives
 * here once: rename the route and this is the single place that fails.
 */
import { useCallback } from 'react';

type ZaffyNav = { navigate: (route: 'ZaffyChat', params: { initialQuery?: string }) => void };

export function useZaffyPrompt(navigation: ZaffyNav): (prompt: string) => void {
  return useCallback(
    (prompt: string) => {
      navigation.navigate('ZaffyChat', { initialQuery: prompt || undefined });
    },
    [navigation],
  );
}
