import type {
  UiExtensionDescriptor,
  UiExtensionSlot,
} from '../../../contracts/ui/UiExtensionContract.js';
import {
  type SystemLifecycleBus,
  getSystemLifecycleBus,
} from '../../governance/infrastructure/lifecycle/SystemLifecycleBus.js';
import { logger } from '../../../logger.js';
import { asErrorLike } from '../../../utils/errorLike.js';

/**
 * Obtém built-ins do Node.js (fs, path) em ambientes onde estão disponíveis.
 *
 * No renderer sandboxado do Electron (`contextIsolation + sandbox +
 * nodeIntegration=false`), built-ins do Node não existem nativamente. O arquivo
 * `renderer-shims.js` (injetado via index.html ANTES do bundle do renderer)
 * define `globalThis.require` que retorna shims puros de JS para `node:fs` e
 * `node:path`.
 *
 * No backend Node nativo, `require` está disponível (CommonJS) ou pode ser
 * obtido via `createRequire` (ESM).
 *
 * Usamos resolução em tempo de execução (não `import` estático) porque o
 * Rolldown substituiria `import fs from 'node:fs'` por `{}` em tempo de build
 * no renderer, quebrando dependências que chamam `fs.existsSync` /
 * `path.join` sem guarda de ambiente.
 */
function getNodeBuiltin<T>(name: 'fs' | 'path'): T | null {
  // 1. Renderer com shim: globalThis.require definido por renderer-shims.js
  if (
    typeof globalThis !== 'undefined' &&
    typeof (globalThis as { require?: unknown }).require === 'function'
  ) {
    return (globalThis as { require: (id: string) => unknown }).require(
      `node:${name}`,
    ) as T;
  }

  // 2. Backend Node nativo (CommonJS): require está disponível globalmente
  if (typeof require !== 'undefined' && typeof require === 'function') {
    return require(`node:${name}`) as T;
  }

  // 3. Backend Node nativo (ESM) ou outro ambiente sem require síncrono:
  // não há built-ins disponíveis. Retorna null para chamadores defensivos.
  return null;
}

function getFs() {
  return getNodeBuiltin<typeof import('node:fs')>('fs');
}

function getPath() {
  return getNodeBuiltin<typeof import('node:path')>('path');
}

const isNodeEnvironment =
  typeof process !== 'undefined' &&
  Boolean(process.versions?.node);

export interface UiExtensionRegistryOptions {
  readonly lifecycleBus?: SystemLifecycleBus;
  readonly persistencePath?: string;
}

export class UiExtensionRegistry {
  private static instance: UiExtensionRegistry | null = null;
  private readonly extensions = new Map<string, UiExtensionDescriptor>();
  private readonly lifecycleBus: SystemLifecycleBus;
  private readonly persistencePath: string;

  constructor(options: UiExtensionRegistryOptions = {}) {
    this.lifecycleBus = options.lifecycleBus ?? getSystemLifecycleBus();
    const path = getPath();
    const defaultPersistencePath =
      isNodeEnvironment &&
      typeof process.cwd === 'function' &&
      path !== null &&
      typeof path.resolve === 'function'
        ? path.resolve(process.cwd(), 'data', 'operational-memory', 'selfconfig', 'ui-extensions.json')
        : 'data/operational-memory/selfconfig/ui-extensions.json';

    this.persistencePath = options.persistencePath ?? defaultPersistencePath;

    if (isNodeEnvironment && path !== null) {
      this.loadPersistedState();
    }
  }

  public static getInstance(options?: UiExtensionRegistryOptions): UiExtensionRegistry {
    if (!UiExtensionRegistry.instance) {
      UiExtensionRegistry.instance = new UiExtensionRegistry(options);
    }
    return UiExtensionRegistry.instance;
  }

  public static setInstanceForTesting(inst: UiExtensionRegistry | null): void {
    UiExtensionRegistry.instance = inst;
  }

  public static resetForTests(newPersistencePath?: string): void {
    if (UiExtensionRegistry.instance) {
      UiExtensionRegistry.instance.clear();
    }
    if (newPersistencePath) {
      UiExtensionRegistry.instance = new UiExtensionRegistry({ persistencePath: newPersistencePath });
    } else {
      UiExtensionRegistry.instance = null;
    }
  }

  public register(extension: UiExtensionDescriptor): void {
    const componentCode =
      extension.componentCode ??
      (typeof extension.metadata?.componentCode === 'string' ? extension.metadata.componentCode : undefined);
    const description =
      extension.description ??
      (typeof extension.metadata?.description === 'string' ? extension.metadata.description : undefined);

    const normalizedExt: UiExtensionDescriptor = {
      ...extension,
      ...(componentCode ? { componentCode } : {}),
      ...(description ? { description } : {}),
    };

    this.extensions.set(normalizedExt.id, normalizedExt);
    this.savePersistedState();
    logger.info(`[UiExtensionRegistry] Registered extension "${normalizedExt.id}" for slot "${normalizedExt.slot}"`);

    this.lifecycleBus.publish('ui:extension_registered', {
      id: normalizedExt.id,
      slot: normalizedExt.slot,
      title: normalizedExt.title,
    });
  }

  public unregister(extensionId: string): boolean {
    const existed = this.extensions.delete(extensionId);
    if (existed) {
      this.savePersistedState();
      logger.info(`[UiExtensionRegistry] Unregistered extension "${extensionId}"`);
      this.lifecycleBus.publish('ui:extension_unregistered', {
        id: extensionId,
      });
    }
    return existed;
  }

  public clear(): void {
    this.extensions.clear();
    this.savePersistedState();
  }

  public get(extensionId: string): UiExtensionDescriptor | null {
    return this.extensions.get(extensionId) || null;
  }

  private lastLoadedMtimeMs = 0;

  private maybeReloadFromDisk(): void {
    if (!isNodeEnvironment) return;
    const fs = getFs();
    if (fs === null) return;
    try {
      if (fs.existsSync(this.persistencePath)) {
        const stat = fs.statSync(this.persistencePath);
        if (stat.mtimeMs > this.lastLoadedMtimeMs) {
          this.loadPersistedState();
        }
      }
    } catch (error) { logger.debug('Safe fallback on file lock/concurrency', error); }
  }

  public getExtensionsForSlot(slot: UiExtensionSlot): readonly UiExtensionDescriptor[] {
    this.maybeReloadFromDisk();
    const result: UiExtensionDescriptor[] = [];
    for (const ext of this.extensions.values()) {
      if (ext.slot === slot && ext.enabled !== false) {
        result.push(ext);
      }
    }
    return result;
  }

  public listAll(): readonly UiExtensionDescriptor[] {
    this.maybeReloadFromDisk();
    return Array.from(this.extensions.values());
  }

  public list(): readonly UiExtensionDescriptor[] {
    return this.listAll();
  }

  public reloadFromDisk(): void {
    this.loadPersistedState();
  }

  public recordFailure(extensionId: string, slot: UiExtensionSlot, error: unknown): void {
    const message = asErrorLike(error).message;
    logger.error(`[UiExtensionRegistry] Extension "${extensionId}" failed in slot "${slot}": ${message}`);

    this.lifecycleBus.publish('ui:extension_failed', {
      id: extensionId,
      slot,
      error: message,
    });
  }

  private loadPersistedState(): void {
    if (!isNodeEnvironment) {
      return;
    }
    const fs = getFs();
    if (fs === null) {
      return;
    }
    try {
      if (!fs.existsSync(this.persistencePath)) {
        return;
      }
      const stat = fs.statSync(this.persistencePath);
      this.lastLoadedMtimeMs = stat.mtimeMs;
      const raw = fs.readFileSync(this.persistencePath, 'utf8');
      const parsed = JSON.parse(raw);
      if (Array.isArray(parsed)) {
        for (const item of parsed) {
          if (item && typeof item === 'object' && typeof item.id === 'string' && typeof item.slot === 'string') {
            const rawExt = item as UiExtensionDescriptor;
            const componentCode =
              rawExt.componentCode ??
              (typeof rawExt.metadata?.componentCode === 'string' ? rawExt.metadata.componentCode : undefined);
            const description =
              rawExt.description ??
              (typeof rawExt.metadata?.description === 'string' ? rawExt.metadata.description : undefined);
            const ext: UiExtensionDescriptor = {
              ...rawExt,
              ...(componentCode ? { componentCode } : {}),
              ...(description ? { description } : {}),
            };
            this.extensions.set(item.id, ext);
          }
        }
      }
    } catch (err: unknown) {
      logger.warn('[UiExtensionRegistry] Failed to load persisted extensions from disk', {
        path: this.persistencePath,
        error: asErrorLike(err).message,
      });
    }
  }

  private savePersistedState(): void {
    if (!isNodeEnvironment) {
      return;
    }
    const fs = getFs();
    const path = getPath();
    if (fs === null || path === null) {
      return;
    }
    try {
      fs.mkdirSync(path.dirname(this.persistencePath), { recursive: true });
      const serializable = Array.from(this.extensions.values()).map((ext) => {
        // Strip non-serializable function handles for disk persistence
        const { render, component, ...rest } = ext;
        return rest;
      });
      fs.writeFileSync(this.persistencePath, JSON.stringify(serializable, null, 2), 'utf8');
      this.lastLoadedMtimeMs = fs.statSync(this.persistencePath).mtimeMs;
    } catch (err: unknown) {
      logger.warn('[UiExtensionRegistry] Failed to save persisted extensions to disk', {
        path: this.persistencePath,
        error: asErrorLike(err).message,
      });
    }
  }
}
