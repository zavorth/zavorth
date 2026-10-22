import fs from 'node:fs';
import path from 'node:path';
import type {
  SelfConfigDescription,
  SelfConfigSubsystem,
  SelfConfigValidation,
} from '../../../../../contracts/selfconfig/SelfConfigSubsystemContract.js';
import { DynamicModelCatalogService } from '../../../../providers/catalog/DynamicModelCatalogService.js';
import { logger } from '../../../../../logger.js';
import { asErrorLike } from '../../../../../utils/errorLike.js';

export interface ModelPricingRates {
  readonly inputPerMillionUsd: number;
  readonly outputPerMillionUsd: number;
  readonly cacheReadPerMillionUsd?: number;
  readonly cacheWritePerMillionUsd?: number;
}

export interface ModelPricingRecord {
  readonly providerId: string;
  readonly modelId: string;
  readonly rates: ModelPricingRates;
  readonly contextWindowTokens?: number;
  readonly notes?: string;
  readonly source: 'user_override' | 'catalog' | 'official_research';
  readonly updatedAt: string;
}

export interface ModelPricingSubsystemOptions {
  readonly persistencePath?: string;
  readonly initialRecords?: readonly ModelPricingRecord[];
  readonly onUpdated?: (record: ModelPricingRecord) => void;
}

export class ModelPricingSubsystem implements SelfConfigSubsystem {
  public readonly id = 'pricing';
  public readonly sensitivity = 'sensitive' as const;

  private readonly persistencePath: string;
  private readonly onUpdated?: (record: ModelPricingRecord) => void;
  private records: Map<string, ModelPricingRecord> = new Map();

  constructor(options?: ModelPricingSubsystemOptions) {
    this.persistencePath =
      options?.persistencePath ??
      path.resolve(process.cwd(), 'data', 'operational-memory', 'selfconfig', 'model-pricing.json');
    this.onUpdated = options?.onUpdated;

    if (options?.initialRecords) {
      for (const rec of options.initialRecords) {
        const key = this.buildKey(rec.providerId, rec.modelId);
        this.records.set(key, { ...rec });
      }
    }

    this.loadPersistedState();
    this.syncToDynamicCatalog();
  }

  private buildKey(providerId: string, modelId: string): string {
    return `${providerId.trim().toLowerCase()}::${modelId.trim().toLowerCase()}`;
  }

  private syncToDynamicCatalog(): void {
    for (const record of this.records.values()) {
      try {
        DynamicModelCatalogService.registerModel(record.providerId, {
          id: record.modelId,
          name: record.modelId,
          cost: {
            input: record.rates.inputPerMillionUsd,
            output: record.rates.outputPerMillionUsd,
            cache_read: record.rates.cacheReadPerMillionUsd,
            cache_write: record.rates.cacheWritePerMillionUsd,
          },
          limit: record.contextWindowTokens
            ? { context: record.contextWindowTokens, output: Math.min(record.contextWindowTokens, 16384) }
            : undefined,
          providerId: record.providerId,
          providerName: record.providerId,
        });
      } catch (err: unknown) {
        logger.warn('[ModelPricingSubsystem] Failed to sync override to DynamicModelCatalogService', {
          providerId: record.providerId,
          modelId: record.modelId,
          error: asErrorLike(err).message,
        });
      }
    }
  }

  private loadPersistedState(): void {
    try {
      if (fs.existsSync(this.persistencePath)) {
        const raw = fs.readFileSync(this.persistencePath, 'utf8');
        const parsed = JSON.parse(raw);
        if (Array.isArray(parsed)) {
          for (const item of parsed) {
            if (
              item &&
              typeof item === 'object' &&
              typeof item.providerId === 'string' &&
              typeof item.modelId === 'string' &&
              item.rates &&
              typeof item.rates === 'object' &&
              typeof item.rates.inputPerMillionUsd === 'number' &&
              typeof item.rates.outputPerMillionUsd === 'number'
            ) {
              const key = this.buildKey(item.providerId, item.modelId);
              this.records.set(key, item as ModelPricingRecord);
            }
          }
        }
      }
    } catch (err: unknown) {
      logger.warn('[ModelPricingSubsystem] Could not load persisted pricing overrides', {
        path: this.persistencePath,
        error: asErrorLike(err).message,
      });
    }
  }

  private savePersistedState(): void {
    try {
      const dir = path.dirname(this.persistencePath);
      if (!fs.existsSync(dir)) {
        fs.mkdirSync(dir, { recursive: true });
      }
      const data = Array.from(this.records.values());
      fs.writeFileSync(this.persistencePath, JSON.stringify(data, null, 2), 'utf8');
    } catch (err: unknown) {
      logger.warn('[ModelPricingSubsystem] Could not save persisted pricing overrides', {
        path: this.persistencePath,
        error: asErrorLike(err).message,
      });
    }
  }

  public describe(): SelfConfigDescription {
    const overrides = Array.from(this.records.values()).map((r) => ({
      providerId: r.providerId,
      modelId: r.modelId,
      rates: r.rates,
      contextWindowTokens: r.contextWindowTokens,
      source: r.source,
      notes: r.notes,
      updatedAt: r.updatedAt,
    }));

    let catalogProvidersCount = 0;
    try {
      catalogProvidersCount = DynamicModelCatalogService.getAllProviders().length;
    } catch {
      catalogProvidersCount = 0;
    }

    return {
      summary:
        'Manages token pricing rates ($/1M tokens for input, output, cache read/write) and context window limits across all LLM models and channels under unified governance.',
      state: {
        totalOverrides: overrides.length,
        catalogProvidersCount,
        overrides,
      },
      changeSchema: {
        type: 'object',
        required: ['operation'],
        properties: {
          operation: {
            type: 'string',
            enum: ['set', 'remove', 'reset'],
            description: 'Operation to perform: "set" adds/updates an override; "remove" deletes a specific override; "reset" clears overrides.',
          },
          providerId: {
            type: 'string',
            description: 'Target provider identifier (e.g. "google", "openai", "anthropic", "deepseek", "nebius").',
          },
          modelId: {
            type: 'string',
            description: 'Target model identifier (e.g. "gemini-2.5-pro", "gemini-4-argon", "gpt-4o", "deepseek-r1").',
          },
          inputPerMillionUsd: {
            type: 'number',
            description: 'Rate in USD per 1 million input tokens (e.g. 1.25).',
          },
          outputPerMillionUsd: {
            type: 'number',
            description: 'Rate in USD per 1 million output tokens (e.g. 5.00).',
          },
          cacheReadPerMillionUsd: {
            type: 'number',
            description: 'Optional rate in USD per 1 million prompt cache read tokens (e.g. 0.3125).',
          },
          cacheWritePerMillionUsd: {
            type: 'number',
            description: 'Optional rate in USD per 1 million prompt cache write tokens.',
          },
          contextWindowTokens: {
            type: 'number',
            description: 'Optional maximum context window in tokens (e.g. 1048576).',
          },
          notes: {
            type: 'string',
            description: 'Optional documentation citation or rationale (e.g. "Official Google Cloud Pricing 2026").',
          },
          source: {
            type: 'string',
            enum: ['user_override', 'official_research'],
            description: 'Attribution source for the pricing change.',
          },
        },
        additionalProperties: false,
      },
    };
  }

  public validate(change: Record<string, unknown>): SelfConfigValidation {
    const errors: string[] = [];
    const operation = typeof change.operation === 'string' ? change.operation.trim() : '';
    const providerId = typeof change.providerId === 'string' ? change.providerId.trim() : '';
    const modelId = typeof change.modelId === 'string' ? change.modelId.trim() : '';

    if (!['set', 'remove', 'reset'].includes(operation)) {
      errors.push(`Invalid operation "${operation}". Allowed operations: set, remove, reset.`);
    }

    if (operation === 'set') {
      if (!providerId) {
        errors.push('Field "providerId" is required for operation "set".');
      }
      if (!modelId) {
        errors.push('Field "modelId" is required for operation "set".');
      }

      if (typeof change.inputPerMillionUsd !== 'number' || !Number.isFinite(change.inputPerMillionUsd) || change.inputPerMillionUsd < 0) {
        errors.push('Field "inputPerMillionUsd" must be a non-negative finite number.');
      }

      if (typeof change.outputPerMillionUsd !== 'number' || !Number.isFinite(change.outputPerMillionUsd) || change.outputPerMillionUsd < 0) {
        errors.push('Field "outputPerMillionUsd" must be a non-negative finite number.');
      }

      if (
        change.cacheReadPerMillionUsd !== undefined &&
        (typeof change.cacheReadPerMillionUsd !== 'number' || !Number.isFinite(change.cacheReadPerMillionUsd) || change.cacheReadPerMillionUsd < 0)
      ) {
        errors.push('Field "cacheReadPerMillionUsd" must be a non-negative finite number if provided.');
      }

      if (
        change.cacheWritePerMillionUsd !== undefined &&
        (typeof change.cacheWritePerMillionUsd !== 'number' || !Number.isFinite(change.cacheWritePerMillionUsd) || change.cacheWritePerMillionUsd < 0)
      ) {
        errors.push('Field "cacheWritePerMillionUsd" must be a non-negative finite number if provided.');
      }

      if (
        change.contextWindowTokens !== undefined &&
        (typeof change.contextWindowTokens !== 'number' || !Number.isFinite(change.contextWindowTokens) || change.contextWindowTokens <= 0)
      ) {
        errors.push('Field "contextWindowTokens" must be a positive number if provided.');
      }
    } else if (operation === 'remove') {
      if (!providerId) {
        errors.push('Field "providerId" is required for operation "remove".');
      }
      if (!modelId) {
        errors.push('Field "modelId" is required for operation "remove".');
      }
    }

    return errors.length > 0 ? { ok: false, errors } : { ok: true };
  }

  public apply(change: Record<string, unknown>): Record<string, unknown> {
    const validation = this.validate(change);
    if (!validation.ok) {
      throw new Error(`Validation failed: ${validation.errors.join('; ')}`);
    }

    const operation = String(change.operation).trim();
    const providerId = typeof change.providerId === 'string' ? change.providerId.trim() : '';
    const modelId = typeof change.modelId === 'string' ? change.modelId.trim() : '';

    if (operation === 'reset') {
      if (providerId) {
        let removedCount = 0;
        const prefix = `${providerId.toLowerCase()}::`;
        for (const [key] of this.records.entries()) {
          if (key.startsWith(prefix)) {
            this.records.delete(key);
            removedCount++;
          }
        }
        this.savePersistedState();
        DynamicModelCatalogService.invalidateCache();
        return { success: true, operation: 'reset', providerId, removedCount };
      }

      const totalRemoved = this.records.size;
      this.records.clear();
      this.savePersistedState();
      DynamicModelCatalogService.invalidateCache();
      return { success: true, operation: 'reset', totalRemoved };
    }

    if (operation === 'remove') {
      const key = this.buildKey(providerId, modelId);
      const existed = this.records.delete(key);
      this.savePersistedState();
      DynamicModelCatalogService.invalidateCache();
      return { success: true, operation: 'remove', providerId, modelId, existed };
    }

    // operation === 'set'
    const record: ModelPricingRecord = {
      providerId,
      modelId,
      rates: {
        inputPerMillionUsd: Number(change.inputPerMillionUsd),
        outputPerMillionUsd: Number(change.outputPerMillionUsd),
        cacheReadPerMillionUsd:
          typeof change.cacheReadPerMillionUsd === 'number' ? Number(change.cacheReadPerMillionUsd) : undefined,
        cacheWritePerMillionUsd:
          typeof change.cacheWritePerMillionUsd === 'number' ? Number(change.cacheWritePerMillionUsd) : undefined,
      },
      contextWindowTokens:
        typeof change.contextWindowTokens === 'number' ? Number(change.contextWindowTokens) : undefined,
      notes: typeof change.notes === 'string' ? change.notes.trim() : undefined,
      source: (change.source as ModelPricingRecord['source']) || 'user_override',
      updatedAt: new Date().toISOString(),
    };

    const key = this.buildKey(providerId, modelId);
    this.records.set(key, record);
    this.savePersistedState();

    // Register live into DynamicModelCatalogService
    DynamicModelCatalogService.registerModel(providerId, {
      id: modelId,
      name: modelId,
      cost: {
        input: record.rates.inputPerMillionUsd,
        output: record.rates.outputPerMillionUsd,
        cache_read: record.rates.cacheReadPerMillionUsd,
        cache_write: record.rates.cacheWritePerMillionUsd,
      },
      limit: record.contextWindowTokens
        ? { context: record.contextWindowTokens, output: Math.min(record.contextWindowTokens, 16384) }
        : undefined,
      providerId,
      providerName: providerId,
    });

    if (this.onUpdated) {
      try {
        this.onUpdated(record);
      } catch (err: unknown) {
        logger.warn('[ModelPricingSubsystem] onUpdated listener threw an error', {
          error: asErrorLike(err).message,
        });
      }
    }

    return {
      success: true,
      operation: 'set',
      providerId,
      modelId,
      record,
    };
  }

  public getPricing(providerId: string, modelId: string): ModelPricingRecord | null {
    const key = this.buildKey(providerId, modelId);
    const existing = this.records.get(key);
    if (existing) {
      return existing;
    }

    // Fall back to querying DynamicModelCatalogService
    try {
      const catModel = DynamicModelCatalogService.getModel(modelId, providerId);
      if (catModel && catModel.cost) {
        return {
          providerId: catModel.providerId,
          modelId: catModel.id,
          rates: {
            inputPerMillionUsd: catModel.cost.input,
            outputPerMillionUsd: catModel.cost.output,
            cacheReadPerMillionUsd: catModel.cost.cache_read,
            cacheWritePerMillionUsd: catModel.cost.cache_write,
          },
          contextWindowTokens: catModel.limit?.context,
          source: 'catalog',
          updatedAt: new Date().toISOString(),
        };
      }
    } catch {
      // Ignored
    }

    return null;
  }

  public listOverrides(): ModelPricingRecord[] {
    return Array.from(this.records.values());
  }

  public snapshot(): Record<string, unknown> {
    return {
      records: Array.from(this.records.values()),
    };
  }

  public restore(snapshot: Record<string, unknown>): void {
    if (snapshot && Array.isArray(snapshot.records)) {
      this.records.clear();
      for (const item of snapshot.records) {
        if (
          item &&
          typeof item === 'object' &&
          typeof item.providerId === 'string' &&
          typeof item.modelId === 'string'
        ) {
          const key = this.buildKey(item.providerId, item.modelId);
          this.records.set(key, item as ModelPricingRecord);
        }
      }
      this.savePersistedState();
      this.syncToDynamicCatalog();
    }
  }

  public healthcheck(): boolean {
    return true;
  }
}
