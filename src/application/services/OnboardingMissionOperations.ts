import fs from 'node:fs';
import path from 'node:path';
import { createHash, randomUUID } from 'node:crypto';
import {
  buildDefaultZavorthGuidedMissionTemplates,
  type ZavorthGuidedMissionTemplate,
  type ZavorthGuidedMissionTemplateId,
} from '../../contracts/release/ZavorthFirstRunProductJourneyContract.js';
import type {
  ZavorthMissionDefinition,
  ZavorthMissionEvidence,
  ZavorthMissionVerificationReceipt,
} from '../../contracts/runtime/ZavorthMissionContract.js';
import {
  KillerMissionExecuteService,
  type KillerExecuteReport,
  type KillerExecutionReceipt,
  type KillerMissionExecuteServiceOptions,
  type KillerRuntimeEvidence,
} from '../../domain/execution/application/KillerMissionExecuteService.js';
import type { KillerAudience, KillerMission } from '../../domain/execution/application/KillerMissionCatalogService.js';
import { verifyZavorthMission } from '../../domain/execution/application/ZavorthMissionVerificationService.js';
import { logger } from '../../logger.js';

export const ONBOARDING_MISSION_EXECUTION_RECEIPTS_FILE = 'killer-execution-receipts.json';
export const ONBOARDING_MISSION_VERIFICATION_LEDGER_FILE = 'onboarding-mission-verifications.json';
export const ONBOARDING_MISSION_AUDIT_LIMIT = 100;

export const ONBOARDING_GUIDED_TEMPLATE_IDS = [
  'dev-repo-review',
  'pdf-summary',
  'file-organization',
  'daily-assistant',
  'safe-audit',
] as const satisfies readonly ZavorthGuidedMissionTemplateId[];

export type OnboardingMissionOperationResult = {
  missionId: string;
  receiptId: string;
  evidenceRefs: string[];
};

export type OnboardingMissionOperationApplication = OnboardingMissionOperationResult & {
  firstMissionReceipt: {
    missionId: string;
    receiptId: string;
  };
};

export type OnboardingMissionExecutor = Pick<KillerMissionExecuteService, 'run'>;

export type OnboardingMissionOperationsOptions = {
  projectRoot?: string;
  now?: () => Date;
  /** Inject a mission executor for composition/testing; the default uses KillerMissionExecuteService. */
  executor?: OnboardingMissionExecutor;
  /** Inject a fake/provider runtime without changing process.env or making a real API request. */
  runtimeFactory?: KillerMissionExecuteServiceOptions['runtimeFactory'];
  env?: NodeJS.ProcessEnv;
};

/** Minimal surface consumed by the local onboarding operations adapter. */
export interface OnboardingMissionOperationsPort {
  execute(templateId: string): Promise<OnboardingMissionOperationApplication>;
  executeFirstMission(templateId: string): Promise<OnboardingMissionOperationResult>;
  validate(missionId: string, receiptId: string): Promise<OnboardingMissionOperationResult>;
}

export type OnboardingMissionOperationsErrorCode =
  | 'unsupported_mission'
  | 'execution_blocked'
  | 'verification_failed'
  | 'receipt_rejected'
  | 'persistence_failed';

export class OnboardingMissionOperationsError extends Error {
  constructor(
    public readonly code: OnboardingMissionOperationsErrorCode,
    message: string,
  ) {
    super(message);
    this.name = 'OnboardingMissionOperationsError';
  }
}

export type OnboardingMissionVerificationAudit = {
  schemaVersion: 1;
  verificationId: string;
  missionId: string;
  executionReceiptId: string;
  createdAt: string;
  definition: ZavorthMissionDefinition;
  evidence: ZavorthMissionEvidence[];
  verification: ZavorthMissionVerificationReceipt;
  recordDigest: string;
};

type GuidedMissionProfile = {
  audience: KillerAudience;
  expectedSignals: string[];
  responseDescription: string;
};

const GUIDED_TEMPLATES = buildDefaultZavorthGuidedMissionTemplates();
const TEMPLATE_BY_ID = new Map<string, ZavorthGuidedMissionTemplate>(
  GUIDED_TEMPLATES.map((template) => [template.id, template]),
);

const GUIDED_MISSION_PROFILES: Record<ZavorthGuidedMissionTemplateId, GuidedMissionProfile> = {
  'dev-repo-review': {
    audience: 'developer',
    expectedSignals: ['risk', 'plan', 'review'],
    responseDescription: 'a general repository-review checklist with risks and a safe next-step plan',
  },
  'pdf-summary': {
    audience: 'personal',
    expectedSignals: ['summary', 'uncertainty', 'follow-up'],
    responseDescription: 'a general document-summary structure with explicit uncertainty and follow-up questions',
  },
  'file-organization': {
    audience: 'personal',
    expectedSignals: ['organization', 'plan', 'rollback'],
    responseDescription: 'a general reversible file-organization plan with approval and rollback guidance',
  },
  'daily-assistant': {
    audience: 'personal',
    expectedSignals: ['daily', 'summary', 'source'],
    responseDescription: 'a general daily-status structure with source and approval guidance',
  },
  'safe-audit': {
    audience: 'privacy',
    expectedSignals: ['audit', 'risk', 'blocked'],
    responseDescription: 'a general security and reliability audit checklist with risks and blocked-action guidance',
  },
};

const PROMPT_ONLY_BOUNDARY = [
  'This is a prompt-only live onboarding mission. No tools are available.',
  'Do not claim that you inspected a repository, PDF, document, folder, file, tool, or other local state, and do not claim that you changed anything.',
  'Provide only general guidance based on this prompt. State that no local input was inspected or modified.',
].join(' ');

/** Maps a canonical onboarding template to the narrow, read-only Killer mission shape. */
export function buildOnboardingGuidedKillerMission(templateId: string): KillerMission {
  const template = TEMPLATE_BY_ID.get(templateId);
  if (!template) {
    throw new OnboardingMissionOperationsError(
      'unsupported_mission',
      'Unsupported guided mission template.',
    );
  }
  const profile = GUIDED_MISSION_PROFILES[template.id];
  return {
    id: template.id,
    audience: profile.audience,
    title: template.label,
    prompt: [
      template.prompt,
      '',
      `Onboarding mission: ${template.id}.`,
      `Provide ${profile.responseDescription}.`,
      `Explicitly cover: ${profile.expectedSignals.join(', ')}.`,
      PROMPT_ONLY_BOUNDARY,
    ].join('\n'),
    mutatesFiles: false,
    expectedSignals: [...profile.expectedSignals],
    howToRun: ['Run as the first live guided onboarding mission.'],
  };
}

export class OnboardingMissionOperations implements OnboardingMissionOperationsPort {
  private readonly projectRoot: string;
  private readonly now: () => Date;
  private readonly executor?: OnboardingMissionExecutor;
  private readonly runtimeFactory?: KillerMissionExecuteServiceOptions['runtimeFactory'];
  private readonly env?: NodeJS.ProcessEnv;

  constructor(options: OnboardingMissionOperationsOptions = {}) {
    this.projectRoot = path.resolve(options.projectRoot || process.cwd());
    this.now = options.now || (() => new Date());
    this.executor = options.executor;
    this.runtimeFactory = options.runtimeFactory;
    this.env = options.env;
  }

  /** Adapter-facing operation that also exposes the canonical receipt for onboarding state. */
  public async execute(templateId: string): Promise<OnboardingMissionOperationApplication> {
    const result = await this.executeFirstMission(templateId);
    return {
      ...result,
      firstMissionReceipt: {
        missionId: result.missionId,
        receiptId: result.receiptId,
      },
    };
  }

  /** Executes exactly one live, prompt-only guided mission and canonically verifies its runtime evidence. */
  public async executeFirstMission(templateId: string): Promise<OnboardingMissionOperationResult> {
    const mission = buildOnboardingGuidedKillerMission(templateId);
    const executor = this.executor || this.createExecutor(mission);
    let report: KillerExecuteReport;
    try {
      report = await executor.run({ live: true, missionId: mission.id });
    } catch {
      throw new OnboardingMissionOperationsError(
        'execution_blocked',
        'Guided mission execution failed.',
      );
    }

    const receipt = this.requireSingleLivePass(report, mission.id);
    const runtimeEvidence = receipt.runtimeEvidence;
    if (!runtimeEvidence || !isRuntimeEvidence(runtimeEvidence)) {
      throw new OnboardingMissionOperationsError(
        'execution_blocked',
        'Guided mission did not return valid runtime evidence.',
      );
    }
    if (!hasConsistentGuidedRuntimeEvidence(receipt, runtimeEvidence)) {
      throw new OnboardingMissionOperationsError(
        'execution_blocked',
        'Guided mission execution receipt is inconsistent with its runtime evidence.',
      );
    }

    const template = TEMPLATE_BY_ID.get(mission.id);
    if (!template) {
      throw new OnboardingMissionOperationsError('unsupported_mission', 'Guided mission template is unavailable.');
    }
    const definition = buildTruthfulMissionDefinition(template);
    const evidence = buildRuntimeServiceProbeEvidence(
      mission.id,
      receipt,
      runtimeEvidence,
    );
    const verifiedAt = this.nowIso();
    const verification = verifyZavorthMission({
      missionId: mission.id,
      definition,
      evidence: [evidence],
      verifiedAt,
    });
    if (verification.status !== 'verified') {
      throw new OnboardingMissionOperationsError(
        'verification_failed',
        `Guided mission verification did not pass: ${verification.status}.`,
      );
    }

    const verificationId = buildVerificationId(mission.id, receipt.id, verifiedAt, runtimeEvidence.responseDigest);
    const auditPayload = {
      schemaVersion: 1 as const,
      verificationId,
      missionId: mission.id,
      executionReceiptId: receipt.id,
      createdAt: verifiedAt,
      definition,
      evidence: [evidence],
      verification,
    };
    const audit: OnboardingMissionVerificationAudit = {
      ...auditPayload,
      recordDigest: digestJson(auditPayload),
    };

    try {
      this.persistExecutionReceipt(receipt);
      this.persistVerificationAudit(audit);
    } catch {
      throw new OnboardingMissionOperationsError(
        'persistence_failed',
        'Could not persist guided mission verification.',
      );
    }

    return {
      missionId: mission.id,
      receiptId: receipt.id,
      evidenceRefs: buildEvidenceRefs(
        mission.id,
        receipt.id,
        verificationId,
        runtimeEvidence.responseDigest,
      ),
    };
  }

  /** Revalidates a legacy client receipt against canonical persisted execution and verification records. */
  public async validate(missionId: string, receiptId: string): Promise<OnboardingMissionOperationResult> {
    const normalizedMissionId = String(missionId || '').trim();
    const normalizedReceiptId = String(receiptId || '').trim();
    if (!isSupportedGuidedTemplate(normalizedMissionId) || !normalizedReceiptId) {
      throw this.rejectedReceipt('The mission or receipt is not a canonical guided mission receipt.');
    }

    let executionReceipts: KillerExecutionReceipt[];
    try {
      executionReceipts = this.readExecutionReceipts();
    } catch {
      throw this.rejectedReceipt('The mission or receipt is not a canonical guided mission receipt.');
    }
    const receiptMatches = executionReceipts.filter((receipt) => receipt.id === normalizedReceiptId);
    if (receiptMatches.length !== 1) {
      throw this.rejectedReceipt('The mission or receipt is not a canonical guided mission receipt.');
    }
    const receipt = receiptMatches[0];
    if (
      receipt.missionId !== normalizedMissionId
      || receipt.status !== 'pass'
      || receipt.live !== true
      || !receipt.runtimeEvidence
      || !isRuntimeEvidence(receipt.runtimeEvidence)
      || !hasConsistentGuidedRuntimeEvidence(receipt, receipt.runtimeEvidence)
    ) {
      throw this.rejectedReceipt('The mission or receipt is not a canonical guided mission receipt.');
    }

    let audits: OnboardingMissionVerificationAudit[];
    try {
      audits = this.readVerificationAudits();
    } catch {
      throw this.rejectedReceipt('The mission or receipt is not a canonical guided mission receipt.');
    }
    const auditMatches = audits.filter(
      (audit) => audit.missionId === normalizedMissionId && audit.executionReceiptId === receipt.id,
    );
    if (auditMatches.length !== 1) {
      throw this.rejectedReceipt('The mission or receipt is not a canonical guided mission receipt.');
    }
    const audit = auditMatches[0];
    this.assertAuditIntegrity(audit, receipt);

    let recomputed: ZavorthMissionVerificationReceipt;
    try {
      recomputed = verifyZavorthMission({
        missionId: normalizedMissionId,
        definition: audit.definition,
        evidence: audit.evidence,
        verifiedAt: audit.verification.verifiedAt,
      });
    } catch {
      throw this.rejectedReceipt('The mission or receipt is not a canonical guided mission receipt.');
    }
    if (
      recomputed.status !== 'verified'
      || audit.verification.status !== 'verified'
      || recomputed.evidenceDigest !== audit.verification.evidenceDigest
      || canonicalJson(recomputed) !== canonicalJson(audit.verification)
    ) {
      throw this.rejectedReceipt('The mission or receipt is not a canonical guided mission receipt.');
    }

    return {
      missionId: normalizedMissionId,
      receiptId: receipt.id,
      evidenceRefs: buildEvidenceRefs(
        normalizedMissionId,
        receipt.id,
        audit.verificationId,
        receipt.runtimeEvidence.responseDigest,
      ),
    };
  }

  private createExecutor(mission: KillerMission): OnboardingMissionExecutor {
    return new KillerMissionExecuteService({
      projectRoot: this.projectRoot,
      env: this.env,
      runtimeFactory: this.runtimeFactory,
      now: this.now,
      includeResponsePreview: false,
      catalog: {
        list: () => [mission],
      },
    });
  }

  private requireSingleLivePass(report: KillerExecuteReport, missionId: string): KillerExecutionReceipt {
    const receipts = Array.isArray(report.receipts) ? report.receipts : [];
    if (
      report.liveRequested !== true
      || report.ok !== true
      || report.executed !== 1
      || report.failed !== 0
      || report.skipped !== 0
      || receipts.length !== 1
    ) {
      throw new OnboardingMissionOperationsError(
        'execution_blocked',
        'Guided mission requires exactly one successful live receipt.',
      );
    }
    const receipt = receipts[0];
    if (
      receipt.missionId !== missionId
      || receipt.status !== 'pass'
      || receipt.live !== true
    ) {
      throw new OnboardingMissionOperationsError(
        'execution_blocked',
        'Guided mission requires exactly one successful live receipt.',
      );
    }
    return receipt;
  }

  private assertAuditIntegrity(
    audit: OnboardingMissionVerificationAudit,
    receipt: KillerExecutionReceipt,
  ): void {
    const { recordDigest, ...payload } = audit;
    const evidence = audit.evidence;
    const runtimeEvidence = receipt.runtimeEvidence;
    if (
      digestJson(payload) !== recordDigest
      || audit.schemaVersion !== 1
      || !audit.verificationId
      || audit.executionReceiptId !== receipt.id
      || audit.verification.missionId !== audit.missionId
      || audit.verification.status !== 'verified'
      || audit.verification.executorClaimsAccepted !== false
      || evidence.length !== 1
      || !isRecord(evidence[0])
      || evidence[0].kind !== 'service_probe'
      || evidence[0].observedBy !== 'runtime'
      || evidence[0].status !== 'passed'
      || evidence[0].criterionId !== 'live-guided-response'
      || evidence[0].digest !== runtimeEvidence?.responseDigest
      || !isRecord(evidence[0].details)
      || evidence[0].details.executionReceiptId !== receipt.id
    ) {
      throw this.rejectedReceipt('The mission or receipt is not a canonical guided mission receipt.');
    }

    if (
      !runtimeEvidence
      || !isRuntimeEvidence(runtimeEvidence)
      || !hasConsistentGuidedRuntimeEvidence(receipt, runtimeEvidence)
      || audit.createdAt !== audit.verification.verifiedAt
      || audit.verificationId !== buildVerificationId(
        audit.missionId,
        receipt.id,
        audit.verification.verifiedAt,
        runtimeEvidence.responseDigest,
      )
    ) {
      throw this.rejectedReceipt('The mission or receipt is not a canonical guided mission receipt.');
    }

    const template = TEMPLATE_BY_ID.get(audit.missionId);
    if (!template) {
      throw this.rejectedReceipt('The mission or receipt is not a canonical guided mission receipt.');
    }
    // Re-derive canonical artifacts so refreshing local digests cannot turn rewritten evidence into a valid receipt.
    const expectedDefinition = buildTruthfulMissionDefinition(template);
    const expectedEvidence = buildRuntimeServiceProbeEvidence(
      audit.missionId,
      receipt,
      runtimeEvidence,
    );
    if (
      canonicalJson(audit.definition) !== canonicalJson(expectedDefinition)
      || canonicalJson(evidence[0]) !== canonicalJson(expectedEvidence)
    ) {
      throw this.rejectedReceipt('The mission or receipt is not a canonical guided mission receipt.');
    }
  }

  private persistExecutionReceipt(receipt: KillerExecutionReceipt): void {
    const existing = this.readExecutionReceipts();
    const sanitizedReceipt: KillerExecutionReceipt = {
      ...receipt,
      responsePreview: '',
    };
    const next = [
      ...existing.filter((entry) => entry.id !== receipt.id),
      sanitizedReceipt,
    ].slice(-ONBOARDING_MISSION_AUDIT_LIMIT);
    atomicWriteJson(this.executionReceiptsPath(), { version: 1, receipts: next });
  }

  private persistVerificationAudit(audit: OnboardingMissionVerificationAudit): void {
    const existing = this.readVerificationAudits();
    const next = [
      ...existing.filter((entry) => entry.verificationId !== audit.verificationId),
      audit,
    ].slice(-ONBOARDING_MISSION_AUDIT_LIMIT);
    atomicWriteJson(this.verificationLedgerPath(), {
      schemaVersion: 1,
      verifications: next,
    });
  }

  private readExecutionReceipts(): KillerExecutionReceipt[] {
    const file = this.executionReceiptsPath();
    if (!fs.existsSync(file)) return [];
    let parsed: unknown;
    try {
      parsed = JSON.parse(fs.readFileSync(file, 'utf8'));
    } catch {
      throw new Error('Canonical execution receipt ledger is not valid JSON.');
    }
    if (!isRecord(parsed) || !Array.isArray(parsed.receipts)) {
      throw new Error('Canonical execution receipt ledger has an invalid shape.');
    }
    const receipts = parsed.receipts;
    if (receipts.some((receipt) => !isRecord(receipt) || !nonEmptyString(receipt.id) || !nonEmptyString(receipt.missionId))) {
      throw new Error('Canonical execution receipt ledger contains an invalid receipt.');
    }
    return receipts as KillerExecutionReceipt[];
  }

  private readVerificationAudits(): OnboardingMissionVerificationAudit[] {
    const file = this.verificationLedgerPath();
    if (!fs.existsSync(file)) return [];
    let parsed: unknown;
    try {
      parsed = JSON.parse(fs.readFileSync(file, 'utf8'));
    } catch {
      throw new Error('Guided mission verification ledger is not valid JSON.');
    }
    if (!isRecord(parsed) || !Array.isArray(parsed.verifications)) {
      throw new Error('Guided mission verification ledger has an invalid shape.');
    }
    const audits = parsed.verifications;
    if (audits.some((audit) => !isVerificationAudit(audit))) {
      throw new Error('Guided mission verification ledger contains an invalid audit record.');
    }
    return audits as OnboardingMissionVerificationAudit[];
  }

  private executionReceiptsPath(): string {
    return path.join(this.projectRoot, 'data', 'product', ONBOARDING_MISSION_EXECUTION_RECEIPTS_FILE);
  }

  private verificationLedgerPath(): string {
    return path.join(this.projectRoot, 'data', 'product', ONBOARDING_MISSION_VERIFICATION_LEDGER_FILE);
  }

  private nowIso(): string {
    const value = this.now();
    if (!(value instanceof Date) || Number.isNaN(value.getTime())) {
      throw new OnboardingMissionOperationsError('persistence_failed', 'The onboarding clock returned an invalid date.');
    }
    return value.toISOString();
  }

  private rejectedReceipt(message: string): OnboardingMissionOperationsError {
    return new OnboardingMissionOperationsError('receipt_rejected', message);
  }
}

function buildTruthfulMissionDefinition(template: ZavorthGuidedMissionTemplate): ZavorthMissionDefinition {
  return {
    objective: `Return a live prompt-only ${template.label} response for onboarding without inspecting or modifying local artifacts.`,
    expectedOutcome: `The provider returns useful ${template.label} guidance as a live response; no file artifact is required or claimed.`,
    completionCriteria: [{
      id: 'live-guided-response',
      description: 'The live LLM runtime returned a prompt-only guided response that addressed the selected template without inspecting or modifying local artifacts.',
      requiredEvidence: ['service_probe'],
      minimumEvidenceCount: 1,
    }],
    boundaries: {
      workspaceRoots: [],
      allowedFilePatterns: [],
      deniedFilePatterns: ['**/*'],
      allowedServices: ['llm-runtime'],
      networkAccess: 'read_only',
      maximumDurationMs: 120_000,
    },
    approvalRequirements: [],
    verificationRequirements: [
      'Require runtime-observed service_probe evidence from a successful live execution receipt.',
      'Require canonical mission verification with status verified.',
    ],
    stopConditions: [
      'The execution is not live or does not produce exactly one passing receipt.',
      'The response is missing the expected guided signals.',
      'The mission would require reading or modifying a local artifact.',
    ],
    rollbackPlan: null,
  };
}

function buildRuntimeServiceProbeEvidence(
  missionId: string,
  receipt: KillerExecutionReceipt,
  runtimeEvidence: KillerRuntimeEvidence,
): ZavorthMissionEvidence {
  return {
    id: `runtime-evidence:${missionId}:${sha256(receipt.id).slice(0, 24)}`,
    criterionId: 'live-guided-response',
    kind: 'service_probe',
    observedBy: 'runtime',
    capturedAt: receipt.finishedAt,
    status: 'passed',
    summary: `The LLM runtime returned a live prompt-only guided response of ${runtimeEvidence.responseLength} characters. The executor supplied no tools and performed no repository, PDF, file, folder, or local-state inspection or mutation.`,
    digest: runtimeEvidence.responseDigest,
    details: {
      templateId: missionId,
      executionReceiptId: receipt.id,
      responseDigest: runtimeEvidence.responseDigest,
      responseLength: runtimeEvidence.responseLength,
      finishReason: runtimeEvidence.finishReason,
      providerId: runtimeEvidence.providerId,
      modelId: runtimeEvidence.modelId,
      fallbackUsed: runtimeEvidence.fallbackUsed,
      routeDigest: runtimeEvidence.route.digest,
      routeRequestedProviderName: runtimeEvidence.route.requestedProviderName,
      routePrimaryProviderName: runtimeEvidence.route.primaryProviderName,
      routeProviderName: runtimeEvidence.route.providerName,
      routeModelName: runtimeEvidence.route.modelName,
      routeFallbackAllowed: runtimeEvidence.route.fallbackAllowed,
      routeFallbackUsed: runtimeEvidence.route.fallbackUsed,
      routeProviderChainLength: runtimeEvidence.route.providerChainLength,
      routeAttemptCount: runtimeEvidence.route.attemptCount,
      routeMessageCount: runtimeEvidence.route.messageCount,
      routeToolCount: runtimeEvidence.route.toolCount,
      routeInputChars: runtimeEvidence.route.inputChars,
    },
  };
}

function isSupportedGuidedTemplate(value: string): value is ZavorthGuidedMissionTemplateId {
  return TEMPLATE_BY_ID.has(value);
}

function hasConsistentGuidedRuntimeEvidence(
  receipt: KillerExecutionReceipt,
  evidence: KillerRuntimeEvidence,
): boolean {
  return receipt.providerId === evidence.providerId
    && receipt.modelId === evidence.modelId
    && evidence.fallbackUsed === false
    && evidence.route.fallbackAllowed === false
    && evidence.route.fallbackUsed === false;
}

function buildVerificationId(
  missionId: string,
  receiptId: string,
  verifiedAt: string,
  responseDigest: string,
): string {
  const suffix = sha256(`${receiptId}|${verifiedAt}|${responseDigest}`).slice(0, 24);
  return `onboarding-verification:${missionId}:${suffix}`;
}

function buildEvidenceRefs(
  missionId: string,
  receiptId: string,
  verificationId: string,
  responseDigest: string,
): string[] {
  return [
    `mission:${sha256(missionId)}`,
    `mission-execution:${sha256(receiptId)}`,
    `mission-verification:${sha256(verificationId)}`,
    `mission-runtime:${sha256(responseDigest)}`,
  ];
}

function isRuntimeEvidence(value: unknown): value is KillerRuntimeEvidence {
  if (!isRecord(value) || !isRecord(value.route)) return false;
  return typeof value.responseDigest === 'string'
    && /^[a-f0-9]{64}$/.test(value.responseDigest)
    && Number.isSafeInteger(value.responseLength)
    && Number(value.responseLength) >= 0
    && nonEmptyString(value.finishReason)
    && nonEmptyString(value.providerId)
    && (value.modelId === null || nonEmptyString(value.modelId))
    && typeof value.fallbackUsed === 'boolean'
    && typeof value.route.digest === 'string'
    && /^[a-f0-9]{64}$/.test(value.route.digest)
    && nonEmptyString(value.route.requestedProviderName)
    && nonEmptyString(value.route.primaryProviderName)
    && nonEmptyString(value.route.providerName)
    && (value.route.modelName === null || nonEmptyString(value.route.modelName))
    && typeof value.route.fallbackAllowed === 'boolean'
    && typeof value.route.fallbackUsed === 'boolean'
    && Number.isSafeInteger(value.route.providerChainLength)
    && Number(value.route.providerChainLength) >= 0
    && Number.isSafeInteger(value.route.attemptCount)
    && Number(value.route.attemptCount) >= 0
    && Number.isSafeInteger(value.route.messageCount)
    && Number(value.route.messageCount) >= 0
    && Number.isSafeInteger(value.route.toolCount)
    && Number(value.route.toolCount) >= 0
    && Number.isSafeInteger(value.route.inputChars)
    && Number(value.route.inputChars) >= 0;
}

function isVerificationAudit(value: unknown): value is OnboardingMissionVerificationAudit {
  if (!isRecord(value)) return false;
  return value.schemaVersion === 1
    && nonEmptyString(value.verificationId)
    && nonEmptyString(value.missionId)
    && nonEmptyString(value.executionReceiptId)
    && nonEmptyString(value.createdAt)
    && isRecord(value.definition)
    && Array.isArray(value.evidence)
    && isRecord(value.verification)
    && nonEmptyString(value.recordDigest)
    && /^[a-f0-9]{64}$/.test(value.recordDigest);
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function nonEmptyString(value: unknown): value is string {
  return typeof value === 'string' && value.trim().length > 0;
}

function sha256(value: string): string {
  return createHash('sha256').update(value).digest('hex');
}

function digestJson(value: unknown): string {
  return sha256(canonicalJson(value));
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

function atomicWriteJson(file: string, payload: unknown): void {
  const dir = path.dirname(file);
  fs.mkdirSync(dir, { recursive: true });
  const temporary = path.join(dir, `.${path.basename(file)}.${process.pid}.${randomUUID()}.tmp`);
  fs.writeFileSync(temporary, `${JSON.stringify(payload, null, 2)}\n`, 'utf8');
  try {
    fs.renameSync(temporary, file);
  } catch {
    try {
      fs.copyFileSync(temporary, file);
      fs.unlinkSync(temporary);
    } catch (error: unknown) {
      try {
        fs.unlinkSync(temporary);
      } catch (error) { logger.debug('Best-effort cleanup only.', error); }
      throw error;
    }
  }
}
