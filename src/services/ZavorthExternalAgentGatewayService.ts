import { AcpLiveSessionService } from './AcpLiveSessionService.js';
import { loadGatewayYaml } from '../config/gatewayGate.js';
import { yamlFirst } from '../config/yamlPrecedence.js';

import fs from 'node:fs';
import path from 'node:path';
import { createHash } from 'node:crypto';
import { type SpawnSyncReturns } from 'node:child_process';
import { spawnCommandSync, type CommandSyncImpl } from '../core/CommandSpawn.js';
import { config } from '../config/index.js';
import {
  ZAVORTH_EXTERNAL_AGENT_GATEWAY_CONTRACT_VERSION,
  type ZavorthExternalAgentAdapterKind,
  type ZavorthExternalAgentGatewayZavorthControlSnapshot,
  type ZavorthExternalAgentGatewayReceipt,
  type ZavorthExternalAgentGatewayRegistrySnapshot,
  type ZavorthExternalAgentIsolationKind,
  type ZavorthExternalAgentNetworkMode,
  type ZavorthExternalAgentProfile,
} from '../contracts/ZavorthExternalAgentGatewayContract.js';
import { sanitizeTransportChain, type TransportChainEntry } from '../domain/external-agents/TransportChain.js';
import type { UnifiedToolObservation } from '../domain/external-agents/UnifiedExternalReceipt.js';
import type { SessionResumeProfileConfig } from '../domain/external-agents/ExternalAgentSessionBinding.js';
import { UnifiedReceiptMapper } from '../infrastructure/external-agents/UnifiedReceiptMapper.js';
import { ExternalAgentSessionStore } from '../infrastructure/external-agents/ExternalAgentSessionStore.js';
import { SessionResumeService } from '../application/external-agents/SessionResumeService.js';
import { TransportNegotiationPolicy } from '../application/external-agents/TransportNegotiationPolicy.js';
import type { TransportDegradationNotice } from '../domain/external-agents/TransportDegradationNotice.js';
import { resolveInvocationChain } from '../application/external-agents/TransportChainResolverService.js';
import { CliAsyncInvocationService } from '../application/external-agents/CliAsyncInvocationService.js';
import type { ExternalAgentInvocationState } from '../domain/external-agents/ExternalAgentInvocationState.js';
import {
  ExternalAgentProgressProjector,
  type ProjectorSurfaceOptions,
} from '../application/external-agents/ExternalAgentProgressProjector.js';
import type { SurfaceResponse } from '../domain/surface/application/surface-response/SurfaceResponseContract.js';
import { PtyTransportAdapter } from '../infrastructure/external-agents/PtyTransportAdapter.js';

import { logger } from '../logger.js';
import { asErrorLike } from '../utils/errorLike.js';
import { ExternalAgentCapabilityImportService } from './ExternalAgentCapabilityImportService.js';
import type {
  ExternalAgentCapabilityImportResult,
  ExternalAgentListCapabilitiesResult,
} from '../contracts/external/ZavorthExternalAgentCapabilityImportContract.js';

export type ZavorthExternalAgentRegisterInput = {
  id?: string | null;
  label?: string | null;
  adapter?: ZavorthExternalAgentAdapterKind | null;
  transports?: TransportChainEntry[] | null;
  sessionResume?: SessionResumeProfileConfig | null;
  root?: string | null;
  command?: string | null;
  args?: string[];
  endpoint?: string | null;
  acpServerId?: string | null;
  acpTransport?: 'local-jsonrpc' | 'stdio-jsonrpc' | 'acp-sdk-stdio' | null;
  promptMode?: 'stdin' | 'arg' | 'json' | null;
  allowedCapabilities?: string[];
  enableLive?: boolean;
  allowRemoteNetwork?: boolean;
  /** Host env names forwarded to the agent process (values resolved at spawn, never stored). */
  envAllowlist?: string[];
  isolation?: ZavorthExternalAgentIsolationKind | 'local' | null;
  sandboxImage?: string | null;
  dockerImage?: string | null;
  wslDistro?: string | null;
  workspaceMount?: string | null;
  sandboxWorkdir?: string | null;
  workingDirectory?: string | null;
  network?: ZavorthExternalAgentNetworkMode | null;
  readOnlyRoot?: boolean;
  requireStrongIsolation?: boolean;
  requestedBy?: string | null;
  approvalGranted?: boolean;
  onboardingCandidateId?: string | null;
  source?: 'manual' | 'onboarding-candidate' | 'api' | 'telegram';
};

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
  ptyAdapter?: PtyTransportAdapter;
};

type CliExecutionPlan = {
  command: string;
  args: string[];
  cwd: string;
  inputText: string | undefined;
  isolationKind: ZavorthExternalAgentIsolationKind;
  isolationStrongBoundary: boolean;
  sandboxCommand: string | null;
  liveNetworkPerformed: boolean;
  blockedReason: string | null;
};

const DEFAULT_TIMEOUT_MS = 60_000;
const MAX_OUTPUT_CHARS = 24_000;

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
  public buildDashboardSnapshot(): ZavorthExternalAgentGatewayZavorthControlSnapshot {
    return this.buildZavorthControlSnapshot();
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
    const lines = [
      'External Agent Gateway',
      `Status: ${snapshot.status}`,
      `Profiles: ${snapshot.summary.total} | enabled ${snapshot.summary.enabled} | live ${snapshot.summary.liveEnabled}`,
      '',
    ];
    if (snapshot.profiles.length === 0) {
      lines.push(
        'No external agent profile registered yet.',
        'Next: use External Agent Onboarding, then register a candidate explicitly.',
      );
    } else {
      lines.push('Profiles');
      for (const profile of snapshot.profiles) {
        const chainKinds = (profile.transports ?? []).map((entry) => entry.kind);
        const chainText = chainKinds.length > 0 ? ` chain=${chainKinds.join('>')}` : '';
        lines.push(
          `- ${profile.id}: ${profile.label}`,
          `  adapter=${profile.adapter}${chainText} status=${profile.status} live=${profile.liveExecutionEnabled ? 'enabled' : 'disabled'}`,
          `  isolation=${profile.isolation.kind}${profile.isolation.strongBoundary ? ' (strong)' : ' (supervised only)'}`,
          `  sees=${profile.root || profile.endpoint || profile.command || 'declared profile only'}`,
        );
      }
    }
    lines.push('', 'Safety: no profile is invoked without per-run approval.');
    return `${lines.join('\n')}\n`;
  }

  public renderReceiptText(receipt: ZavorthExternalAgentGatewayReceipt): string {
    const transportLine = receipt.execution.transportUsed
      ? `Transport used: ${receipt.execution.transportUsed}`
      : null;
    const degradationLine = receipt.degradation
      ? `Degraded: ${receipt.degradation.from} -> ${receipt.degradation.to ?? 'none'} (${receipt.degradation.reason})`
      : null;
    const unifiedLine = receipt.unified
      ? `Unified: ${receipt.unified.toolObservations.length} tool observation(s), ${receipt.unified.sessionId ? `session ${receipt.unified.sessionId.slice(0, 12)}` : 'no session'}, ${receipt.unified.eventCount} event(s).`
      : null;
    return [
      'External Agent Gateway Receipt',
      `Status: ${receipt.status}`,
      `Kind: ${receipt.kind}`,
      `Profile: ${receipt.profile?.id || 'none'}`,
      `Adapter invoked: ${receipt.execution.adapterInvoked ? 'yes' : 'no'}`,
      `Live execution: ${receipt.execution.liveExecutionPerformed ? 'yes' : 'no'}`,
      `Live network: ${receipt.execution.liveNetworkPerformed ? 'yes' : 'no'}`,
      transportLine,
      degradationLine,
      unifiedLine,
      `Isolation: ${receipt.execution.isolationKind || 'none'}${receipt.execution.isolationStrongBoundary ? ' (strong)' : ''}`,
      '',
      receipt.output.text,
      '',
      `Next: ${receipt.nextAction.label}${receipt.nextAction.command ? ` | ${receipt.nextAction.command}` : ''}`,
    ].filter(Boolean).join('\n');
  }

  private isAsyncCliEnabled(): boolean {
    if (this.preferSyncCli) {
      return false;
    }
    return process.env.ZAVORTH_EXTERNAL_AGENT_ASYNC !== '0';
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

  private buildReceipt(input: {
    kind: 'profile-registration' | 'agent-invocation';
    status: ZavorthExternalAgentGatewayReceipt['status'];
    profile: ZavorthExternalAgentProfile | null;
    requestedBy?: string | null;
    prompt?: string | null;
    approvalProvided: boolean;
    dryRun: boolean;
    outputText: string;
    stdout?: string | null;
    stderr?: string | null;
    adapterInvoked?: boolean;
    command?: string | null;
    args?: string[];
    cwd?: string | null;
    endpoint?: string | null;
    exitCode?: number | null;
    durationMs?: number;
    timedOut?: boolean;
    isolationKind?: ZavorthExternalAgentIsolationKind | null;
    isolationStrongBoundary?: boolean;
    sandboxCommand?: string | null;
    liveExecutionPerformed?: boolean;
    liveNetworkPerformed?: boolean;
    transportUsed?: ZavorthExternalAgentAdapterKind | null;
    transportFailed?: boolean;
    sessionInvalidated?: boolean;
    degradation?: { from: ZavorthExternalAgentAdapterKind; to: ZavorthExternalAgentAdapterKind | null; reason: string } | null;
    unified?: {
      sessionId: string | null;
      toolObservations: UnifiedToolObservation[];
      eventCount: number;
    } | null;
    nextLabel?: string;
    nextCommand?: string | null;
  }): ZavorthExternalAgentGatewayReceipt {
    return {
      generatedAt: this.now().toISOString(),
      contractVersion: ZAVORTH_EXTERNAL_AGENT_GATEWAY_CONTRACT_VERSION,
      surface: 'external-agent-gateway',
      kind: input.kind,
      status: input.status,
      profile: sanitizeProfileForReceipt(input.profile),
      request: {
        requestedBy: String(input.requestedBy || 'operator').trim() || 'operator',
        promptHash: input.prompt ? hashPrompt(input.prompt) : null,
        promptPreview: input.prompt ? truncate(redactSensitiveText(input.prompt), 240) : null,
        approvalProvided: input.approvalProvided,
        dryRun: input.dryRun,
      },
      execution: {
        adapterInvoked: input.adapterInvoked === true,
        adapter: input.profile?.adapter || null,
        transportUsed: input.transportUsed ?? null,
        transportFailed: input.transportFailed === true,
        sessionInvalidated: input.sessionInvalidated === true,
        command: input.command || null,
        args: (input.args || []).map((arg) => redactSensitiveText(arg)),
        cwd: input.cwd || null,
        endpoint: input.endpoint ? redactSensitiveText(input.endpoint) : null,
        exitCode: input.exitCode ?? null,
        durationMs: input.durationMs || 0,
        timedOut: input.timedOut === true,
        isolationKind: input.isolationKind || input.profile?.isolation.kind || null,
        isolationStrongBoundary: input.isolationStrongBoundary ?? input.profile?.isolation.strongBoundary ?? false,
        sandboxCommand: input.sandboxCommand === undefined ? null : input.sandboxCommand,
        liveExecutionPerformed: input.liveExecutionPerformed === true,
        liveNetworkPerformed: input.liveNetworkPerformed === true,
      },
      degradation: input.degradation ?? null,
      unified: input.unified ?? null,
      output: {
        text: truncate(redactSensitiveText(input.outputText || '')),
        stdout: input.stdout === undefined ? null : truncate(redactSensitiveText(String(input.stdout || ''))),
        stderr: input.stderr === undefined ? null : truncate(redactSensitiveText(String(input.stderr || ''))),
      },
      nextAction: {
        label: input.nextLabel || 'Review receipt',
        command: input.nextCommand === undefined ? null : input.nextCommand,
      },
      capabilities: {
        toolCallInterception: (input.transportUsed ?? input.profile?.adapter) === 'acp',
        structuredProgress: (input.transportUsed ?? input.profile?.adapter) === 'acp',
        fileChangeTracking: true,
        liveCredentialBroker: true,
      },
      safety: {
        approvalRequired: true,
        approvalBypassAllowed: false,
        noShellInterpolation: true,
        rawSecretsSerialized: false,
        profileOnlyNoDefaultBinding: true,
        filesystemSandboxClaimed: input.isolationStrongBoundary ?? input.profile?.isolation.strongBoundary ?? false,
        localCliIsNotOsSandbox:
          input.profile?.adapter === 'cli' &&
          (input.isolationKind || input.profile.isolation.kind) === 'local-supervised',
        strongIsolationRequiredForUntrustedCli: true,
      },
    };
  }
}

function sanitizeEnvAllowlist(value: unknown): string[] {
  if (!Array.isArray(value)) return [];
  const names: string[] = [];
  for (const entry of value) {
    const name = String(entry || '').trim();
    if (name && isValidEnvName(name) && !names.includes(name)) {
      names.push(name);
    }
  }
  return names;
}

function isValidEnvName(name: string): boolean {
  if (name.length === 0 || name.length > 128) return false;
  for (let index = 0; index < name.length; index += 1) {
    const code = name.charCodeAt(index);
    const isLetter = (code >= 65 && code <= 90) || (code >= 97 && code <= 122);
    const isDigit = code >= 48 && code <= 57;
    const isUnderscore = code === 95;
    if (index === 0 && !isLetter && !isUnderscore) return false;
    if (!isLetter && !isDigit && !isUnderscore) return false;
  }
  return true;
}

function sanitizeProfile(value: unknown): ZavorthExternalAgentProfile | null {
  if (!value || typeof value !== 'object') return null;
  const entry = value as ZavorthExternalAgentProfile;
  const adapter = ['cli', 'http', 'acp', 'mcp', 'pty'].includes(entry.adapter) ? entry.adapter : null;
  const id = normalizeId(entry.id || '');
  if (!adapter || !id) return null;
  const isolation = sanitizeIsolation(entry.isolation, adapter, entry.root || null);
  const args = Array.isArray(entry.args) ? entry.args.map((arg) => String(arg)) : [];
  const endpoint = typeof entry.endpoint === 'string' ? entry.endpoint : null;
  const promptMode = entry.promptMode === 'arg' || entry.promptMode === 'json' ? entry.promptMode : 'stdin';
  const command = typeof entry.command === 'string' ? entry.command : null;
  const transports = sanitizeTransportChain(
    { transports: entry.transports },
    { kind: adapter, command, args, endpoint, promptMode },
  ).transports;
  const sessionResume = sanitizeSessionResume(entry.sessionResume);
  const envAllowlist = sanitizeEnvAllowlist((entry as { envAllowlist?: unknown }).envAllowlist);
  return {
    ...entry,
    id,
    adapter,
    transports,
    sessionResume,
    status: entry.status === 'disabled' ? 'disabled' : 'enabled',
    args,
    allowedCapabilities: Array.isArray(entry.allowedCapabilities)
      ? entry.allowedCapabilities.map((cap) => String(cap))
      : [],
    envAllowlist,
    liveExecutionEnabled: entry.liveExecutionEnabled === true,
    allowRemoteNetwork: entry.allowRemoteNetwork === true,
    isolation,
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

function sanitizeReceipt(value: unknown): ZavorthExternalAgentGatewayReceipt | null {
  if (!value || typeof value !== 'object') return null;
  const receipt = value as ZavorthExternalAgentGatewayReceipt;
  if (receipt.surface !== 'external-agent-gateway') return null;
  return {
    ...receipt,
    profile: sanitizeProfileForReceipt(sanitizeProfile(receipt.profile)),
    unified: receipt.unified
      ? {
        sessionId: receipt.unified.sessionId,
        toolObservations: receipt.unified.toolObservations.map((observation) => ({
          ...observation,
          summary: redactSensitiveText(observation.summary),
        })),
        eventCount: receipt.unified.eventCount,
      }
      : receipt.unified,
    request: {
      ...receipt.request,
      promptPreview: receipt.request?.promptPreview ? redactSensitiveText(receipt.request.promptPreview) : null,
    },
    execution: {
      ...receipt.execution,
      args: Array.isArray(receipt.execution?.args) ? receipt.execution.args.map((arg) => redactSensitiveText(arg)) : [],
      endpoint: receipt.execution?.endpoint ? redactSensitiveText(receipt.execution.endpoint) : null,
    },
    output: {
      text: truncate(redactSensitiveText(receipt.output?.text || '')),
      stdout:
        receipt.output?.stdout === null || receipt.output?.stdout === undefined
          ? null
          : truncate(redactSensitiveText(receipt.output.stdout)),
      stderr:
        receipt.output?.stderr === null || receipt.output?.stderr === undefined
          ? null
          : truncate(redactSensitiveText(receipt.output.stderr)),
    },
  };
}

function normalizeIsolation(
  input: ZavorthExternalAgentRegisterInput,
  adapter: ZavorthExternalAgentAdapterKind,
  root: string | null,
  projectRoot: string,
): ZavorthExternalAgentProfile['isolation'] {
  const kind = adapter === 'cli' ? normalizeIsolationKind(input.isolation) : 'local-supervised';
  const network = normalizeNetworkMode(input.network);
  const required = input.requireStrongIsolation === true;
  const image = clean(input.sandboxImage || input.dockerImage);
  const distro = clean(input.wslDistro);
  const workspaceMount = input.workspaceMount
    ? resolveHostWorkspaceMount(String(input.workspaceMount))
    : kind === 'docker'
      ? root || projectRoot
      : null;
  const workingDirectory =
    clean(input.sandboxWorkdir || input.workingDirectory) || (kind === 'docker' ? '/workspace' : null);
  const notes = buildIsolationNotes(adapter, kind, required);
  return {
    kind,
    required,
    strongBoundary: kind === 'docker' || kind === 'wsl',
    image: kind === 'docker' ? image : null,
    distro: kind === 'wsl' ? distro || 'Ubuntu' : null,
    workspaceMount,
    workingDirectory,
    network,
    readOnlyRoot: kind === 'docker' ? input.readOnlyRoot !== false : input.readOnlyRoot === true,
    notes,
  };
}

function sanitizeIsolation(
  value: unknown,
  adapter: ZavorthExternalAgentAdapterKind,
  root: string | null,
): ZavorthExternalAgentProfile['isolation'] {
  const entry = value && typeof value === 'object' ? (value as Partial<ZavorthExternalAgentProfile['isolation']>) : {};
  const kind = adapter === 'cli' ? normalizeIsolationKind(entry.kind) : 'local-supervised';
  const required = entry.required === true;
  return {
    kind,
    required,
    strongBoundary: kind === 'docker' || kind === 'wsl',
    image: kind === 'docker' ? clean(entry.image) : null,
    distro: kind === 'wsl' ? clean(entry.distro) || 'Ubuntu' : null,
    workspaceMount: clean(entry.workspaceMount) || (kind === 'docker' ? root : null),
    workingDirectory: clean(entry.workingDirectory) || (kind === 'docker' ? '/workspace' : null),
    network: normalizeNetworkMode(entry.network),
    readOnlyRoot: kind === 'docker' ? entry.readOnlyRoot !== false : entry.readOnlyRoot === true,
    notes: Array.isArray(entry.notes)
      ? entry.notes.map((note) => String(note)).filter(Boolean)
      : buildIsolationNotes(adapter, kind, required),
  };
}

function normalizeIsolationKind(value: unknown): ZavorthExternalAgentIsolationKind {
  if (value === 'docker') return 'docker';
  if (value === 'wsl') return 'wsl';
  return 'local-supervised';
}

function normalizeNetworkMode(value: unknown): ZavorthExternalAgentNetworkMode {
  if (value === 'profile') return 'profile';
  if (value === 'local-only') return 'local-only';
  return 'disabled';
}

function buildIsolationNotes(
  adapter: ZavorthExternalAgentAdapterKind,
  kind: ZavorthExternalAgentIsolationKind,
  required: boolean,
): string[] {
  const notes: string[] = [];
  if (adapter !== 'cli') notes.push('isolation currently applies to CLI adapter execution');
  if (kind === 'local-supervised') notes.push('local supervised CLI is not an operating-system sandbox');
  if (kind === 'docker') notes.push('Docker run provides the process boundary for this profile');
  if (kind === 'wsl') notes.push('WSL provides the process boundary for this profile');
  if (required) notes.push('strong isolation is required before live invocation');
  return notes;
}

function emptyCliPlan(
  profile: ZavorthExternalAgentProfile,
  inputText: string | undefined,
  blockedReason: string,
): CliExecutionPlan {
  return {
    command: profile.command || '',
    args: profile.args,
    cwd: profile.root || process.cwd(),
    inputText,
    isolationKind: profile.isolation.kind,
    isolationStrongBoundary: profile.isolation.strongBoundary,
    sandboxCommand: null,
    liveNetworkPerformed: false,
    blockedReason,
  };
}

function resolveHostWorkspaceMount(value: string): string {
  const raw = String(value || '').trim();
  if (!raw) return raw;
  // Keep absolute Windows drive paths intact on non-Windows CI hosts so WSL
  // translation can recover C:\... without path.resolve() treating it as relative.
  if (/^[a-zA-Z]:[\\/]/.test(raw) || /(?:^|[\\/])[a-zA-Z]:[\\/]/.test(raw)) {
    return raw;
  }
  return path.resolve(raw);
}

function toWslPath(value: string): string {
  const raw = String(value || '').trim();
  if (!raw) return '~';

  // Linux path.resolve() may prefix a Windows path with the POSIX cwd
  // (e.g. "/home/runner/?/C:\\Users\\me\\work"). Recover the drive path first.
  const embeddedDrive = raw.match(/(?:^|[\\/])([a-zA-Z]):[\\/](.*)$/);
  if (embeddedDrive) {
    const rest = embeddedDrive[2].replace(/\\/g, '/').replace(/^\/+/g, '');
    return `/mnt/${embeddedDrive[1].toLowerCase()}/${rest}`;
  }

  if (raw.startsWith('/')) return raw;
  const uncMatch = raw.match(/^\\\\(?:wsl(?:\.localhost)?\$?)\\[^\\]+\\(.+)$/i);
  if (uncMatch) return `/${uncMatch[1].replace(/\\/g, '/')}`;
  const driveMatch = raw.match(/^([a-zA-Z]):[\\/](.+)$/);
  if (driveMatch) return `/mnt/${driveMatch[1].toLowerCase()}/${driveMatch[2].replace(/\\/g, '/')}`;
  return raw.replace(/\\/g, '/');
}

function inferAdapter(input: ZavorthExternalAgentRegisterInput): ZavorthExternalAgentAdapterKind {
  if (input.adapter) return input.adapter;
  if (input.endpoint && String(input.endpoint).toLowerCase().includes('mcp')) return 'mcp';
  if (input.endpoint) return 'http';
  if (input.acpServerId || input.acpTransport) return 'acp';
  return 'cli';
}

function clean(value: unknown): string | null {
  const text = String(value || '').trim();
  return text ? text.slice(0, 1000) : null;
}

function cleanCommand(value: unknown): string | null {
  const text = clean(value);
  if (!text) return null;
  return /[|;&<>`]/.test(text) ? null : text;
}

function normalizeId(value: unknown): string {
  const base = String(value || 'external-agent')
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9._:-]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 80);
  return base || `external-agent-${Date.now()}`;
}

function sortProfiles(profiles: ZavorthExternalAgentProfile[]): ZavorthExternalAgentProfile[] {
  return [...profiles].sort((a, b) => a.id.localeCompare(b.id));
}

function positiveInt(value: unknown): number | null {
  const parsed = Number(value);
  return Number.isFinite(parsed) && parsed > 0 ? Math.floor(parsed) : null;
}

function hashPrompt(prompt: string): string {
  return createHash('sha256').update(prompt).digest('hex').slice(0, 24);
}

function truncate(value: string, max = MAX_OUTPUT_CHARS): string {
  return String(value || '').length > max ? `${String(value).slice(0, max)}\n[truncated]` : String(value || '');
}

function redactSensitiveText(value: unknown): string {
  return String(value || '')
    .replace(/\b(sk-[A-Za-z0-9_-]{12})\b/g, 'sk-[redacted]')
    .replace(/\b(xox[baprs]-[A-Za-z0-9-]{12})\b/g, 'xox-[redacted]')
    .replace(/\b(gh[pousr]_[A-Za-z0-9_]{12})\b/g, 'gh_[redacted]')
    .replace(/\b([A-Za-z0-9+/]{40}={0,2})\b/g, '[redacted-secret-like-token]')
    .replace(
      /\b([A-Z0-9_]*(?:api[_-]?key|TOKEN|SECRET|PASSWORD|PASS|CREDENTIAL)[A-Z0-9_]*)\s*[:=]\s*([^\s"'`,;]+)/gi,
      '$1=[redacted]',
    );
}

function sanitizeProfileForReceipt(profile: ZavorthExternalAgentProfile | null): ZavorthExternalAgentProfile | null {
  if (!profile) return null;
  return {
    ...profile,
    args: profile.args.map((arg) => redactSensitiveText(arg)),
    endpoint: profile.endpoint ? redactSensitiveText(profile.endpoint) : null,
    acp: {
      ...profile.acp,
      serverId: profile.acp.serverId ? redactSensitiveText(profile.acp.serverId) : null,
    },
  };
}

function isLocalEndpoint(endpoint: string): boolean {
  try {
    const url = new URL(endpoint);
    return ['127.0.0.1', 'localhost', '::1'].includes(url.hostname);
  } catch (error: unknown) {
    logger.warn('[Zavorth External Agent way] operation failed', error);
    return false;
  }
}

function isMissingFileError(error: unknown): boolean {
  return Boolean(error && typeof error === 'object' && 'code' in error && error.code === 'ENOENT');
}

function sanitizeSessionResume(value: unknown): SessionResumeProfileConfig | null {
  if (!value || typeof value !== 'object') return null;
  const candidate = value as Partial<SessionResumeProfileConfig>;
  if (candidate.mode !== 'flag' && candidate.mode !== 'none') return null;
  if (candidate.mode === 'none') return { mode: 'none', flagTemplate: null };
  const template = typeof candidate.flagTemplate === 'string' && candidate.flagTemplate.includes('{sessionId}')
    ? candidate.flagTemplate
    : null;
  return { mode: 'flag', flagTemplate: template };
}

/**
 * Resolves a CLI command the way the host shell would, before any spawn:
 * a command naming a location is checked directly, a bare name is searched
 * along PATH (with PATHEXT candidates on Windows). Deterministic and
 * locale-independent, unlike matching the shell's localized stderr.
 */
export function isCommandResolvable(
  command: string,
  env: NodeJS.ProcessEnv,
  platform: NodeJS.Platform,
  exists: (filePath: string) => boolean,
): boolean {
  if (/[\\/]/u.test(command)) {
    return exists(command);
  }
  const pathValue = env.PATH ?? env.Path ?? '';
  if (!pathValue) return false;
  const pathSeparator = platform === 'win32' ? ';' : ':';
  const extensions = platform === 'win32'
    ? ['', ...(env.PATHEXT ?? '.COM;.EXE;.BAT;.CMD').split(';')]
    : [''];
  return pathValue
    .split(pathSeparator)
    .filter(Boolean)
    .some((directory) => extensions.some((extension) => exists(path.join(directory, `${command}${extension}`))));
}

function buildSafeEnv(profile?: { envAllowlist?: readonly string[] } | null): NodeJS.ProcessEnv {
  const allowed = [
    'PATH',
    'Path',
    'SystemRoot',
    'COMSPEC',
    'PATHEXT',
    'HOME',
    'USERPROFILE',
    'TMP',
    'TEMP',
    'LANG',
    'LC_ALL',
    'APPDATA',
    'LOCALAPPDATA',
    'PROGRAMDATA',
    'USERDOMAIN',
    'USERNAME',
    'PROCESSOR_ARCHITECTURE',
    'NUMBER_OF_PROCESSORS',
    'OS',
  ];
  const env: NodeJS.ProcessEnv = {};
  for (const key of allowed) {
    if (process.env[key]) env[key] = process.env[key];
  }
  // Per-profile credential forwarding: only names the operator allowlisted on
  // the profile are copied, values are resolved at spawn time and never stored.
  for (const name of profile?.envAllowlist ?? []) {
    if (process.env[name]) env[name] = process.env[name];
  }
  env.ZAVORTH_EXTERNAL_AGENT_GATEWAY = '1';
  return env;
}
