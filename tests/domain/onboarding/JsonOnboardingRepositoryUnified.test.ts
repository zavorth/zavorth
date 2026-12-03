import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { OnboardingApplicationService } from '../../../src/domain/onboarding/application/services/OnboardingApplicationService.js';
import { OnboardingPersistedStateSchema } from '../../../src/domain/onboarding/contracts/OnboardingContracts.js';
import {
  OnboardingLockTimeoutError,
  OnboardingPersistenceError,
} from '../../../src/domain/onboarding/domain/errors/OnboardingErrors.js';
import { JsonOnboardingRepository } from '../../../src/domain/onboarding/infrastructure/persistence/JsonOnboardingRepository.js';
import type { OnboardingJourneyEvidence } from '../../../src/domain/onboarding/contracts/OnboardingJourneyContracts.js';

const NOW = new Date('2026-11-21T12:00:00.000Z');

describe('JsonOnboardingRepository unified persistence', () => {
  let projectRoot: string;

  beforeEach(() => {
    projectRoot = fs.mkdtempSync(path.join(os.tmpdir(), 'zavorth-unified-repository-'));
  });

  afterEach(() => {
    fs.rmSync(projectRoot, { recursive: true, force: true });
  });

  it('migrates v1 lazily and writes v2 only on the first mutation', () => {
    const repository = new JsonOnboardingRepository({ projectRoot, now: () => NOW });
    const target = repository.resolvePath('local-user');
    fs.mkdirSync(path.dirname(target), { recursive: true });
    const legacy = {
      version: 1,
      status: 'completed',
      completed: true,
      step: 4,
      profileId: 'developer',
      posture: null,
      linkedProvider: {
        providerId: 'legacy-hint',
        modelId: null,
        configuredAt: NOW.toISOString(),
        source: 'imported',
      },
      language: 'pt-BR',
      surface: 'web',
      allowLearning: true,
      startedAt: NOW.toISOString(),
      updatedAt: NOW.toISOString(),
      completedAt: NOW.toISOString(),
    };
    fs.writeFileSync(target, JSON.stringify(legacy), 'utf8');

    const loaded = repository.loadSync('local-user');
    const migrated = loaded.toPersistedState();
    expect(migrated.version).toBe(2);
    expect(migrated.scope).toEqual({ subjectId: 'local-user', workspaceId: 'default' });
    expect(migrated.revision).toBe(0);
    expect(JSON.parse(fs.readFileSync(target, 'utf8')).version).toBe(1);

    repository.saveSync(loaded, 'local-user');
    const persisted = OnboardingPersistedStateSchema.parse(JSON.parse(fs.readFileSync(target, 'utf8')));
    expect(persisted.version).toBe(2);
    expect(persisted.profileId).toBe('developer');
    expect(persisted.linkedProvider?.providerId).toBe('legacy-hint');
    expect(persisted.revision).toBe(1);
  });

  it('refuses to replace corrupt v2 state with a fresh aggregate', () => {
    const repository = new JsonOnboardingRepository({ projectRoot, now: () => NOW });
    const target = repository.resolvePath('local-user');
    fs.mkdirSync(path.dirname(target), { recursive: true });
    const corrupt = '{"version":2,"scope":';
    fs.writeFileSync(target, corrupt, 'utf8');

    expect(() => repository.loadSync('local-user')).toThrow(OnboardingPersistenceError);
    expect(fs.readFileSync(target, 'utf8')).toBe(corrupt);
  });

  it('rejects semantically invalid v2 state without modifying it', () => {
    const repository = new JsonOnboardingRepository({ projectRoot, now: () => NOW });
    const target = repository.resolvePath('local-user');
    fs.mkdirSync(path.dirname(target), { recursive: true });
    const corrupt = JSON.stringify({ version: 2, scope: { subjectId: 'local-user', workspaceId: 'default' } });
    fs.writeFileSync(target, corrupt, 'utf8');

    expect(() => repository.loadSync('local-user')).toThrow(/Invalid onboarding state/);
    expect(fs.readFileSync(target, 'utf8')).toBe(corrupt);
  });

  it.each([
    ['non-object JSON', 'false'],
    ['array JSON', '[]'],
    ['string JSON', '"legacy"'],
    ['coerced completed flag', JSON.stringify({ version: 1, completed: 'false' })],
    ['contradictory completed status', JSON.stringify({ version: 1, status: 'completed', completed: false, step: 4 })],
    ['contradictory incomplete status', JSON.stringify({ version: 1, status: 'in_progress', completed: true, step: 4 })],
    ['credential material in a linked provider', JSON.stringify({
      version: 1,
      completed: false,
      step: 3,
      linkedProvider: {
        providerId: 'openai',
        modelId: 'sk-proj-abcdefghijklmnopqrstuvwxyz123456',
        configuredAt: NOW.toISOString(),
        source: 'imported',
      },
    })],
  ])('rejects %s without migrating it', (_label, content) => {
    const repository = new JsonOnboardingRepository({ projectRoot, now: () => NOW });
    const target = repository.resolvePath('local-user');
    fs.mkdirSync(path.dirname(target), { recursive: true });
    fs.writeFileSync(target, content, 'utf8');

    expect(() => repository.loadSync('local-user')).toThrow(OnboardingPersistenceError);
    expect(fs.readFileSync(target, 'utf8')).toBe(content);
  });

  it('does not inherit a legacy state whose directory casing belongs to another subject', () => {
    const repository = new JsonOnboardingRepository({ projectRoot, now: () => NOW });
    const legacyPath = path.join(
      projectRoot,
      'data',
      'runtime',
      'learning',
      'users',
      'Case',
      'first-run-human.json',
    );
    fs.mkdirSync(path.dirname(legacyPath), { recursive: true });
    fs.writeFileSync(legacyPath, JSON.stringify({
      version: 1,
      completed: false,
      step: 2,
      language: 'pt',
      surface: null,
      allowLearning: null,
      completedAt: null,
      updatedAt: NOW.toISOString(),
      startedAt: NOW.toISOString(),
    }), 'utf8');

    const loaded = repository.loadSync('case');

    expect(loaded.LegacyPreferences.language).toBeNull();
    expect(loaded.Step).toBe(1);
    expect(loaded.Revision).toBe(0);
  });

  it('isolates identical subjects across workspaces', () => {
    const first = new OnboardingApplicationService({ projectRoot, now: () => NOW });
    first.executeUnifiedAction({
      action: 'select_profile',
      actionId: 'workspace-a-profile',
      expectedRevision: 0,
      subjectId: 'subject-1',
      workspaceId: 'workspace-a',
      profileId: 'creator',
    });
    first.executeUnifiedAction({
      action: 'select_profile',
      actionId: 'workspace-b-profile',
      expectedRevision: 0,
      subjectId: 'subject-1',
      workspaceId: 'workspace-b',
      profileId: 'business',
    });

    expect(first.getUnifiedSnapshot({ subjectId: 'subject-1', workspaceId: 'workspace-a' }).scope.workspaceId).toBe('workspace-a');
    expect(first.getSnapshot('subject-1', 'workspace-a').profileId).toBe('creator');
    expect(first.getSnapshot('subject-1', 'workspace-b').profileId).toBe('business');
  });

  it('does not collide or traverse directories for non-canonical scope ids', () => {
    const repository = new JsonOnboardingRepository({ projectRoot, now: () => NOW });
    const unsafe = repository.resolvePath('team/../member', 'default');
    const safe = repository.resolvePath('team_.._member', 'default');
    const dot = repository.resolvePath('..', 'default');

    expect(unsafe).not.toBe(safe);
    expect(repository.resolvePath('team/../member', 'workspace-a')).not.toBe(
      repository.resolvePath('team_.._member', 'workspace-a'),
    );
    const windowsUnsafe = [
      repository.resolvePath('foo:bar'),
      repository.resolvePath('foo.'),
      repository.resolvePath('con'),
      repository.resolvePath('Case'),
      repository.resolvePath('case'),
    ];
    for (const target of windowsUnsafe) {
      const directory = path.basename(path.dirname(target));
      expect(directory).toMatch(/^[a-z0-9_-]+$/);
      expect(directory.endsWith('.')).toBe(false);
      expect(directory.includes(':')).toBe(false);
    }
    expect(windowsUnsafe[3]?.toLowerCase()).not.toBe(windowsUnsafe[4]?.toLowerCase());
    for (const target of [unsafe, safe, dot]) {
      expect(target.startsWith(projectRoot)).toBe(true);
      expect(target.split(path.sep)).not.toContain('..');
    }
    expect(path.basename(path.dirname(dot))).not.toBe('learning');
    expect(repository.resolvePath('local-user')).toBe(
      path.join(projectRoot, 'data', 'runtime', 'first-run-human.json'),
    );
  });

  it('never takes over a foreign stale lock in the synchronous compatibility path', () => {
    const repository = new JsonOnboardingRepository({
      projectRoot,
      now: () => NOW,
      lockTimeoutMs: 20,
      lockWaitIntervalMs: 1,
    });
    const target = repository.resolvePath('local-user');
    const lockPath = `${target}.lock`;
    fs.mkdirSync(path.dirname(target), { recursive: true });
    fs.writeFileSync(lockPath, 'foreign-owner\n', 'utf8');
    fs.utimesSync(lockPath, new Date(0), new Date(0));
    const aggregate = repository.loadSync('local-user');

    expect(() => repository.saveSync(aggregate, 'local-user')).toThrow(OnboardingLockTimeoutError);
    expect(fs.readFileSync(lockPath, 'utf8')).toBe('foreign-owner\n');
  });

  it('waits asynchronously without blocking timers or taking over stale locks', async () => {
    const repository = new JsonOnboardingRepository({
      projectRoot,
      now: () => NOW,
      lockTimeoutMs: 500,
      lockWaitIntervalMs: 5,
    });
    const evidence = emptyEvidence();
    const service = new OnboardingApplicationService({
      projectRoot,
      repository,
      now: () => NOW,
      evidence: { inspect: () => evidence },
    });
    const target = repository.resolvePath('local-user');
    const lockPath = `${target}.lock`;
    fs.mkdirSync(path.dirname(target), { recursive: true });
    fs.writeFileSync(lockPath, 'foreign-owner\n', 'utf8');
    fs.utimesSync(lockPath, new Date(0), new Date(0));

    const pending = service.executeUnifiedActionAsync({
      action: 'start',
      actionId: 'async-lock-start',
      expectedRevision: 0,
    });
    let timerFired = false;
    await new Promise<void>((resolve) => {
      setTimeout(() => {
        timerFired = true;
        resolve();
      }, 30);
    });

    expect(timerFired).toBe(true);
    expect(fs.readFileSync(lockPath, 'utf8')).toBe('foreign-owner\n');
    fs.rmSync(lockPath);
    const result = await pending;
    expect(result.snapshot.revision).toBe(1);
    expect(fs.existsSync(lockPath)).toBe(false);
  });

  it('allows only one writer at the same expected revision across service instances', async () => {
    const first = new OnboardingApplicationService({ projectRoot, now: () => NOW });
    const second = new OnboardingApplicationService({ projectRoot, now: () => NOW });
    const command = (actionId: string, profileId: 'creator' | 'business') => ({
      action: 'select_profile' as const,
      actionId,
      expectedRevision: 0,
      profileId,
    });

    const results = await Promise.allSettled([
      Promise.resolve().then(() => first.executeUnifiedAction(command('first-writer', 'creator'))),
      Promise.resolve().then(() => second.executeUnifiedAction(command('second-writer', 'business'))),
    ]);

    expect(results.filter((result) => result.status === 'fulfilled')).toHaveLength(1);
    expect(results.filter((result) => result.status === 'rejected')).toHaveLength(1);
    expect(first.getUnifiedSnapshot().revision).toBe(1);
  });
});

function emptyEvidence(): OnboardingJourneyEvidence {
  return {
    provider: {
      ready: false,
      status: 'missing_auth',
      activeProvider: null,
      activeModel: null,
      readyProviderCount: 0,
      evidenceRefs: [],
    },
    security: { ready: false, activePreset: null, evidenceRefs: [] },
    personalization: {
      ready: false,
      identityName: null,
      missingFields: [],
      evidenceRefs: [],
    },
  };
}
