import { Worker } from 'node:worker_threads';
import { logger } from '../../../../logger.js';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import {
  getSharedZavorthPluginKernel,
  type ZavorthPluginKernel,
} from './ZavorthPluginKernel.js';

export interface WorkerPluginExecutionOptions {
  readonly entryFilePath: string;
  readonly pluginId: string;
  readonly permissions: readonly string[];
  readonly timeoutMs?: number;
  readonly kernel?: ZavorthPluginKernel;
}

export interface WorkerPluginExecutionResult {
  readonly ok: boolean;
  readonly pluginId: string;
  readonly providedServices: readonly string[];
  readonly error?: string;
}

interface WorkerRpcRequestMessage {
  readonly type: 'rpc';
  readonly requestId: number;
  readonly method: 'getService' | 'emit' | 'subscribe';
  readonly serviceKey?: string;
  readonly eventName?: string;
  readonly payload?: unknown;
}

interface WorkerDoneMessage {
  readonly type: 'done';
  readonly ok?: boolean;
  readonly providedServices?: string[];
  readonly error?: string;
}

const WORKER_BOOTSTRAP_CODE = `
const { parentPort, workerData } = require('node:worker_threads');

(async () => {
  const providedServices = [];
  const permissions = new Set(workerData.permissions || []);
  let nextReqId = 1;
  const pendingRpc = new Map();
  const eventListeners = new Map();

  parentPort.on('message', (msg) => {
    if (!msg) return;
    if (msg.type === 'rpc-result') {
      const entry = pendingRpc.get(msg.requestId);
      if (!entry) return;
      pendingRpc.delete(msg.requestId);
      if (msg.ok) {
        entry.resolve(msg.value);
      } else {
        entry.reject(new Error(msg.error || 'Worker RPC failed'));
      }
      return;
    }
    if (msg.type === 'event' && msg.eventName) {
      const bucket = eventListeners.get(msg.eventName);
      if (!bucket) return;
      for (const fn of Array.from(bucket)) {
        try {
          Promise.resolve(fn(msg.payload)).catch((error) => {
            logger.warn('[plugin-sandbox] async event listener failed', { eventName: msg.eventName, error: error instanceof Error ? error.message : String(error) });
          });
        } catch (error) {
          logger.warn('[plugin-sandbox] event listener failed', { eventName: msg.eventName, error: error instanceof Error ? error.message : String(error) });
        }
      }
    }
  });

  function callHostRpc(payload) {
    return new Promise((resolve, reject) => {
      const requestId = nextReqId++;
      pendingRpc.set(requestId, { resolve, reject });
      parentPort.postMessage({ type: 'rpc', requestId, ...payload });
    });
  }

  const ctx = {
    pluginId: workerData.pluginId,
    permissions,
    effect: () => {},
    provide: (key) => {
      if (!permissions.has('*') && !permissions.has('service.provide')) {
        throw new Error('Capability denied: service.provide');
      }
      providedServices.push(String(key));
    },
    getService: (serviceKey) => callHostRpc({ method: 'getService', serviceKey: String(serviceKey) }),
    on: (eventName, handler) => {
      const name = String(eventName);
      let bucket = eventListeners.get(name);
      if (!bucket) {
        bucket = new Set();
        eventListeners.set(name, bucket);
        void callHostRpc({ method: 'subscribe', eventName: name }).catch(() => {});
      }
      bucket.add(handler);
      return () => {
        bucket.delete(handler);
      };
    },
    emit: (eventName, payload) => callHostRpc({ method: 'emit', eventName: String(eventName), payload }),
    extend: () => () => {},
  };

  try {
    const mod = await import(workerData.entryUrl);
    const fn =
      typeof mod.apply === 'function'
        ? mod.apply
        : typeof mod.activate === 'function'
          ? mod.activate
          : typeof mod.default === 'function'
            ? mod.default
            : mod.default && typeof mod.default.apply === 'function'
              ? mod.default.apply
              : null;
    if (!fn) {
      throw new Error('Plugin entry must export apply(ctx), activate(ctx), or default function.');
    }
    await fn(ctx);
    parentPort.postMessage({ type: 'done', ok: true, providedServices });
  } catch (err) {
    parentPort.postMessage({
      type: 'done',
      ok: false,
      providedServices,
      error: err instanceof Error ? err.message : String(err),
    });
  }
})();
`;

/**
 * Executes a backend plugin module inside an isolated Node `worker_threads` Worker
 * with a strict timeout ceiling and a capability-checked bidirectional RPC channel
 * back to the parent ZavorthPluginKernel (`getService`, `emit`, and `on` subscriptions).
 */
export async function executeBackendPluginInWorkerSandbox(
  options: WorkerPluginExecutionOptions,
): Promise<WorkerPluginExecutionResult> {
  const timeoutMs = options.timeoutMs ?? 2_000;
  const kernel = options.kernel ?? getSharedZavorthPluginKernel();
  const effectivePermissions = ['service.provide', ...options.permissions];
  const permissionSet = new Set(effectivePermissions);
  const entryUrl = pathToFileURL(path.resolve(options.entryFilePath)).href;

  return new Promise<WorkerPluginExecutionResult>((resolve) => {
    let settled = false;
    const hostSubscriptions: Array<() => void> = [];
    const worker = new Worker(WORKER_BOOTSTRAP_CODE, {
      eval: true,
      workerData: {
        pluginId: options.pluginId,
        permissions: effectivePermissions,
        entryUrl,
      },
    });

    const cleanupSubscriptions = () => {
      for (const unsub of hostSubscriptions.splice(0)) {
        try {
          unsub();
        } catch (error) { logger.debug('Ignore unsubscribe errors.', error); }
      }
    };

    const finish = (result: WorkerPluginExecutionResult) => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      cleanupSubscriptions();
      void worker.terminate().catch(() => {
        // Ignore terminate errors on already exited worker.
      });
      resolve(result);
    };

    const timer = setTimeout(() => {
      finish({
        ok: false,
        pluginId: options.pluginId,
        providedServices: [],
        error: `WORKER_TIMEOUT_EXCEEDED (${timeoutMs}ms)`,
      });
    }, timeoutMs);

    const hasCapability = (cap: string): boolean =>
      permissionSet.has('*') || permissionSet.has(cap);

    worker.on('message', (raw: WorkerRpcRequestMessage | WorkerDoneMessage | null) => {
      if (!raw || typeof raw !== 'object') return;

      if (raw.type === 'rpc') {
        const requestId = raw.requestId;
        if (raw.method === 'getService') {
          if (!hasCapability('service.consume')) {
            worker.postMessage({
              type: 'rpc-result',
              requestId,
              ok: false,
              error: `Plugin "${options.pluginId}" lacks required capability "service.consume".`,
            });
            return;
          }
          const value = raw.serviceKey ? kernel.getService(raw.serviceKey) : undefined;
          try {
            worker.postMessage({ type: 'rpc-result', requestId, ok: true, value });
          } catch (cloneErr) {
            worker.postMessage({
              type: 'rpc-result',
              requestId,
              ok: false,
              error: `Service "${raw.serviceKey ?? ''}" is not cloneable across worker boundary: ${
                cloneErr instanceof Error ? cloneErr.message : String(cloneErr)
              }`,
            });
          }
          return;
        }

        if (raw.method === 'emit') {
          if (!hasCapability('event.emit')) {
            worker.postMessage({
              type: 'rpc-result',
              requestId,
              ok: false,
              error: `Plugin "${options.pluginId}" lacks required capability "event.emit".`,
            });
            return;
          }
          if (raw.eventName) {
            kernel.emit(raw.eventName, raw.payload);
          }
          worker.postMessage({ type: 'rpc-result', requestId, ok: true, value: undefined });
          return;
        }

        if (raw.method === 'subscribe') {
          if (raw.eventName) {
            const eventName = raw.eventName;
            const unsub = kernel.register({
              id: `zavorth.worker-sub.${options.pluginId}.${eventName}.${requestId}`,
              name: `Worker Subscription (${eventName})`,
              version: '1.0.0',
              permissions: [],
              apply: (subCtx) => {
                subCtx.on(eventName, (payload) => {
                  if (settled) return;
                  try {
                    worker.postMessage({ type: 'event', eventName, payload });
                  } catch (error) { logger.debug('Ignore postMessage errors for closed worker.', error); }
                });
              },
            });
            hostSubscriptions.push(unsub);
          }
          worker.postMessage({ type: 'rpc-result', requestId, ok: true, value: true });
          return;
        }
        return;
      }

      if (raw.type === 'done') {
        finish({
          ok: raw.ok === true,
          pluginId: options.pluginId,
          providedServices: Array.isArray(raw.providedServices) ? raw.providedServices : [],
          ...(raw.error ? { error: raw.error } : {}),
        });
      }
    });

    worker.once('error', (err) => {
      finish({
        ok: false,
        pluginId: options.pluginId,
        providedServices: [],
        error: err.message,
      });
    });

    worker.once('exit', (code) => {
      if (!settled && code !== 0) {
        finish({
          ok: false,
          pluginId: options.pluginId,
          providedServices: [],
          error: `WORKER_EXITED_WITH_CODE_${code}`,
        });
      }
    });
  });
}
