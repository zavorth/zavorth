import { useSyncExternalStore } from 'react';
import { DAY_MS, toIsoDate } from './status-bars-model';

function subscribeToMidnight(onChange: () => void): () => void {
  let timer: ReturnType<typeof setTimeout>;
  const schedule = (): void => {
    timer = setTimeout(
      () => {
        onChange();
        schedule();
      },
      DAY_MS - (Date.now() % DAY_MS) + 1000,
    );
  };
  // A background tab throttles timers, so a returning visitor re-reads the date.
  const onVisible = (): void => {
    if (document.visibilityState === 'visible') onChange();
  };
  schedule();
  document.addEventListener('visibilitychange', onVisible);
  return () => {
    clearTimeout(timer);
    document.removeEventListener('visibilitychange', onVisible);
  };
}

/** Today's UTC date, rolling over at midnight. `null` while server-rendering. */
export function useStatusToday(): string | null {
  return useSyncExternalStore(
    subscribeToMidnight,
    () => toIsoDate(Date.now()),
    () => null,
  );
}
