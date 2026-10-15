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
}

export class UiExtensionRegistry {
  private static instance: UiExtensionRegistry | null = null;
  private readonly extensions = new Map<string, UiExtensionDescriptor>();
  private readonly lifecycleBus: SystemLifecycleBus;

  constructor(options: UiExtensionRegistryOptions = {}) {
    this.lifecycleBus = options.lifecycleBus ?? getSystemLifecycleBus();
  }

  public static getInstance(): UiExtensionRegistry {
    if (!UiExtensionRegistry.instance) {
      UiExtensionRegistry.instance = new UiExtensionRegistry();
    }
    return UiExtensionRegistry.instance;
  }

  public static setInstanceForTesting(inst: UiExtensionRegistry | null): void {
    UiExtensionRegistry.instance = inst;
  }

  public register(extension: UiExtensionDescriptor): void {
    this.extensions.set(extension.id, extension);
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
      logger.info(`[UiExtensionRegistry] Unregistered extension "${extensionId}"`);
    }
    return existed;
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

  public recordFailure(extensionId: string, slot: UiExtensionSlot, error: unknown): void {
    const message = asErrorLike(error).message;
    logger.error(`[UiExtensionRegistry] Extension "${extensionId}" failed in slot "${slot}": ${message}`);

    this.lifecycleBus.publish('ui:extension_failed', {
      id: extensionId,
      slot,
      error: message,
    });
  }
}
