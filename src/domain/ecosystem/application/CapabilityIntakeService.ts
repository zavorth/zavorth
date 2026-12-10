/**
 * Capability Intake Service
 *
 * Implements CapabilityIntakePort by coordinating the ICapabilityFabricSubsystem port,
 * the pluggable SourceResolutionPipeline, and deterministic TrustVerifier evaluation.
 *
 * Adheres strictly to /arquiteto, /clean-code, and /ub-mode:
 * - Real End-to-End Pipeline: Sources are resolved, fetched, extracted, and audited
 * - Structured Provenance: Real publisher & cryptographic signature verification (zero tag heuristics)
 * - Inversion of Control: Depends purely on port interfaces
 * - Cryptographic Receipts: Uses crypto.randomUUID()
 */

import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';

import {
  CapabilityIntakeInputSchema,
  type CapabilityIntakeCandidate,
  type CapabilityIntakeInput,
  type CapabilityIntakePort,
  type CapabilityIntakeResult,
  type CapabilityIntakeSummary,
  type ICapabilityFabricSubsystem,
  type SignatureStatus,
} from '../../../contracts/capability/CapabilityIntakePort.js';
import type {
  CapabilityFabricCandidate,
  CapabilityFabricReceipt,
  CapabilityFabricSnapshot,
} from '../../../contracts/capability/UniversalCapabilityFabricContract.js';
import type { TransportFetchResult } from '../../../contracts/capability/source/SourceTransportContract.js';
import { UniversalCapabilitySubsystemService } from './UniversalCapabilitySubsystemService.js';
import { TrustVerifier } from '../trust/TrustVerifier.js';
import { TrustPolicyEvaluatorRegistry } from '../trust/TrustPolicyEvaluatorRegistry.js';
import { TrustedPublisherPolicyEvaluator } from '../trust/evaluators/TrustedPublisherPolicyEvaluator.js';
import { SourceResolutionPipeline } from '../source/SourceResolutionPipeline.js';
import { logger } from '../../../logger.js';

export type CapabilityIntakeAuditRecord = {
  readonly id: string;
  readonly timestamp: string;
  readonly action: 'capability-intake';
  readonly namespace: string;
  readonly source: string;
  readonly status: string;
  readonly allowedCount: number;
  readonly totalCandidates: number;
};

export type CapabilityIntakeServiceRuntime = {
  readonly fabricSubsystem?: ICapabilityFabricSubsystem;
  readonly pipeline?: SourceResolutionPipeline;
  readonly projectRoot?: string;
  readonly now?: () => Date;
  readonly recordAudit?: (record: CapabilityIntakeAuditRecord) => void;
};

export class CapabilityIntakeService implements CapabilityIntakePort {
  private readonly fabric: ICapabilityFabricSubsystem;
  private readonly pipeline: SourceResolutionPipeline;
  private readonly projectRoot: string;
  private readonly now: () => Date;
  private readonly auditRecorder: (record: CapabilityIntakeAuditRecord) => void;

  constructor(runtime: CapabilityIntakeServiceRuntime = {}) {
    this.projectRoot = runtime.projectRoot || process.cwd();
    this.fabric = runtime.fabricSubsystem || new UniversalCapabilitySubsystemService({ projectRoot: this.projectRoot });
    this.pipeline = runtime.pipeline || SourceResolutionPipeline.createDefault();
    this.now = runtime.now || (() => new Date());
    this.auditRecorder = runtime.recordAudit || this.defaultAuditRecorder.bind(this);
  }

  public async intake(rawInput: CapabilityIntakeInput): Promise<CapabilityIntakeResult> {
    const validatedInput = CapabilityIntakeInputSchema.parse(rawInput);
    const issues: string[] = [];

    const quarantineRoot =
      validatedInput.quarantineRoot || path.join(this.projectRoot, '.zavorth', 'capability-quarantine');
    const stageDir = path.join(quarantineRoot, 'staging', crypto.randomUUID());

    try {
      // 1. Pipeline resolution & fetch (Agnostic Transports & Extractors)
      const fetchResult = await this.pipeline.resolveAndFetch(validatedInput.source, stageDir);
      if (!fetchResult.ok) {
        return this.handleFetchFailure(fetchResult, validatedInput);
      }

      // 2. Subsystem snapshot over the resolved/extracted target path
      const snapshot = await this.fabric.buildSnapshot({
        source: fetchResult.resolvedPath,
        kind: validatedInput.kind,
        sourceKind: validatedInput.sourceKind,
        apply: validatedInput.apply,
        allowExecutable: validatedInput.allowExecutable,
        overwrite: validatedInput.overwrite,
        label: validatedInput.label,
        projectRoot: validatedInput.projectRoot,
        quarantineRoot: validatedInput.quarantineRoot,
      });

      return await this.processSnapshot(snapshot, fetchResult, validatedInput, issues);
    } catch (error: unknown) {
      return this.handleIntakeFailure(error, validatedInput);
    }
  }

  private async processSnapshot(
    snapshot: CapabilityFabricSnapshot,
    fetchResult: TransportFetchResult,
    input: CapabilityIntakeInput,
    issues: string[]
  ): Promise<CapabilityIntakeResult> {
    const enrichedCandidates = this.enrichCandidates(snapshot.candidates, fetchResult);
    const evaluatedCandidates = await this.evaluateTrust(enrichedCandidates, input, issues);
    const receipts = this.mergeReceipts(snapshot.receipts, evaluatedCandidates, input);
    const summary = this.computeSummary(evaluatedCandidates, snapshot);
    const status = this.determineFinalStatus(summary, input.apply);

    this.auditRecorder({
      id: crypto.randomUUID(),
      timestamp: this.now().toISOString(),
      action: 'capability-intake',
      namespace: input.namespace,
      source: input.source,
      status,
      allowedCount: summary.allowedCandidates,
      totalCandidates: summary.totalCandidates,
    });

    return {
      ok: status === 'passed' || status === 'preview-only',
      status,
      source: input.source,
      namespace: input.namespace,
      trustPolicy: input.trustPolicy,
      candidates: evaluatedCandidates,
      receipts,
      summary,
      issues,
    };
  }

  private enrichCandidates(
    candidates: readonly CapabilityFabricCandidate[],
    fetchResult: TransportFetchResult
  ): CapabilityIntakeCandidate[] {
    const packageDir = fetchResult.metadata?.packageDir ?? fetchResult.resolvedPath;
    return candidates.map((candidate) => ({
      ...candidate,
      metadata: {
        publisher: fetchResult.metadata?.publisher ?? null,
        packageDir,
        hasSignatureArtifacts: fetchResult.metadata?.hasSignatureFile ?? false,
        hasSignatureFile: fetchResult.metadata?.hasSignatureFile ?? false,
        signatureFile: fetchResult.metadata?.signatureFile ?? null,
        checksum: fetchResult.metadata?.declaredChecksum ?? null,
        signatureStatus: 'unverified',
        signatureValid: false,
      },
    }));
  }

  private async evaluateTrust(
    candidates: readonly CapabilityIntakeCandidate[],
    input: CapabilityIntakeInput,
    issues: string[]
  ): Promise<CapabilityIntakeCandidate[]> {
    const customRegistry = TrustPolicyEvaluatorRegistry.createDefault();
    customRegistry.register(new TrustedPublisherPolicyEvaluator(this.pipeline.getSignatureVerifier()));

    const evaluated: CapabilityIntakeCandidate[] = [];
    for (const candidate of candidates) {
      const decision = await TrustVerifier.verify(candidate, input.trustPolicy, input.sourceKind, customRegistry);
      const signatureStatus: SignatureStatus = decision.signatureStatus ?? (input.trustPolicy.requireSignature ? 'failed' : 'not_required');
      const signatureValid = signatureStatus === 'verified';

      if (!decision.allowed) {
        issues.push(`[Trust Denied] ${candidate.id} (${decision.code}): ${decision.reason}`);
        evaluated.push({
          ...candidate,
          trustState: 'denied',
          reasons: [...candidate.reasons, decision.reason],
          metadata: {
            ...candidate.metadata,
            signatureStatus,
            signatureValid,
          },
        });
      } else {
        evaluated.push({
          ...candidate,
          metadata: {
            ...candidate.metadata,
            signatureStatus,
            signatureValid,
          },
        });
      }
    }
    return evaluated;
  }

  private mergeReceipts(
    subsystemReceipts: readonly CapabilityFabricReceipt[],
    evaluatedCandidates: readonly CapabilityIntakeCandidate[],
    input: CapabilityIntakeInput
  ): CapabilityFabricReceipt[] {
    const receipts = [...subsystemReceipts];
    const existingCandidateIds = new Set(receipts.map((r) => r.candidateId).filter(Boolean));

    for (const candidate of evaluatedCandidates) {
      if (candidate.trustState === 'denied' && !existingCandidateIds.has(candidate.id)) {
        receipts.push(this.createDenyReceipt(candidate, input));
      }
    }

    return receipts;
  }

  private createDenyReceipt(
    candidate: CapabilityIntakeCandidate,
    input: CapabilityIntakeInput
  ): CapabilityFabricReceipt {
    return {
      id: `rcpt-trust-${crypto.randomUUID()}`,
      kind: 'deny',
      candidateId: candidate.id,
      capabilityKind: candidate.kind,
      status: 'deny',
      summary: `Candidate denied by policy: ${input.trustPolicy.kind}`,
      targetPath: null,
      noLiveExecution: true,
      rawSecretsSerialized: false,
      createdAt: this.now().toISOString(),
    };
  }

  private computeSummary(
    candidates: readonly CapabilityIntakeCandidate[],
    snapshot: CapabilityFabricSnapshot
  ): CapabilityIntakeSummary {
    const allowed = candidates.filter((c) => c.trustState !== 'denied').length;
    const denied = candidates.filter((c) => c.trustState === 'denied').length;

    return {
      totalCandidates: candidates.length,
      allowedCandidates: allowed,
      deniedCandidates: denied,
      materializedCount: snapshot.summary.materialized,
      heldCount: snapshot.summary.heldForApproval,
    };
  }

  private determineFinalStatus(
    summary: CapabilityIntakeSummary,
    isApplyRequested: boolean
  ): 'passed' | 'partial' | 'denied' | 'preview-only' {
    if (summary.totalCandidates === 0) return 'denied';
    if (summary.deniedCandidates === summary.totalCandidates) return 'denied';
    if (!isApplyRequested) {
      if (summary.deniedCandidates > 0) return 'partial';
      return 'preview-only';
    }
    if (summary.deniedCandidates > 0) return 'partial';
    return 'passed';
  }

  private handleFetchFailure(
    fetchResult: TransportFetchResult,
    input: CapabilityIntakeInput
  ): CapabilityIntakeResult {
    const errorMessage = fetchResult.error || 'Source resolution failed';
    const failureReceipt: CapabilityFabricReceipt = {
      id: `rcpt-fetch-error-${crypto.randomUUID()}`,
      kind: 'deny',
      candidateId: null,
      capabilityKind: 'unknown',
      status: 'deny',
      summary: `Fetch failed: ${errorMessage}`,
      targetPath: null,
      noLiveExecution: true,
      rawSecretsSerialized: false,
      createdAt: this.now().toISOString(),
    };

    return {
      ok: false,
      status: 'denied',
      source: input.source,
      namespace: input.namespace,
      trustPolicy: input.trustPolicy,
      candidates: [],
      receipts: [failureReceipt],
      summary: {
        totalCandidates: 0,
        allowedCandidates: 0,
        deniedCandidates: 0,
        materializedCount: 0,
        heldCount: 0,
      },
      issues: [`[Fetch Error] ${errorMessage}`],
    };
  }

  private handleIntakeFailure(error: unknown, input: CapabilityIntakeInput): CapabilityIntakeResult {
    const errorMessage = error instanceof Error ? error.message : String(error);
    const failureReceipt: CapabilityFabricReceipt = {
      id: `rcpt-error-${crypto.randomUUID()}`,
      kind: 'deny',
      candidateId: null,
      capabilityKind: 'unknown',
      status: 'deny',
      summary: `Intake execution failed: ${errorMessage}`,
      targetPath: null,
      noLiveExecution: true,
      rawSecretsSerialized: false,
      createdAt: this.now().toISOString(),
    };

    return {
      ok: false,
      status: 'denied',
      source: input.source,
      namespace: input.namespace,
      trustPolicy: input.trustPolicy,
      candidates: [],
      receipts: [failureReceipt],
      summary: {
        totalCandidates: 0,
        allowedCandidates: 0,
        deniedCandidates: 0,
        materializedCount: 0,
        heldCount: 0,
      },
      issues: [`[Intake Error] ${errorMessage}`],
    };
  }

  private defaultAuditRecorder(record: CapabilityIntakeAuditRecord): void {
    try {
      const auditDir = path.join(this.projectRoot, '.zavorth', 'audit');
      const auditFile = path.join(auditDir, 'capability-intake.jsonl');
      fs.mkdirSync(auditDir, { recursive: true });
      fs.appendFileSync(auditFile, `${JSON.stringify(record)}\n`, 'utf8');
    } catch (error) { logger.debug('Audit log failures must never bring down core intake execution', error); }
  }
}
