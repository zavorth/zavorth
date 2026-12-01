import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { OnboardingApplicationService } from '../../../src/domain/onboarding/application/services/OnboardingApplicationService.js';
import type {
  OnboardingOperationContext,
  OnboardingOperationalAction,
  OnboardingOperationsPort,
} from '../../../src/domain/onboarding/application/services/OnboardingOperationsPort.js';
import type { OnboardingJourneyEvidence } from '../../../src/domain/onboarding/contracts/OnboardingJourneyContracts.js';
import {
  OnboardingIdempotencyConflictError,
  OnboardingRevisionConflictError,
} from '../../../src/domain/onboarding/domain/errors/OnboardingErrors.js';
import { JsonOnboardingRepository } from '../../../src/domain/onboarding/infrastructure/persistence/JsonOnboardingRepository.js';

const NOW = new Date('2026-11-23T12:00:00.000Z');
const SECRET_A = 'sk-proj-credential-a-abcdefghijklmnopqrstuvwxyz';
const SECRET_B = 'sk-proj-credential-b-abcdefghijklmnopqrstuvwxyz';

describe('Unified onboarding operational actions', () => {
  let projectRoot: string;

  beforeEach(() => {
    projectRoot = fs.mkdtempSync(path.join(os.tmpdir(), 'zavorth-operational-onboarding-'));
  });

  afterEach(() => {
    fs.rmSync(projectRoot, { recursive: true, force: true });
  });

  it('excludes credentials from state and replay does not repeat the external effect', async () => {
    const calls: OnboardingOperationalAction[] = [];
    const operations = operationsPort(async (command) => {
      calls.push(command);
      return { evidenceRefs: ['provider-operation:openai'] };
    });
    const service = createService(projectRoot, operations);
    const command = {
      action: 'apply_step' as const,
      actionId: 'provider-operation-1',
      expectedRevision: 0,
      operation: {
        step: 'provider' as const,
        providerId: 'openai',
        modelId: 'gpt-5',
        credential: SECRET_A,
      },
    };

    const applied = await service.executeUnifiedActionAsync(command);
    const replayed = await service.executeUnifiedActionAsync({
      ...command,
      operation: { ...command.operation, credential: SECRET_B },
    });

    expect(applied.replayed).toBe(false);
    expect(replayed.replayed).toBe(true);
    expect(replayed.receipt.requestHash).toBe(applied.receipt.requestHash);
    expect(calls).toHaveLength(1);
    const persisted = fs.readFileSync(
      new JsonOnboardingRepository({ projectRoot }).resolvePath(),
      'utf8',
    );
    expect(persisted).not.toContain(SECRET_A);
    expect(persisted).not.toContain(SECRET_B);
    expect(replayed.snapshot.drafts.provider).toEqual({ providerId: 'openai', modelId: 'gpt-5' });
  });

  it('rejects reused action IDs for a different non-secret intent without another effect', async () => {
    let calls = 0;
    const service = createService(projectRoot, operationsPort(async () => {
      calls += 1;
      return { evidenceRefs: [] };
    }));
    const command = {
      action: 'apply_step' as const,
      actionId: 'provider-operation-conflict',
      expectedRevision: 0,
      operation: {
        step: 'provider' as const,
        providerId: 'openai',
        modelId: 'gpt-5',
        credential: SECRET_A,
      },
    };
    await service.executeUnifiedActionAsync(command);

    await expect(service.executeUnifiedActionAsync({
      ...command,
      operation: { ...command.operation, modelId: 'gpt-5-mini', credential: SECRET_B },
    })).rejects.toThrow(OnboardingIdempotencyConflictError);
    expect(calls).toBe(1);
  });

  it('checks stale revisions before calling the operational adapter', async () => {
    let calls = 0;
    const service = createService(projectRoot, operationsPort(async () => {
      calls += 1;
      return { evidenceRefs: [] };
    }));

    await expect(service.executeUnifiedActionAsync({
      action: 'apply_step',
      actionId: 'stale-operation',
      expectedRevision: 1,
      operation: { step: 'security', preset: 'professional' },
    })).rejects.toThrow(OnboardingRevisionConflictError);
    expect(calls).toBe(0);
  });

  it('keeps the prior resumable draft and writes no success receipt after failure', async () => {
    const service = createService(projectRoot, operationsPort(async () => {
      throw new Error('sensitive downstream details must not be persisted');
    }));
    await service.executeUnifiedActionAsync({
      action: 'save_draft',
      actionId: 'provider-draft-before-failure',
      expectedRevision: 0,
      draft: { step: 'provider', providerId: 'openai', modelId: 'gpt-5' },
    });

    await expect(service.executeUnifiedActionAsync({
      action: 'apply_step',
      actionId: 'provider-failed-operation',
      expectedRevision: 1,
      operation: {
        step: 'provider',
        providerId: 'openai',
        modelId: 'gpt-5',
        credential: SECRET_A,
      },
    })).rejects.toThrow('sensitive downstream details must not be persisted');

    const snapshot = service.getUnifiedSnapshot();
    expect(snapshot.revision).toBe(1);
    expect(snapshot.drafts.provider?.providerId).toBe('openai');
    const persisted = fs.readFileSync(
      new JsonOnboardingRepository({ projectRoot }).resolvePath(),
      'utf8',
    );
    expect(persisted).not.toContain('provider-failed-operation');
    expect(persisted).not.toContain('sensitive downstream details');
    expect(persisted).not.toContain(SECRET_A);
  });

  it('holds the scope lock until the asynchronous effect finishes', async () => {
    let release!: () => void;
    const gate = new Promise<void>((resolve) => { release = resolve; });
    let entered = 0;
    const repository = new JsonOnboardingRepository({
      projectRoot,
      now: () => NOW,
      lockTimeoutMs: 500,
      lockWaitIntervalMs: 5,
    });
    const service = createService(projectRoot, operationsPort(async () => {
      entered += 1;
      await gate;
      return { evidenceRefs: [] };
    }), repository);

    const first = service.executeUnifiedActionAsync({
      action: 'apply_step',
      actionId: 'locked-operation',
      expectedRevision: 0,
      operation: { step: 'security', preset: 'professional' },
    });
    while (entered === 0) await new Promise((resolve) => setTimeout(resolve, 1));
    const second = service.executeUnifiedActionAsync({
      action: 'start',
      actionId: 'waiting-writer',
      expectedRevision: 0,
    });
    let secondSettled = false;
    void second.finally(() => { secondSettled = true; }).catch(() => {});
    await new Promise((resolve) => setTimeout(resolve, 25));

    expect(secondSettled).toBe(false);
    expect(fs.existsSync(`${repository.resolvePath()}.lock`)).toBe(true);
    release();
    await first;
    await expect(second).rejects.toThrow(OnboardingRevisionConflictError);
    expect(fs.existsSync(`${repository.resolvePath()}.lock`)).toBe(false);
  });

  it('rejects operational actions through the synchronous compatibility API', async () => {
    let calls = 0;
    const service = createService(projectRoot, operationsPort(async () => {
      calls += 1;
      return { evidenceRefs: [] };
    }));

    expect(() => service.executeUnifiedAction({
      action: 'execute_first_mission',
      actionId: 'sync-mission',
      expectedRevision: 0,
      templateId: 'dev-repo-review',
    })).toThrow(/asynchronous API/i);
    expect(calls).toBe(0);
  });
});

function operationsPort(
  execute: (
    command: OnboardingOperationalAction,
    context: OnboardingOperationContext,
  ) => ReturnType<OnboardingOperationsPort['execute']>,
): OnboardingOperationsPort {
  return { execute };
}

function createService(
  projectRoot: string,
  operations: OnboardingOperationsPort,
  repository?: JsonOnboardingRepository,
): OnboardingApplicationService {
  const evidence: OnboardingJourneyEvidence = {
    provider: {
      ready: true,
      status: 'ready',
      activeProvider: 'openai',
      activeModel: 'gpt-5',
      readyProviderCount: 1,
      evidenceRefs: ['provider:openai'],
    },
    security: { ready: true, activePreset: 'professional', evidenceRefs: [] },
    personalization: {
      ready: true,
      identityName: 'Zavorth',
      missingFields: [],
      evidenceRefs: [],
    },
  };
  return new OnboardingApplicationService({
    projectRoot,
    repository,
    operations,
    evidence: { inspect: () => evidence },
    now: () => NOW,
  });
}
