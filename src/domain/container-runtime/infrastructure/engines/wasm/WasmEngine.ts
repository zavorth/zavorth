/**
 * WasmEngine — WebAssembly backend via worker_threads.
 * Implements IContainerEngine. Runs a Wasm module inside an isolated worker
 * thread. No host isolation beyond the worker; suitable for untrusted
 * compute-only workloads with no filesystem/network access.
 */
import { Worker } from 'worker_threads';
import { logger } from '../../../../../logger.js';
import type {
  ContainerHandle,
  ContainerSpec,
  ExecRequest,
  ExecResult,
  EngineCapabilities,
} from '../../../domain/models/index.js';
import type { IContainerEngine } from '../../../domain/ports/IContainerEngine.js';

const WORKER_SOURCE = `
const { parentPort, workerData } = require('worker_threads');

function normalizeReturnValue(value) {
  if (typeof value === 'bigint') return value.toString();
  if (value === undefined || value === null) return '';
  if (typeof value === 'number' || typeof value === 'boolean' || typeof value === 'string') return String(value);
  return JSON.stringify(value);
}

(async () => {
  try {
    const encoded = String(workerData.moduleBase64 || '').trim();
    const base64 = encoded.replace(/^data:application\\/wasm;base64,/i, '').replace(/\\s+/g, '');
    if (!base64) throw new Error('Wasm module empty.');
    const bytes = Buffer.from(base64, 'base64');
    const compiled = await WebAssembly.compile(bytes);
    const instance = await WebAssembly.instantiate(compiled, {});
    const exportsRecord = instance.exports || {};
    const availableFunctions = Object.entries(exportsRecord).filter(([, value]) => typeof value === 'function');
    if (availableFunctions.length === 0) throw new Error('Wasm module has no exported function.');
    const requestedExport = String(workerData.exportName || '').trim();
    const selectedExport = requestedExport || String(availableFunctions[0][0]);
    const exportValue = exportsRecord[selectedExport];
    if (typeof exportValue !== 'function') throw new Error('Wasm export not found: ' + selectedExport);
    const args = Array.isArray(workerData.args) ? workerData.args.map(Number).filter(Number.isFinite) : [];
    const result = exportValue(...args);
    parentPort.postMessage({ ok: true, selectedExport, returnValue: normalizeReturnValue(result) });
  } catch (error) {
    const msg = error instanceof Error ? error.message : String(error);
    parentPort.postMessage({ ok: false, error: msg });
  }
})();
`;

export class WasmEngine implements IContainerEngine {
  public readonly name = 'wasm';
  private readonly instances = new Map<string, { readonly moduleBase64: string; readonly exportName: string | null }>();
  public readonly capabilities: EngineCapabilities = {
    exec: true,
    attach: false,
    snapshot: false,
    desktop: false,
    rootless: true,
  };

  public async isAvailable(): Promise<boolean> {
    // Wasm is available if Node.js supports WebAssembly (always true for modern Node)
    return typeof WebAssembly !== 'undefined';
  }

  public async create(spec: ContainerSpec): Promise<ContainerHandle> {
    const id = `wasm-${Math.random().toString(36).slice(2, 10)}`;
    const moduleBase64 = spec.env?.['WASM_MODULE_BASE64'] ?? '';
    const exportName = spec.env?.['WASM_EXPORT_NAME'] ?? null;

    if (!moduleBase64) {
      throw new Error(
        '[WasmEngine] Container spec must include env.WASM_MODULE_BASE64 for the Wasm module.',
      );
    }

    const handle: ContainerHandle = {
      id,
      engine: 'wasm',
      status: 'running',
      ports: [],
      urls: [],
      createdAt: new Date(),
      expiresAt: spec.ttlMs
        ? new Date(Date.now() + spec.ttlMs)
        : undefined,
    };

    this.instances.set(id, { moduleBase64, exportName });
    logger.info('[WasmEngine] Created Wasm instance', { id, exportName });

    return handle;
  }

  public async exec(
    handle: ContainerHandle,
    request: ExecRequest,
  ): Promise<ExecResult> {
    const startedAt = Date.now();
    const stored = this.instances.get(handle.id);
    const moduleBase64 = request.env?.['WASM_MODULE_BASE64'] ?? stored?.moduleBase64 ?? '';
    const exportName = request.env?.['WASM_EXPORT_NAME'] ?? stored?.exportName ?? (request.command || null);

    if (!moduleBase64) {
      return {
        stdout: '',
        stderr: '[WasmEngine] WASM_MODULE_BASE64 not provided in exec request env.',
        exitCode: -1,
        durationMs: Date.now() - startedAt,
      };
    }

    const args = request.args?.map(Number).filter((n) => Number.isFinite(n)) ?? [];

    try {
      const result = await this.runWasm(moduleBase64, exportName, args, request.timeoutMs);
      return {
        stdout: result.returnValue ?? '',
        stderr: result.ok ? '' : result.error ?? '',
        exitCode: result.ok ? 0 : -1,
        durationMs: Date.now() - startedAt,
      };
    } catch (error: unknown) {
      const msg = error instanceof Error ? error.message : String(error);
      logger.error('[WasmEngine] Exec failed', { id: handle.id, error: msg });
      return {
        stdout: '',
        stderr: msg,
        exitCode: -1,
        durationMs: Date.now() - startedAt,
      };
    }
  }

  public async remove(handle: ContainerHandle): Promise<void> {
    this.instances.delete(handle.id);
    logger.info('[WasmEngine] Removed Wasm instance', { id: handle.id });
  }

  // -------- private helpers --------

  private runWasm(
    moduleBase64: string,
    exportName: string | null,
    args: number[],
    timeoutMs?: number,
  ): Promise<{ ok: boolean; selectedExport?: string; returnValue?: string; error?: string }> {
    return new Promise((resolve) => {
      const worker = new Worker(WORKER_SOURCE, {
        eval: true,
        workerData: { moduleBase64, exportName, args },
      });

      const timeout = setTimeout(() => {
        worker.terminate();
        resolve({
          ok: false,
          error: `Wasm execution timed out after ${timeoutMs ?? 30_000}ms.`,
        });
      }, timeoutMs ?? 30_000);

      worker.on('message', (message: { ok: boolean; selectedExport?: string; returnValue?: string; error?: string }) => {
        clearTimeout(timeout);
        resolve(message);
      });

      worker.on('error', (error: Error) => {
        clearTimeout(timeout);
        resolve({ ok: false, error: error.message });
      });
    });
  }
}
