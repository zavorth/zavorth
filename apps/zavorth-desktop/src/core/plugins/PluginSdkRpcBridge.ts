import { rendererLogger } from '../logging/rendererLogger.js';
export type PluginSdkCapability =
  | 'theme.read'
  | 'session.read'
  | 'workspace.read'
  | 'chat.send'
  | 'surface.navigate'
  | 'ui.toast'
  | 'storage';

export type PluginSdkMethod =
  | 'theme.get'
  | 'session.get'
  | 'workspace.get'
  | 'chat.sendPrompt'
  | 'surface.open'
  | 'ui.toast'
  | 'storage.get'
  | 'storage.set';

export interface PluginSdkRpcRequest {
  readonly type: 'zavorth:plugin:rpc';
  readonly requestId: string;
  readonly method: PluginSdkMethod;
  readonly params?: Readonly<Record<string, unknown>>;
}

export interface PluginSdkRpcResponse {
  readonly type: 'zavorth:plugin:rpc:response';
  readonly requestId: string;
  readonly ok: boolean;
  readonly data?: unknown;
  readonly error?: string;
}

export interface PluginSdkThemeSnapshot {
  readonly mode: 'dark' | 'light';
  readonly background: string;
  readonly foreground: string;
  readonly accent: string;
  readonly modId: string | null;
}

export interface PluginSdkSessionSnapshot {
  readonly sessionId: string;
  readonly title: string;
  readonly messageCount: number;
}

export interface PluginSdkWorkspaceSnapshot {
  readonly id: string;
  readonly name: string;
  readonly path: string | null;
}

export interface PluginSdkHostAdapters {
  readonly getTheme: () => PluginSdkThemeSnapshot;
  readonly getSession: () => PluginSdkSessionSnapshot | null;
  readonly getWorkspace: () => PluginSdkWorkspaceSnapshot | null;
  readonly sendPrompt: (prompt: string) => Promise<void> | void;
  readonly openSurface: (surfaceId: string) => void;
  readonly showToast: (message: string, variant?: 'info' | 'success' | 'error') => void;
  readonly storageGet: (pluginId: string, key: string) => unknown;
  readonly storageSet: (pluginId: string, key: string, value: unknown) => void;
}

const METHOD_REQUIRED_CAPABILITY: Readonly<Record<PluginSdkMethod, PluginSdkCapability>> = {
  'theme.get': 'theme.read',
  'session.get': 'session.read',
  'workspace.get': 'workspace.read',
  'chat.sendPrompt': 'chat.send',
  'surface.open': 'surface.navigate',
  'ui.toast': 'ui.toast',
  'storage.get': 'storage',
  'storage.set': 'storage',
};

export function isPluginSdkRpcRequest(raw: unknown): raw is PluginSdkRpcRequest {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return false;
  const obj = raw as Record<string, unknown>;
  return (
    obj.type === 'zavorth:plugin:rpc' &&
    typeof obj.requestId === 'string' &&
    obj.requestId.length > 0 &&
    typeof obj.method === 'string' &&
    obj.method in METHOD_REQUIRED_CAPABILITY
  );
}

/**
 * Capability-gated RPC dispatcher for sandboxed Desktop UI plugins.
 * Enforces declared permissions fail-closed before calling any host adapter.
 */
export async function handlePluginRpcRequest(
  pluginId: string,
  grantedPermissions: readonly string[],
  request: PluginSdkRpcRequest,
  host: PluginSdkHostAdapters,
): Promise<PluginSdkRpcResponse> {
  const requiredCap = METHOD_REQUIRED_CAPABILITY[request.method];
  const permissionSet = new Set(grantedPermissions);
  const allowed =
    permissionSet.has('*') ||
    permissionSet.has(requiredCap) ||
    // theme.read is safe baseline UI metadata if no permissions array restricts it,
    // unless explicitly strict; require explicit permission or '*' for everything else.
    requiredCap === 'theme.read';

  if (!allowed) {
    return {
      type: 'zavorth:plugin:rpc:response',
      requestId: request.requestId,
      ok: false,
      error: `CAPABILITY_DENIED: Plugin "${pluginId}" lacks permission "${requiredCap}".`,
    };
  }

  try {
    const params = request.params ?? {};
    switch (request.method) {
      case 'theme.get':
        return {
          type: 'zavorth:plugin:rpc:response',
          requestId: request.requestId,
          ok: true,
          data: host.getTheme(),
        };
      case 'session.get':
        return {
          type: 'zavorth:plugin:rpc:response',
          requestId: request.requestId,
          ok: true,
          data: host.getSession(),
        };
      case 'workspace.get':
        return {
          type: 'zavorth:plugin:rpc:response',
          requestId: request.requestId,
          ok: true,
          data: host.getWorkspace(),
        };
      case 'chat.sendPrompt': {
        const prompt = typeof params.prompt === 'string' ? params.prompt.trim() : '';
        if (!prompt) {
          return {
            type: 'zavorth:plugin:rpc:response',
            requestId: request.requestId,
            ok: false,
            error: 'INVALID_PARAMS: prompt must be a non-empty string.',
          };
        }
        await host.sendPrompt(prompt);
        return {
          type: 'zavorth:plugin:rpc:response',
          requestId: request.requestId,
          ok: true,
          data: { dispatched: true },
        };
      }
      case 'surface.open': {
        const surfaceId = typeof params.surfaceId === 'string' ? params.surfaceId.trim() : '';
        if (!surfaceId) {
          return {
            type: 'zavorth:plugin:rpc:response',
            requestId: request.requestId,
            ok: false,
            error: 'INVALID_PARAMS: surfaceId is required.',
          };
        }
        host.openSurface(surfaceId);
        return {
          type: 'zavorth:plugin:rpc:response',
          requestId: request.requestId,
          ok: true,
          data: { opened: surfaceId },
        };
      }
      case 'ui.toast': {
        const message = typeof params.message === 'string' ? params.message.trim() : '';
        if (!message) {
          return {
            type: 'zavorth:plugin:rpc:response',
            requestId: request.requestId,
            ok: false,
            error: 'INVALID_PARAMS: message is required.',
          };
        }
        const variant =
          params.variant === 'success' || params.variant === 'error' ? params.variant : 'info';
        host.showToast(message, variant);
        return {
          type: 'zavorth:plugin:rpc:response',
          requestId: request.requestId,
          ok: true,
          data: { shown: true },
        };
      }
      case 'storage.get': {
        const key = typeof params.key === 'string' ? params.key.trim() : '';
        if (!key) {
          return {
            type: 'zavorth:plugin:rpc:response',
            requestId: request.requestId,
            ok: false,
            error: 'INVALID_PARAMS: key is required.',
          };
        }
        return {
          type: 'zavorth:plugin:rpc:response',
          requestId: request.requestId,
          ok: true,
          data: host.storageGet(pluginId, key),
        };
      }
      case 'storage.set': {
        const key = typeof params.key === 'string' ? params.key.trim() : '';
        if (!key) {
          return {
            type: 'zavorth:plugin:rpc:response',
            requestId: request.requestId,
            ok: false,
            error: 'INVALID_PARAMS: key is required.',
          };
        }
        host.storageSet(pluginId, key, params.value);
        return {
          type: 'zavorth:plugin:rpc:response',
          requestId: request.requestId,
          ok: true,
          data: { saved: true },
        };
      }
    }
  } catch (err: unknown) {
    return {
      type: 'zavorth:plugin:rpc:response',
      requestId: request.requestId,
      ok: false,
      error: err instanceof Error ? err.message : String(err),
    };
  }
}

/**
 * Generates the lightweight client-side SDK script injected into sandboxed plugin iframes
 * so plugins can call `window.zavorth.getTheme()`, `getSession()`, `sendPrompt()`, etc.
 */
export function buildInjectedPluginSdkScript(): string {
  return `<script>
(() => {
  if (window.zavorth) return;
  let seq = 0;
  const pending = new Map();
  const themeListeners = new Set();
  window.addEventListener('message', (event) => {
    const msg = event.data;
    if (!msg || typeof msg !== 'object') return;
    if (msg.type === 'zavorth:plugin:rpc:response' && msg.requestId && pending.has(msg.requestId)) {
      const { resolve, reject } = pending.get(msg.requestId);
      pending.delete(msg.requestId);
      if (msg.ok) resolve(msg.data);
      else reject(new Error(msg.error || 'Plugin RPC failed'));
    } else if (msg.type === 'zavorth:plugin:theme-changed') {
      for (const cb of themeListeners) {
        try { cb(msg.theme); } catch (error) { rendererLogger.warn('[plugin-sdk-bridge] theme listener failed', error); }
      }
    }
  });
  function call(method, params) {
    return new Promise((resolve, reject) => {
      const requestId = 'zv-rpc-' + (++seq);
      pending.set(requestId, { resolve, reject });
      window.parent.postMessage({ type: 'zavorth:plugin:rpc', requestId, method, params: params || {} }, '*');
    });
  }
  window.zavorth = {
    getTheme: () => call('theme.get'),
    onThemeChange: (cb) => { themeListeners.add(cb); return () => themeListeners.delete(cb); },
    getSession: () => call('session.get'),
    getWorkspace: () => call('workspace.get'),
    sendPrompt: (prompt) => call('chat.sendPrompt', { prompt }),
    openSurface: (surfaceId) => call('surface.open', { surfaceId }),
    toast: (message, variant) => call('ui.toast', { message, variant }),
    storage: {
      get: (key) => call('storage.get', { key }),
      set: (key, value) => call('storage.set', { key, value }),
    },
  };
})();
</script>`;
}

export function injectPluginSdkIntoHtml(htmlContent: string): string {
  const sdkScript = buildInjectedPluginSdkScript();
  if (/<head[^>]*>/i.test(htmlContent)) {
    return htmlContent.replace(/<head[^>]*>/i, (match) => `${match}\n${sdkScript}`);
  }
  return `${sdkScript}\n${htmlContent}`;
}
