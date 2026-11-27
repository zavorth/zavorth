import fs from 'node:fs';
import path from 'node:path';
import { createHash, randomUUID } from 'node:crypto';
import type {
  OnboardingLegacyPersistedState,
  OnboardingPersistedState,
  OnboardingProfileId,
  OnboardingStatus,
  OnboardingStep,
  OnboardingSurface,
} from '../../contracts/OnboardingContracts.js';
import {
  OnboardingLegacyPersistedStateSchema,
  OnboardingPersistedStateV2Schema,
} from '../../contracts/OnboardingContracts.js';
import type { OnboardingScope } from '../../contracts/OnboardingJourneyContracts.js';
import { OnboardingLifecycleAggregate } from '../../domain/aggregates/OnboardingLifecycleAggregate.js';
import type {
  IOnboardingRepository,
  OnboardingRepositoryMutationInput,
  OnboardingRepositoryMutationResult,
  OnboardingRepositoryStateMutationInput,
} from '../../domain/repositories/IOnboardingRepository.js';
import { ExperienceProfileValue } from '../../domain/value-objects/ExperienceProfileValue.js';
import { CHANNEL_IDS } from '../../../channels/catalog/ChannelIdentifiers.js';
import {
  OnboardingIdempotencyConflictError,
  OnboardingLockTimeoutError,
  OnboardingPersistenceError,
  OnboardingRevisionConflictError,
} from '../../domain/errors/OnboardingErrors.js';

export type JsonOnboardingRepositoryOptions = {
  projectRoot?: string;
  now?: () => Date;
  stateFilePath?: string;
  lockWaitIntervalMs?: number;
  lockTimeoutMs?: number;
};

type FileLock = {
  path: string;
  descriptor: number;
  ownerToken: string;
};

const CONTROLLED_LEGACY_SUBJECT = /^(?:[a-z0-9]|[a-z0-9][a-z0-9_.-]{0,118}[a-z0-9_-])$/;
const WINDOWS_RESERVED_SUBJECT = /^(?:con|prn|aux|nul|com[1-9]|lpt[1-9])$/;

export class JsonOnboardingRepository implements IOnboardingRepository {
  private readonly projectRoot: string;
  private readonly now: () => Date;
  private readonly customStateFilePath?: string;
  private readonly lockWaitIntervalMs: number;
  private readonly lockTimeoutMs: number;

  constructor(options: JsonOnboardingRepositoryOptions = {}) {
    this.projectRoot = path.resolve(options.projectRoot || process.cwd());
    this.now = options.now || (() => new Date());
    this.customStateFilePath = options.stateFilePath ? path.resolve(options.stateFilePath) : undefined;
    this.lockWaitIntervalMs = options.lockWaitIntervalMs ?? 10;
    this.lockTimeoutMs = options.lockTimeoutMs ?? 5_000;
  }

  public resolvePath(userId = 'local-user', workspaceId = 'default'): string {
    const scope = resolveScope(userId, workspaceId);
    if (this.customStateFilePath) {
      if (scope.workspaceId !== 'default') {
        throw new OnboardingPersistenceError('A custom onboarding state path only supports the default workspace.');
      }
      return this.customStateFilePath;
    }

    if (
      scope.workspaceId === 'default' &&
      CONTROLLED_LEGACY_SUBJECT.test(scope.subjectId) &&
      !WINDOWS_RESERVED_SUBJECT.test(scope.subjectId)
    ) {
      if (scope.subjectId === 'local-user') {
        return path.join(this.projectRoot, 'data', 'runtime', 'first-run-human.json');
      }
      return path.join(
        this.projectRoot,
        'data',
        'runtime',
        'learning',
        'users',
        scope.subjectId,
        'first-run-human.json',
      );
    }

    const subjectDirectory = `subject-${hashScopePart(scope.subjectId)}`;
    if (scope.workspaceId === 'default') {
      return path.join(
        this.projectRoot,
        'data',
        'runtime',
        'learning',
        'users',
        subjectDirectory,
        'first-run-human.json',
      );
    }

    return path.join(
      this.projectRoot,
      'data',
      'runtime',
      'learning',
      'users',
      subjectDirectory,
      'workspaces',
      `workspace-${hashScopePart(scope.workspaceId)}`,
      'first-run-human.json',
    );
  }

  public exists(userId = 'local-user', workspaceId = 'default'): boolean {
    const scope = resolveScope(userId, workspaceId);
    return this.existingReadCandidates(scope).length > 0;
  }

  public deleteSync(userId = 'local-user', workspaceId = 'default'): void {
    const scope = resolveScope(userId, workspaceId);
    this.withLockSync(scope, () => {
      for (const candidate of this.existingReadCandidates(scope)) {
        fs.rmSync(candidate, { force: true });
      }
    });
  }

  public loadSync(userId = 'local-user', workspaceId = 'default'): OnboardingLifecycleAggregate {
    const scope = resolveScope(userId, workspaceId);
    const persisted = this.readPersistedStateSync(scope);
    if (!persisted) {
      return OnboardingLifecycleAggregate.createNew(scope.subjectId, this.now, scope.workspaceId);
    }
    return OnboardingLifecycleAggregate.restore(
      persisted,
      scope.subjectId,
      this.now,
      scope.workspaceId,
    );
  }

  public saveSync(
    aggregate: OnboardingLifecycleAggregate,
    userId = 'local-user',
    workspaceId = 'default',
  ): void {
    const scope = resolveScope(userId, workspaceId);
    this.assertAggregateScope(aggregate, scope);
    this.withLockSync(scope, () => this.saveAggregate(aggregate, scope));
  }

  public mutateSync(input: OnboardingRepositoryStateMutationInput): OnboardingLifecycleAggregate {
    return this.withLockSync(input.scope, () => {
      const aggregate = this.loadSync(input.scope.subjectId, input.scope.workspaceId);
      input.apply(aggregate);
      this.writeAggregateSync(aggregate, aggregate.Revision + 1);
      return aggregate;
    });
  }

  public executeSync(input: OnboardingRepositoryMutationInput): OnboardingRepositoryMutationResult {
    return this.withLockSync(input.scope, () => this.executeMutation(input));
  }

  public async execute(input: OnboardingRepositoryMutationInput): Promise<OnboardingRepositoryMutationResult> {
    return this.withLock(input.scope, () => this.executeMutationAsync(input));
  }

  public async load(userId = 'local-user', workspaceId = 'default'): Promise<OnboardingLifecycleAggregate> {
    return this.loadSync(userId, workspaceId);
  }

  public async save(
    aggregate: OnboardingLifecycleAggregate,
    userId = 'local-user',
    workspaceId = 'default',
  ): Promise<void> {
    const scope = resolveScope(userId, workspaceId);
    this.assertAggregateScope(aggregate, scope);
    await this.withLock(scope, () => this.saveAggregate(aggregate, scope));
  }

  private saveAggregate(aggregate: OnboardingLifecycleAggregate, scope: OnboardingScope): void {
    const current = this.readPersistedStateSync(scope);
    const actualRevision = current?.version === 2 ? current.revision : 0;
    if (actualRevision !== aggregate.Revision) {
      throw new OnboardingRevisionConflictError(aggregate.Revision, actualRevision);
    }
    this.writeAggregateSync(aggregate, actualRevision + 1);
  }

  private executeMutation(input: OnboardingRepositoryMutationInput): OnboardingRepositoryMutationResult {
    const aggregate = this.loadSync(input.scope.subjectId, input.scope.workspaceId);
    const existingReceipt = aggregate.ActionReceipts.find((receipt) => receipt.actionId === input.actionId);
    if (existingReceipt) {
      if (existingReceipt.requestHash !== input.requestHash) {
        throw new OnboardingIdempotencyConflictError(input.actionId);
      }
      return { aggregate, receipt: existingReceipt, replayed: true };
    }
    if (aggregate.Revision !== input.expectedRevision) {
      throw new OnboardingRevisionConflictError(input.expectedRevision, aggregate.Revision);
    }

    const pendingApplication = input.apply(aggregate);
    if (isPromiseLike(pendingApplication)) {
      throw new OnboardingPersistenceError(
        'Asynchronous onboarding operations require the asynchronous repository API.',
      );
    }
    const application = pendingApplication;
    const resultingRevision = aggregate.Revision + 1;
    const receipt = {
      actionId: input.actionId,
      action: input.action,
      requestHash: input.requestHash,
      resultingRevision,
      occurredAt: this.now().toISOString(),
      outcome: 'applied' as const,
      evidenceRefs: [...application.evidenceRefs],
    };
    aggregate.appendActionReceipt(receipt);
    this.writeAggregateSync(aggregate, resultingRevision);
    return { aggregate, receipt, replayed: false };
  }

  private async executeMutationAsync(
    input: OnboardingRepositoryMutationInput,
  ): Promise<OnboardingRepositoryMutationResult> {
    const aggregate = this.loadSync(input.scope.subjectId, input.scope.workspaceId);
    const existingReceipt = aggregate.ActionReceipts.find((receipt) => receipt.actionId === input.actionId);
    if (existingReceipt) {
      if (existingReceipt.requestHash !== input.requestHash) {
        throw new OnboardingIdempotencyConflictError(input.actionId);
      }
      return { aggregate, receipt: existingReceipt, replayed: true };
    }
    if (aggregate.Revision !== input.expectedRevision) {
      throw new OnboardingRevisionConflictError(input.expectedRevision, aggregate.Revision);
    }

    // External effects intentionally run after replay/revision checks and while
    // the scope lock is held, so concurrent retries cannot repeat an operation.
    const application = await input.apply(aggregate);
    const resultingRevision = aggregate.Revision + 1;
    const receipt = {
      actionId: input.actionId,
      action: input.action,
      requestHash: input.requestHash,
      resultingRevision,
      occurredAt: this.now().toISOString(),
      outcome: 'applied' as const,
      evidenceRefs: [...application.evidenceRefs],
    };
    aggregate.appendActionReceipt(receipt);
    this.writeAggregateSync(aggregate, resultingRevision);
    return { aggregate, receipt, replayed: false };
  }

  private readCandidates(scope: OnboardingScope): string[] {
    const target = this.resolvePath(scope.subjectId, scope.workspaceId);
    if (scope.workspaceId !== 'default') return [target];

    const candidates = [target];
    if (this.customStateFilePath && scope.subjectId === 'local-user') {
      candidates.push(path.join(this.projectRoot, 'data', 'runtime', 'first-run-human.json'));
    }
    if (
      (!this.customStateFilePath || scope.subjectId === 'local-user') &&
      isHistoricalLegacySubject(scope.subjectId)
    ) {
      candidates.push(path.join(
        this.projectRoot,
        'data',
        'runtime',
        'learning',
        'users',
        scope.subjectId,
        'first-run-human.json',
      ));
    }
    return [...new Set(candidates)];
  }

  private existingReadCandidates(scope: OnboardingScope): string[] {
    return this.readCandidates(scope).filter(hasExactExistingStateDirectory);
  }

  private readPersistedStateSync(scope: OnboardingScope): OnboardingPersistedState | null {
    const target = this.existingReadCandidates(scope)[0];
    if (!target) return null;

    let parsed: unknown;
    try {
      parsed = JSON.parse(fs.readFileSync(target, 'utf8'));
    } catch (error: unknown) {
      throw new OnboardingPersistenceError(`Cannot parse onboarding state at "${target}".`, { cause: error });
    }

    try {
      if (!isRecord(parsed)) {
        throw new OnboardingPersistenceError(`Invalid onboarding state at "${target}": expected a JSON object.`);
      }
      if (parsed.version === 2) {
        const state = OnboardingPersistedStateV2Schema.parse(parsed);
        assertCompletionConsistency(state.status, state.completed);
        this.assertPersistedScope(state, scope);
        return state;
      }
      if (parsed.version === 1 || parsed.version === undefined) {
        return OnboardingLegacyPersistedStateSchema.parse(this.normalizeLegacyRecord(parsed));
      }
      throw new OnboardingPersistenceError(`Unsupported onboarding state version "${String(parsed.version)}".`);
    } catch (error: unknown) {
      if (error instanceof OnboardingPersistenceError) throw error;
      throw new OnboardingPersistenceError(`Invalid onboarding state at "${target}".`, { cause: error });
    }
  }

  private writeAggregateSync(aggregate: OnboardingLifecycleAggregate, revision: number): void {
    const target = this.resolvePath(aggregate.Scope.subjectId, aggregate.Scope.workspaceId);
    const parentDir = path.dirname(target);
    fs.mkdirSync(parentDir, { recursive: true });
    if (fs.existsSync(target) && !hasExactExistingStateDirectory(target)) {
      throw new OnboardingPersistenceError(
        `Cannot persist onboarding state at "${target}" because its directory casing is ambiguous.`,
      );
    }
    const state = OnboardingPersistedStateV2Schema.parse(aggregate.toPersistedState(revision));
    const serialized = `${JSON.stringify(state, null, 2)}\n`;
    const temporaryPath = `${target}.tmp.${process.pid}.${randomUUID()}`;

    try {
      fs.writeFileSync(temporaryPath, serialized, { encoding: 'utf8', flag: 'wx' });
      fs.renameSync(temporaryPath, target);
      aggregate.markPersisted(revision);
    } catch (error: unknown) {
      if (fs.existsSync(temporaryPath)) fs.rmSync(temporaryPath, { force: true });
      throw new OnboardingPersistenceError(`Cannot persist onboarding state at "${target}".`, { cause: error });
    }
  }

  private withLockSync<T>(scope: OnboardingScope, operation: () => T): T {
    const target = this.resolvePath(scope.subjectId, scope.workspaceId);
    fs.mkdirSync(path.dirname(target), { recursive: true });
    const lock = this.acquireLockSync(`${target}.lock`, scopeKey(scope));
    try {
      return operation();
    } finally {
      this.releaseLock(lock);
    }
  }

  private async withLock<T>(scope: OnboardingScope, operation: () => T): Promise<T> {
    const target = this.resolvePath(scope.subjectId, scope.workspaceId);
    fs.mkdirSync(path.dirname(target), { recursive: true });
    const lock = await this.acquireLock(`${target}.lock`, scopeKey(scope));
    try {
      return await operation();
    } finally {
      this.releaseLock(lock);
    }
  }

  private acquireLockSync(lockPath: string, scope: string): FileLock {
    try {
      return this.openLock(lockPath);
    } catch (error: unknown) {
      if (errorCode(error) === 'EEXIST') {
        throw new OnboardingLockTimeoutError(scope, { cause: error });
      }
      throw new OnboardingPersistenceError(`Cannot create onboarding lock at "${lockPath}".`, { cause: error });
    }
  }

  private async acquireLock(lockPath: string, scope: string): Promise<FileLock> {
    const startedAt = Date.now();
    while (Date.now() - startedAt <= this.lockTimeoutMs) {
      try {
        return this.openLock(lockPath);
      } catch (error: unknown) {
        if (errorCode(error) !== 'EEXIST') {
          throw new OnboardingPersistenceError(`Cannot create onboarding lock at "${lockPath}".`, { cause: error });
        }
        await delay(this.lockWaitIntervalMs);
      }
    }
    throw new OnboardingLockTimeoutError(scope);
  }

  private openLock(lockPath: string): FileLock {
    const ownerToken = `${process.pid}:${randomUUID()}`;
    const descriptor = fs.openSync(lockPath, 'wx');
    try {
      fs.writeFileSync(descriptor, `${ownerToken}\n${this.now().toISOString()}\n`, 'utf8');
      return { path: lockPath, descriptor, ownerToken };
    } catch (error: unknown) {
      fs.closeSync(descriptor);
      this.removeOwnedLock(lockPath, ownerToken);
      throw error;
    }
  }

  private releaseLock(lock: FileLock): void {
    fs.closeSync(lock.descriptor);
    this.removeOwnedLock(lock.path, lock.ownerToken);
  }

  private removeOwnedLock(lockPath: string, ownerToken: string): void {
    try {
      const currentOwner = fs.readFileSync(lockPath, 'utf8').split('\n', 1)[0];
      if (currentOwner === ownerToken) fs.rmSync(lockPath, { force: true });
    } catch (error: unknown) {
      if (errorCode(error) !== 'ENOENT') {
        throw new OnboardingPersistenceError(`Cannot release onboarding lock at "${lockPath}".`, { cause: error });
      }
    }
  }

  private assertPersistedScope(persisted: OnboardingPersistedState, scope: OnboardingScope): void {
    if (persisted.version !== 2) return;
    if (persisted.scope.subjectId !== scope.subjectId || persisted.scope.workspaceId !== scope.workspaceId) {
      throw new OnboardingPersistenceError('Persisted onboarding scope does not match the requested scope.');
    }
  }

  private assertAggregateScope(aggregate: OnboardingLifecycleAggregate, scope: OnboardingScope): void {
    if (aggregate.Scope.subjectId !== scope.subjectId || aggregate.Scope.workspaceId !== scope.workspaceId) {
      throw new OnboardingPersistenceError('Aggregate scope does not match the persistence scope.');
    }
  }

  private normalizeLegacyRecord(raw: Record<string, unknown>): OnboardingLegacyPersistedState {
    const completed = raw.completed === undefined ? false : requireBoolean(raw.completed, 'completed');
    const step = raw.step === undefined ? 1 : requireStep(raw.step);

    let status: OnboardingStatus;
    if (raw.status !== undefined) {
      status = requireStatus(raw.status);
    } else if (completed) {
      status = 'completed';
    } else if (step > 1 || raw.language || raw.surface) {
      status = 'in_progress';
    } else {
      status = 'pending';
    }

    assertCompletionConsistency(status, completed);

    let profileId: OnboardingProfileId | null = null;
    if (raw.profileId !== undefined && raw.profileId !== null) {
      if (typeof raw.profileId !== 'string') throw new Error('Legacy profileId must be a string or null.');
      profileId = ExperienceProfileValue.create(raw.profileId).Id;
    }

    const posture = raw.posture !== undefined && raw.posture !== null
      ? raw.posture as OnboardingLegacyPersistedState['posture']
      : profileId
        ? ExperienceProfileValue.create(profileId).DerivedPosture.toSnapshot()
        : null;
    const linkedProvider = raw.linkedProvider !== undefined && raw.linkedProvider !== null
      ? raw.linkedProvider as OnboardingLegacyPersistedState['linkedProvider']
      : null;
    const isoNow = this.now().toISOString();

    return {
      version: 1,
      status,
      completed,
      step,
      profileId,
      posture,
      linkedProvider,
      language: optionalLegacyString(raw.language, 'language'),
      surface: optionalLegacySurface(raw.surface),
      allowLearning: raw.allowLearning === undefined || raw.allowLearning === null
        ? null
        : requireBoolean(raw.allowLearning, 'allowLearning'),
      startedAt: optionalLegacyString(raw.startedAt, 'startedAt') || isoNow,
      updatedAt: optionalLegacyString(raw.updatedAt, 'updatedAt') || isoNow,
      completedAt: optionalLegacyString(raw.completedAt, 'completedAt') || (completed ? isoNow : null),
    };
  }
}

function resolveScope(userId = 'local-user', workspaceId = 'default'): OnboardingScope {
  return {
    subjectId: userId.trim() || 'local-user',
    workspaceId: workspaceId.trim() || 'default',
  };
}

function isHistoricalLegacySubject(value: string): boolean {
  return (
    value !== '.' &&
    value !== '..' &&
    /^[A-Za-z0-9._@+-]{1,120}$/.test(value) &&
    !WINDOWS_RESERVED_SUBJECT.test(value.toLowerCase())
  );
}

function hasExactExistingStateDirectory(filePath: string): boolean {
  if (!fs.existsSync(filePath)) return false;
  const directory = path.dirname(filePath);
  try {
    return fs.readdirSync(path.dirname(directory)).includes(path.basename(directory));
  } catch {
    return false;
  }
}

function hashScopePart(value: string): string {
  return createHash('sha256').update(value, 'utf8').digest('hex').slice(0, 32);
}

function scopeKey(scope: OnboardingScope): string {
  return `${scope.subjectId}/${scope.workspaceId}`;
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return Boolean(value) && typeof value === 'object' && !Array.isArray(value);
}

function assertCompletionConsistency(status: OnboardingStatus, completed: boolean): void {
  if ((status === 'completed') !== completed) {
    throw new Error('Onboarding status and completed flag are inconsistent.');
  }
}

function requireBoolean(value: unknown, field: string): boolean {
  if (typeof value !== 'boolean') throw new Error(`Legacy ${field} must be a boolean.`);
  return value;
}

function requireStep(value: unknown): OnboardingStep {
  if (value === 1 || value === 2 || value === 3 || value === 4) return value;
  throw new Error('Legacy step must be 1, 2, 3 or 4.');
}

function requireStatus(value: unknown): OnboardingStatus {
  if (value === 'pending' || value === 'in_progress' || value === 'completed') return value;
  throw new Error('Legacy status is invalid.');
}

function optionalLegacyString(value: unknown, field: string): string | null {
  if (value === undefined || value === null) return null;
  if (typeof value !== 'string') throw new Error(`Legacy ${field} must be a string or null.`);
  return value;
}

function optionalLegacySurface(value: unknown): OnboardingSurface | null {
  if (value === undefined || value === null) return null;
  if (
    value === 'desktop' ||
    value === CHANNEL_IDS.telegram ||
    value === 'web' ||
    value === 'cli' ||
    value === 'channel'
  ) {
    return value;
  }
  throw new Error('Legacy surface is invalid.');
}

function errorCode(error: unknown): string | null {
  if (!error || typeof error !== 'object' || !('code' in error)) return null;
  return typeof error.code === 'string' ? error.code : null;
}

function isPromiseLike(value: unknown): value is PromiseLike<unknown> {
  return Boolean(value) && typeof (value as PromiseLike<unknown>).then === 'function';
}

function delay(milliseconds: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, milliseconds));
}
