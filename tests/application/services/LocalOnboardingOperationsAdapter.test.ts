import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { LocalOnboardingOperationsAdapter, type LocalOnboardingOperationsAdapterOptions } from '../../../src/application/services/LocalOnboardingOperationsAdapter.js';
import type { FirstRunPersonalizationService } from '../../../src/application/services/FirstRunPersonalizationService.js';
import type { SecureStorageService } from '../../../src/application/services/SecureStorageService.js';
import type { IntegrationDoctorSnapshot } from '../../../src/contracts/core/IntegrationHubContract.js';
import { IntegrationInstallerService } from '../../../src/domain/ecosystem/application/IntegrationInstallerService.js';
import type { IntegrationHubService } from '../../../src/domain/ecosystem/application/IntegrationHubService.js';
import type { OnboardingJourneyEvidence } from '../../../src/domain/onboarding/contracts/OnboardingJourneyContracts.js';
import { updateProviderInZavorthYaml } from '../../../src/shared/config/zavorthYaml.js';
import { writeProviderPreference } from '../../../src/domain/ecosystem/application/UserSelectionResolver.js';
import { applySecurityOperationalPreset } from '../../../src/domain/security/SecurityOperationalPreset.js';

const HOST_CONTEXT = {
  scope: { subjectId: 'local-user', workspaceId: 'default' },
  actionId: 'operation-1',
  now: () => new Date('2026-11-23T12:00:00.000Z'),
} as const;

const SECRET = '123456789:abcdefghijklmnopqrstuvwxyzABCDEFGHI';

describe('LocalOnboardingOperationsAdapter', () => {
  let projectRoot: string;

  beforeEach(() => {
    projectRoot = fs.mkdtempSync(path.join(os.tmpdir(), 'zavorth-onboarding-operations-'));
  });

  afterEach(() => {
    fs.rmSync(projectRoot, { recursive: true, force: true });
  });

  it('composes provider vault reference, YAML and active preference before fresh readiness evidence', async () => {
    const storeSecret = jest.fn(async () => 'provider-vault-ref');
    const updateProvider = jest.fn<typeof updateProviderInZavorthYaml>();
    const writePreference = jest.fn<typeof writeProviderPreference>();
    const evidence = readyEvidence();
    const inspect = jest.fn(() => evidence);
    const adapter = createAdapter({
      projectRoot,
      evidence: { inspect },
      provider: { storeSecret, updateProvider, writePreference },
    });

    const result = await adapter.execute({
      action: 'apply_step',
      actionId: HOST_CONTEXT.actionId,
      expectedRevision: 0,
      operation: {
        step: 'provider',
        providerId: 'openai',
        modelId: 'gpt-5',
        credential: 'sk-proj-transient-provider-secret',
      },
    }, HOST_CONTEXT);

    expect(storeSecret).toHaveBeenCalledWith('openai', 'sk-proj-transient-provider-secret');
    expect(updateProvider).toHaveBeenCalledWith('openai', {
      secretRef: 'provider-vault-ref',
      defaultModel: 'gpt-5',
    }, projectRoot);
    expect(writePreference).toHaveBeenCalledWith({
      providerId: 'openai',
      modelId: 'gpt-5',
      projectRoot,
    });
    expect(inspect).toHaveBeenCalledWith(HOST_CONTEXT.scope);
    expect(result.evidenceRefs).toContain('provider-operation:openai');
    expect(JSON.stringify(result)).not.toContain('sk-proj-transient-provider-secret');
  });

  it('rejects provider completion when fresh canonical evidence is not ready', async () => {
    const evidence = readyEvidence();
    evidence.provider.ready = false;
    const adapter = createAdapter({
      projectRoot,
      evidence: { inspect: () => evidence },
      provider: {
        storeSecret: async () => 'provider-vault-ref',
        updateProvider: jest.fn<typeof updateProviderInZavorthYaml>(),
        writePreference: jest.fn<typeof writeProviderPreference>(),
      },
    });

    await expect(adapter.execute({
      action: 'apply_step',
      actionId: HOST_CONTEXT.actionId,
      expectedRevision: 0,
      operation: { step: 'provider', providerId: 'openai', modelId: 'gpt-5' },
    }, HOST_CONTEXT)).rejects.toThrow(/readiness evidence is not ready/i);
  });

  it('stores channel credentials encrypted without plaintext public state or env binding', async () => {
    const stateFile = path.join(projectRoot, 'integration-state.json');
    const secretsFile = path.join(projectRoot, 'integration-secrets.json');
    const installer = new IntegrationInstallerService({
      stateFile,
      secretsFile,
      secureStorageService: encryptedStorage(),
      now: HOST_CONTEXT.now,
    });
    const getDoctorSnapshot = jest.fn<IntegrationHubService['getDoctorSnapshot']>(
      () => channelDoctor(),
    );
    const adapter = createAdapter({
      projectRoot,
      evidence: { inspect: () => readyEvidence() },
      channels: {
        buildDraft: installer.buildDraft.bind(installer),
        getStoredSecretKeys: installer.getStoredSecretKeys.bind(installer),
        getDoctorSnapshot,
      },
    });

    const result = await adapter.execute({
      action: 'apply_step',
      actionId: HOST_CONTEXT.actionId,
      expectedRevision: 0,
      operation: {
        step: 'channels',
        channelId: 'telegram',
        mode: 'api',
        answers: { telegram_allowed_user_ids: '123456789' },
        credentials: { telegram_bot_token: SECRET },
      },
    }, HOST_CONTEXT);

    expect(result.evidenceRefs).toEqual([
      'channel-configured:telegram',
      'channel-ready:telegram',
    ]);
    expect(getDoctorSnapshot).toHaveBeenCalledWith('telegram');
    expect(installer.getInstalled('telegram')?.answers).toEqual({
      telegram_allowed_user_ids: '123456789',
    });
    expect(fs.readFileSync(stateFile, 'utf8')).not.toContain(SECRET);
    expect(fs.readFileSync(secretsFile, 'utf8')).not.toContain(SECRET);
    expect(installer.getStoredSecretValue('telegram', 'telegram_bot_token')).toBe(SECRET);
    expect(fs.existsSync(path.join(projectRoot, '.env'))).toBe(false);
  });

  it('rejects channel answers that are not owned by the manifest before persistence', async () => {
    const buildDraft = jest.fn<IntegrationHubService['buildDraft']>();
    const installer = new IntegrationInstallerService({
      stateFile: path.join(projectRoot, 'state.json'),
      secretsFile: path.join(projectRoot, 'secrets.json'),
      secureStorageService: encryptedStorage(),
    });
    buildDraft.mockImplementation(installer.buildDraft.bind(installer));
    const adapter = createAdapter({
      projectRoot,
      evidence: { inspect: () => readyEvidence() },
      channels: {
        buildDraft,
        getStoredSecretKeys: installer.getStoredSecretKeys.bind(installer),
        getDoctorSnapshot: () => channelDoctor(),
      },
    });

    await expect(adapter.execute({
      action: 'apply_step',
      actionId: HOST_CONTEXT.actionId,
      expectedRevision: 0,
      operation: {
        step: 'channels',
        channelId: 'telegram',
        answers: { telegram_bot_token: 'must-not-be-public' },
        credentials: {},
      },
    }, HOST_CONTEXT)).rejects.toThrow(/public answers do not match/i);
    expect(buildDraft).toHaveBeenCalledTimes(1);
    expect(buildDraft.mock.calls[0][0].persist).toBe(false);
    expect(installer.getInstalled('telegram')).toBeNull();
  });

  it('maps canonical mission execution and legacy validation results into first-mission evidence', async () => {
    const executeFirstMission = jest.fn(async () => ({
      missionId: 'dev-repo-review',
      receiptId: 'killer-dev-repo-review-live',
      evidenceRefs: ['mission-verification:digest'],
    }));
    const validate = jest.fn(async () => ({
      missionId: 'safe-audit',
      receiptId: 'killer-safe-audit-live',
      evidenceRefs: ['mission-verification:legacy-digest'],
    }));
    const adapter = createAdapter({
      projectRoot,
      evidence: { inspect: () => readyEvidence() },
      missions: { executeFirstMission, validate },
    });

    await expect(adapter.execute({
      action: 'execute_first_mission',
      actionId: HOST_CONTEXT.actionId,
      expectedRevision: 0,
      templateId: 'dev-repo-review',
    }, HOST_CONTEXT)).resolves.toEqual({
      evidenceRefs: ['mission-verification:digest'],
      firstMissionReceipt: {
        missionId: 'dev-repo-review',
        receiptId: 'killer-dev-repo-review-live',
      },
    });
    await expect(adapter.execute({
      action: 'record_first_mission',
      actionId: HOST_CONTEXT.actionId,
      expectedRevision: 0,
      missionId: 'safe-audit',
      receiptId: 'client-reference',
    }, HOST_CONTEXT)).resolves.toEqual({
      evidenceRefs: ['mission-verification:legacy-digest'],
      firstMissionReceipt: {
        missionId: 'safe-audit',
        receiptId: 'killer-safe-audit-live',
      },
    });
    expect(executeFirstMission).toHaveBeenCalledWith('dev-repo-review');
    expect(validate).toHaveBeenCalledWith('safe-audit', 'client-reference');
  });

  it('fails host-global operations explicitly for another scope before side effects', async () => {
    const storeSecret = jest.fn(async () => 'provider-vault-ref');
    const adapter = createAdapter({
      projectRoot,
      evidence: { inspect: () => readyEvidence() },
      provider: {
        storeSecret,
        updateProvider: jest.fn<typeof updateProviderInZavorthYaml>(),
        writePreference: jest.fn<typeof writeProviderPreference>(),
      },
    });

    await expect(adapter.execute({
      action: 'apply_step',
      actionId: HOST_CONTEXT.actionId,
      expectedRevision: 0,
      operation: {
        step: 'provider',
        providerId: 'openai',
        credential: 'sk-proj-transient-provider-secret',
      },
    }, {
      ...HOST_CONTEXT,
      scope: { subjectId: 'another-user', workspaceId: 'default' },
    })).rejects.toThrow(/unavailable for this subject\/workspace scope/i);
    expect(storeSecret).not.toHaveBeenCalled();
  });

  it('applies and reads back security and personalization through their canonical boundaries', async () => {
    const applySecurity = jest.fn<typeof applySecurityOperationalPreset>();
    const applyAnswers = jest.fn<FirstRunPersonalizationService['applyAnswers']>();
    const adapter = createAdapter({
      projectRoot,
      evidence: { inspect: () => readyEvidence() },
      applySecurity,
      personalization: { applyAnswers },
    });

    await expect(adapter.execute({
      action: 'apply_step',
      actionId: HOST_CONTEXT.actionId,
      expectedRevision: 0,
      operation: { step: 'security', preset: 'professional' },
    }, HOST_CONTEXT)).resolves.toMatchObject({
      evidenceRefs: expect.arrayContaining(['security-operation:professional']),
    });
    await expect(adapter.execute({
      action: 'apply_step',
      actionId: HOST_CONTEXT.actionId,
      expectedRevision: 0,
      operation: { step: 'personalization', answers: { agentName: 'Zavorth' } },
    }, HOST_CONTEXT)).resolves.toMatchObject({
      evidenceRefs: expect.arrayContaining(['personalization-operation:applied']),
    });
    expect(applySecurity).toHaveBeenCalledWith(expect.objectContaining({
      preset: 'professional',
      projectRoot,
      appliedBy: 'unified-onboarding',
    }));
    expect(applyAnswers).toHaveBeenCalledWith(
      { agentName: 'Zavorth' },
      { completeBootstrap: true },
    );
  });
});

function createAdapter(
  options: LocalOnboardingOperationsAdapterOptions,
): LocalOnboardingOperationsAdapter {
  return new LocalOnboardingOperationsAdapter(options);
}

function readyEvidence(): OnboardingJourneyEvidence {
  return {
    provider: {
      ready: true,
      status: 'ready',
      activeProvider: 'openai',
      activeModel: 'gpt-5',
      readyProviderCount: 1,
      evidenceRefs: ['provider:openai'],
    },
    security: {
      ready: true,
      activePreset: 'professional',
      evidenceRefs: ['security:professional'],
    },
    personalization: {
      ready: true,
      identityName: 'Zavorth',
      missingFields: [],
      evidenceRefs: ['personalization:ready'],
    },
  };
}

function encryptedStorage(): SecureStorageService {
  return {
    isEnabled: () => true,
    isEncrypted: (value: string | null | undefined) => String(value || '').startsWith('enc:v1:'),
    encryptString: (value: string | null | undefined) => value === null || value === undefined
      ? null
      : `enc:v1:${Buffer.from(value, 'utf8').toString('base64')}`,
    decryptString: (value: string | null | undefined) => value === null || value === undefined
      ? null
      : Buffer.from(value.slice('enc:v1:'.length), 'base64').toString('utf8'),
  } as SecureStorageService;
}

function channelDoctor(): IntegrationDoctorSnapshot {
  return {
    generatedAt: HOST_CONTEXT.now().toISOString(),
    integrationId: 'telegram',
    label: 'Telegram',
    nickname: null,
    status: 'ok',
    binding: {
      kind: 'service',
      key: 'telegram',
      status: 'ready',
      summary: 'Configured for the test boundary.',
    },
    configured: true,
    selectedMode: 'api',
    enabledCapabilities: ['chat'],
    probe: null,
    findings: [],
    nextAction: {
      label: 'Probe',
      command: 'integrations:doctor',
      reason: 'Confirm live delivery separately.',
    },
  };
}
