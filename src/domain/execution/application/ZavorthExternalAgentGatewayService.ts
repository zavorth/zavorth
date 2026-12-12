import { AcpLiveSessionService } from '../../sessions/application/AcpLiveSessionService.js';
import { loadGatewayYaml } from '../../../shared/config/gatewayGate.js';
import { yamlFirst } from '../../../shared/config/yamlPrecedence.js';

import fs from 'node:fs';
import path from 'node:path';
import { createHash } from 'node:crypto';
import { type SpawnSyncReturns } from 'node:child_process';
import { spawnCommandSync, type CommandSyncImpl } from '../../../shared/runtime/core/CommandSpawn.js';
import { config } from '../../../shared/config/index.js';
import {
  ZAVORTH_EXTERNAL_AGENT_GATEWAY_CONTRACT_VERSION,
  type ZavorthExternalAgentAdapterKind,
  type ZavorthExternalAgentGatewayZavorthControlSnapshot,
  type ZavorthExternalAgentGatewayReceipt,
  type ZavorthExternalAgentGatewayRegistrySnapshot,
  type ZavorthExternalAgentIsolationKind,
  type ZavorthExternalAgentNetworkMode,
  type ZavorthExternalAgentProfile,
} from '../../../contracts/external/ZavorthExternalAgentGatewayContract.js';
import { sanitizeTransportChain, type TransportChainEntry } from '../../ecosystem/domain/external-agents/TransportChain.js';
import type { UnifiedToolObservation } from '../../ecosystem/domain/external-agents/UnifiedExternalReceipt.js';
import type { SessionResumeProfileConfig } from '../../ecosystem/domain/external-agents/ExternalAgentSessionBinding.js';
import { UnifiedReceiptMapper } from '../../../shared/infrastructure/external-agents/UnifiedReceiptMapper.js';
import { ExternalAgentSessionStore } from '../../../shared/infrastructure/external-agents/ExternalAgentSessionStore.js';
import { SessionResumeService } from '../../../application/external-agents/SessionResumeService.js';
import { TransportNegotiationPolicy } from '../../../application/external-agents/TransportNegotiationPolicy.js';
import type { TransportDegradationNotice } from '../../ecosystem/domain/external-agents/TransportDegradationNotice.js';
import { resolveInvocationChain } from '../../../application/external-agents/TransportChainResolverService.js';
import { CliAsyncInvocationService } from '../../../application/external-agents/CliAsyncInvocationService.js';
import type { ExternalAgentInvocationQueueAdapter } from '../../../shared/infrastructure/external-agents/ExternalAgentInvocationQueueAdapter.js';
import type { ExternalAgentInvocationState } from '../../ecosystem/domain/external-agents/ExternalAgentInvocationState.js';
import {
  ExternalAgentProgressProjector,
  type ProjectorSurfaceOptions,
} from '../../../application/external-agents/ExternalAgentProgressProjector.js';
import type { SurfaceResponse } from '../../../contracts/surface/SurfaceResponseContract.js';
import { PtyTransportAdapter } from '../../../shared/infrastructure/external-agents/PtyTransportAdapter.js';

import { logger } from '../../../ai-gateway/shared/utils/logger.js';
import { asErrorLike } from '../../../utils/errorLike.js';
import { ExternalAgentCapabilityImportService } from './ExternalAgentCapabilityImportService.js';
import type {
  ExternalAgentCapabilityImportResult,
  ExternalAgentListCapabilitiesResult,
} from '../../../contracts/external/ZavorthExternalAgentCapabilityImportContract.js';
import {
  DEFAULT_TIMEOUT_MS,
  MAX_OUTPUT_CHARS,
  type CliExecutionPlan,
  type ZavorthExternalAgentRegisterInput,
  isCommandResolvable,
  buildSafeEnv,
  clean,
  cleanCommand,
  emptyCliPlan,
  hashPrompt,
  inferAdapter,
  isLocalEndpoint,
  isMissingFileError,
  normalizeId,
  normalizeIsolation,
  positiveInt,
  redactSensitiveText,
  resolveHostWorkspaceMount,
  sanitizeEnvAllowlist,
  sanitizeProfile,
  sanitizeReceipt,
  sanitizeSessionResume,
  sortProfiles,
  toWslPath,
  truncate,
} from './ZavorthExternalAgentGatewaySanitization.js';
import {
  ZavorthExternalAgentGatewayPresenter,
  type BuildReceiptInput,
} from './ZavorthExternalAgentGatewayPresenter.js';

export { isCommandResolvable, type ZavorthExternalAgentRegisterInput };

export type ZavorthExternalAgentInvokeInput = {
  profileId: string;
  prompt: string;
  requestedBy?: string | null;
  approvalGranted?: boolean;
  dryRun?: boolean;
  timeoutMs?: number | null;
  receiptPath?: string | null;
};

export type ZavorthExternalAgentGatewayRuntime = {
  now?: () => Date;
  projectRoot?: string;
  registryFile?: string;
  readFileSync?: typeof fs.readFileSync;
  writeFileSync?: typeof fs.writeFileSync;
  mkdirSync?: typeof fs.mkdirSync;
  existsSync?: typeof fs.existsSync;
  spawnSync?: CommandSyncImpl;
  fetch?: typeof globalThis.fetch;
  acpSessionService?: Pick<AcpLiveSessionService, 'run' | 'renderText'>;
  cliAsyncService?: CliAsyncInvocationService;
  queueAdapter?: ExternalAgentInvocationQueueAdapter;
  ptyAdapter?: PtyTransportAdapter;
};

export class ZavorthExternalAgentGatewayService {
  private readonly now: () => Date;
  private readonly projectRoot: string;
  private readonly registryFileValue: string;
  private readonly readFileSyncImpl: typeof fs.readFileSync;
  private readonly writeFileSyncImpl: typeof fs.writeFileSync;
  private readonly mkdirSyncImpl: typeof fs.mkdirSync;
  private readonly existsSyncImpl: typeof fs.existsSync;
  private readonly spawnSyncImpl: CommandSyncImpl;
  private readonly fetchImpl?: typeof globalThis.fetch;
  private readonly acpSessionService: Pick<AcpLiveSessionService, 'run' | 'renderText'>;
  private readonly cliAsyncService: CliAsyncInvocationService;
  private readonly ptyAdapter: PtyTransportAdapter;
  private readonly receiptMapper: UnifiedReceiptMapper;
  private readonly transportPolicy: TransportNegotiationPolicy;
  private readonly projector: ExternalAgentProgressProjector;
  private readonly preferSyncCli: boolean;
  private sessionStoreInstance: ExternalAgentSessionStore | null = null;

  public constructor(runtime: ZavorthExternalAgentGatewayRuntime = {}) {
    this.now = runtime.now || (() => new Date());
    this.projectRoot = runtime.projectRoot || config.projectRoot;
    this.registryFileValue =
      runtime.registryFile ||
      loadGatewayYaml().externalAgentGatewayRegistry ||
      yamlFirst(null, process.env.ZAVORTH_EXTERNAL_AGENT_GATEWAY_REGISTRY, 'ZAVORTH_EXTERNAL_AGENT_GATEWAY_REGISTRY', 'gateway.externalAgentGatewayRegistry', (raw) => raw, '') ||
      path.join(this.projectRoot, 'data', 'runtime', 'external-agent-profiles.json');
    this.readFileSyncImpl = runtime.readFileSync || fs.readFileSync.bind(fs);
    this.writeFileSyncImpl = runtime.writeFileSync || fs.writeFileSync.bind(fs);
    this.mkdirSyncImpl = runtime.mkdirSync || fs.mkdirSync.bind(fs);
    this.existsSyncImpl = runtime.existsSync || fs.existsSync.bind(fs);
    this.spawnSyncImpl = runtime.spawnSync || spawnCommandSync;
    this.preferSyncCli = Boolean(runtime.spawnSync && !runtime.cliAsyncService);
    this.fetchImpl = runtime.fetch || globalThis.fetch?.bind(globalThis);
    this.acpSessionService = runtime.acpSessionService || new AcpLiveSessionService({ now: this.now });
    this.cliAsyncService = runtime.cliAsyncService || new CliAsyncInvocationService({
      now: () => this.now().toISOString(),
      queueAdapter: runtime.queueAdapter,
    });
    this.ptyAdapter = runtime.ptyAdapter || new PtyTransportAdapter({ now: this.now });
    this.receiptMapper = new UnifiedReceiptMapper();
    this.transportPolicy = new TransportNegotiationPolicy({ now: this.now });
    this.projector = new ExternalAgentProgressProjector({
      now: () => this.now().toISOString(),
    });
  }

  public get registryFile(): string {
    return this.registryFileValue;
  }

  /**
   * Session store is a single long-lived SQLite handle per service instance —
   * constructing one per invoke leaked an open database connection each call.
   */
  private sessionStore(): ExternalAgentSessionStore {
    if (!this.sessionStoreInstance) {
      this.sessionStoreInstance = new ExternalAgentSessionStore({ projectRoot: this.projectRoot, now: this.now });
    }
    return this.sessionStoreInstance;
  }

  /** Release the session store database handle (tests, hot re-composition). */
  public close(): void {
    this.sessionStoreInstance?.close();
    this.sessionStoreInstance = null;
  }

  /**
   * list declared capabilities for a registered profile (offline; no process spawn).
   */
  public listCapabilities(input: {
    profileId: string;
    capabilitiesFile?: string | null;
  }): ExternalAgentListCapabilitiesResult {
    return new ExternalAgentCapabilityImportService({
      projectRoot: this.projectRoot,
      gateway: this,
      now: this.now,
    }).listCapabilities(input);
  }

  /**
   * import declared capabilities into a SkillIR pack (consent required).
   */
  public importCapabilities(input: {
    profileId: string;
    consent?: boolean;
    capabilitiesFile?: string | null;
    skillId?: string | null;
  }): ExternalAgentCapabilityImportResult {
    return new ExternalAgentCapabilityImportService({
      projectRoot: this.projectRoot,
      gateway: this,
      now: this.now,
    }).importCapabilities(input);
  }

  public buildRegistrySnapshot(): ZavorthExternalAgentGatewayRegistrySnapshot {
    const profiles = this.readProfiles();
    return {
      generatedAt: this.now().toISOString(),
      contractVersion: ZAVORTH_EXTERNAL_AGENT_GATEWAY_CONTRACT_VERSION,
      surface: 'external-agent-gateway',
      status: profiles.length > 0 ? 'ready' : 'empty',
      registryFile: this.registryFile,
      profiles,
      summary: {
        total: profiles.length,
        enabled: profiles.filter((profile) => profile.status === 'enabled').length,
        liveEnabled: profiles.filter((profile) => profile.liveExecutionEnabled).length,
        cli: profiles.filter((profile) => profile.adapter === 'cli').length,
        http: profiles.filter((profile) => profile.adapter === 'http').length,
        acp: profiles.filter((profile) => profile.adapter === 'acp').length,
        mcp: profiles.filter((profile) => profile.adapter === 'mcp').length,
        stronglyIsolated: profiles.filter((profile) => profile.isolation.strongBoundary).length,
        withTransportChain: profiles.filter((profile) => (profile.transports?.length ?? 0) > 1).length,
      },
      safety: {
        noAgentUsedDuringRegistryRead: true,
        noToolExposure: true,
        noCredentialSerialization: true,
        liveUseRequiresApproval: true,
        strongIsolationAvailable: true,
        localCliDeclaredNonSandboxed: true,
      },
    };
  }

  public buildZavorthControlSnapshot(): ZavorthExternalAgentGatewayZavorthControlSnapshot {
    const registry = this.buildRegistrySnapshot();
    const latestReceipt = this.readLatestReceipt();
    return {
      generatedAt: this.now().toISOString(),
      contractVersion: ZAVORTH_EXTERNAL_AGENT_GATEWAY_CONTRACT_VERSION,
      surface: 'external-agent-zavorthControl',
      registry,
      latestReceipt,
      summary: {
        profiles: registry.summary.total,
        liveEnabled: registry.summary.liveEnabled,
        stronglyIsolated: registry.summary.stronglyIsolated,
        latestReceiptStatus: latestReceipt?.status || 'none',
      },
      safety: {
        noAgentUsedDuringZavorthControlRead: true,
        liveUseRequiresApproval: true,
        localCliDeclaredNonSandboxed: true,
        rawSecretsSerialized: false,
      },
    };
  }

  /** Compatibility alias for older dashboard-era callers/tests. */
  public buildDashboardSnapshot(): Omit<ZavorthExternalAgentGatewayZavorthControlSnapshot, 'surface' | 'safety'> & {
    surface: 'external-agent-dashboard';
    safety: ZavorthExternalAgentGatewayZavorthControlSnapshot['safety'] & { noAgentUsedDuringDashboardRead: true };
  } {
    const zavorthControl = this.buildZavorthControlSnapshot();
    return {
      ...zavorthControl,
      surface: 'external-agent-dashboard',
      safety: {
        ...zavorthControl.safety,
        noAgentUsedDuringDashboardRead: true,
      },
    };
  }

  public readLatestReceipt(): ZavorthExternalAgentGatewayReceipt | null {
    const target = this.resolveReceiptPath(null);
    try {
      const parsed = JSON.parse(this.readFileSyncImpl(target, 'utf8') as string) as ZavorthExternalAgentGatewayReceipt;
      return sanitizeReceipt(parsed);
    } catch (error: unknown) {
      logger.warn('[Zavorth External Agent way] JSON parse failed', error);
      return null;
    }
  }

  public registerProfile(input: ZavorthExternalAgentRegisterInput): ZavorthExternalAgentGatewayReceipt {
    const profile = this.normalizeProfile(input);
    if (!input.approvalGranted) {
      return this.buildReceipt({
        kind: 'profile-registration',
        status: 'approval-required',
        profile,
        requestedBy: input.requestedBy,
        prompt: null,
        approvalProvided: false,
        dryRun: true,
        outputText: 'Profile registration preview built. No external agent was registered or used.',
        nextLabel: 'Approve registration explicitly',
        nextCommand: `zavorth external-agent register --id ${profile.id} --adapter ${profile.adapter} --approve-registration`,
      });
    }
    const profiles = this.readProfiles().filter((entry) => entry.id !== profile.id);
    profiles.push(profile);
    this.writeProfiles(sortProfiles(profiles));
    return this.buildReceipt({
      kind: 'profile-registration',
      status: 'registered',
      profile,
      requestedBy: input.requestedBy,
      prompt: null,
      approvalProvided: true,
      dryRun: false,
      outputText: `External agent profile ${profile.id} registered. Live invocation still requires approval per run.`,
      nextLabel: 'Invoke with approval when needed',
      nextCommand: `zavorth external-agent run --id ${profile.id} --prompt "<task>" --approve-external-execution`,
    });
  }

  public async invoke(input: ZavorthExternalAgentInvokeInput): Promise<ZavorthExternalAgentGatewayReceipt> {
    const profile = this.readProfiles().find((entry) => entry.id === input.profileId) || null;
    const prompt = String(input.prompt || '').trim();
    const started = Date.now();
    if (!profile) {
      return this.buildReceipt({
        kind: 'agent-invocation',
        status: 'blocked',
        profile: null,
        requestedBy: input.requestedBy,
        prompt,
        approvalProvided: Boolean(input.approvalGranted),
        dryRun: input.dryRun !== false,
        outputText: `External agent profile not found: ${input.profileId}`,
        nextLabel: 'Register a profile first',
        nextCommand: 'zavorth external-agent list',
      });
    }
    if (!prompt) {
      return this.buildReceipt({
        kind: 'agent-invocation',
        status: 'blocked',
        profile,
        requestedBy: input.requestedBy,
        prompt,
        approvalProvided: Boolean(input.approvalGranted),
        dryRun: true,
        outputText: 'Prompt is required before invoking an external agent.',
        nextLabel: 'Provide a prompt',
        nextCommand: `zavorth external-agent run --id ${profile.id} --prompt "<task>"`,
      });
    }
    if (profile.status !== 'enabled' || !profile.liveExecutionEnabled) {
      return this.buildReceipt({
        kind: 'agent-invocation',
        status: 'blocked',
        profile,
        requestedBy: input.requestedBy,
        prompt,
        approvalProvided: Boolean(input.approvalGranted),
        dryRun: true,
        outputText: `Profile ${profile.id} is not enabled for live external execution.`,
        nextLabel: 'Re-register with live enabled if intended',
        nextCommand: `zavorth external-agent register --id ${profile.id} --adapter ${profile.adapter} --enable-live --approve-registration`,
      });
    }
    if (!input.approvalGranted || input.dryRun === true) {
      return this.buildReceipt({
        kind: 'agent-invocation',
        status: 'approval-required',
        profile,
        requestedBy: input.requestedBy,
        prompt,
        approvalProvided: Boolean(input.approvalGranted),
        dryRun: true,
        outputText: `Invocation plan ready for ${profile.label}. No external process or network call was performed.`,
        nextLabel: 'Approve this invocation',
        nextCommand: `zavorth external-agent run --id ${profile.id} --prompt "<task>" --approve-external-execution`,
      });
    }
    if (profile.isolation.required && !profile.isolation.strongBoundary) {
      return this.blockedInvocation(
        profile,
        input,
        prompt,
        'Strong isolation is required for this profile. Re-register it with --isolation docker or --isolation wsl before live use.',
      );
    }

    const chain = resolveInvocationChain(profile);
    if (chain.length === 0) {
      return this.blockedInvocation(
        profile,
        input,
        prompt,
        'No usable transport in the chain: cli/acp entries need a command and http/mcp entries need an endpoint.',
      );
    }

    const sessionStore = this.sessionStore();
    const resumeService = new SessionResumeService({ now: this.now });
    const sessionBinding = sessionStore.load(profile.id);

    let receipt: ZavorthExternalAgentGatewayReceipt | null = null;
    let degradation: { from: ZavorthExternalAgentAdapterKind; to: ZavorthExternalAgentAdapterKind | null; reason: string } | null = null;
    const transportNotices: TransportDegradationNotice[] = [];
    transportNotices.push(...this.transportPolicy.assessChain({ agentId: profile.id, chain }).notices);
    let resumeSessionId: string | null = null;
    let sessionResumeAudit: { attempted: boolean; applied: boolean; sessionIdUsed: string | null; reason: string | null } | null = null;

    for (let index = 0; index < chain.length; index += 1) {
      const entry = chain[index];
      const resume = resumeService.resolve({
        profileId: profile.id,
        config: profile.sessionResume,
        binding: sessionBinding,
        transportKind: entry.kind,
      });

      const entryView: ZavorthExternalAgentProfile = {
        ...profile,
        adapter: entry.kind,
        command: entry.command ?? profile.command,
        args: entry.args.length > 0 ? entry.args : profile.args,
        endpoint: entry.endpoint ?? profile.endpoint,
        promptMode: entry.promptMode,
      };
      if (resume.applied && resume.resumeArgs.length > 0 && (entry.kind === 'cli' || entry.kind === 'acp')) {
        entryView.args = [...entryView.args, ...resume.resumeArgs];
        resumeSessionId = resume.sessionId;
      }
      sessionResumeAudit = {
        attempted: resume.attempted,
        applied: resume.applied,
        sessionIdUsed: resume.applied ? resume.sessionId : null,
        reason: resume.reason,
      };

      let attempt: ZavorthExternalAgentGatewayReceipt;
      try {
        if (entry.kind === 'cli') {
          attempt = await this.invokeCli(entryView, prompt, input, started);
        } else if (entry.kind === 'http' || entry.kind === 'mcp') {
          attempt = await this.invokeHttp(entryView, prompt, input, started);
        } else if (entry.kind === 'pty') {
          attempt = await this.invokePty(entryView, prompt, input, started);
        } else {
          attempt = await this.invokeAcp(entryView, prompt, input, started);
        }
      } catch (error: unknown) {
        const message = error instanceof Error ? error.message : String(error);
        attempt = this.buildReceipt({
          kind: 'agent-invocation',
          status: 'failed',
          profile: entryView,
          requestedBy: input.requestedBy,
          prompt,
          approvalProvided: true,
          dryRun: false,
          outputText: message,
          stderr: message,
          adapterInvoked: true,
          transportUsed: entry.kind,
          transportFailed: true,
          durationMs: Date.now() - started,
          nextLabel: 'Inspect transport failure',
          nextCommand: null,
        });
      }

      if (!attempt.execution.transportFailed) {
        let usedSessionId: string | null = resumeSessionId;
        if (profile.sessionResume?.mode === 'flag') {
          if (!usedSessionId) {
            usedSessionId = `cli-${Date.now().toString(36)}`;
          }
          sessionStore.save(profile.id, entry.kind, usedSessionId, 'flag');
        }
        const combinedNotices = [
          ...transportNotices,
          ...(attempt.transportNotices ?? []),
        ];
        receipt = {
          ...attempt,
          execution: { ...attempt.execution, transportUsed: entry.kind },
          degradation,
          ...(combinedNotices.length > 0 ? { transportNotices: combinedNotices } : {}),
          sessionResume: sessionResumeAudit,
          unified: attempt.unified
            ? { ...attempt.unified, sessionId: usedSessionId ?? attempt.unified.sessionId }
            : attempt.unified,
          output: degradation
            ? { ...attempt.output, text: truncate(`[transport degraded: ${degradation.from} -> ${entry.kind} (${degradation.reason})]\n${attempt.output.text}`) }
            : attempt.output,
        };
        break;
      }

      const reason = attempt.output.stderr || attempt.output.text || 'transport failure';
      const fallback = this.transportPolicy.nextFallback({
        agentId: profile.id,
        chain,
        failedIndex: index,
        failureError: new Error(reason),
      });
      degradation = {
        from: entry.kind,
        to: fallback.next?.kind ?? null,
        reason,
      };
      transportNotices.push(fallback.notice);
      receipt = attempt;
    }

    if (!receipt) {
      receipt = this.blockedInvocation(profile, input, prompt, 'Transport chain exhausted without an attempt.');
      sessionStore.clear(profile.id);
    } else if (receipt.execution.transportFailed) {
      sessionStore.clear(profile.id);
      receipt = {
        ...receipt,
        execution: { ...receipt.execution, transportUsed: chain[chain.length - 1].kind },
        degradation,
        ...(transportNotices.length > 0 ? { transportNotices } : {}),
        output: {
          ...receipt.output,
          text: truncate(`[transport chain exhausted: ${degradation?.from ?? 'unknown'} -> none (${degradation?.reason ?? 'unknown'})]\n${receipt.output.text}`),
        },
      };
    } else if (receipt.execution.sessionInvalidated === true) {
      sessionStore.clear(profile.id);
    }
    this.close();
    this.writeReceipt(receipt, input.receiptPath);
    return receipt;
  }

  public renderRegistryText(snapshot: ZavorthExternalAgentGatewayRegistrySnapshot): string {
    return ZavorthExternalAgentGatewayPresenter.renderRegistryText(snapshot);
  }

  public renderReceiptText(receipt: ZavorthExternalAgentGatewayReceipt): string {
    return ZavorthExternalAgentGatewayPresenter.renderReceiptText(receipt);
  }

  private isAsyncCliEnabled(): boolean {
    // Only an explicitly injected synchronous runtime may bypass the durable async claim path.
    return !this.preferSyncCli;
  }

  public async cancelInvocation(invocationId: string, reason?: string): Promise<boolean> {
    return this.cliAsyncService.cancelInvocation(invocationId, reason);
  }

  public getInvocationState(invocationId: string): ExternalAgentInvocationState | null {
    return this.cliAsyncService.getInvocationState(invocationId);
  }

  public getInvocationSurfaceResponse(
    invocationId: string,
    options?: ProjectorSurfaceOptions,
  ): SurfaceResponse | null {
    const state = this.cliAsyncService.getInvocationState(invocationId);
    if (!state) {
      return null;
    }
    return this.projector.projectToSurfaceResponse(state, options);
  }

  private async invokeCli(
    profile: ZavorthExternalAgentProfile,
    prompt: string,
    input: ZavorthExternalAgentInvokeInput,
    started: number,
  ): Promise<ZavorthExternalAgentGatewayReceipt> {
    if (!profile.command) {
      return this.blockedInvocation(profile, input, prompt, 'CLI profile has no command configured.');
    }
    if (profile.isolation.required && !profile.isolation.strongBoundary) {
      return this.blockedInvocation(
        profile,
        input,
        prompt,
        'Strong isolation is required for this profile. Re-register it with --isolation docker or --isolation wsl before live use.',
      );
    }
    const plan = this.buildCliExecutionPlan(profile, prompt);
    if (plan.blockedReason) {
      return this.blockedInvocation(profile, input, prompt, plan.blockedReason);
    }
    const safeEnv = buildSafeEnv(profile);
    if (!isCommandResolvable(plan.command, safeEnv, process.platform, this.existsSyncImpl)) {
      return this.transportFailureReceipt({
        profile,
        input,
        prompt,
        started,
        plan,
        reason: `Executable not found for profile command: ${plan.command}`,
      });
    }

    if (this.isAsyncCliEnabled()) {
      const invocationId = `inv-${Date.now()}-${Math.random().toString(36).substring(2, 9)}`;
      const timeoutMs = positiveInt(input.timeoutMs) || DEFAULT_TIMEOUT_MS;
      const idleWindowSec = Math.max(5, Math.floor(timeoutMs / 2000));
      const asyncResult = await this.cliAsyncService.invokeAsync({
        invocationId,
        profileId: profile.id,
        command: plan.command,
        args: plan.args,
        cwd: plan.cwd,
        inputText: plan.inputText,
        env: safeEnv,
        workspaceRoot: profile.isolation?.workspaceMount || profile.root || plan.cwd,
        idleWindowSec,
        timeoutMs,
      });

      const stdout = truncate(asyncResult.stdout);
      const stderr = truncate(asyncResult.stderr || asyncResult.terminationReason || '');
      const isSuccess = asyncResult.status === 'completed' && (asyncResult.exitCode === 0 || asyncResult.exitCode === null);
      const transportFailed = asyncResult.status === 'timeout-heartbeat' || asyncResult.status === 'cancelled';

      const unified = this.receiptMapper.fromCli({
        stdout,
        stderr: stderr || null,
        exitCode: asyncResult.exitCode,
      });

      const baseReceipt = this.buildReceipt({
        kind: 'agent-invocation',
        status: isSuccess ? 'completed' : 'failed',
        profile,
        requestedBy: input.requestedBy,
        prompt,
        approvalProvided: true,
        dryRun: false,
        outputText: stdout || stderr || 'External CLI completed without text output.',
        stdout,
        stderr,
        adapterInvoked: true,
        transportUsed: 'cli',
        transportFailed,
        sessionInvalidated: transportFailed || (asyncResult.exitCode !== null && asyncResult.exitCode !== 0),
        unified: {
          sessionId: unified.sessionId,
          toolObservations: unified.toolObservations,
          eventCount: unified.eventCount,
        },
        command: plan.command,
        args: plan.args,
        cwd: plan.cwd,
        exitCode: asyncResult.exitCode,
        timedOut: asyncResult.status === 'timeout-heartbeat',
        durationMs: Date.now() - started,
        isolationKind: plan.isolationKind,
        isolationStrongBoundary: plan.isolationStrongBoundary,
        sandboxCommand: plan.sandboxCommand,
        liveExecutionPerformed: true,
        liveNetworkPerformed: plan.liveNetworkPerformed,
        nextLabel: isSuccess ? 'Inspect external output' : 'Inspect failure',
        nextCommand: null,
      });

      return this.projector.projectToReceiptUpdate(baseReceipt, asyncResult.state);
    }
    const result = this.spawnSyncImpl(plan.command, plan.args, {
      cwd: plan.cwd,
      input: plan.inputText,
      encoding: 'utf8',
      shell: false,
      windowsHide: true,
      timeout: positiveInt(input.timeoutMs) || DEFAULT_TIMEOUT_MS,
      env: safeEnv,
      maxBuffer: 1024 * 1024 * 5,
    }) as SpawnSyncReturns<string>;
    const stdout = truncate(String(result.stdout || ''));
    const stderr = truncate(String(result.stderr || result.error?.message || ''));
    const spawnBroken = Boolean(result.error) && !String(result.error?.message || '').includes('timed out');
    // Transport failure = the process could not run (spawn error/timeout).
    // A non-zero exit is the agent reporting its own failure: the transport
    // still worked, but the persisted session must not be reused.
    const transportFailed = spawnBroken
      || Boolean(result.error?.message?.includes('timed out'));
    const unified = this.receiptMapper.fromCli({
      stdout,
      stderr: stderr || null,
      exitCode: result.status ?? null,
    });
    return this.buildReceipt({
      kind: 'agent-invocation',
      status:
        result.status === 0 && !result.error ? 'completed'
          : result.error?.message?.includes('timed out') ? 'failed'
            : 'failed',
      profile,
      requestedBy: input.requestedBy,
      prompt,
      approvalProvided: true,
      dryRun: false,
      outputText: stdout || stderr || 'External CLI completed without text output.',
      stdout,
      stderr,
      adapterInvoked: true,
      transportUsed: 'cli',
      transportFailed,
      sessionInvalidated: transportFailed || (result.status !== null && result.status !== 0),
      unified: {
        sessionId: unified.sessionId,
        toolObservations: unified.toolObservations,
        eventCount: unified.eventCount,
      },
      command: plan.command,
      args: plan.args,
      cwd: plan.cwd,
      exitCode: result.status ?? null,
      timedOut: Boolean(result.signal === 'SIGTERM' || result.error?.message?.includes('timed out')),
      durationMs: Date.now() - started,
      isolationKind: plan.isolationKind,
      isolationStrongBoundary: plan.isolationStrongBoundary,
      sandboxCommand: plan.sandboxCommand,
      liveExecutionPerformed: true,
      liveNetworkPerformed: plan.liveNetworkPerformed,
      nextLabel: result.status === 0 ? 'Review external agent output' : 'Inspect stderr before retrying',
      nextCommand: null,
    });
  }

  private buildCliExecutionPlan(profile: ZavorthExternalAgentProfile, prompt: string): CliExecutionPlan {
    const promptArgs = profile.promptMode === 'arg' ? [...profile.args, prompt] : profile.args;
    const inputText =
      profile.promptMode === 'stdin' || profile.promptMode === 'json'
        ? profile.promptMode === 'json'
          ? `${JSON.stringify({ prompt, source: 'zavorth-external-agent-gateway' })}\n`
          : `${prompt}\n`
        : undefined;
    const hostCwd = profile.root || this.projectRoot;

    if (profile.isolation.kind === 'docker') {
      const image = profile.isolation.image;
      if (!image) {
        return emptyCliPlan(
          profile,
          inputText,
          'Docker isolation requires a sandbox image. Re-register with --docker-image <image>.',
        );
      }
      const mount = profile.isolation.workspaceMount || hostCwd;
      if (!this.existsSyncImpl(mount)) {
        return emptyCliPlan(profile, inputText, `Docker workspace mount does not exist: ${mount}`);
      }
      const containerWorkdir = profile.isolation.workingDirectory || '/workspace';
      const dockerArgs = [
        'run',
        '--rm',
        '-i',
        '--network',
        profile.isolation.network === 'profile' && profile.allowRemoteNetwork ? 'bridge' : 'none',
      ];
      if (profile.isolation.readOnlyRoot) dockerArgs.push('--read-only');
      dockerArgs.push(
        '-v',
        `${mount}:/workspace${profile.isolation.readOnlyRoot ? ':ro' : ':rw'}`,
        '-w',
        containerWorkdir,
        image,
        profile.command || '',
        ...promptArgs,
      );
      return {
        command: 'docker',
        args: dockerArgs,
        cwd: this.projectRoot,
        inputText,
        isolationKind: 'docker',
        isolationStrongBoundary: true,
        sandboxCommand: 'docker run',
        liveNetworkPerformed: profile.isolation.network === 'profile' && profile.allowRemoteNetwork,
        blockedReason: null,
      };
    }

    if (profile.isolation.kind === 'wsl') {
      const distro = profile.isolation.distro || 'Ubuntu';
      const linuxCwd = profile.isolation.workingDirectory || toWslPath(hostCwd);
      return {
        command: 'wsl.exe',
        args: ['-d', distro, '--cd', linuxCwd, '--', profile.command || '', ...promptArgs],
        cwd: this.projectRoot,
        inputText,
        isolationKind: 'wsl',
        isolationStrongBoundary: true,
        sandboxCommand: 'wsl.exe',
        liveNetworkPerformed: profile.isolation.network === 'profile' && profile.allowRemoteNetwork,
        blockedReason: null,
      };
    }

    if (!this.existsSyncImpl(hostCwd)) {
      return emptyCliPlan(profile, inputText, `CLI cwd does not exist: ${hostCwd}`);
    }
    return {
      command: profile.command || '',
      args: promptArgs,
      cwd: hostCwd,
      inputText,
      isolationKind: 'local-supervised',
      isolationStrongBoundary: false,
      sandboxCommand: null,
      liveNetworkPerformed: false,
      blockedReason: null,
    };
  }

  private async invokeHttp(
    profile: ZavorthExternalAgentProfile,
    prompt: string,
    input: ZavorthExternalAgentInvokeInput,
    started: number,
  ): Promise<ZavorthExternalAgentGatewayReceipt> {
    if (!profile.endpoint) {
      return this.blockedInvocation(
        profile,
        input,
        prompt,
        `${profile.adapter.toUpperCase()} profile has no endpoint configured.`,
      );
    }
    if (!profile.allowRemoteNetwork && !isLocalEndpoint(profile.endpoint)) {
      return this.blockedInvocation(
        profile,
        input,
        prompt,
        'Remote network endpoint is blocked unless allowRemoteNetwork is enabled on the profile.',
      );
    }
    if (!this.fetchImpl) {
      return this.blockedInvocation(profile, input, prompt, 'fetch is not available in this runtime.');
    }
    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), positiveInt(input.timeoutMs) || DEFAULT_TIMEOUT_MS);
    try {
      const response = await this.fetchImpl(profile.endpoint, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          jsonrpc: profile.adapter === 'mcp' ? '2.0' : undefined,
          id: profile.adapter === 'mcp' ? `zavorth-${Date.now()}` : undefined,
          method: profile.adapter === 'mcp' ? 'zavorth.externalAgent.invoke' : undefined,
          prompt,
          params: profile.adapter === 'mcp' ? { prompt } : undefined,
          source: 'zavorth-external-agent-gateway',
        }),
        signal: controller.signal,
      });
      const text = truncate(await response.text());
      return this.buildReceipt({
        kind: 'agent-invocation',
        status: response.ok ? 'completed' : 'failed',
        profile,
        requestedBy: input.requestedBy,
        prompt,
        approvalProvided: true,
        dryRun: false,
        outputText: text || `HTTP ${response.status}`,
        stdout: text,
        stderr: response.ok ? null : `HTTP ${response.status}`,
        adapterInvoked: true,
        endpoint: profile.endpoint,
        durationMs: Date.now() - started,
        liveExecutionPerformed: true,
        liveNetworkPerformed: true,
        transportUsed: profile.adapter,
        transportFailed: response.status >= 500,
        unified: {
          sessionId: null,
          toolObservations: [],
          eventCount: 0,
        },
        nextLabel: response.ok ? 'Review external agent output' : 'Inspect HTTP response before retrying',
        nextCommand: null,
      });
    } catch (error: unknown) {
      const err = asErrorLike(error);
      logger.warn('[Zavorth External Agent way] network request failed', error);
      return this.buildReceipt({
        kind: 'agent-invocation',
        status: 'failed',
        profile,
        requestedBy: input.requestedBy,
        prompt,
        approvalProvided: true,
        dryRun: false,
        outputText: error instanceof Error ? err.message : String(error),
        stderr: error instanceof Error ? err.message : String(error),
        adapterInvoked: true,
        transportUsed: profile.adapter,
        transportFailed: true,
        unified: {
          sessionId: null,
          toolObservations: [],
          eventCount: 0,
        },
        endpoint: profile.endpoint,
        durationMs: Date.now() - started,
        timedOut: error instanceof Error && err.name === 'AbortError',
        liveExecutionPerformed: true,
        liveNetworkPerformed: true,
        nextLabel: 'Inspect network/endpoint configuration',
        nextCommand: null,
      });
    } finally {
      clearTimeout(timeout);
    }
  }

  private async invokePty(
    profile: ZavorthExternalAgentProfile,
    prompt: string,
    input: ZavorthExternalAgentInvokeInput,
    started: number,
  ): Promise<ZavorthExternalAgentGatewayReceipt> {
    if (!profile.command) {
      return this.blockedInvocation(profile, input, prompt, 'PTY profile has no command configured.');
    }
    const plan = this.buildCliExecutionPlan(profile, prompt);
    if (plan.blockedReason) {
      return this.blockedInvocation(profile, input, prompt, plan.blockedReason);
    }
    const safeEnv = buildSafeEnv(profile);
    const invocationId = `pty-${Date.now()}-${Math.random().toString(36).substring(2, 9)}`;

    try {
      const result = await this.ptyAdapter.execute({
        invocationId,
        profileId: profile.id,
        command: plan.command,
        args: plan.args,
        cwd: plan.cwd,
        inputText: plan.inputText,
        env: safeEnv as Record<string, string>,
        previousTransport: 'cli',
      });

      const isSuccess = result.exitCode === 0 || result.exitCode === null;
      const baseReceipt = this.buildReceipt({
        kind: 'agent-invocation',
        status: isSuccess ? 'completed' : 'failed',
        profile,
        requestedBy: input.requestedBy,
        prompt,
        approvalProvided: true,
        dryRun: false,
        outputText: result.stdout || 'PTY completed without text output.',
        stdout: result.stdout,
        stderr: result.stderr || null,
        adapterInvoked: true,
        transportUsed: 'pty',
        transportFailed: !isSuccess,
        command: plan.command,
        args: plan.args,
        cwd: plan.cwd,
        exitCode: result.exitCode,
        durationMs: Date.now() - started,
        liveExecutionPerformed: true,
        liveNetworkPerformed: plan.liveNetworkPerformed,
        nextLabel: isSuccess ? 'Inspect PTY transcript' : 'Inspect PTY failure',
        nextCommand: null,
      });

      return {
        ...baseReceipt,
        ...(result.degradationNotice ? { transportNotices: [result.degradationNotice] } : {}),
      };
    } catch (err: unknown) {
      const message = err instanceof Error ? err.message : String(err);
      return this.buildReceipt({
        kind: 'agent-invocation',
        status: 'failed',
        profile,
        requestedBy: input.requestedBy,
        prompt,
        approvalProvided: true,
        dryRun: false,
        outputText: message,
        stderr: message,
        adapterInvoked: true,
        transportUsed: 'pty',
        transportFailed: true,
        durationMs: Date.now() - started,
        nextLabel: 'Inspect PTY setup',
        nextCommand: null,
      });
    }
  }

  private async invokeAcp(
    profile: ZavorthExternalAgentProfile,
    prompt: string,
    input: ZavorthExternalAgentInvokeInput,
    started: number,
  ): Promise<ZavorthExternalAgentGatewayReceipt> {
    const acpReceipt = await this.acpSessionService.run({
      prompt,
      serverId: profile.acp.serverId || profile.id,
      transport: profile.acp.transport || 'local-jsonrpc',
      stdioCommand: profile.command || undefined,
      stdioArgs: profile.args,
      timeoutMs: positiveInt(input.timeoutMs) || DEFAULT_TIMEOUT_MS,
    });
    const unified = this.receiptMapper.fromAcp(acpReceipt);
    const receipt = acpReceipt;
    const rendered =
      typeof this.acpSessionService.renderText === 'function'
        ? this.acpSessionService.renderText(receipt)
        : receipt.output.text;
    return this.buildReceipt({
      kind: 'agent-invocation',
      status:
        receipt.status === 'completed'
          ? 'completed'
          : receipt.status === 'approval_required'
            ? 'approval-required'
            : receipt.status,
      profile,
      requestedBy: input.requestedBy,
      prompt,
      approvalProvided: true,
      dryRun: false,
      outputText: rendered,
      stdout: receipt.output.text,
      adapterInvoked: true,
      command: profile.command,
      args: profile.args,
      cwd: profile.root,
      endpoint: profile.endpoint,
      durationMs: Date.now() - started,
      liveExecutionPerformed: receipt.session.liveExecutionPerformed,
      liveNetworkPerformed: false,
      transportUsed: 'acp',
      transportFailed: receipt.status === 'failed',
      sessionInvalidated: receipt.status === 'failed',
      unified: {
        sessionId: unified.sessionId,
        toolObservations: unified.toolObservations,
        eventCount: unified.eventCount,
      },
      nextLabel: receipt.status === 'completed' ? 'Review ACP output' : 'Review ACP governance status',
      nextCommand: null,
    });
  }

  private blockedInvocation(
    profile: ZavorthExternalAgentProfile,
    input: ZavorthExternalAgentInvokeInput,
    prompt: string,
    message: string,
  ): ZavorthExternalAgentGatewayReceipt {
    return this.buildReceipt({
      kind: 'agent-invocation',
      status: 'blocked',
      profile,
      requestedBy: input.requestedBy,
      prompt,
      approvalProvided: Boolean(input.approvalGranted),
      dryRun: true,
      outputText: message,
      nextLabel: 'Fix profile configuration',
      nextCommand: `zavorth external-agent list --json`,
    });
  }

  /** Marks a cli chain entry as a failed transport so the chain degrades. */
  private transportFailureReceipt(input: {
    profile: ZavorthExternalAgentProfile;
    input: ZavorthExternalAgentInvokeInput;
    prompt: string;
    started: number;
    plan: CliExecutionPlan;
    reason: string;
  }): ZavorthExternalAgentGatewayReceipt {
    return this.buildReceipt({
      kind: 'agent-invocation',
      status: 'failed',
      profile: input.profile,
      requestedBy: input.input.requestedBy,
      prompt: input.prompt,
      approvalProvided: true,
      dryRun: false,
      outputText: input.reason,
      stdout: '',
      stderr: input.reason,
      adapterInvoked: true,
      transportUsed: 'cli',
      transportFailed: true,
      sessionInvalidated: true,
      unified: { sessionId: null, toolObservations: [], eventCount: 0 },
      command: input.plan.command,
      args: input.plan.args,
      cwd: input.plan.cwd,
      exitCode: null,
      durationMs: Date.now() - input.started,
      isolationKind: input.plan.isolationKind,
      isolationStrongBoundary: input.plan.isolationStrongBoundary,
      sandboxCommand: input.plan.sandboxCommand,
      liveExecutionPerformed: true,
      liveNetworkPerformed: input.plan.liveNetworkPerformed,
      nextLabel: 'Inspect transport failure',
      nextCommand: null,
    });
  }

  private normalizeProfile(input: ZavorthExternalAgentRegisterInput): ZavorthExternalAgentProfile {
    const now = this.now().toISOString();
    const adapter = input.adapter || inferAdapter(input);
    const id = normalizeId(input.id || input.label || input.command || input.endpoint || 'external-agent');
    const root = input.root ? resolveHostWorkspaceMount(String(input.root)) : null;
    const isolation = normalizeIsolation(input, adapter, root, this.projectRoot);
    const args = Array.isArray(input.args) ? input.args.map((entry) => String(entry)) : [];
    const promptMode = input.promptMode || 'stdin';
    const command = cleanCommand(input.command);
    const endpoint = clean(input.endpoint);
    const transports = sanitizeTransportChain(
      { transports: input.transports },
      { kind: adapter, command, args, endpoint, promptMode },
    ).transports;
    const envAllowlist = sanitizeEnvAllowlist(input.envAllowlist);
    return {
      id,
      label: String(input.label || id).trim(),
      adapter,
      transports,
      status: 'enabled',
      root,
      command,
      args,
      endpoint,
      acp: {
        serverId: clean(input.acpServerId),
        transport: input.acpTransport || (adapter === 'acp' ? 'local-jsonrpc' : null),
      },
      promptMode,
      sessionResume: sanitizeSessionResume(input.sessionResume),
      allowedCapabilities: (input.allowedCapabilities || ['chat', 'analyze', 'review'])
        .map((entry) => String(entry).trim())
        .filter(Boolean),
      envAllowlist,
      liveExecutionEnabled: input.enableLive === true && input.approvalGranted === true,
      allowRemoteNetwork: input.allowRemoteNetwork === true,
      isolation,
      createdAt: now,
      updatedAt: now,
      provenance: {
        source: input.source || (input.onboardingCandidateId ? 'onboarding-candidate' : 'manual'),
        onboardingCandidateId: clean(input.onboardingCandidateId),
      },
      safety: {
        requiresApprovalPerInvocation: true,
        noDefaultRuntimeBinding: true,
        secretsPassedThroughEnv: envAllowlist.length > 0,
        toolExposureByDefault: false,
        strongIsolationAvailable: true,
        localCliIsNotOsSandbox: adapter === 'cli' && isolation.kind === 'local-supervised',
      },
    };
  }

  private readProfiles(): ZavorthExternalAgentProfile[] {
    try {
      const parsed = JSON.parse(this.readFileSyncImpl(this.registryFile, 'utf8') as string) as { profiles?: unknown };
      return Array.isArray(parsed.profiles)
        ? (parsed.profiles.map((entry) => sanitizeProfile(entry)).filter(Boolean) as ZavorthExternalAgentProfile[])
        : [];
    } catch (error: unknown) {
      if (!isMissingFileError(error)) {
        logger.warn('[Zavorth External Agent way] JSON parse failed', error);
      }
      return [];
    }
  }

  private writeProfiles(profiles: ZavorthExternalAgentProfile[]): void {
    this.mkdirSyncImpl(path.dirname(this.registryFile), { recursive: true });
    this.writeFileSyncImpl(
      this.registryFile,
      `${JSON.stringify(
        {
          contractVersion: ZAVORTH_EXTERNAL_AGENT_GATEWAY_CONTRACT_VERSION,
          updatedAt: this.now().toISOString(),
          profiles,
        },
        null,
        2,
      )}\n`,
      'utf8',
    );
  }

  private writeReceipt(receipt: ZavorthExternalAgentGatewayReceipt, receiptPath?: string | null): void {
    const target = this.resolveReceiptPath(receiptPath);
    this.mkdirSyncImpl(path.dirname(target), { recursive: true });
    this.writeFileSyncImpl(target, `${JSON.stringify(receipt, null, 2)}\n`, 'utf8');
  }

  private resolveReceiptPath(receiptPath?: string | null): string {
    const runtimeDir = path.resolve(this.projectRoot, 'data', 'runtime');
    const fallback = path.join(runtimeDir, 'external-agent-last-receipt.json');
    if (!receiptPath) {
      return fallback;
    }
    const resolved = path.resolve(String(receiptPath));
    const relative = path.relative(runtimeDir, resolved);
    if (relative.startsWith('..') || path.isAbsolute(relative)) {
      return fallback;
    }
    return resolved;
  }

  private buildReceipt(input: BuildReceiptInput): ZavorthExternalAgentGatewayReceipt {
    return ZavorthExternalAgentGatewayPresenter.buildReceipt(this.now(), input);
  }
}

