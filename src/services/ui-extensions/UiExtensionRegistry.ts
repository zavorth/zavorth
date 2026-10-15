import fs from 'node:fs';
import path from 'node:path';
import type {
  UiExtensionDescriptor,
  UiExtensionSlot,
} from '../../contracts/ui/UiExtensionContract.js';
import {
  type SystemLifecycleBus,
  getSystemLifecycleBus,
} from '../../domain/governance/infrastructure/lifecycle/SystemLifecycleBus.js';
import { logger } from '../../logger.js';
import { asErrorLike } from '../../utils/errorLike.js';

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
    this.persistencePath =
      options.persistencePath ??
      path.resolve(process.cwd(), 'data', 'operational-memory', 'selfconfig', 'ui-extensions.json');

    this.loadPersistedState();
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

  public static resetForTests(): void {
    if (UiExtensionRegistry.instance) {
      UiExtensionRegistry.instance.clear();
    }
    UiExtensionRegistry.instance = null;
  }

  public register(extension: UiExtensionDescriptor): void {
    this.extensions.set(extension.id, extension);
    this.savePersistedState();
    logger.info(`[UiExtensionRegistry] Registered extension "${extension.id}" for slot "${extension.slot}"`);

    this.lifecycleBus.publish('ui:extension_registered', {
      id: extension.id,
      slot: extension.slot,
      title: extension.title,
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

  public getExtensionsForSlot(slot: UiExtensionSlot): readonly UiExtensionDescriptor[] {
    const result: UiExtensionDescriptor[] = [];
    for (const ext of this.extensions.values()) {
      if (ext.slot === slot && ext.enabled !== false) {
        result.push(ext);
      }
    }
    return result;
  }

  public listAll(): readonly UiExtensionDescriptor[] {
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
    try {
      if (!fs.existsSync(this.persistencePath)) {
        return;
      }
      const raw = fs.readFileSync(this.persistencePath, 'utf8');
      const parsed = JSON.parse(raw);
      if (Array.isArray(parsed)) {
        for (const item of parsed) {
          if (item && typeof item === 'object' && typeof item.id === 'string' && typeof item.slot === 'string') {
            this.extensions.set(item.id, item as UiExtensionDescriptor);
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
    try {
      fs.mkdirSync(path.dirname(this.persistencePath), { recursive: true });
      const serializable = Array.from(this.extensions.values()).map((ext) => {
        // Strip non-serializable function handles for disk persistence
        const { render, component, ...rest } = ext;
        return rest;
      });
      fs.writeFileSync(this.persistencePath, JSON.stringify(serializable, null, 2), 'utf8');
    } catch (err: unknown) {
      logger.warn('[UiExtensionRegistry] Failed to save persisted extensions to disk', {
        path: this.persistencePath,
        error: asErrorLike(err).message,
      });
    }
  }
}
