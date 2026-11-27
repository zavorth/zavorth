import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { ZavorthFirstRunHumanOnboardingService } from '../../../../src/domain/workspace/application/ZavorthFirstRunHumanOnboardingService.js';
import { resolveLearningRuntimePolicy } from '../../../../src/domain/governance/application/ZavorthLearningRuntimePolicy.js';
import { OnboardingApplicationService } from '../../../../src/domain/onboarding/application/services/OnboardingApplicationService.js';
import { OnboardingPersistedStateSchema } from '../../../../src/domain/onboarding/contracts/OnboardingContracts.js';
import { JsonOnboardingRepository } from '../../../../src/domain/onboarding/infrastructure/persistence/JsonOnboardingRepository.js';
import type { OnboardingJourneyEvidence } from '../../../../src/domain/onboarding/contracts/OnboardingJourneyContracts.js';

describe('ZavorthFirstRunHumanOnboardingService', () => {
  let tempDir: string;

  beforeEach(() => {
    tempDir = fs.mkdtempSync(path.join(os.tmpdir(), 'zavorth-first-run-'));
  });

  afterEach(() => {
    fs.rmSync(tempDir, { recursive: true, force: true });
  });

  it('walks three human steps and enables autonomous learning', () => {
    const s = new ZavorthFirstRunHumanOnboardingService({ projectRoot: tempDir });
    expect(s.needsOnboarding()).toBe(true);
    expect(s.answer('english').handled).toBe(true);
    expect(s.buildSnapshot().state.step).toBe(2);
    expect(s.answer('telegram').handled).toBe(true);
    expect(s.buildSnapshot().state.step).toBe(3);
    const done = s.answer('yes');
    expect(done.completedNow).toBe(true);
    expect(s.needsOnboarding()).toBe(false);
    expect(resolveLearningRuntimePolicy({ projectRoot: tempDir, userId: 'local-user' }).mode).toBe('autonomous');
  });

  it('accepts skip and card-style applyStep', () => {
    const service = new ZavorthFirstRunHumanOnboardingService({ projectRoot: tempDir });
    service.applyStep({ language: 'en', surface: 'desktop', allowLearning: false });
    expect(service.needsOnboarding()).toBe(false);
    expect(resolveLearningRuntimePolicy({ projectRoot: tempDir, userId: 'local-user' }).mode).toBe('governed');
  });

  it('does not match free-text setup NLU packs (agent-first)', () => {
    const service = new ZavorthFirstRunHumanOnboardingService({ projectRoot: tempDir });
    expect(service.matchNaturalCommand('comecar')).toBeNull();
    expect(service.matchNaturalCommand('pular setup')).toBeNull();
    expect(service.matchNaturalCommand('refazer setup')).toBeNull();
  });

  it('supports structured applyStep without free-text surface interception', () => {
    const service = new ZavorthFirstRunHumanOnboardingService({ projectRoot: tempDir });
    expect(service.needsOnboarding()).toBe(true);
    service.applyStep({ language: 'en' });
    expect(service.buildSnapshot().state.step).toBe(2);
    service.applyStep({ surface: 'telegram' });
    expect(service.buildSnapshot().state.step).toBe(3);
    service.applyStep({ allowLearning: true });
    expect(service.needsOnboarding()).toBe(false);
    expect(service.buildSnapshot().headline).toMatch(/Ready/i);
  });

  it('isolates first-run state and learning mode per userId', () => {
    const a = new ZavorthFirstRunHumanOnboardingService({ projectRoot: tempDir, userId: 'user-a' });
    const b = new ZavorthFirstRunHumanOnboardingService({ projectRoot: tempDir, userId: 'user-b' });
    a.complete({ language: 'pt', surface: 'telegram', allowLearning: true });
    b.complete({ language: 'en', surface: 'web', allowLearning: false });

    expect(a.needsOnboarding()).toBe(false);
    expect(b.needsOnboarding()).toBe(false);
    expect(a.buildSnapshot().state.language).toBe('pt');
    expect(b.buildSnapshot().state.language).toBe('en');
    expect(resolveLearningRuntimePolicy({ projectRoot: tempDir, userId: 'user-a', env: {} }).mode).toBe('autonomous');
    expect(resolveLearningRuntimePolicy({ projectRoot: tempDir, userId: 'user-b', env: {} }).mode).toBe('governed');

    const pathA = path.join(tempDir, 'data', 'runtime', 'learning', 'users', 'user-a', 'first-run-human.json');
    const pathB = path.join(tempDir, 'data', 'runtime', 'learning', 'users', 'user-b', 'first-run-human.json');
    expect(fs.existsSync(pathA)).toBe(true);
    expect(fs.existsSync(pathB)).toBe(true);
  });

  it('migrates the previous scoped local-user state instead of resetting it on the first write', () => {
    const scopedPath = path.join(
      tempDir,
      'data',
      'runtime',
      'learning',
      'users',
      'local-user',
      'first-run-human.json',
    );
    fs.mkdirSync(path.dirname(scopedPath), { recursive: true });
    fs.writeFileSync(scopedPath, JSON.stringify({
      version: 1,
      completed: false,
      step: 2,
      language: 'pt',
      surface: null,
      allowLearning: null,
      completedAt: null,
      updatedAt: '2026-11-01T10:00:00.000Z',
      startedAt: '2026-11-01T09:00:00.000Z',
    }), 'utf8');
    const service = new ZavorthFirstRunHumanOnboardingService({ projectRoot: tempDir });

    service.applyStep({ surface: 'web' });

    const hostPath = path.join(tempDir, 'data', 'runtime', 'first-run-human.json');
    const persisted = OnboardingPersistedStateSchema.parse(
      JSON.parse(fs.readFileSync(hostPath, 'utf8')),
    );
    expect(persisted.version).toBe(2);
    expect(persisted.language).toBe('pt');
    expect(persisted.surface).toBe('web');
    expect(persisted.step).toBe(3);
    expect(persisted.startedAt).toBe('2026-11-01T09:00:00.000Z');
  });

  it('preserves the legacy host state on the first write to a custom local-user path', () => {
    const hostPath = path.join(tempDir, 'data', 'runtime', 'first-run-human.json');
    const customPath = path.join(tempDir, 'custom', 'first-run-human.json');
    fs.mkdirSync(path.dirname(hostPath), { recursive: true });
    fs.writeFileSync(hostPath, JSON.stringify({
      version: 1,
      completed: false,
      step: 2,
      language: 'pt',
      surface: null,
      allowLearning: null,
      completedAt: null,
      updatedAt: '2026-11-01T10:00:00.000Z',
      startedAt: '2026-11-01T09:00:00.000Z',
    }), 'utf8');
    const service = new ZavorthFirstRunHumanOnboardingService({
      projectRoot: tempDir,
      stateFilePath: customPath,
    });

    service.applyStep({ surface: 'web' });

    const persisted = OnboardingPersistedStateSchema.parse(
      JSON.parse(fs.readFileSync(customPath, 'utf8')),
    );
    expect(persisted.version).toBe(2);
    expect(persisted.language).toBe('pt');
    expect(persisted.surface).toBe('web');
    expect(persisted.step).toBe(3);
    expect(persisted.startedAt).toBe('2026-11-01T09:00:00.000Z');
  });

  it('migrates historically valid mixed-case and scoped user IDs to their hashed path', () => {
    const userId = 'User@Example+Legacy';
    const legacyPath = path.join(
      tempDir,
      'data',
      'runtime',
      'learning',
      'users',
      userId,
      'first-run-human.json',
    );
    fs.mkdirSync(path.dirname(legacyPath), { recursive: true });
    fs.writeFileSync(legacyPath, JSON.stringify({
      version: 1,
      completed: false,
      step: 2,
      language: 'pt-BR',
      surface: null,
      allowLearning: null,
      completedAt: null,
      updatedAt: '2026-11-01T10:00:00.000Z',
      startedAt: '2026-11-01T09:00:00.000Z',
    }), 'utf8');
    const repository = new JsonOnboardingRepository({ projectRoot: tempDir });
    const service = new ZavorthFirstRunHumanOnboardingService({ projectRoot: tempDir, userId });

    service.applyStep({ surface: 'web' });

    const statePath = repository.resolvePath(userId);
    expect(statePath).not.toBe(legacyPath);
    const persisted = OnboardingPersistedStateSchema.parse(
      JSON.parse(fs.readFileSync(statePath, 'utf8')),
    );
    expect(persisted.version).toBe(2);
    expect(persisted.language).toBe('pt-BR');
    expect(persisted.surface).toBe('web');
    expect(persisted.step).toBe(3);
    expect(persisted.startedAt).toBe('2026-11-01T09:00:00.000Z');
  });

  it('keeps the unified journey aligned with legacy compatibility writes', () => {
    const legacy = new ZavorthFirstRunHumanOnboardingService({
      projectRoot: tempDir,
      userId: 'journey-sync',
    });
    legacy.applyStep({ language: 'pt-BR', surface: 'web', allowLearning: true });
    const legacyState = legacy.buildSnapshot().state;
    const onboarding = new OnboardingApplicationService({
      projectRoot: tempDir,
      evidence: { inspect: () => emptyEvidence() },
    });

    const snapshot = onboarding.getUnifiedSnapshot({ subjectId: 'journey-sync' });

    expect(snapshot.startedAt).toBe(legacyState.startedAt);
    expect(snapshot.surface).toBe('web');
    expect(snapshot.locale).toBe('pt');
  });

  it('replaces an existing unified start timestamp when the legacy journey resets', () => {
    let current = new Date('2026-11-01T09:00:00.000Z');
    const now = () => current;
    const onboarding = new OnboardingApplicationService({
      projectRoot: tempDir,
      now,
      evidence: { inspect: () => emptyEvidence() },
    });
    onboarding.executeUnifiedAction({
      action: 'start',
      actionId: 'legacy-reset-start',
      expectedRevision: 0,
      subjectId: 'journey-reset',
      surface: 'cli',
      locale: 'en',
    });
    const legacy = new ZavorthFirstRunHumanOnboardingService({
      projectRoot: tempDir,
      userId: 'journey-reset',
      now,
    });
    current = new Date('2026-11-01T10:00:00.000Z');

    const resetState = legacy.reset().state;
    const snapshot = onboarding.getUnifiedSnapshot({ subjectId: 'journey-reset' });

    expect(resetState.startedAt).toBe('2026-11-01T10:00:00.000Z');
    expect(snapshot.startedAt).toBe(resetState.startedAt);
    expect(snapshot.startedAt).not.toBe('2026-11-01T09:00:00.000Z');
  });

  it('preserves unified v2 journey and receipts when the legacy writer completes', () => {
    const evidence = emptyEvidence();
    const onboarding = new OnboardingApplicationService({
      projectRoot: tempDir,
      evidence: { inspect: () => evidence },
    });
    onboarding.executeUnifiedAction({
      action: 'select_profile',
      actionId: 'legacy-writer-profile',
      expectedRevision: 0,
      subjectId: '123',
      profileId: 'developer',
    });
    onboarding.executeUnifiedAction({
      action: 'save_draft',
      actionId: 'legacy-writer-draft',
      expectedRevision: 1,
      subjectId: '123',
      draft: {
        step: 'personalization',
        answers: { agentName: 'Aegis' },
      },
    });

    const legacy = new ZavorthFirstRunHumanOnboardingService({
      projectRoot: tempDir,
      userId: '123',
    });
    legacy.applyStep({ language: 'en', surface: 'telegram', allowLearning: false });

    const statePath = new JsonOnboardingRepository({ projectRoot: tempDir }).resolvePath('123');
    const persisted = OnboardingPersistedStateSchema.parse(
      JSON.parse(fs.readFileSync(statePath, 'utf8')),
    );
    expect(persisted.version).toBe(2);
    if (persisted.version !== 2) throw new Error('Expected persisted onboarding v2.');
    expect(persisted.completed).toBe(true);
    expect(persisted.profileId).toBe('developer');
    expect(persisted.journey.drafts.personalization?.answers.agentName).toBe('Aegis');
    expect(persisted.receipts.map((receipt) => receipt.actionId)).toEqual([
      'legacy-writer-profile',
      'legacy-writer-draft',
    ]);
    expect(persisted.revision).toBe(4);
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
