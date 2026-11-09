import { zavorthClient } from './client';
import type { UsageActivityData } from '../app/settings/usage-activity/types';

export async function fetchUsageActivity(): Promise<UsageActivityData | null> {
  try {
    if (typeof window !== 'undefined' && Boolean(window.zavorthDesktop)) {
      const response = await zavorthClient<{ ok: boolean; data: UsageActivityData }>({
        path: '/api/v1/analytics/usage-activity',
        method: 'GET'
      });
      if (response && response.ok && response.data) {
        return response.data;
      }
    }

    if (typeof fetch === 'function') {
      const res = await fetch('/api/v1/analytics/usage-activity');
      if (res.ok) {
        const json = await res.json() as { ok?: boolean; data?: UsageActivityData };
        if (json && json.ok && json.data) {
          return json.data;
        }
      }
    }
  } catch {
    // Graceful offline fallback handled by caller
  }
  return null;
}
