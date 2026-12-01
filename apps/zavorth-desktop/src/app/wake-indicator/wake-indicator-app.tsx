import './wake-indicator.css';

import { useEffect, useState } from 'react';
import { getSurfaceDesktopApi } from '../surface-bridge';
import type { WakeIndicatorState } from './wake-indicator-state';

export function WakeIndicatorApp() {
  const [state, setState] = useState<WakeIndicatorState>('hidden');

  useEffect(() => {
    const api = getSurfaceDesktopApi()?.wakeIndicator;
    let mounted = true;
    let receivedLiveState = false;

    const unsubscribe = api?.onState?.((next: WakeIndicatorState) => {
      if (mounted) {
        receivedLiveState = true;
        setState(next);
      }
    });

    void api
      ?.getState?.()
      .then((next: WakeIndicatorState) => {
        if (mounted && !receivedLiveState) {
          setState(next);
        }
      })
      .catch(() => undefined);

    return () => {
      mounted = false;
      unsubscribe?.();
    };
  }, []);

  return (
    <main aria-hidden className="wake-indicator-surface" data-state={state}>
      <div className="wake-indicator-light" />
    </main>
  );
}
