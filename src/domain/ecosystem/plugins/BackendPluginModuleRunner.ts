import path from 'node:path';
import { pathToFileURL } from 'node:url';
import vm from 'node:vm';
import type {
  PluginDisposer,
  PluginFiberContext,
  ZavorthPluginKernel,
} from './ZavorthPluginKernel.js';
import {
  validatePluginBundleDirectory,
  type PluginBundleValidationResult,
} from './PluginBundleValidator.js';
import type { ZavorthUnifiedPluginManifest } from './ZavorthPluginManifestContract.js';
import { executeBackendPluginInWorkerSandbox } from './IsolatedBackendPluginSandbox.js';

export type BackendPluginApplyFn = (
  ctx: PluginFiberContext,
) => void | PluginDisposer | Promise<void | PluginDisposer>;

interface RawPluginModuleShape {
  readonly apply?: unknown;
  readonly activate?: unknown;
  readonly default?: unknown;
}

let moduleReloadCounter = 0;

function extractPluginApplyFn(mod: RawPluginModuleShape): BackendPluginApplyFn | null {
  if (typeof mod.apply === 'function') {
    return mod.apply as BackendPluginApplyFn;
  }
  if (typeof mod.activate === 'function') {
    return mod.activate as BackendPluginApplyFn;
  }
  if (typeof mod.default === 'function') {
    return mod.default as BackendPluginApplyFn;
  }
  if (mod.default && typeof mod.default === 'object') {
    const nested = mod.default as RawPluginModuleShape;
    if (typeof nested.apply === 'function') {
      return nested.apply as BackendPluginApplyFn;
    }
    if (typeof nested.activate === 'function') {
      return nested.activate as BackendPluginApplyFn;
    }
  }
  return null;
}

type PluginModuleImporter = (specifier: string) => Promise<RawPluginModuleShape>;

/**
 * Dynamic import kept outside the CommonJS transform: backend plugin entries
 * are ESM files (usually `.mjs`), and the cache-busting query must reach
 * Node's ESM loader intact. A literal `import()` is down-levelled to
 * `require()` by the test transform, which then treats `?v=...` as part of
 * the filename.
 *
 * Jest additionally caches ESM modules by file path and ignores the query, so
 * a hot-reload would return the previous module. Its runtime runs under
 * `--experimental-vm-modules`, where the main-context loader keeps native URL
 * semantics (query included). Production keeps the plain native import.
 */
function createPluginModuleImporter(): PluginModuleImporter {
  if (process.env.JEST_WORKER_ID === undefined) {
    return new Function('specifier', 'return import(specifier);') as PluginModuleImporter;
  }
  const script = new vm.Script('(specifier) => import(specifier)', {
    filename: 'backend-plugin-module-importer.js',
    importModuleDynamically: vm.constants.USE_MAIN_CONTEXT_DEFAULT_LOADER,
  });
  return script.runInThisContext() as PluginModuleImporter;
}

const importPluginModule = createPluginModuleImporter();

/**
 * Dynamically imports a validated backend plugin entry module with cache-busting
 * so hot-reloading an edited plugin loads the updated ESM module cleanly.
 */
export async function loadBackendPluginModule(
  entryFilePath: string,
  cacheBustToken = `${Date.now()}-${++moduleReloadCounter}`,
): Promise<BackendPluginApplyFn> {
  const fileUrl = pathToFileURL(path.resolve(entryFilePath));
  fileUrl.searchParams.set('v', cacheBustToken);
  const imported = await importPluginModule(fileUrl.href);
  const applyFn = extractPluginApplyFn(imported);
  if (!applyFn) {
    throw new Error(
      `Backend plugin entry "${entryFilePath}" must export apply(ctx), activate(ctx), or a default function.`,
    );
  }
  return applyFn;
}

export interface ValidatedDiskPluginMountResult {
  readonly ok: boolean;
  readonly kernelId: string;
  readonly validation: PluginBundleValidationResult;
  readonly dispose?: () => void;
}

function buildKernelDefinitionFromValidatedBundle(
  pluginDir: string,
  manifest: ZavorthUnifiedPluginManifest,
  cacheBustToken: string,
  kernel: ZavorthPluginKernel,
) {
  const kernelId = `zavorth.plugin.${manifest.id}`;
  const backendEntry = manifest.backend?.entry
    ? path.resolve(pluginDir, manifest.backend.entry)
    : null;

  return {
    id: kernelId,
    name: manifest.name,
    version: manifest.version,
    permissions: ['service.provide', ...manifest.permissions],
    apply: async (ctx: PluginFiberContext) => {
      ctx.provide(`plugin.manifest.${manifest.id}`, manifest);
      if (backendEntry) {
        if (manifest.backend?.isolation === 'worker') {
          const workerResult = await executeBackendPluginInWorkerSandbox({
            entryFilePath: backendEntry,
            pluginId: manifest.id,
            permissions: manifest.permissions,
            kernel,
          });
          if (!workerResult.ok) {
            throw new Error(workerResult.error ?? `Worker sandbox execution failed for "${manifest.id}".`);
          }
          ctx.provide(`plugin.worker.${manifest.id}`, {
            isolated: true,
            providedServices: workerResult.providedServices,
          });
          return;
        }
        const applyFn = await loadBackendPluginModule(backendEntry, cacheBustToken);
        const maybeDisposer = await applyFn(ctx);
        if (typeof maybeDisposer === 'function') {
          ctx.effect(maybeDisposer);
        }
      }
    },
  };
}

/**
 * Validates a plugin bundle directory and mounts it (including real backend JS/ESM execution)
 * into ZavorthPluginKernel with capability isolation and LIFO disposal.
 */
export function mountValidatedDiskPlugin(
  pluginDir: string,
  kernel: ZavorthPluginKernel,
): ValidatedDiskPluginMountResult {
  const validation = validatePluginBundleDirectory(pluginDir);
  if (!validation.valid || !validation.manifest) {
    const fallbackId = `zavorth.plugin.${path.basename(pluginDir)}`;
    return {
      ok: false,
      kernelId: fallbackId,
      validation,
    };
  }

  const cacheToken = `${Date.now()}-${++moduleReloadCounter}`;
  const definition = buildKernelDefinitionFromValidatedBundle(
    pluginDir,
    validation.manifest,
    cacheToken,
    kernel,
  );
  const dispose = kernel.register(definition);
  return {
    ok: true,
    kernelId: definition.id,
    validation,
    dispose,
  };
}

/**
 * Re-validates a disk plugin and hot-reloads its backend entry module inside ZavorthPluginKernel.
 */
export function reloadDiskPluginFromDisk(
  pluginDir: string,
  kernel: ZavorthPluginKernel,
): ValidatedDiskPluginMountResult {
  const validation = validatePluginBundleDirectory(pluginDir);
  if (!validation.valid || !validation.manifest) {
    const fallbackId = `zavorth.plugin.${path.basename(pluginDir)}`;
    return {
      ok: false,
      kernelId: fallbackId,
      validation,
    };
  }

  const cacheToken = `${Date.now()}-${++moduleReloadCounter}`;
  const definition = buildKernelDefinitionFromValidatedBundle(
    pluginDir,
    validation.manifest,
    cacheToken,
    kernel,
  );
  const existingState = kernel.getPluginState(definition.id);
  if (existingState === null) {
    const dispose = kernel.register(definition);
    return { ok: true, kernelId: definition.id, validation, dispose };
  }

  kernel.reload(definition.id, definition);
  return {
    ok: true,
    kernelId: definition.id,
    validation,
  };
}

/**
 * Deterministic async variant that preloads the validated backend ESM module
 * before registering it on ZavorthPluginKernel so services are available immediately on return.
 */
export async function mountValidatedDiskPluginAsync(
  pluginDir: string,
  kernel: ZavorthPluginKernel,
): Promise<ValidatedDiskPluginMountResult> {
  const validation = validatePluginBundleDirectory(pluginDir);
  if (!validation.valid || !validation.manifest) {
    return {
      ok: false,
      kernelId: `zavorth.plugin.${path.basename(pluginDir)}`,
      validation,
    };
  }

  const manifest = validation.manifest;
  const kernelId = `zavorth.plugin.${manifest.id}`;
  const cacheToken = `${Date.now()}-${++moduleReloadCounter}`;
  if (manifest.backend?.entry && manifest.backend.isolation === 'worker') {
    const workerEntry = path.resolve(pluginDir, manifest.backend.entry);
    const workerResult = await executeBackendPluginInWorkerSandbox({
      entryFilePath: workerEntry,
      pluginId: manifest.id,
      permissions: manifest.permissions,
      kernel,
    });
    const dispose = kernel.register({
      id: kernelId,
      name: manifest.name,
      version: manifest.version,
      permissions: ['service.provide', ...manifest.permissions],
      apply: (ctx) => {
        ctx.provide(`plugin.manifest.${manifest.id}`, manifest);
        if (!workerResult.ok) {
          throw new Error(workerResult.error ?? `Worker sandbox execution failed for "${manifest.id}".`);
        }
        ctx.provide(`plugin.worker.${manifest.id}`, {
          isolated: true,
          providedServices: workerResult.providedServices,
        });
      },
    });
    return { ok: workerResult.ok, kernelId, validation, dispose };
  }

  const applyFn = manifest.backend?.entry
    ? await loadBackendPluginModule(path.resolve(pluginDir, manifest.backend.entry), cacheToken)
    : null;

  const dispose = kernel.register({
    id: kernelId,
    name: manifest.name,
    version: manifest.version,
    permissions: ['service.provide', ...manifest.permissions],
    apply: (ctx) => {
      ctx.provide(`plugin.manifest.${manifest.id}`, manifest);
      if (applyFn) {
        const res = applyFn(ctx);
        if (res && typeof (res as Promise<unknown>).then === 'function') {
          return (res as Promise<PluginDisposer | void>).then((disposer) => {
            if (typeof disposer === 'function') {
              ctx.effect(disposer);
            }
          });
        }
        if (typeof res === 'function') {
          ctx.effect(res);
        }
      }
      return undefined;
    },
  });

  return { ok: true, kernelId, validation, dispose };
}

/**
 * Deterministic async hot-reload: re-validates the bundle, loads the updated ESM module
 * with a fresh cache-busting query token, and calls `kernel.reload(...)`.
 */
export async function reloadDiskPluginFromDiskAsync(
  pluginDir: string,
  kernel: ZavorthPluginKernel,
): Promise<ValidatedDiskPluginMountResult> {
  const validation = validatePluginBundleDirectory(pluginDir);
  if (!validation.valid || !validation.manifest) {
    return {
      ok: false,
      kernelId: `zavorth.plugin.${path.basename(pluginDir)}`,
      validation,
    };
  }

  const manifest = validation.manifest;
  const kernelId = `zavorth.plugin.${manifest.id}`;
  if (kernel.getPluginState(kernelId) === null) {
    return mountValidatedDiskPluginAsync(pluginDir, kernel);
  }

  const cacheToken = `${Date.now()}-${++moduleReloadCounter}`;
  const applyFn = manifest.backend?.entry
    ? await loadBackendPluginModule(path.resolve(pluginDir, manifest.backend.entry), cacheToken)
    : null;

  kernel.reload(kernelId, {
    id: kernelId,
    name: manifest.name,
    version: manifest.version,
    permissions: ['service.provide', ...manifest.permissions],
    apply: (ctx) => {
      ctx.provide(`plugin.manifest.${manifest.id}`, manifest);
      if (applyFn) {
        const res = applyFn(ctx);
        if (res && typeof (res as Promise<unknown>).then === 'function') {
          return (res as Promise<PluginDisposer | void>).then((disposer) => {
            if (typeof disposer === 'function') {
              ctx.effect(disposer);
            }
          });
        }
        if (typeof res === 'function') {
          ctx.effect(res);
        }
      }
      return undefined;
    },
  });

  return { ok: true, kernelId, validation };
}
