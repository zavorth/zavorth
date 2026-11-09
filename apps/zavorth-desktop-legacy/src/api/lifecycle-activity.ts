import { zavorthClient } from './client';
import type { LifecycleActivityData } from '../app/settings/usage-activity/lifecycle-types';

export async function fetchLifecycleActivity(): Promise<LifecycleActivityData | null> {
  try {
    if (typeof window !== 'undefined' && Boolean(window.zavorthDesktop)) {
      const response = await zavorthClient<{ ok: boolean; data: LifecycleActivityData }>({
        path: '/api/v1/lifecycle/activity',
        method: 'GET'
      });
      if (response && response.ok && response.data) {
        return response.data;
      }
    }

    if (typeof fetch === 'function') {
      const res = await fetch('/api/v1/lifecycle/activity');
      if (res.ok) {
        const json = await res.json() as { ok?: boolean; data?: LifecycleActivityData };
        if (json && json.ok && json.data) {
          return json.data;
        }
      }
    }
  } catch {
    // Graceful offline fallback handled by the caller
  }
  return null;
}
