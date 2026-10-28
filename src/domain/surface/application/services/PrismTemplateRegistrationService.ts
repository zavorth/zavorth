/**
 * Prism template registration service — the bridge between the agent's
 * central extension system (dynamic mods) and the visual template catalog.
 *
 * A mod may declare templates as pure data. This service validates every
 * declaration at the boundary, compiles it into a live template through the
 * declarative factory, namespaces its id under the owning mod, and keeps the
 * catalog in sync as mods are created, updated, disabled, or removed.
 *
 * Failure policy: a broken declaration is refused with its reasons and never
 * blocks the mod itself or the runtime.
 */

import { logger } from '../../../../logger.js';
import type { PrismTemplateDeclaration } from '../contracts/PrismTemplateDeclarationContract.js';
import { parsePrismTemplateDeclaration } from '../contracts/PrismTemplateDeclarationContract.js';
import type { IPrismTemplateRepository } from '../contracts/IPrismTemplateRepository.js';
import { PrismTemplateCatalog } from '../../infrastructure/templates/PrismTemplateCatalog.js';
import { DeclarativePrismTemplate } from '../../infrastructure/templates/DeclarativeTemplateFactory.js';

/** Minimal shape of a dynamic mod, read from the central extension subsystem. */
export interface PrismTemplateModSource {
  readonly id: string;
  readonly enabled: boolean;
  readonly prismTemplates?: readonly unknown[];
}

export type PrismTemplateRegistrationResult =
  | { ok: true; templateId: string; errors?: undefined }
  | { ok: false; errors: readonly string[] };

export interface PrismTemplateSyncResult {
  readonly registered: readonly string[];
  readonly removed: readonly string[];
  readonly rejected: ReadonlyArray<{ modId: string; declarationId: string; errors: readonly string[] }>;
}

const MOD_ID_PATTERN = /^[a-zA-Z0-9][a-zA-Z0-9._-]{0,63}$/;

export function buildDynamicTemplateId(modId: string, declarationId: string): string {
  return `mod.${modId}.${declarationId}`;
}

/** Minimal lifecycle bus surface the service needs, injected by the composition root. */
export interface PrismTemplateLifecyclePort {
  on(event: 'mod:registered' | 'mod:roster_changed', handler: () => void): () => void;
}

export class PrismTemplateRegistrationService {
  private static instance: PrismTemplateRegistrationService | null = null;

  private readonly catalog: IPrismTemplateRepository;
  /** Namespaced template id -> owning mod id, for precise unregistration. */
  private readonly owners = new Map<string, string>();
  private modsProvider: (() => readonly PrismTemplateModSource[]) | null = null;
  private lifecycleUnsubscribers: Array<() => void> = [];

  public constructor(catalog: IPrismTemplateRepository = PrismTemplateCatalog.getInstance()) {
    this.catalog = catalog;
  }

  public static getInstance(
    catalog: IPrismTemplateRepository = PrismTemplateCatalog.getInstance(),
  ): PrismTemplateRegistrationService {
    if (!PrismTemplateRegistrationService.instance) {
      PrismTemplateRegistrationService.instance = new PrismTemplateRegistrationService(catalog);
    }
    return PrismTemplateRegistrationService.instance;
  }

  public static resetInstance(): void {
    PrismTemplateRegistrationService.instance = null;
  }

  /** Wires the central mod source. Called by the composition root, never by domains. */
  public attachModsProvider(provider: () => readonly PrismTemplateModSource[]): void {
    this.modsProvider = provider;
  }

  /** Wires live refresh on dynamic mod roster changes. Called by the composition root. */
  public attachLifecycle(bus: PrismTemplateLifecyclePort): void {
    for (const unsubscribe of this.lifecycleUnsubscribers) unsubscribe();
    this.lifecycleUnsubscribers = [];
    const handler = (): void => {
      this.sync();
    };
    this.lifecycleUnsubscribers.push(bus.on('mod:registered', handler));
    this.lifecycleUnsubscribers.push(bus.on('mod:roster_changed', handler));
  }

  public registerFromMod(
    modId: string,
    rawDeclaration: unknown,
  ): PrismTemplateRegistrationResult {
    if (!modId || !MOD_ID_PATTERN.test(modId)) {
      return { ok: false, errors: [`Invalid mod id for template registration: "${modId}".`] };
    }
    const parsed = parsePrismTemplateDeclaration(rawDeclaration);
    if (!parsed.ok) {
      return { ok: false, errors: (parsed as { ok: false; errors: string[] }).errors };
    }

    const declaration: PrismTemplateDeclaration = parsed.declaration;
    const templateId = buildDynamicTemplateId(modId, declaration.id);
    if (this.owners.get(templateId) && this.owners.get(templateId) !== modId) {
      return { ok: false, errors: [`Template "${templateId}" is owned by another mod.`] };
    }

    try {
      this.catalog.register(new DeclarativePrismTemplate(declaration, templateId));
    } catch (error: unknown) {
      const message = error instanceof Error ? error.message : String(error);
      return { ok: false, errors: [`Template compilation failed: ${message}`] };
    }

    this.owners.set(templateId, modId);
    logger.info('[PrismTemplateRegistration] Template registered', {
      modId,
      templateId,
      template: declaration.id,
    });
    return { ok: true, templateId };
  }

  public unregisterMod(modId: string): string[] {
    const removed: string[] = [];
    for (const [templateId, owner] of this.owners.entries()) {
      if (owner !== modId) continue;
      if (this.catalog.unregister(templateId)) {
        removed.push(templateId);
      }
      this.owners.delete(templateId);
    }
    return removed;
  }

  /**
   * Reconciles the catalog against the central mod source: registers the
   * declarations of enabled mods and removes everything owned by mods that
   * disappeared, were disabled, or stopped declaring a template.
   */
  public sync(): PrismTemplateSyncResult {
    if (!this.modsProvider) {
      return { registered: [], removed: [], rejected: [] };
    }

    const mods = this.modsProvider();
    const registered: string[] = [];
    const removed: string[] = [];
    const rejected: PrismTemplateSyncResult['rejected'] extends ReadonlyArray<infer T>
      ? T[]
      : never = [];

    const activeOwners = new Set<string>();
    for (const mod of mods) {
      if (!mod.enabled) continue;
      activeOwners.add(mod.id);
      const declarations = Array.isArray(mod.prismTemplates) ? mod.prismTemplates : [];
      const desiredIds = new Set<string>();
      for (const raw of declarations) {
        const parsedId =
          raw && typeof raw === 'object' && typeof (raw as { id?: unknown }).id === 'string'
            ? String((raw as { id: string }).id)
            : 'unknown';
        const result = this.registerFromMod(mod.id, raw);
        if (result.ok) {
          desiredIds.add(result.templateId);
          registered.push(result.templateId);
        } else {
          rejected.push({ modId: mod.id, declarationId: parsedId, errors: result.errors });
          logger.warn('[PrismTemplateRegistration] Declaration refused', {
            modId: mod.id,
            declarationId: parsedId,
            errors: result.errors,
          });
        }
      }
      // Drop registrations the mod no longer declares.
      for (const [templateId, owner] of this.owners.entries()) {
        if (owner === mod.id && !desiredIds.has(templateId)) {
          if (this.catalog.unregister(templateId)) removed.push(templateId);
          this.owners.delete(templateId);
        }
      }
    }

    // Drop registrations owned by mods that vanished or are disabled.
    for (const [templateId, owner] of Array.from(this.owners.entries())) {
      if (activeOwners.has(owner)) continue;
      const stillPresent = mods.some((mod) => mod.id === owner && !mod.enabled);
      if (!mods.some((mod) => mod.id === owner)) {
        if (this.catalog.unregister(templateId)) removed.push(templateId);
        this.owners.delete(templateId);
      } else if (stillPresent) {
        if (this.catalog.unregister(templateId)) removed.push(templateId);
        this.owners.delete(templateId);
      }
    }

    return { registered, removed, rejected };
  }

  public listDynamicTemplateIds(): string[] {
    return Array.from(this.owners.keys());
  }
}
