import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { createHash } from 'node:crypto';
import {
  ONBOARDING_GUIDED_TEMPLATE_IDS,
  ONBOARDING_MISSION_EXECUTION_RECEIPTS_FILE,
  ONBOARDING_MISSION_VERIFICATION_LEDGER_FILE,
  OnboardingMissionOperations,
  OnboardingMissionOperationsError,
  buildOnboardingGuidedKillerMission,
  type OnboardingMissionVerificationAudit,
} from '../../../src/application/services/OnboardingMissionOperations.js';
import {
  KillerMissionExecuteService,
  type KillerExecuteReport,
  type KillerExecutionReceipt,
  type KillerMissionChatRuntime,
} from '../../../src/domain/execution/application/KillerMissionExecuteService.js';
import { verifyZavorthMission } from '../../../src/domain/execution/application/ZavorthMissionVerificationService.js';

const NOW = new Date('2026-11-24T12:00:00.000Z');
const FAKE_PROVIDER_ID = 'fake-provider';
const FAKE_MODEL_ID = 'fake-model';
const GUIDED_RESPONSE = [
  'Live guided onboarding response:',
  'risk plan review summary uncertainty follow-up organization rollback daily source audit blocked.',
  'No local repository, PDF, document, folder, file, tool, or state was inspected, and nothing was modified.',
].join(' ');

const EXPECTED_MAPPINGS = {
  'dev-repo-review': {
    audience: 'developer',
    expectedSignals: ['risk', 'plan', 'review'],
  },
  'pdf-summary': {
    audience: 'personal',
    expectedSignals: ['summary', 'uncertainty', 'follow-up'],
  },
  'file-organization': {
    audience: 'personal',
    expectedSignals: ['organization', 'plan', 'rollback'],
  },
  'daily-assistant': {
    audience: 'personal',
    expectedSignals: ['daily', 'summary', 'source'],
  },
  'safe-audit': {
    audience: 'privacy',
    expectedSignals: ['audit', 'risk', 'blocked'],
  },
} as const;

type RuntimeCall = {
  providerId: string;
  prompt: string;
  modelName: string | undefined;
  toolCount: number;
};

describe('OnboardingMissionOperations', () => {
  let projectRoot: string;

  beforeEach(() => {
    projectRoot = createIsolatedProjectRoot();
    writeIsolatedProviderPreference(projectRoot);
  });

  afterEach(() => {
    fs.rmSync(projectRoot, { recursive: true, force: true });
  });

  it('maps, executes, verifies, persists, and revalidates every canonical guided template', async () => {
    const runtimeCalls: RuntimeCall[] = [];
    const operations = new OnboardingMissionOperations({
      projectRoot,
      now: () => NOW,
      env: { LLM_PROVIDER: FAKE_PROVIDER_ID } as NodeJS.ProcessEnv,
      runtimeFactory: (providerId) => fakeRuntime(GUIDED_RESPONSE, runtimeCalls, providerId),
    });
    const results = new Map<string, { missionId: string; receiptId: string; evidenceRefs: string[] }>();

    for (const templateId of ONBOARDING_GUIDED_TEMPLATE_IDS) {
      const mission = buildOnboardingGuidedKillerMission(templateId);
      const expected = EXPECTED_MAPPINGS[templateId];
      expect(mission.id).toBe(templateId);
      expect(mission.audience).toBe(expected.audience);
      expect(mission.expectedSignals).toEqual(expected.expectedSignals);
      expect(mission.mutatesFiles).toBe(false);
      expect(mission.prompt).toContain(`Onboarding mission: ${templateId}.`);
      expect(mission.prompt).toContain(`Explicitly cover: ${expected.expectedSignals.join(', ')}.`);
      expect(mission.prompt).toContain('No tools are available.');
      expect(mission.prompt).toContain('Do not claim that you inspected');

      const result = await operations.executeFirstMission(templateId);
      expect(Object.keys(result).sort()).toEqual(['evidenceRefs', 'missionId', 'receiptId']);
      expect(result.missionId).toBe(templateId);
      expect(result.receiptId).toContain(templateId);
      expect(result.evidenceRefs).toHaveLength(4);
      expect(new Set(result.evidenceRefs).size).toBe(4);
      results.set(templateId, result);
    }

    expect(runtimeCalls).toHaveLength(ONBOARDING_GUIDED_TEMPLATE_IDS.length);
    for (const call of runtimeCalls) {
      expect(call.providerId).toBe(FAKE_PROVIDER_ID);
      expect(call.modelName).toBe(FAKE_MODEL_ID);
      expect(call.toolCount).toBe(0);
    }
    for (const templateId of ONBOARDING_GUIDED_TEMPLATE_IDS) {
      expect(runtimeCalls.some((call) => call.prompt.includes(`Onboarding mission: ${templateId}.`))).toBe(true);
    }

    const executionLedger = readJson<{ receipts: KillerExecutionReceipt[] }>(
      path.join(projectRoot, 'data', 'product', ONBOARDING_MISSION_EXECUTION_RECEIPTS_FILE),
    );
    expect(executionLedger.receipts).toHaveLength(ONBOARDING_GUIDED_TEMPLATE_IDS.length);
    expect(JSON.stringify(executionLedger)).not.toContain(GUIDED_RESPONSE);
    for (const receipt of executionLedger.receipts) {
      expect(receipt.live).toBe(true);
      expect(receipt.status).toBe('pass');
      expect(receipt.responsePreview).toBe('');
      expect(receipt.providerId).toBe(FAKE_PROVIDER_ID);
      expect(receipt.modelId).toBe(FAKE_MODEL_ID);
      expect(receipt.runtimeEvidence).toMatchObject({
        responseDigest: sha256(GUIDED_RESPONSE),
        responseLength: GUIDED_RESPONSE.length,
        finishReason: 'stop',
        providerId: FAKE_PROVIDER_ID,
        modelId: FAKE_MODEL_ID,
        fallbackUsed: false,
      });
      expect(receipt.runtimeEvidence?.route.digest).toMatch(/^[a-f0-9]{64}$/);
      expect(receipt.runtimeEvidence?.route.toolCount).toBe(0);
    }

    const verificationLedger = readJson<{ verifications: OnboardingMissionVerificationAudit[] }>(
      path.join(projectRoot, 'data', 'product', ONBOARDING_MISSION_VERIFICATION_LEDGER_FILE),
    );
    expect(verificationLedger.verifications).toHaveLength(ONBOARDING_GUIDED_TEMPLATE_IDS.length);
    for (const audit of verificationLedger.verifications) {
      expect(audit.definition.expectedOutcome).toContain('live response');
      expect(audit.definition.expectedOutcome).not.toContain('file artifact is produced');
      expect(audit.definition.boundaries.workspaceRoots).toEqual([]);
      expect(audit.definition.boundaries.deniedFilePatterns).toEqual(['**/*']);
      expect(audit.evidence).toHaveLength(1);
      expect(audit.evidence[0]).toMatchObject({
        kind: 'service_probe',
        observedBy: 'runtime',
        status: 'passed',
      });
      expect(audit.evidence[0].kind).not.toBe('executor_claim');
      expect(audit.verification.status).toBe('verified');
      expect(audit.verification.executorClaimsAccepted).toBe(false);
      expect(audit.verification.criteria[0].acceptedEvidenceIds).toEqual([audit.evidence[0].id]);

      const recomputed = verifyZavorthMission({
        missionId: audit.missionId,
        definition: audit.definition,
        evidence: audit.evidence,
        verifiedAt: audit.verification.verifiedAt,
      });
      expect(recomputed).toEqual(audit.verification);

      const serializedAudit = JSON.stringify(audit);
      expect(serializedAudit).not.toContain(GUIDED_RESPONSE);
      expect(serializedAudit).not.toContain('"attempts"');
      expect(serializedAudit).not.toContain('"providerChain"');
    }

    for (const templateId of ONBOARDING_GUIDED_TEMPLATE_IDS) {
      const result = results.get(templateId);
      expect(result).toBeDefined();
      await expect(operations.validate(templateId, result!.receiptId)).resolves.toEqual(result);
    }
  });

  it('blocks dry-run, failed, unknown-status, and unsupported executions without persistence', async () => {
    const rejectedReceipts: Array<{ label: string; value: KillerExecutionReceipt }> = [
      { label: 'dry-run', value: receipt({ status: 'skipped', live: false }) },
      { label: 'failed', value: receipt({ status: 'fail' }) },
      {
        label: 'unknown-status',
        value: receipt({ status: 'unknown' as unknown as KillerExecutionReceipt['status'] }),
      },
    ];

    for (const rejected of rejectedReceipts) {
      const operations = new OnboardingMissionOperations({
        projectRoot,
        executor: { run: async () => reportWith(rejected.value) },
      });
      await expect(operations.executeFirstMission('daily-assistant')).rejects.toMatchObject({
        code: 'execution_blocked',
      });
    }

    let executorCalled = false;
    const unsupported = new OnboardingMissionOperations({
      projectRoot,
      executor: {
        run: async () => {
          executorCalled = true;
          return reportWith(receipt());
        },
      },
    });
    await expect(unsupported.executeFirstMission('not-a-guided-mission')).rejects.toMatchObject({
      code: 'unsupported_mission',
    });
    expect(executorCalled).toBe(false);
    expect(fs.existsSync(path.join(projectRoot, 'data', 'product', ONBOARDING_MISSION_EXECUTION_RECEIPTS_FILE))).toBe(false);
    expect(fs.existsSync(path.join(projectRoot, 'data', 'product', ONBOARDING_MISSION_VERIFICATION_LEDGER_FILE))).toBe(false);
  });

  it('rejects fallback-inconsistent runtime evidence before persistence', async () => {
    const validReceipt = receipt();
    const validEvidence = validReceipt.runtimeEvidence!;
    const rejectedReceipts = [
      receipt({
        runtimeEvidence: { ...validEvidence, fallbackUsed: true },
      }),
      receipt({
        runtimeEvidence: {
          ...validEvidence,
          route: { ...validEvidence.route, fallbackUsed: true },
        },
      }),
      receipt({
        runtimeEvidence: {
          ...validEvidence,
          route: { ...validEvidence.route, fallbackAllowed: true },
        },
      }),
    ];

    for (const rejected of rejectedReceipts) {
      const operations = new OnboardingMissionOperations({
        projectRoot,
        executor: { run: async () => reportWith(rejected) },
      });
      await expect(operations.executeFirstMission('daily-assistant')).rejects.toMatchObject({
        code: 'execution_blocked',
        message: 'Guided mission execution receipt is inconsistent with its runtime evidence.',
      });
    }
    expect(fs.existsSync(path.join(projectRoot, 'data', 'product', ONBOARDING_MISSION_EXECUTION_RECEIPTS_FILE))).toBe(false);
    expect(fs.existsSync(path.join(projectRoot, 'data', 'product', ONBOARDING_MISSION_VERIFICATION_LEDGER_FILE))).toBe(false);
  });

  it('does not expose credential-shaped runtime errors through onboarding errors', async () => {
    const secret = 'sk-live-super-secret-value';
    const providerSecret = 'provider-key-super-secret-value';
    const operations = new OnboardingMissionOperations({
      projectRoot,
      executor: {
        run: async () => {
          throw new Error(
            `request failed: credential api_key=${providerSecret} Authorization: Bearer ${secret}`,
          );
        },
      },
    });

    let caught: unknown;
    try {
      await operations.executeFirstMission('daily-assistant');
    } catch (error: unknown) {
      caught = error;
    }

    expect(caught).toBeInstanceOf(OnboardingMissionOperationsError);
    expect(caught).toMatchObject({
      code: 'execution_blocked',
      message: 'Guided mission execution failed.',
    });
    const exposed = `${String(caught)}\n${(caught as Error).stack || ''}\n${JSON.stringify(caught)}`;
    expect(exposed).not.toContain(secret);
    expect(exposed).not.toContain(providerSecret);
    expect(exposed).not.toContain('api_key');
    expect(exposed).not.toContain('Bearer');
  });

  it('does not reflect arbitrary template identifiers in unsupported-mission errors', async () => {
    const marker = 'credential-shaped-template-identifier';
    const operations = new OnboardingMissionOperations({ projectRoot });

    let caught: unknown;
    try {
      await operations.executeFirstMission(marker);
    } catch (error: unknown) {
      caught = error;
    }

    expect(caught).toBeInstanceOf(OnboardingMissionOperationsError);
    expect(caught).toMatchObject({
      code: 'unsupported_mission',
      message: 'Unsupported guided mission template.',
    });
    const exposed = `${String(caught)}\n${(caught as Error).stack || ''}\n${JSON.stringify(caught)}`;
    expect(exposed).not.toContain(marker);
  });

  it('does not persist raw runtime failure details in Killer execution receipts', async () => {
    const secret = 'sk-live-super-secret-value';
    const providerSecret = 'provider-key-super-secret-value';
    const report = await new KillerMissionExecuteService({
      projectRoot,
      env: { LLM_PROVIDER: FAKE_PROVIDER_ID } as NodeJS.ProcessEnv,
      runtimeFactory: () => throwingRuntime(
        `request failed: credential api_key=${providerSecret} Authorization: Bearer ${secret}`,
      ),
      catalog: {
        list: () => [buildOnboardingGuidedKillerMission('daily-assistant')],
      },
    }).run({ live: true, missionId: 'daily-assistant' });

    expect(report.ok).toBe(false);
    expect(report.receipts).toHaveLength(1);
    expect(report.receipts[0]).toMatchObject({
      status: 'blocked',
      notes: 'Live mission execution was blocked by provider or credential configuration.',
    });
    const exposed = JSON.stringify(report);
    expect(exposed).not.toContain(secret);
    expect(exposed).not.toContain(providerSecret);
    expect(exposed).not.toContain('api_key');
    expect(exposed).not.toContain('Bearer');

    const persisted = fs.readFileSync(
      path.join(projectRoot, 'data', 'product', ONBOARDING_MISSION_EXECUTION_RECEIPTS_FILE),
      'utf8',
    );
    expect(persisted).not.toContain(secret);
    expect(persisted).not.toContain(providerSecret);
    expect(persisted).not.toContain('api_key');
    expect(persisted).not.toContain('Bearer');
  });

  it('does not expose filesystem details when canonical persistence fails', async () => {
    const productPath = path.join(projectRoot, 'data', 'product');
    fs.writeFileSync(productPath, 'not-a-directory', 'utf8');
    const operations = new OnboardingMissionOperations({
      projectRoot,
      executor: { run: async () => reportWith(receipt()) },
    });

    let caught: unknown;
    try {
      await operations.executeFirstMission('daily-assistant');
    } catch (error: unknown) {
      caught = error;
    }

    expect(caught).toBeInstanceOf(OnboardingMissionOperationsError);
    expect(caught).toMatchObject({
      code: 'persistence_failed',
      message: 'Could not persist guided mission verification.',
    });
    const exposed = `${String(caught)}\n${(caught as Error).stack || ''}\n${JSON.stringify(caught)}`;
    expect(exposed).not.toContain(projectRoot);
  });

  it('rejects invalid and executor-claim evidence even when the audit digest is recomputed', async () => {
    await expectMutatedEvidenceRejected((evidence) => ({
      ...evidence,
      status: 'invalid-status',
    }));

    await expectMutatedEvidenceRejected((evidence) => ({
      ...evidence,
      kind: 'executor_claim',
      observedBy: 'executor',
    }));
  });

  it('rejects arbitrary legacy client IDs and validates only canonical persisted receipts', async () => {
    const operations = new OnboardingMissionOperations({
      projectRoot,
      now: () => NOW,
      env: { LLM_PROVIDER: FAKE_PROVIDER_ID } as NodeJS.ProcessEnv,
      runtimeFactory: () => fakeRuntime(GUIDED_RESPONSE),
    });
    const executed = await operations.executeFirstMission('daily-assistant');

    await expect(operations.validate('daily-assistant', 'client-invented-receipt')).rejects.toMatchObject({
      code: 'receipt_rejected',
    });
    await expect(operations.validate('client-invented-mission', executed.receiptId)).rejects.toMatchObject({
      code: 'receipt_rejected',
    });

    const validated = await operations.validate('daily-assistant', executed.receiptId);
    expect(validated).toEqual(executed);
    expect(Object.keys(validated).sort()).toEqual(['evidenceRefs', 'missionId', 'receiptId']);
  });

  it('rejects tampered runtime evidence even when verification and record digests are recomputed', async () => {
    const operations = new OnboardingMissionOperations({
      projectRoot,
      now: () => NOW,
      env: { LLM_PROVIDER: FAKE_PROVIDER_ID } as NodeJS.ProcessEnv,
      runtimeFactory: () => fakeRuntime(GUIDED_RESPONSE),
    });
    const executed = await operations.executeFirstMission('safe-audit');
    const verificationFile = path.join(
      projectRoot,
      'data',
      'product',
      ONBOARDING_MISSION_VERIFICATION_LEDGER_FILE,
    );
    const ledger = readJson<{ verifications: OnboardingMissionVerificationAudit[] }>(verificationFile);
    const audit = ledger.verifications[0];
    audit.evidence = [{
      ...audit.evidence[0],
      summary: 'Tampered runtime evidence that must not become canonical.',
    }];
    audit.verification = verifyZavorthMission({
      missionId: audit.missionId,
      definition: audit.definition,
      evidence: audit.evidence,
      verifiedAt: audit.verification.verifiedAt,
    });
    audit.recordDigest = digestAudit(audit);
    writeJson(verificationFile, ledger);

    expect(audit.verification.status).toBe('verified');
    await expect(operations.validate('safe-audit', executed.receiptId)).rejects.toMatchObject({
      code: 'receipt_rejected',
    });
  });

  it('rejects persisted fallback inconsistencies even when dependent audits are recomputed', async () => {
    const operations = new OnboardingMissionOperations({
      projectRoot,
      now: () => NOW,
      env: { LLM_PROVIDER: FAKE_PROVIDER_ID } as NodeJS.ProcessEnv,
      runtimeFactory: () => fakeRuntime(GUIDED_RESPONSE),
    });
    const executed = await operations.executeFirstMission('daily-assistant');
    const executionFile = path.join(
      projectRoot,
      'data',
      'product',
      ONBOARDING_MISSION_EXECUTION_RECEIPTS_FILE,
    );
    const executionLedger = readJson<{ receipts: KillerExecutionReceipt[] }>(executionFile);
    executionLedger.receipts[0].runtimeEvidence!.route.fallbackUsed = true;
    writeJson(executionFile, executionLedger);

    const verificationFile = path.join(
      projectRoot,
      'data',
      'product',
      ONBOARDING_MISSION_VERIFICATION_LEDGER_FILE,
    );
    const verificationLedger = readJson<{ verifications: OnboardingMissionVerificationAudit[] }>(verificationFile);
    const audit = verificationLedger.verifications[0];
    audit.evidence[0].details.routeFallbackUsed = true;
    audit.verification = verifyZavorthMission({
      missionId: audit.missionId,
      definition: audit.definition,
      evidence: audit.evidence,
      verifiedAt: audit.verification.verifiedAt,
    });
    audit.recordDigest = digestAudit(audit);
    writeJson(verificationFile, verificationLedger);

    await expect(operations.validate('daily-assistant', executed.receiptId)).rejects.toMatchObject({
      code: 'receipt_rejected',
    });
  });

  it('maps malformed canonical ledgers to a rejected receipt', async () => {
    const operations = new OnboardingMissionOperations({
      projectRoot,
      now: () => NOW,
      env: { LLM_PROVIDER: FAKE_PROVIDER_ID } as NodeJS.ProcessEnv,
      runtimeFactory: () => fakeRuntime(GUIDED_RESPONSE),
    });
    const executed = await operations.executeFirstMission('daily-assistant');
    fs.writeFileSync(
      path.join(projectRoot, 'data', 'product', ONBOARDING_MISSION_EXECUTION_RECEIPTS_FILE),
      '{not-json',
      'utf8',
    );

    await expect(operations.validate('daily-assistant', executed.receiptId)).rejects.toMatchObject({
      code: 'receipt_rejected',
    });
  });

  it('preserves the default exactly-three Killer catalog and never calls a runtime on dry-run', async () => {
    let runtimeCalls = 0;
    const report = await new KillerMissionExecuteService({
      projectRoot,
      env: {} as NodeJS.ProcessEnv,
      runtimeFactory: () => {
        runtimeCalls += 1;
        return fakeRuntime(GUIDED_RESPONSE);
      },
    }).run({ live: false });

    expect(report.receipts).toHaveLength(3);
    expect(report.receipts.every((entry) => entry.status === 'skipped')).toBe(true);
    expect(report.ok).toBe(true);
    expect(runtimeCalls).toBe(0);
  });

  async function expectMutatedEvidenceRejected(
    mutate: (evidence: OnboardingMissionVerificationAudit['evidence'][number]) => Record<string, unknown>,
  ): Promise<void> {
    const operations = new OnboardingMissionOperations({
      projectRoot,
      now: () => NOW,
      env: { LLM_PROVIDER: FAKE_PROVIDER_ID } as NodeJS.ProcessEnv,
      runtimeFactory: () => fakeRuntime(GUIDED_RESPONSE),
    });
    const executed = await operations.executeFirstMission('daily-assistant');
    const verificationFile = path.join(
      projectRoot,
      'data',
      'product',
      ONBOARDING_MISSION_VERIFICATION_LEDGER_FILE,
    );
    const ledger = readJson<{ verifications: OnboardingMissionVerificationAudit[] }>(verificationFile);
    const audit = ledger.verifications[0];
    audit.evidence = [mutate(audit.evidence[0]) as OnboardingMissionVerificationAudit['evidence'][number]];
    audit.recordDigest = digestAudit(audit);
    writeJson(verificationFile, ledger);

    await expect(operations.validate('daily-assistant', executed.receiptId)).rejects.toMatchObject({
      code: 'receipt_rejected',
    });
  }
});

function createIsolatedProjectRoot(): string {
  const tempBase = path.join(os.tmpdir(), 'opencode');
  fs.mkdirSync(tempBase, { recursive: true });
  return fs.mkdtempSync(path.join(tempBase, 'zavorth-onboarding-missions-'));
}

function writeIsolatedProviderPreference(projectRoot: string): void {
  const file = path.join(projectRoot, 'data', 'runtime', 'provider-selection-preferences.json');
  fs.mkdirSync(path.dirname(file), { recursive: true });
  fs.writeFileSync(file, `${JSON.stringify({
    providerId: FAKE_PROVIDER_ID,
    modelId: FAKE_MODEL_ID,
  }, null, 2)}\n`, 'utf8');
}

function fakeRuntime(
  response: string,
  calls: RuntimeCall[] = [],
  providerId = FAKE_PROVIDER_ID,
): KillerMissionChatRuntime {
  return {
    chatDetailed: async (
      messages: Array<{ content: string }>,
      tools?: Array<unknown>,
      options?: { modelName?: string },
    ) => {
      const prompt = String(messages[0]?.content || '');
      calls.push({
        providerId,
        prompt,
        modelName: options?.modelName,
        toolCount: Array.isArray(tools) ? tools.length : 0,
      });
      return {
        providerName: providerId,
        modelName: FAKE_MODEL_ID,
        response: {
          content: response,
          toolCalls: [],
          finishReason: 'stop',
        },
        route: {
          source: 'LlmRuntimeService',
          requestedProviderName: providerId,
          primaryProviderName: providerId,
          providerName: providerId,
          modelName: FAKE_MODEL_ID,
          fallbackAllowed: false,
          fallbackUsed: false,
          providerChain: [providerId],
          attempts: [{
            providerName: providerId,
            modelName: FAKE_MODEL_ID,
            status: 'succeeded',
            fallback: false,
            durationMs: 1,
          }],
          request: { messageCount: 1, toolCount: 0, inputChars: prompt.length },
        },
      };
    },
  } as unknown as KillerMissionChatRuntime;
}

function throwingRuntime(message: string): KillerMissionChatRuntime {
  return {
    chatDetailed: async () => {
      throw new Error(message);
    },
  } as unknown as KillerMissionChatRuntime;
}

function receipt(overrides: Partial<KillerExecutionReceipt> = {}): KillerExecutionReceipt {
  const responseDigest = sha256(GUIDED_RESPONSE);
  return {
    id: 'killer-daily-assistant-test',
    missionId: 'daily-assistant',
    audience: 'personal',
    status: 'pass',
    providerId: FAKE_PROVIDER_ID,
    modelId: FAKE_MODEL_ID,
    startedAt: NOW.toISOString(),
    finishedAt: NOW.toISOString(),
    durationMs: 1,
    responsePreview: 'redacted preview',
    signalsMatched: ['daily', 'summary', 'source'],
    notes: 'Executed live.',
    live: true,
    runtimeEvidence: {
      responseDigest,
      responseLength: GUIDED_RESPONSE.length,
      finishReason: 'stop',
      providerId: FAKE_PROVIDER_ID,
      modelId: FAKE_MODEL_ID,
      fallbackUsed: false,
      route: {
        digest: sha256('route'),
        requestedProviderName: FAKE_PROVIDER_ID,
        primaryProviderName: FAKE_PROVIDER_ID,
        providerName: FAKE_PROVIDER_ID,
        modelName: FAKE_MODEL_ID,
        fallbackAllowed: false,
        fallbackUsed: false,
        providerChainLength: 1,
        attemptCount: 1,
        messageCount: 1,
        toolCount: 0,
        inputChars: GUIDED_RESPONSE.length,
      },
    },
    ...overrides,
  };
}

function reportWith(value: KillerExecutionReceipt): KillerExecuteReport {
  const status: string = value.status;
  const failed = status === 'fail' || status === 'unknown';
  const skipped = status === 'skipped' || status === 'blocked';
  const executed = value.status === 'pass' && value.live;
  return {
    generatedAt: NOW.toISOString(),
    version: 'killer-execute/v1',
    liveRequested: value.live,
    receipts: [value],
    ok: value.live ? executed && !failed : !failed,
    executed: executed ? 1 : 0,
    skipped: skipped ? 1 : 0,
    failed: failed ? 1 : 0,
  };
}

function readJson<T>(file: string): T {
  return JSON.parse(fs.readFileSync(file, 'utf8')) as T;
}

function writeJson(file: string, value: unknown): void {
  fs.writeFileSync(file, `${JSON.stringify(value, null, 2)}\n`, 'utf8');
}

function digestAudit(audit: OnboardingMissionVerificationAudit): string {
  const { recordDigest: _recordDigest, ...payload } = audit;
  return sha256(canonicalJson(payload));
}

function canonicalJson(value: unknown): string {
  return JSON.stringify(canonicalizeJsonValue(value));
}

function canonicalizeJsonValue(value: unknown): unknown {
  if (Array.isArray(value)) return value.map(canonicalizeJsonValue);
  if (!value || typeof value !== 'object') return value;
  return Object.fromEntries(
    Object.entries(value as Record<string, unknown>)
      .filter(([, entry]) => entry !== undefined)
      .sort(([left], [right]) => left.localeCompare(right))
      .map(([key, entry]) => [key, canonicalizeJsonValue(entry)]),
  );
}

function sha256(value: string): string {
  return createHash('sha256').update(value).digest('hex');
}
