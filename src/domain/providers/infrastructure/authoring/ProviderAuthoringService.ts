/**
 * Provider authoring service — the agent authors the adapter.
 *
 * Loop: build the LLM brief (docs + example + typed machine feedback) -> the
 * LLM authors a self-contained provider plugin -> strict TypeScript gate ->
 * compile -> live proof through the Universal Provider Contract Harness
 * executed against the plugin's own provider instance. Only an all-passed
 * harness report finalizes the artifact into the providers root and registers
 * it through the canonical disk loader. Anything else fails closed.
 *
 * The public surface (constructor + authorProvider) is the contract consumed by
 * the provider interview (`delegate_authoring`) and by
 * `zavorth provider author <id>`.
 */

import { createHash } from 'node:crypto';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawnCommandSync } from '../../../../shared/runtime/core/CommandSpawn.js';

import {
  ProviderAuthoringBriefZod,
  type ProviderAuthoringBrief,
  type ProviderAuthoringIterationLog,
  type ProviderAuthoringReceipt,
} from '../../../../contracts/providers/ProviderAuthoringContract.js';
import type { ChatMessage } from '../../../../domain/providers/domain/ports/ILanguageModelProvider.js';
import { type UniversalContractHarnessReport } from '../harness/UniversalProviderContractHarness.js';
import { loadDiskProviderPlugins } from '../plugins/PluginLoader.js';
import { ProviderCredentialResolver } from '../../application/services/ProviderCredentialResolver.js';
import type {
  ZavorthPackagePermission,
  ZavorthPackageSandboxProfile,
} from '../../../ecosystem/application/contracts/ZavorthPackageManifest.js';
import { inspectAuthoredProviderSource } from './ProviderAuthoringSourcePolicy.js';
import { deriveProviderPluginProfile, type ProviderPluginProfile } from './ProviderAuthoringProfile.js';
import { providerPluginSandboxSchema } from '../plugin/ProviderPluginManifestSchema.js';
import { ProviderAuthoringPublicationLock } from './ProviderAuthoringPublicationLock.js';
import { validatePluginEntrypointPath } from '../../../security/PluginEntrypointSecurity.js';
import { logger } from '../../../../logger.js';
import { LlmRuntimeService } from '../../../../../src/domain/providers/infrastructure/llm/LlmRuntimeService.js';
import { killChildProcess, spawnCommand } from '../../../../shared/runtime/core/CommandSpawn.js';
import { buildAuthoringMessages, extractAuthoredTypeScript } from './ProviderAuthoringPrompts.js';

export interface ProviderAuthoringInput {
  providerId: string;
  label?: string;
  baseUrl: string;
  /** Raw secret for the probe (in-memory only). Never enters prompts, files or receipts. */
  apiKey?: string;
  /**
   * Vault reference of an already-stored credential. When present the raw key
   * is never re-stored: the authoring loop reuses the durable pointer.
   */
  secretRef?: string;
  /** ENV variable name that holds the secret across restarts. Derived from the id when omitted. */
  apiKeyEnv?: string;
  /** Model id used by the contract harness. Optional: the brief carries it only when declared. */
  defaultModel?: string;
  docs?: string;
  exampleResponse?: string;
  /** Optional docs file read by the CLI. */
  docsFile?: string;
  targetDir?: string;
  maxIterations?: number;
  /** Session that owns the approval decision window. */
  sessionId?: string;
}

/**
 * Approval port for the authoring activation gate.
 *
 * The provider domain never depends on the governance domain: the composition
 * root binds the platform's unified approval harness here. A missing port
 * means no approval is possible, and the activation stays closed.
 */
export type ProviderAuthoringApprovalPort = {
  /** Opens a decision window and returns its approval id. */
  requestApproval(input: {
    providerId: string;
    reason: string;
    riskLevel: 'low' | 'medium' | 'high' | 'critical';
    sessionId?: string;
  }): string;
  /** True only when the decision window was resolved as approved. */
  isApproved(approvalId: string): boolean;
};

/**
 * Budget port for the authoring loop.
 *
 * Drafting calls a real model, so the run needs a ceiling: the platform's own
 * cost guard decides the budget (from the operator's profile and autonomy
 * level) and the cost estimator prices the reported usage. The provider domain
 * only knows this contract; the composition layer binds the implementation.
 */
export type ProviderAuthoringUsage = {
  modelId?: string;
  inputTokens: number;
  outputTokens: number;
  cacheReadTokens?: number;
  cacheWriteTokens?: number;
  reasoningTokens?: number;
};

export type ProviderAuthoringBudgetPort = {
  /** Effective budget of the drafting run, in cents. */
  effectiveMaxCents: number;
  /**
   * Records one attempt. Returns the accumulated known spend in cents, or null
   * when the turn could not be priced against the governed price source.
   */
  recordUsage(usage: ProviderAuthoringUsage): number | null;
  /** True when the budget is exhausted or an unpriced turn makes the ceiling unprovable. */
  isExhausted(): boolean;
};

/** One authoring turn: the drafted source and the usage the model reported. */
export type ProviderAuthoringLlmTurn = {
  source: string;
  usage?: ProviderAuthoringUsage;
};

export type ProviderAuthoringOutcome = 'awaiting_approval' | 'registered' | 'failed';

function invalidUsageField(usage: ProviderAuthoringUsage): string | null {
  const counts: Array<[string, number | undefined]> = [
    ['inputTokens', usage.inputTokens],
    ['outputTokens', usage.outputTokens],
    ['cacheReadTokens', usage.cacheReadTokens],
    ['cacheWriteTokens', usage.cacheWriteTokens],
    ['reasoningTokens', usage.reasoningTokens],
  ];
  for (const [field, value] of counts) {
    if (value !== undefined && (!Number.isInteger(value) || value < 0)) {
      return field;
    }
  }
  if (usage.modelId !== undefined && usage.modelId.trim().length === 0) {
    return 'modelId';
  }
  return null;
}

/** A drafted provider plugin that waits for an operator decision. */
export interface ProviderAuthoringCandidate {
  providerId: string;
  candidateDir: string;
  baseUrl: string;
  defaultModel: string;
  /** The draft points at a vault reference, never at a plaintext credential. */
  hasCredentialReference: boolean;
  /** The provider is already published (a new draft would replace it). */
  published: boolean;
  /** An archived version exists, so the change can be rolled back. */
  rollbackAvailable: boolean;
  /** The sandbox profile the draft asks to run under. */
  sandboxProfile: ZavorthPackageSandboxProfile | null;
  /** The capabilities the draft declares. */
  permissions: ZavorthPackagePermission[];
}

export interface ProviderAuthoringResult {
  providerId: string;
  outcome: ProviderAuthoringOutcome;
  /** Directory that currently holds the published artifact. */
  pluginDir: string;
  /** Directory that holds the drafted artifact awaiting approval. */
  candidateDir: string;
  manifestPath: string;
  entrypointPath: string;
  registered: boolean;
  harnessReport: UniversalContractHarnessReport | null;
  /** Decision window that authorizes the activation, when one was opened. */
  approvalId?: string;
  /** The sandbox profile and the capabilities the drafted plugin declares. */
  profile?: ProviderPluginProfile | null;
  message: string;
}

export interface ProviderAuthoringDeps {
  /** LLM seam override (tests inject scripted sources). */
  llmChat?: (messages: ChatMessage[]) => Promise<ProviderAuthoringLlmTurn>;
  now?: () => Date;
  /** Approval port; without it the activation gate stays closed. */
  approval?: ProviderAuthoringApprovalPort;
  /** Budget port; without it the drafting loop runs without a ceiling. */
  budget?: ProviderAuthoringBudgetPort;
}

function defaultProvidersRoot(): string {
  const home = process.env.ZAVORTH_HOME || os.homedir();
  return path.join(home, '.zavorth', 'plugins', 'providers');
}

export class ProviderAuthoringService {
  private readonly llmChat: (messages: ChatMessage[]) => Promise<ProviderAuthoringLlmTurn>;
  private readonly now: () => Date;
  private readonly approval: ProviderAuthoringApprovalPort | null;
  private readonly budget: ProviderAuthoringBudgetPort | null;

  constructor(deps: ProviderAuthoringDeps = {}) {
    if (deps.llmChat) {
      this.llmChat = deps.llmChat;
    } else {
      const runtime = new LlmRuntimeService();
      this.llmChat = async (messages) => {
        const result = await runtime.chatDetailed(messages, undefined, { allowFallback: false });
        const tokens = result.response.tokens;
        return {
          source: result.response.content ?? '',
          ...(tokens
            ? {
              usage: {
                ...(result.modelName ? { modelId: result.modelName } : {}),
                inputTokens: tokens.input,
                outputTokens: tokens.output,
                ...(tokens.cacheRead !== undefined ? { cacheReadTokens: tokens.cacheRead } : {}),
                ...(tokens.cacheWrite !== undefined ? { cacheWriteTokens: tokens.cacheWrite } : {}),
                ...(tokens.reasoning !== undefined ? { reasoningTokens: tokens.reasoning } : {}),
              },
            }
            : {}),
        };
      };
    }
    this.now = deps.now ?? (() => new Date());
    this.approval = deps.approval ?? null;
    this.budget = deps.budget ?? null;
  }

  public async authorProvider(input: ProviderAuthoringInput): Promise<ProviderAuthoringResult> {
    const providerId = String(input.providerId || '').trim().toLowerCase();
    if (!providerId) {
      throw new Error('providerId is required for provider authoring.');
    }

    const apiKeyEnv =
      input.apiKeyEnv || `${providerId.toUpperCase().replace(/[^A-Z0-9]+/g, '_')}_API_KEY`;

    // Credential custody: the vault reference is the durable pointer and the
    // environment variable is the fallback. The raw key is stored once and
    // never reaches the manifest, the receipt or the prompts.
    const secretRef = input.secretRef
      || (input.apiKey ? await ProviderCredentialResolver.storeSecret(providerId, input.apiKey) : undefined);
    if (input.apiKey && process.env[apiKeyEnv] === undefined) {
      // Session-scoped fallback: the authored plugin reads the credential from
      // the environment while the harness exercises it. The durable pointer is
      // the vault reference above.
      process.env[apiKeyEnv] = input.apiKey;
    }

    const docs = input.docs ?? (input.docsFile ? fs.readFileSync(input.docsFile, 'utf8') : undefined);
    const briefParse = ProviderAuthoringBriefZod.safeParse({
      id: providerId,
      baseUrl: input.baseUrl,
      apiKeyEnv,
      ...(docs ? { docs } : {}),
      ...(input.exampleResponse ? { exampleResponse: input.exampleResponse } : {}),
      ...(input.defaultModel ? { defaultModel: input.defaultModel } : {}),
    });
    if (!briefParse.success) {
      const issues = briefParse.error.issues as ReadonlyArray<{ path: ReadonlyArray<string | number | symbol>; message: string }>;
      throw new Error(`Invalid authoring request: ${issues.map((issue) => `${String(issue.path.join('.'))}: ${issue.message}`).join('; ')}`);
    }
    const brief: ProviderAuthoringBrief = briefParse.data;

    // The declared capability of the plugin under construction. It is derived
    // from what the plugin needs (one endpoint, one credential) and not from
    // the kind of model it talks to, so a local runtime, a private cluster and
    // a hosted API all resolve to the same shape.
    const requestedProfile = deriveProviderPluginProfile({
      baseUrl: input.baseUrl,
      authType: 'api_key',
      envVars: [apiKeyEnv],
      ...(secretRef ? { secretRef } : {}),
    });

    const pluginDir = input.targetDir
      ? path.resolve(input.targetDir)
      : path.join(defaultProvidersRoot(), providerId);
    const providersScanRoot = path.dirname(pluginDir);
    const stagingRoot = path.join(providersScanRoot, '.authoring', providerId);
    const attemptDir = path.join(stagingRoot, `attempt-${Date.now()}`);
    fs.mkdirSync(attemptDir, { recursive: true });

    const maxIterations = input.maxIterations ?? 3;
    const history: ProviderAuthoringIterationLog[] = [];
    const docsHash = docs ? createHash('sha256').update(docs).digest('hex') : null;
    let lastReport: UniversalContractHarnessReport | null = null;

    for (let iteration = 1; iteration <= maxIterations; iteration++) {
      const turn = await this.llmChat(buildAuthoringMessages(brief, history));

      // The drafting run is priced by the platform. An unpriced turn cannot be
      // proven within the ceiling, so it stops the loop instead of pretending
      // that the model call was free.
      let budgetFailureMessage: string | null = null;
      if (this.budget) {
        if (!turn.usage) {
          budgetFailureMessage = `Authoring stopped after ${iteration} iteration(s): the model did not report usage, so the drafting budget could not be enforced.`;
        } else {
          const invalidField = invalidUsageField(turn.usage);
          if (invalidField) {
            budgetFailureMessage = `Authoring stopped after ${iteration} iteration(s): the model reported invalid ${invalidField} usage, so the drafting budget could not be enforced.`;
          } else {
            const accumulatedSpend = this.budget.recordUsage(turn.usage);
            if (accumulatedSpend === null) {
              budgetFailureMessage = `Authoring stopped after ${iteration} iteration(s): the model cost could not be priced, so the drafting budget could not be proven.`;
            } else if (this.budget.isExhausted()) {
              budgetFailureMessage = `Authoring stopped: the drafting budget of ${this.budget.effectiveMaxCents} cents was exhausted after ${iteration} iteration(s).`;
            }
          }
        }
      }
      if (budgetFailureMessage) {
        return {
          providerId,
          outcome: 'failed',
          pluginDir,
          candidateDir: stagingRoot,
          manifestPath: path.join(pluginDir, 'manifest.json'),
          entrypointPath: path.join(pluginDir, 'index.cjs'),
          registered: false,
          harnessReport: lastReport,
          message: budgetFailureMessage,
        };
      }

      const source = extractAuthoredTypeScript(turn.source);
      if (!source) {
        history.push({ iteration, outcome: { kind: 'no-fenced-block' } });
        continue;
      }

      // Capability gate before anything is compiled or loaded: the authored
      // code must not reach for the filesystem, child processes or dynamic
      // evaluation, and what it does reach for must be covered by the
      // capabilities the manifest declares. The violations go back to the
      // agent so it can repair the source instead of failing blind.
      const sourceVerdict = inspectAuthoredProviderSource(source, {
        permissions: requestedProfile.permissions,
      });
      if (!sourceVerdict.allowed) {
        history.push({
          iteration,
          outcome: { kind: 'gate-failed', diagnostics: sourceVerdict.violations.join(' ') },
        });
        continue;
      }

      const sourcePath = path.join(attemptDir, 'plugin.ts');
      fs.writeFileSync(sourcePath, source, 'utf8');

      const gate = this.runStrictGate(sourcePath, attemptDir);
      if (gate.ok === false) {
        history.push({ iteration, outcome: { kind: 'gate-failed', diagnostics: gate.diagnostics } });
        continue;
      }

      const modulePath = path.join(attemptDir, `iter-${iteration}.cjs`);
      fs.copyFileSync(gate.compiledPath, modulePath);

      // The contract harness runs in a separate process: the authored plugin is
      // not yet reviewed by anyone, so it must not execute with the
      // authority of the runtime process.
      const workerOutcome = await this.runHarnessInWorker({
        pluginPath: modulePath,
        providerId,
        modelId: input.defaultModel,
        baseUrl: input.baseUrl,
        timeoutMs: 15_000,
        workDir: attemptDir,
      });
      const report = workerOutcome.report;
      lastReport = report;

      if (!report.allPassed) {
        history.push({
          iteration,
          outcome: { kind: 'harness-failed', failedCount: report.failedCount, summary: report.summary },
        });
        continue;
      }

      history.push({ iteration, outcome: { kind: 'harness-ok', passedCount: report.passedCount } });
      return this.draft({
        providerId,
        label: input.label,
        pluginDir,
        stagingRoot,
        modulePath,
        manifest: workerOutcome.manifest,
        apiKeyEnv,
        secretRef,
        requestedBaseUrl: input.baseUrl,
        docsHash,
        history,
        report,
        sessionId: input.sessionId,
      });
    }

    this.removeAttemptDirectories(stagingRoot);
    return {
      providerId,
      outcome: 'failed',
      pluginDir,
      candidateDir: stagingRoot,
      manifestPath: path.join(pluginDir, 'manifest.json'),
      entrypointPath: path.join(pluginDir, 'index.cjs'),
      registered: false,
      harnessReport: lastReport,
      message: `Authoring exhausted ${maxIterations} iteration(s) without a green harness. Last summary: ${lastReport?.summary ?? 'none'}.`,
    };
  }

  /**
   * Lists the provider plugins that were drafted and are waiting for an
   * operator decision. This is the state every surface shows to the operator.
   */
  public listAuthoredCandidates(options: { providersRoot?: string } = {}): ProviderAuthoringCandidate[] {
    const providersRoot = options.providersRoot
      ? path.resolve(options.providersRoot)
      : defaultProvidersRoot();
    const authoringRoot = path.join(providersRoot, '.authoring');
    if (!fs.existsSync(authoringRoot)) {
      return [];
    }

    const candidates: ProviderAuthoringCandidate[] = [];
    for (const providerId of fs.readdirSync(authoringRoot)) {
      const candidateDir = path.join(authoringRoot, providerId, 'candidate');
      const manifestPath = path.join(candidateDir, 'manifest.json');
      if (!fs.existsSync(manifestPath)) {
        continue;
      }
      let manifest: {
        baseUrl?: unknown;
        defaultModel?: unknown;
        secretRef?: unknown;
        sandboxProfile?: unknown;
        permissions?: unknown;
      };
      try {
        manifest = JSON.parse(fs.readFileSync(manifestPath, 'utf8')) as typeof manifest;
      } catch (error: unknown) {
        const message = error instanceof Error ? error.message : String(error);
        throw new Error(`Provider candidate "${providerId}" has an unreadable manifest: ${message}`);
      }
      const sandbox = providerPluginSandboxSchema.safeParse({
        sandboxProfile: manifest.sandboxProfile,
        permissions: manifest.permissions,
      });
      candidates.push({
        providerId,
        candidateDir,
        baseUrl: typeof manifest.baseUrl === 'string' ? manifest.baseUrl : '',
        defaultModel: typeof manifest.defaultModel === 'string' ? manifest.defaultModel : '',
        hasCredentialReference: Boolean(manifest.secretRef),
        published: fs.existsSync(path.join(providersRoot, providerId, 'manifest.json')),
        rollbackAvailable: fs.existsSync(path.join(authoringRoot, providerId, 'previous', 'manifest.json')),
        sandboxProfile: sandbox.success ? sandbox.data.sandboxProfile : null,
        permissions: sandbox.success ? sandbox.data.permissions : [],
      });
    }
    return candidates.sort((a, b) => a.providerId.localeCompare(b.providerId));
  }

  /**
   * Publishes a drafted candidate. The artifact is only promoted to the
   * providers root when the approval gate authorizes it, and the previous
   * version is archived so the change stays reversible.
   *
   * The promotion is atomic: the new version is staged next to the target and
   * swapped in with a rename, so a reader never observes a half-written
   * plugin and a crash leaves the previous version in place. Publications of
   * the same provider are serialized, so two approvals cannot interleave the
   * archive and the promotion.
   */
  public async activateAuthoredProvider(input: {
    providerId: string;
    approvalId: string;
    pluginDir?: string;
  }): Promise<ProviderAuthoringResult> {
    const providerId = String(input.providerId || '').trim().toLowerCase();
    const pluginDir = input.pluginDir
      ? path.resolve(input.pluginDir)
      : path.join(defaultProvidersRoot(), providerId);
    const providersScanRoot = path.dirname(pluginDir);
    const stagingRoot = path.join(providersScanRoot, '.authoring', providerId);
    const candidateDir = path.join(stagingRoot, 'candidate');

    if (!this.approval) {
      throw new Error(
        `Provider "${providerId}" cannot be activated: no approval port is bound. ` +
        `Wire the unified approval harness at the composition root.`,
      );
    }
    if (!this.approval.isApproved(input.approvalId)) {
      throw new Error(
        `Provider "${providerId}" cannot be activated: approval "${input.approvalId}" was not granted.`,
      );
    }
    if (!fs.existsSync(path.join(candidateDir, 'manifest.json'))) {
      throw new Error(`Provider "${providerId}" has no drafted artifact to activate.`);
    }

    return ProviderAuthoringPublicationLock.runExclusive(providerId, async () => {
      const previousDir = path.join(stagingRoot, 'previous');
      this.restoreInterruptedPublication(providerId, pluginDir, previousDir);

      // The published artifact must be a regular file inside the plugin
      // directory: no symlink, no escape from the package root.
      const entrypointViolation = validatePluginEntrypointPath(
        pluginDir,
        path.join(pluginDir, 'index.cjs'),
      );
      if (entrypointViolation) {
        throw new Error(`Provider "${providerId}" cannot be activated: ${entrypointViolation}.`);
      }

      // 1. Stage the new version next to the target: same filesystem, so the
      //    promotion below is an atomic rename.
      const stagingDir = path.join(providersScanRoot, `.publish-${providerId}-${Date.now()}`);
      fs.rmSync(stagingDir, { recursive: true, force: true });
      fs.mkdirSync(stagingDir, { recursive: true });
      try {
        for (const entry of fs.readdirSync(candidateDir)) {
          fs.cpSync(path.join(candidateDir, entry), path.join(stagingDir, entry), { recursive: true });
        }

        // The staged bytes are the ones that get promoted, so the sandbox
        // declaration is validated on the staged manifest: an artifact that
        // declares an unknown profile or an unknown permission never reaches
        // the providers root.
        this.assertSandboxDeclaration(providerId, path.join(stagingDir, 'manifest.json'));

        // 2. Archive the current version with a rename: the live directory
        //    disappears in one atomic step.
        fs.rmSync(previousDir, { recursive: true, force: true });
        if (fs.existsSync(pluginDir)) {
          fs.renameSync(pluginDir, previousDir);
        }

        // 3. Promote the staged version with a rename.
        fs.renameSync(stagingDir, pluginDir);
      } finally {
        fs.rmSync(stagingDir, { recursive: true, force: true });
      }

      await loadDiskProviderPlugins(providersScanRoot).catch(() => undefined);

      return {
        providerId,
        outcome: 'registered',
        pluginDir,
        candidateDir,
        manifestPath: path.join(pluginDir, 'manifest.json'),
        entrypointPath: path.join(pluginDir, 'index.cjs'),
        registered: true,
        harnessReport: null,
        approvalId: input.approvalId,
        message: `Provider "${providerId}" published after approval "${input.approvalId}".`,
      };
    });
  }

  /**
   * Removes the staging directories of a failed drafting run.
   *
   * Only the attempt directories are removed: the staging root also holds the
   * candidate and the archived version of an already published provider, and a
   * failed draft must never destroy the rollback target.
   */
  private removeAttemptDirectories(stagingRoot: string): void {
    if (!fs.existsSync(stagingRoot)) {
      return;
    }
    for (const entry of fs.readdirSync(stagingRoot)) {
      if (!entry.startsWith('attempt-')) {
        continue;
      }
      fs.rmSync(path.join(stagingRoot, entry), { recursive: true, force: true });
    }
  }

  /**
   * Recovers a publication that was interrupted between the archive and the
   * promotion: the live directory is missing but the archived version is
   * intact, so it is restored instead of leaving the provider uninstalled.
   */
  private restoreInterruptedPublication(
    providerId: string,
    pluginDir: string,
    previousDir: string,
  ): void {
    if (fs.existsSync(pluginDir)) {
      return;
    }
    if (!fs.existsSync(path.join(previousDir, 'manifest.json'))) {
      return;
    }
    fs.renameSync(previousDir, pluginDir);
    logger.warn(
      `[ProviderAuthoring] Restored the archived version of provider "${providerId}" after an interrupted publication.`,
    );
  }

  /**
   * Restores the archived version of a published provider. Fail-closed: when
   * no archived version exists the current artifact is left untouched.
   */
  public async rollbackAuthoredProvider(input: {
    providerId: string;
    pluginDir?: string;
  }): Promise<ProviderAuthoringResult> {
    const providerId = String(input.providerId || '').trim().toLowerCase();
    const pluginDir = input.pluginDir
      ? path.resolve(input.pluginDir)
      : path.join(defaultProvidersRoot(), providerId);
    const providersScanRoot = path.dirname(pluginDir);
    const previousDir = path.join(providersScanRoot, '.authoring', providerId, 'previous');

    if (!fs.existsSync(path.join(previousDir, 'manifest.json'))) {
      throw new Error(`Provider "${providerId}" has no archived version to roll back to.`);
    }

    return ProviderAuthoringPublicationLock.runExclusive(providerId, async () => {
      // Stage the archived version and swap it in with a rename, so the live
      // directory is never half-written and a crash keeps the current version.
      const stagingDir = path.join(providersScanRoot, `.rollback-${providerId}-${Date.now()}`);
      fs.rmSync(stagingDir, { recursive: true, force: true });
      fs.mkdirSync(stagingDir, { recursive: true });
      try {
        for (const entry of fs.readdirSync(previousDir)) {
          fs.cpSync(path.join(previousDir, entry), path.join(stagingDir, entry), { recursive: true });
        }
        const discardedDir = path.join(providersScanRoot, `.discarded-${providerId}-${Date.now()}`);
        const hadCurrent = fs.existsSync(pluginDir);
        if (hadCurrent) {
          fs.renameSync(pluginDir, discardedDir);
        }
        fs.renameSync(stagingDir, pluginDir);
        if (hadCurrent) {
          fs.rmSync(discardedDir, { recursive: true, force: true });
        }
      } finally {
        fs.rmSync(stagingDir, { recursive: true, force: true });
      }

      await loadDiskProviderPlugins(providersScanRoot).catch(() => undefined);

      return {
        providerId,
        outcome: 'registered',
        pluginDir,
        candidateDir: path.join(providersScanRoot, '.authoring', providerId, 'candidate'),
        manifestPath: path.join(pluginDir, 'manifest.json'),
        entrypointPath: path.join(pluginDir, 'index.cjs'),
        registered: true,
        harnessReport: null,
        message: `Provider "${providerId}" rolled back to the archived version.`,
      };
    });
  }

  /**
   * Runs the contract harness in a separate process and returns its report.
   *
   * Fail-closed: when the worker cannot be started, crashes or times out, the
   * report says the harness failed. The loop then feeds that failure back to
   * the agent, and nothing is published.
   */
  private async runHarnessInWorker(args: {
    pluginPath: string;
    providerId: string;
    modelId?: string;
    baseUrl?: string;
    timeoutMs: number;
    workDir: string;
  }): Promise<{ report: UniversalContractHarnessReport; manifest: Record<string, unknown> }> {
    const worker = this.resolveHarnessWorker();
    const stamp = Date.now();
    const jobPath = path.join(args.workDir, `harness-job-${stamp}.json`);
    const reportPath = path.join(args.workDir, `harness-report-${stamp}.json`);
    const manifestPath = path.join(args.workDir, `harness-manifest-${stamp}.json`);
    fs.writeFileSync(jobPath, JSON.stringify({
      pluginPath: args.pluginPath,
      providerId: args.providerId,
      ...(args.modelId ? { modelId: args.modelId } : {}),
      ...(args.baseUrl ? { baseUrl: args.baseUrl } : {}),
      timeoutMs: args.timeoutMs,
      reportPath,
      manifestPath,
    }), 'utf8');

    const run = spawnCommand(
      process.execPath,
      [...worker.execArgs, worker.workerPath, jobPath],
      {
        env: process.env,
        stdio: ['ignore', 'pipe', 'pipe'],
      },
    );

    // The worker is spawned asynchronously on purpose: the parent stays free to
    // serve the very endpoints the worker probes (a local provider lives in
    // this process), and a synchronous spawn would deadlock against it.
    let diagnostics = '';
    run.stdout?.on('data', () => undefined);
    run.stderr?.on('data', (chunk: unknown) => {
      diagnostics += String(chunk);
    });

    const workerTimeoutMs = args.timeoutMs + 60_000;
    const exited = new Promise<void>((resolve) => {
      run.once('close', () => resolve());
    });
    const killer = setTimeout(() => {
      killChildProcess(run);
    }, workerTimeoutMs);
    try {
      await exited;
    } finally {
      clearTimeout(killer);
    }

    if (!fs.existsSync(reportPath)) {
      const detail = diagnostics.trim().slice(0, 500);
      return {
        report: this.buildHarnessFailure(
          args.providerId,
          `the contract harness worker did not report (exit ${run.exitCode ?? 'unknown'}). ${detail}`,
        ),
        manifest: {},
      };
    }

    try {
      const report = JSON.parse(fs.readFileSync(reportPath, 'utf8')) as UniversalContractHarnessReport;
      const manifest = fs.existsSync(manifestPath)
        ? JSON.parse(fs.readFileSync(manifestPath, 'utf8')) as Record<string, unknown>
        : {};
      return { report, manifest };
    } catch (error: unknown) {
      const message = error instanceof Error ? error.message : String(error);
      return {
        report: this.buildHarnessFailure(args.providerId, `the contract harness report is unreadable: ${message}`),
        manifest: {},
      };
    }
  }

  /**
   * Resolves the harness worker entry point.
   *
   * The compiled worker ships with the application; a source checkout runs the
   * TypeScript worker through tsx. When neither is available the authoring
   * fails loudly: silently running the harness in this process would give the
   * authored plugin the runtime's authority, which is exactly what the worker
   * exists to prevent.
   */
  private resolveHarnessWorker(): { workerPath: string; execArgs: string[] } {
    const compiledWorker = path.join(__dirname, 'AuthoringHarnessRunner.js');
    if (fs.existsSync(compiledWorker)) {
      return { workerPath: compiledWorker, execArgs: [] };
    }
    const sourceWorker = path.join(__dirname, 'AuthoringHarnessRunner.ts');
    if (fs.existsSync(sourceWorker)) {
      // tsx in its CommonJS mode: the workspace compiles to CommonJS, and the
      // ESM loader cannot read the named exports of a CommonJS module.
      return { workerPath: sourceWorker, execArgs: ['--import', 'tsx'] };
    }
    throw new Error(
      'The provider authoring contract harness worker is missing. ' +
      'Build the application or install tsx to run the harness in an isolated process.',
    );
  }

  private buildHarnessFailure(providerId: string, error: string): UniversalContractHarnessReport {
    return {
      contractVersion: 'zavorth-provider-contract-harness/1',
      providerId,
      modelId: null,
      timestamp: new Date().toISOString(),
      allPassed: false,
      passedCount: 0,
      failedCount: 1,
      checks: [
        {
          id: 'harness_worker',
          name: 'Contract Harness Worker',
          passed: false,
          durationMs: 0,
          error,
        },
      ],
      summary: `Provider contract harness worker failed: ${error}`,
    };
  }

  private runStrictGate(sourcePath: string, outDir: string): { ok: true; compiledPath: string } | { ok: false; diagnostics: string } {
    const tscBin = path.join(process.cwd(), 'node_modules', 'typescript', 'bin', 'tsc');
    const run = spawnCommandSync('node', [
      tscBin,
      sourcePath,
      '--strict',
      '--skipLibCheck',
      '--target',
      'es2022',
      // CommonJS on purpose: the compiled plugin is loaded in-process by the
      // contract harness, and `require` is the only module loader available in
      // every runtime the authoring loop runs in (including the sandboxed test
      // runtime, where a dynamic ESM import is not permitted).
      '--module',
      'commonjs',
      '--outDir',
      outDir,
    ]);
    if (run.status === 0) {
      const compiled = path.join(outDir, 'plugin.js');
      if (fs.existsSync(compiled)) {
        return { ok: true, compiledPath: compiled };
      }
      return { ok: false, diagnostics: 'TypeScript gate produced no compiled output.' };
    }
    const diagnostics = String(run.stdout || run.stderr || '').trim().slice(0, 4000);
    return { ok: false, diagnostics: diagnostics || 'TypeScript gate failed without diagnostics.' };
  }

  /**
   * Writes the drafted artifact into the candidate directory and opens the
   * approval decision window. Nothing is published here: the candidate waits
   * for an operator decision, and `activateAuthoredProvider` publishes it.
   */
  /**
   * Refuses an artifact whose sandbox declaration does not hold the platform
   * vocabulary. The publication fails closed: the plugin stays unpublished
   * instead of being loaded with a half-understood capability set.
   */
  private assertSandboxDeclaration(providerId: string, manifestPath: string): void {
    let raw: unknown;
    try {
      raw = JSON.parse(fs.readFileSync(manifestPath, 'utf8')) as unknown;
    } catch (error: unknown) {
      const message = error instanceof Error ? error.message : String(error);
      throw new Error(
        `Provider "${providerId}" cannot be activated: the manifest is unreadable (${message}).`,
      );
    }
    const record = raw && typeof raw === 'object' ? (raw as Record<string, unknown>) : {};
    const parsed = providerPluginSandboxSchema.safeParse({
      sandboxProfile: record['sandboxProfile'],
      permissions: record['permissions'],
    });
    if (!parsed.success) {
      const issues = parsed.error.issues
        .map((issue) => `${issue.path.join('.') || 'manifest'}: ${issue.message}`)
        .join('; ');
      throw new Error(
        `Provider "${providerId}" cannot be activated: the sandbox declaration is invalid (${issues}).`,
      );
    }
  }

  private draft(args: {
    providerId: string;
    label?: string;
    pluginDir: string;
    stagingRoot: string;
    modulePath: string;
    manifest: Record<string, unknown>;
    apiKeyEnv: string;
    secretRef?: string;
    requestedBaseUrl?: string;
    docsHash: string | null;
    history: ProviderAuthoringIterationLog[];
    report: UniversalContractHarnessReport;
    sessionId?: string;
  }): ProviderAuthoringResult {
    const candidateDir = path.join(args.stagingRoot, 'candidate');
    fs.rmSync(candidateDir, { recursive: true, force: true });
    fs.mkdirSync(candidateDir, { recursive: true });

    // The manifest is the declaration the reviewer approves: it carries the
    // sandbox profile and the capabilities the plugin asked for, derived from
    // the endpoint the plugin actually calls.
    const effectiveBaseUrl =
      typeof args.manifest.baseUrl === 'string' ? args.manifest.baseUrl : args.requestedBaseUrl;
    const profile = deriveProviderPluginProfile({
      baseUrl: effectiveBaseUrl,
      authType: 'api_key',
      envVars: [args.apiKeyEnv],
      ...(args.secretRef ? { secretRef: args.secretRef } : {}),
    });

    const manifestContent = {
      id: args.providerId,
      label: args.label ?? args.providerId,
      envVars: [args.apiKeyEnv],
      ...(args.secretRef ? { secretRef: args.secretRef } : {}),
      baseUrl: typeof args.manifest.baseUrl === 'string' ? args.manifest.baseUrl : undefined,
      defaultModel: typeof args.manifest.defaultModel === 'string' ? args.manifest.defaultModel : undefined,
      authType: 'api_key',
      sandboxProfile: profile.sandboxProfile,
      permissions: profile.permissions,
      main: 'index.cjs',
    };
    const manifestPath = path.join(candidateDir, 'manifest.json');
    fs.writeFileSync(manifestPath, JSON.stringify(manifestContent, null, 2) + '\n', 'utf8');

    const entrypointPath = path.join(candidateDir, 'index.cjs');
    fs.copyFileSync(args.modulePath, entrypointPath);

    const receipt: ProviderAuthoringReceipt = {
      contractVersion: '2026-09-27.author-2',
      generatedAt: this.now().toISOString(),
      providerId: args.providerId,
      baseUrl: String(args.manifest.baseUrl ?? ''),
      apiKeyEnv: args.apiKeyEnv,
      ...(args.secretRef ? { secretRef: args.secretRef } : {}),
      docsHash: args.docsHash,
      iterations: args.history,
      finalObservation: 'okCompatible',
      pluginDir: candidateDir,
      authoredBy: 'zavorth-agent',
    };
    fs.writeFileSync(path.join(candidateDir, 'authoring-receipt.json'), JSON.stringify(receipt, null, 2), 'utf8');

    const approvalId = this.approval
      ? this.approval.requestApproval({
        providerId: args.providerId,
        reason: `Publish the agent-authored provider "${args.providerId}" (harness ${args.report.passedCount} checks passed).`,
        riskLevel: 'high',
        ...(args.sessionId ? { sessionId: args.sessionId } : {}),
      })
      : undefined;

    return {
      providerId: args.providerId,
      outcome: 'awaiting_approval',
      pluginDir: args.pluginDir,
      candidateDir,
      manifestPath,
      entrypointPath,
      registered: false,
      harnessReport: args.report,
      profile,
      ...(approvalId ? { approvalId } : {}),
      message: approvalId
        ? `Provider "${args.providerId}" drafted and verified (harness ${args.report.passedCount} checks passed). ` +
          `Approval "${approvalId}" is required before it is published.`
        : `Provider "${args.providerId}" drafted and verified (harness ${args.report.passedCount} checks passed). ` +
          `No approval port is bound, so the artifact stays unpublished.`,
    };
  }
}
