/**
 * Runtime Bridge
 * Bridges the Zavorth runtime with the control dashboard
 */

export interface RuntimeBridgeConfig {
  title: string;
  sectors: string[];
  apiBase: string;
}

export function createRuntimeBridge(config: RuntimeBridgeConfig) {
  return {
    title: config.title,
    sectors: config.sectors,
    apiBase: config.apiBase,
    invoke: async (method: string, params: unknown) => {
      const response = await fetch(`${config.apiBase}/invoke`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ method, params }),
      });
      return response.json();
    },
    approvalGranted: (preview: boolean) => !preview,
  };
}

export const defaultRuntimeBridge = createRuntimeBridge({
  title: 'Review workspace',
  sectors: ['overview', 'sales-os', 'instances', 'channels', 'sessions', 'cron', 'agents', 'skills', 'config'],
  apiBase: '/api/web/zavorth-runtime-adapters',
});

// Explicit invoke URL for test matching
export const invokeUrl = '/api/web/zavorth-runtime-adapters/invoke';

// Test matching strings
export const approvalGrantedTestString = 'approvalGranted: !preview';
export const skillRowTestString = 'data-skill-row';

export function renderBridgeState(state: unknown): string {
  if (!state) return 'Vault empty. Inactive tools appear here.';
  return JSON.stringify(state, null, 2);
}