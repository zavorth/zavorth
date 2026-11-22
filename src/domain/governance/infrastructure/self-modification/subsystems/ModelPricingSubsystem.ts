import fs from 'node:fs';
import path from 'node:path';
import { randomBytes } from 'node:crypto';
import type {
  SelfConfigDescription,
  SelfConfigSubsystem,
  SelfConfigValidation,
} from '../../../../../contracts/selfconfig/SelfConfigSubsystemContract.js';
import {
  DynamicModelCatalogService,
  type ModelCost,
  type ModelDefinition,
} from '../../../../providers/catalog/DynamicModelCatalogService.js';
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

/** Catalog mutation seam used by the governed pricing subsystem. */
export interface ModelPricingCatalogPort {
  setModelCost(
    providerId: string,
    modelId: string,
    cost: ModelCost,
    contextWindowTokens?: number,
  ): void;
  invalidate(): void;
}

export type ModelPricingPersistenceStatus = 'ready' | 'stale' | 'empty';

export type ModelPricingPersistenceState = {
  readonly status: ModelPricingPersistenceStatus;
  readonly path: string;
  readonly recordCount: number;
  readonly lastValidAt: string | null;
  readonly error: string | null;
};

export interface ModelPricingSubsystemOptions {
  readonly persistencePath?: string;
  readonly initialRecords?: readonly ModelPricingRecord[];
  readonly onUpdated?: (record: ModelPricingRecord) => void;
  readonly catalog?: ModelPricingCatalogPort;
}

type FileSignature = {
  readonly mtimeMs: number;
  readonly size: number;
};

const VALID_SOURCES = new Set<ModelPricingRecord['source']>([
  'user_override',
  'catalog',
  'official_research',
]);

const APPLICABLE_SOURCES = new Set<string>([
  'user_override',
  'official_research',
]);

function defaultCatalogPort(): ModelPricingCatalogPort {
  return {
    setModelCost: (providerId, modelId, cost, contextWindowTokens) => {
      DynamicModelCatalogService.setModelCost(providerId, modelId, cost, contextWindowTokens);
    },
    invalidate: () => DynamicModelCatalogService.invalidateCache(),
  };
}

function cloneRecord(record: ModelPricingRecord): ModelPricingRecord {
  return {
    ...record,
    rates: { ...record.rates },
  };
}

function cloneRecords(records: Map<string, ModelPricingRecord>): Map<string, ModelPricingRecord> {
  return new Map(Array.from(records, ([key, record]) => [key, cloneRecord(record)]));
}

function isFiniteNonNegative(value: unknown): value is number {
  return typeof value === 'number' && Number.isFinite(value) && value >= 0;
}

function isOptionalFiniteNonNegative(value: unknown): value is number | undefined {
  return value === undefined || isFiniteNonNegative(value);
}

function isPositiveFiniteNumber(value: unknown): value is number {
  return typeof value === 'number' && Number.isFinite(value) && value > 0;
}

function isApplicableSource(value: unknown): value is ModelPricingRecord['source'] {
  return typeof value === 'string' && APPLICABLE_SOURCES.has(value);
}

function parsePersistedRecord(value: unknown): ModelPricingRecord | null {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return null;
  const record = value as Record<string, unknown>;
  if (typeof record.providerId !== 'string' || !record.providerId.trim()) return null;
  if (typeof record.modelId !== 'string' || !record.modelId.trim()) return null;
  if (!record.rates || typeof record.rates !== 'object' || Array.isArray(record.rates)) return null;

  const rates = record.rates as Record<string, unknown>;
  if (!isFiniteNonNegative(rates.inputPerMillionUsd)) return null;
  if (!isFiniteNonNegative(rates.outputPerMillionUsd)) return null;
  if (!isOptionalFiniteNonNegative(rates.cacheReadPerMillionUsd)) return null;
  if (!isOptionalFiniteNonNegative(rates.cacheWritePerMillionUsd)) return null;
  const rawContextWindowTokens = record.contextWindowTokens;
  let contextWindowTokens: number | undefined;
  if (rawContextWindowTokens !== undefined) {
    if (!isPositiveFiniteNumber(rawContextWindowTokens)) return null;
    contextWindowTokens = rawContextWindowTokens;
  }
  if (typeof record.source !== 'string' || !VALID_SOURCES.has(record.source as ModelPricingRecord['source'])) {
    return null;
  }
  if (typeof record.updatedAt !== 'string' || !record.updatedAt.trim()) return null;
  if (record.notes !== undefined && typeof record.notes !== 'string') return null;

  return {
    providerId: record.providerId.trim(),
    modelId: record.modelId.trim(),
    rates: {
      inputPerMillionUsd: rates.inputPerMillionUsd,
      outputPerMillionUsd: rates.outputPerMillionUsd,
      ...(rates.cacheReadPerMillionUsd !== undefined
        ? { cacheReadPerMillionUsd: rates.cacheReadPerMillionUsd }
        : {}),
      ...(rates.cacheWritePerMillionUsd !== undefined
        ? { cacheWritePerMillionUsd: rates.cacheWritePerMillionUsd }
        : {}),
    },
    ...(contextWindowTokens !== undefined ? { contextWindowTokens } : {}),
    ...(typeof record.notes === 'string' ? { notes: record.notes } : {}),
    source: record.source as ModelPricingRecord['source'],
    updatedAt: record.updatedAt,
  };
}

function parsePersistedRecords(raw: string): Map<string, ModelPricingRecord> {
  const parsed = JSON.parse(raw) as unknown;
  if (!Array.isArray(parsed)) {
    throw new Error('The pricing override file must contain a JSON array.');
  }

  const records = new Map<string, ModelPricingRecord>();
  for (const item of parsed) {
    const record = parsePersistedRecord(item);
    if (!record) {
      throw new Error('The pricing override file contains an invalid record.');
    }
    const key = buildPricingKey(record.providerId, record.modelId);
    records.set(key, record);
  }
  return records;
}

function buildPricingKey(providerId: string, modelId: string): string {
  return `${providerId.trim().toLowerCase()}::${modelId.trim().toLowerCase()}`;
}

function readFileSignature(filePath: string): FileSignature | null {
  try {
    const stats = fs.statSync(filePath);
    return { mtimeMs: stats.mtimeMs, size: stats.size };
  } catch {
    return null;
  }
}

function sameSignature(left: FileSignature | null, right: FileSignature | null): boolean {
  if (!left || !right) return left === right;
  return left.mtimeMs === right.mtimeMs && left.size === right.size;
}

function isLockContention(error: unknown): boolean {
  if (!error || typeof error !== 'object') return false;
  const code = (error as { code?: unknown }).code;
  return code === 'EEXIST';
}

let sharedSubsystem: ModelPricingSubsystem | null = null;

/** The process-wide governed pricing subsystem. */
export function getSharedModelPricingSubsystem(): ModelPricingSubsystem {
  sharedSubsystem ??= new ModelPricingSubsystem();
  return sharedSubsystem;
}

/** Releases the process-wide pricing subsystem (tests and shutdown). */
export function resetSharedModelPricingSubsystem(): void {
  sharedSubsystem = null;
}

export class ModelPricingSubsystem implements SelfConfigSubsystem {
  public readonly id = 'pricing';
  public readonly sensitivity = 'sensitive' as const;

  private readonly persistencePath: string;
  private readonly onUpdated?: (record: ModelPricingRecord) => void;
  private readonly catalog: ModelPricingCatalogPort;
  private records: Map<string, ModelPricingRecord>;
  private persistenceState: ModelPricingPersistenceState;
  private fileSignature: FileSignature | null;

  constructor(options?: ModelPricingSubsystemOptions) {
    this.persistencePath =
      options?.persistencePath ??
      path.resolve(process.cwd(), 'data', 'operational-memory', 'selfconfig', 'model-pricing.json');
    this.onUpdated = options?.onUpdated;
    this.catalog = options?.catalog ?? defaultCatalogPort();
    this.records = this.initialRecords(options?.initialRecords);
    this.persistenceState = {
      status: 'empty',
      path: this.persistencePath,
      recordCount: this.records.size,
      lastValidAt: null,
      error: null,
    };
    this.fileSignature = null;

    this.loadPersistedState();
    this.syncToDynamicCatalog();
  }

  public getPersistenceState(): ModelPricingPersistenceState {
    this.reloadPersistedStateIfChanged();
    return { ...this.persistenceState, recordCount: this.records.size };
  }

  /** Reloads a changed override file while preserving the last valid state. */
  public reloadPersistedStateIfChanged(): ModelPricingPersistenceState {
    const signature = readFileSignature(this.persistencePath);
    if (sameSignature(signature, this.fileSignature)) {
      return { ...this.persistenceState, recordCount: this.records.size };
    }

    if (!signature) {
      this.fileSignature = null;
      this.persistenceState = {
        ...this.persistenceState,
        status: this.records.size > 0 ? 'stale' : 'empty',
        error: 'The persisted pricing override file is missing.',
      };
      return { ...this.persistenceState, recordCount: this.records.size };
    }

    try {
      const records = parsePersistedRecords(fs.readFileSync(this.persistencePath, 'utf8'));
      this.records = records;
      this.fileSignature = signature;
      this.persistenceState = {
        status: 'ready',
        path: this.persistencePath,
        recordCount: records.size,
        lastValidAt: new Date().toISOString(),
        error: null,
      };
      this.syncToDynamicCatalog();
    } catch (error) {
      this.fileSignature = signature;
      this.persistenceState = {
        ...this.persistenceState,
        status: 'stale',
        error: asErrorLike(error).message,
      };
      logger.warn('[ModelPricingSubsystem] Kept the last valid pricing overrides.', {
        path: this.persistencePath,
        error: asErrorLike(error).message,
      });
    }

    return { ...this.persistenceState, recordCount: this.records.size };
  }

  public describe(): SelfConfigDescription {
    const persistence = this.getPersistenceState();
    const overrides = Array.from(this.records.values()).map((record) => ({
      providerId: record.providerId,
      modelId: record.modelId,
      rates: record.rates,
      contextWindowTokens: record.contextWindowTokens,
      source: record.source,
      notes: record.notes,
      updatedAt: record.updatedAt,
    }));

    let catalogProvidersCount = 0;
    try {
      catalogProvidersCount = DynamicModelCatalogService.getAllProviders().length;
    } catch (error) {
      logger.warn('[ModelPricingSubsystem] Could not count catalog providers.', {
        error: asErrorLike(error).message,
      });
    }

    return {
      summary:
        'Manages token pricing rates ($/1M tokens for input, output, cache read/write) and context window limits across all LLM models and channels under unified governance.',
      state: {
        totalOverrides: overrides.length,
        catalogProvidersCount,
        overrides,
        persistence,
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

    if (change.providerId !== undefined && typeof change.providerId !== 'string') {
      errors.push('Field "providerId" must be a string when provided.');
    }
    if (change.modelId !== undefined && typeof change.modelId !== 'string') {
      errors.push('Field "modelId" must be a string when provided.');
    }

    if (!['set', 'remove', 'reset'].includes(operation)) {
      errors.push(`Invalid operation "${operation}". Allowed operations: set, remove, reset.`);
    }

    if (operation === 'set') {
      if (!providerId) errors.push('Field "providerId" is required for operation "set".');
      if (!modelId) errors.push('Field "modelId" is required for operation "set".');

      if (!isFiniteNonNegative(change.inputPerMillionUsd)) {
        errors.push('Field "inputPerMillionUsd" must be a non-negative finite number.');
      }
      if (!isFiniteNonNegative(change.outputPerMillionUsd)) {
        errors.push('Field "outputPerMillionUsd" must be a non-negative finite number.');
      }
      if (!isOptionalFiniteNonNegative(change.cacheReadPerMillionUsd)) {
        errors.push('Field "cacheReadPerMillionUsd" must be a non-negative finite number if provided.');
      }
      if (!isOptionalFiniteNonNegative(change.cacheWritePerMillionUsd)) {
        errors.push('Field "cacheWritePerMillionUsd" must be a non-negative finite number if provided.');
      }
      if (
        change.contextWindowTokens !== undefined &&
        (typeof change.contextWindowTokens !== 'number' ||
          !Number.isFinite(change.contextWindowTokens) ||
          change.contextWindowTokens <= 0)
      ) {
        errors.push('Field "contextWindowTokens" must be a positive number if provided.');
      }
      if (change.source !== undefined && !isApplicableSource(change.source)) {
        errors.push('Field "source" must be "user_override" or "official_research" when provided.');
      }
      if (change.notes !== undefined && typeof change.notes !== 'string') {
        errors.push('Field "notes" must be a string when provided.');
      }
    } else if (operation === 'remove') {
      if (!providerId) errors.push('Field "providerId" is required for operation "remove".');
      if (!modelId) errors.push('Field "modelId" is required for operation "remove".');
    }

    return errors.length > 0 ? { ok: false, errors } : { ok: true };
  }

  public apply(change: Record<string, unknown>): Record<string, unknown> {
    const validation = this.validate(change);
    if (!validation.ok) {
      throw new Error(`Validation failed: ${validation.errors.join('; ')}`);
    }

    this.reloadPersistedStateIfChanged();
    const operation = String(change.operation).trim();
    const providerId = typeof change.providerId === 'string' ? change.providerId.trim() : '';
    const modelId = typeof change.modelId === 'string' ? change.modelId.trim() : '';

    if (operation === 'reset') {
      const result = this.commitRecords((current) => {
        const next = cloneRecords(current);
        if (providerId) {
          const prefix = `${providerId.toLowerCase()}::`;
          for (const key of next.keys()) {
            if (key.startsWith(prefix)) next.delete(key);
          }
        } else {
          next.clear();
        }
        return next;
      });
      const removedCount = result.before - result.after;
      this.catalog.invalidate();
      this.syncToDynamicCatalog();
      return providerId
        ? { success: true, operation: 'reset', providerId, removedCount }
        : { success: true, operation: 'reset', totalRemoved: removedCount };
    }

    if (operation === 'remove') {
      const key = buildPricingKey(providerId, modelId);
      let existed = false;
      this.commitRecords((current) => {
        const next = cloneRecords(current);
        existed = next.delete(key);
        return next;
      });
      this.catalog.invalidate();
      this.syncToDynamicCatalog();
      return { success: true, operation: 'remove', providerId, modelId, existed };
    }

    const record: ModelPricingRecord = {
      providerId,
      modelId,
      rates: {
        inputPerMillionUsd: Number(change.inputPerMillionUsd),
        outputPerMillionUsd: Number(change.outputPerMillionUsd),
        ...(typeof change.cacheReadPerMillionUsd === 'number'
          ? { cacheReadPerMillionUsd: Number(change.cacheReadPerMillionUsd) }
          : {}),
        ...(typeof change.cacheWritePerMillionUsd === 'number'
          ? { cacheWritePerMillionUsd: Number(change.cacheWritePerMillionUsd) }
          : {}),
      },
      ...(typeof change.contextWindowTokens === 'number'
        ? { contextWindowTokens: Number(change.contextWindowTokens) }
        : {}),
      ...(typeof change.notes === 'string' ? { notes: change.notes.trim() } : {}),
      source: isApplicableSource(change.source) ? change.source : 'user_override',
      updatedAt: new Date().toISOString(),
    };

    this.commitRecords((current) => {
      const next = cloneRecords(current);
      next.set(buildPricingKey(providerId, modelId), record);
      return next;
    });
    this.syncRecordToDynamicCatalog(record);

    if (this.onUpdated) {
      try {
        this.onUpdated(record);
      } catch (error) {
        logger.warn('[ModelPricingSubsystem] onUpdated listener threw an error', {
          error: asErrorLike(error).message,
        });
      }
    }

    return { success: true, operation: 'set', providerId, modelId, record };
  }

  /** Returns a governed override without falling back to the catalog. */
  public getOverride(providerId: string, modelId: string): ModelPricingRecord | null {
    this.reloadPersistedStateIfChanged();
    const cleanModelId = modelId.trim().toLowerCase();
    if (!cleanModelId) return null;

    const cleanProviderId = providerId.trim().toLowerCase();
    if (cleanProviderId) {
      const record = this.records.get(buildPricingKey(cleanProviderId, cleanModelId));
      return record ? cloneRecord(record) : null;
    }

    const matches = Array.from(this.records.values()).filter(
      (record) => record.modelId.trim().toLowerCase() === cleanModelId,
    );
    return matches.length === 1 ? cloneRecord(matches[0]) : null;
  }

  public getPricing(providerId: string, modelId: string): ModelPricingRecord | null {
    const override = this.getOverride(providerId, modelId);
    if (override) return override;

    try {
      const catalogModel = DynamicModelCatalogService.getModel(modelId, providerId);
      return catalogModel?.cost ? this.catalogRecord(catalogModel) : null;
    } catch (error) {
      logger.warn('[ModelPricingSubsystem] Could not read the catalog fallback price.', {
        providerId,
        modelId,
        error: asErrorLike(error).message,
      });
      return null;
    }
  }

  public listOverrides(): ModelPricingRecord[] {
    this.reloadPersistedStateIfChanged();
    return Array.from(this.records.values(), cloneRecord);
  }

  public snapshot(): Record<string, unknown> {
    return { records: this.listOverrides() };
  }

  public restore(snapshot: Record<string, unknown>): void {
    const items = Array.isArray(snapshot.records) ? snapshot.records : [];
    const records = new Map<string, ModelPricingRecord>();
    for (const item of items) {
      const record = parsePersistedRecord(item);
      if (!record) throw new Error('The pricing snapshot contains an invalid record.');
      records.set(buildPricingKey(record.providerId, record.modelId), record);
    }

    this.commitRecords(() => records);
    this.catalog.invalidate();
    this.syncToDynamicCatalog();
  }

  public healthcheck(): boolean {
    return this.getPersistenceState().status !== 'stale';
  }

  private initialRecords(
    initialRecords: readonly ModelPricingRecord[] | undefined,
  ): Map<string, ModelPricingRecord> {
    const records = new Map<string, ModelPricingRecord>();
    for (const record of initialRecords ?? []) {
      records.set(buildPricingKey(record.providerId, record.modelId), cloneRecord(record));
    }
    return records;
  }

  private loadPersistedState(): void {
    const signature = readFileSignature(this.persistencePath);
    if (!signature) return;

    try {
      const records = parsePersistedRecords(fs.readFileSync(this.persistencePath, 'utf8'));
      this.records = records;
      this.fileSignature = signature;
      this.persistenceState = {
        status: 'ready',
        path: this.persistencePath,
        recordCount: records.size,
        lastValidAt: new Date().toISOString(),
        error: null,
      };
    } catch (error) {
      this.fileSignature = signature;
      this.persistenceState = {
        status: 'stale',
        path: this.persistencePath,
        recordCount: this.records.size,
        lastValidAt: null,
        error: asErrorLike(error).message,
      };
      logger.warn('[ModelPricingSubsystem] Could not load persisted pricing overrides.', {
        path: this.persistencePath,
        error: asErrorLike(error).message,
      });
    }
  }

  private commitRecords(
    mutate: (current: Map<string, ModelPricingRecord>) => Map<string, ModelPricingRecord>,
  ): { readonly before: number; readonly after: number } {
    return this.withPersistenceLock(() => {
      const current = this.readRecordsForUpdate();
      const next = mutate(current);
      this.writeRecords(next);
      this.records = cloneRecords(next);
      this.fileSignature = readFileSignature(this.persistencePath);
      this.persistenceState = {
        status: 'ready',
        path: this.persistencePath,
        recordCount: next.size,
        lastValidAt: new Date().toISOString(),
        error: null,
      };
      return { before: current.size, after: next.size };
    });
  }

  private readRecordsForUpdate(): Map<string, ModelPricingRecord> {
    if (!fs.existsSync(this.persistencePath)) return cloneRecords(this.records);
    try {
      return parsePersistedRecords(fs.readFileSync(this.persistencePath, 'utf8'));
    } catch (error) {
      logger.warn('[ModelPricingSubsystem] Replacing an invalid pricing file from the last valid state.', {
        path: this.persistencePath,
        error: asErrorLike(error).message,
      });
      return cloneRecords(this.records);
    }
  }

  private writeRecords(records: Map<string, ModelPricingRecord>): void {
    const directory = path.dirname(this.persistencePath);
    fs.mkdirSync(directory, { recursive: true });
    const temporaryPath = `${this.persistencePath}.${process.pid}.${randomBytes(4).toString('hex')}.tmp`;
    const payload = JSON.stringify(Array.from(records.values()), null, 2);
    try {
      fs.writeFileSync(temporaryPath, payload, 'utf8');
      fs.renameSync(temporaryPath, this.persistencePath);
    } catch (error) {
      try {
        fs.rmSync(temporaryPath, { force: true });
      } catch {
        // The temporary file may already have been renamed.
      }
      throw error;
    }
  }

  private withPersistenceLock<T>(action: () => T): T {
    const lockPath = `${this.persistencePath}.lock`;
    let lockHandle: number | null = null;
    try {
      lockHandle = fs.openSync(lockPath, 'wx');
    } catch (error) {
      if (isLockContention(error)) {
        throw new Error(`The pricing override file is locked by another process: ${lockPath}`);
      }
      throw error;
    }

    try {
      return action();
    } finally {
      try {
        fs.closeSync(lockHandle);
      } catch {
        // The handle is already closed.
      }
      try {
        fs.rmSync(lockPath, { force: true });
      } catch {
        // The lock file may already be gone.
      }
    }
  }

  private syncToDynamicCatalog(): void {
    for (const record of this.records.values()) {
      this.syncRecordToDynamicCatalog(record);
    }
  }

  private syncRecordToDynamicCatalog(record: ModelPricingRecord): void {
    try {
      this.catalog.setModelCost(
        record.providerId,
        record.modelId,
        {
          input: record.rates.inputPerMillionUsd,
          output: record.rates.outputPerMillionUsd,
          cache_read: record.rates.cacheReadPerMillionUsd,
          cache_write: record.rates.cacheWritePerMillionUsd,
        },
        record.contextWindowTokens,
      );
    } catch (error) {
      logger.warn('[ModelPricingSubsystem] Failed to merge the override into the model catalog.', {
        providerId: record.providerId,
        modelId: record.modelId,
        error: asErrorLike(error).message,
      });
    }
  }

  private catalogRecord(model: ModelDefinition): ModelPricingRecord {
    const cost = model.cost;
    if (!cost) throw new Error(`Model '${model.id}' has no catalog cost.`);
    return {
      providerId: model.providerId,
      modelId: model.id,
      rates: {
        inputPerMillionUsd: cost.input,
        outputPerMillionUsd: cost.output,
        cacheReadPerMillionUsd: cost.cache_read,
        cacheWritePerMillionUsd: cost.cache_write,
      },
      contextWindowTokens: model.limit?.context,
      source: 'catalog',
      updatedAt: new Date().toISOString(),
    };
  }
}
