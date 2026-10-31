/**
 * ZavorthSandboxControlPlaneService — lazy bootstrap do plano de controle de sandbox.
 *
 * Migrated to use the Container Runtime Manager (CRM) instead of instancing
 * DockerSandboxRuntime, FirecrackerSandboxRuntime, WasmSandboxRuntime directly.
 * The CRM resolves engines by capability, not by hardcoded names. Zavorth
 * remains the central system; Thea and sparks are mere features within it.
 */
import crypto from 'crypto';
import path from 'path';
import { config } from '../../../shared/config/index.js';
import type {
  ZavorthCapabilityRunEnvelope,
  ZavorthMutationRiskLevel,
  ZavorthSandboxProfile,
} from '../../../contracts/runtime/ZavorthMutationPlaneContract.js';

import { SandboxPolicyService } from '../../governance/infrastructure/sandbox/SandboxPolicyService.js';
import { WasmSandboxCapabilityService, type WasmSandboxStatus } from '../../ecosystem/application/WasmSandboxCapabilityService.js';
import { logger } from '../../../ai-gateway/shared/utils/logger.js';
import { asErrorLike } from '../../../utils/errorLike.js';
import type { IContainerRuntimeManager, EngineStatus } from '../../../container-runtime/domain/ports/IContainerRuntimeManager.js';
import type { SandboxLanguage, SandboxSecurityLevel, SandboxNetworkPolicy } from '../../../container-runtime/domain/models/index.js';

type SandboxPosture = 'healthy' | 'attention' | 'critical';
type SandboxProfileStatus = 'ready' | 'dormant' | 'disabled' | 'not_installed' | 'unsupported' | 'degraded';
type SandboxActionSeverity = 'info' | 'warn' | 'critical';
type SandboxNetworkPolicy = ZavorthCapabilityRunEnvelope['networkPolicy'];

type EngineStatusPort = EngineStatus & { image?: string; sandboxRuntime?: string; daemonReachable?: boolean; canRun?: boolean; detail?: string };

export type ZavorthSandboxRuntimeProfile = {
  id: ZavorthSandboxProfile;
  label: string;
  securityLevel: SandboxSecurityLevel | 'remote-node' | 'none';
  status: SandboxProfileStatus;
  canRun: boolean;
  installed: boolean;
  heavyRuntime: boolean;
  startsOnRead: false;
  detail: string;
  recommendedAction: string | null;
};

export type ZavorthSandboxControlPlaneSnapshot = {
  generatedAt: string;
  workspaceRoot: string;
  platform: NodeJS.Platform;
  summary: {
    posture: SandboxPosture;
    preferredProfile: ZavorthSandboxProfile;
    availableProfiles: number;
    strongProfilesReady: number;
    untrustedExecutionReady: boolean;
    heavyRuntimesStarted: false;
    doctorStatus: 'ready' | 'needs_install' | 'unsupported' | 'disabled' | 'degraded';
  };
  policy: {
    defaultNetworkPolicy: 'none';
    allowedNetworkPolicies: SandboxNetworkPolicy[];
    filesystem: {
      tempWorkspaceOnly: true;
      hostMountsReadOnly: true;
      deniedHostWrite: true;
      artifactCollection: 'explicit';
      defaultTempRoot: string;
    };
    mutation: {
      dangerousCommandsRequirePlan: true;
      trustPlaneDomain: 'sandbox';
      approvalRequiredFor: Array<'execute-untrusted' | 'network-full' | 'host-mount-write' | 'profile-downgrade'>;
    };
    cleanup: {
      killOnTimeout: true;
      removeWorkspace: true;
      removeContainerOrVm: true;
      ttlMs: number;
    };
  };
  budgets: ZavorthCapabilityRunEnvelope['budget'];
  profiles: ZavorthSandboxRuntimeProfile[];
  doctor: {
    ready: string[];
    dormant: string[];
    disabled: string[];
    notInstalled: string[];
    unsupported: string[];
    degraded: string[];
    recommendedCommands: string[];
  };
  envelopePreview: ZavorthCapabilityRunEnvelope | null;
  actions: Array<{
    id: string;
    label: string;
    severity: SandboxActionSeverity;
    reason: string;
    command: string | null;
  }>;
  narrative: {
    headline: string;
    operatorSummary: string;
    nextAction: string;
  };
};

export type ZavorthSandboxEnvelopeInput = {
  code?: string | null;
  command?: string | null;
  language?: SandboxLanguage | null;
  preferredProfile?: ZavorthSandboxProfile | 'auto' | null;
  networkPolicy?: SandboxNetworkPolicy | null;
  mode?: ZavorthCapabilityRunEnvelope['mode'] | null;
  requestedBy?: string | null;
  sourceSurface?: string | null;
};

type SandboxControlPlaneRuntime = {
  now?: () => Date;
  workspaceRoot?: string | null;
  tempRoot?: string | null;
  crm?: IContainerRuntimeManager | null;
  policyService?: Pick<SandboxPolicyService, 'resolveCodeExecutionPolicy' | 'inferExecutionSandboxLanguage'> | null;
  env?: NodeJS.ProcessEnv;
  platform?: NodeJS.Platform;
};

export class ZavorthSandboxControlPlaneService {
  private readonly now: () => Date;
  private readonly workspaceRoot: string;
  private readonly tempRoot: string;
  private readonly crm: IContainerRuntimeManager | null;
  private readonly policy: Pick<SandboxPolicyService, 'resolveCodeExecutionPolicy' | 'inferExecutionSandboxLanguage'>;
  private readonly env: NodeJS.ProcessEnv;
  private readonly platform: NodeJS.Platform;

  constructor(runtime: SandboxControlPlaneRuntime = {}) {
    this.now = runtime.now || (() => new Date());
    this.workspaceRoot = String(runtime.workspaceRoot || config.projectRoot || process.cwd()).trim();
    this.tempRoot = String(runtime.tempRoot || path.resolve(config.projectRoot, 'data', 'runtime', 'sandbox-runs')).trim();
    this.crm = runtime.crm ?? null;
    this.policy = runtime.policyService || new SandboxPolicyService();
    this.env = runtime.env || process.env;
    this.platform = runtime.platform || process.platform;
  }

  public buildSnapshot(input: ZavorthSandboxEnvelopeInput = {}): ZavorthSandboxControlPlaneSnapshot {
    const language = this.resolveLanguage(input);
    const profiles = this.buildProfiles(language);
    const envelopePreview = this.hasExecutableInput(input) ? this.buildRunEnvelope(input, profiles) : null;
    const strongProfilesReady = profiles.filter((entry) => (
      entry.canRun
      && (entry.id === 'container' || entry.id === 'gvisor' || entry.id === 'firecracker' || entry.id === 'remote-node')
    )).length;
    const preferredProfile = this.resolvePreferredProfile(profiles);
    const summary = {
      posture: this.resolvePosture(profiles, envelopePreview),
      preferredProfile,
      availableProfiles: profiles.filter((entry) => entry.canRun).length,
      strongProfilesReady,
      untrustedExecutionReady: strongProfilesReady > 0,
      heavyRuntimesStarted: false as const,
      doctorStatus: this.resolveDoctorStatus(profiles),
    };
    const doctor = this.buildDoctor(profiles);
    const actions = this.buildActions(profiles, summary, envelopePreview, doctor);
    return {
      generatedAt: this.now().toISOString(),
      workspaceRoot: this.workspaceRoot,
      platform: this.platform,
      summary,
      policy: {
        defaultNetworkPolicy: 'none',
        allowedNetworkPolicies: ['none', 'allowlisted', 'internet-readonly', 'full-with-approval'],
        filesystem: {
          tempWorkspaceOnly: true,
          hostMountsReadOnly: true,
          deniedHostWrite: true,
          artifactCollection: 'explicit',
          defaultTempRoot: this.tempRoot,
        },
        mutation: {
          dangerousCommandsRequirePlan: true,
          trustPlaneDomain: 'sandbox',
          approvalRequiredFor: ['execute-untrusted', 'network-full', 'host-mount-write', 'profile-downgrade'],
        },
        cleanup: {
          killOnTimeout: true,
          removeWorkspace: true,
          removeContainerOrVm: true,
          ttlMs: 24 * 60 * 60 * 1000,
        },
      },
      budgets: this.defaultBudget(input.networkPolicy || null),
      profiles,
      doctor,
      envelopePreview,
      actions,
      narrative: {
        headline: 'Sandbox forte lazy',
        operatorSummary:
          `${summary.availableProfiles} sandbox profiles available, `
          + `${summary.strongProfilesReady} strong, heavy runtime started=${summary.heavyRuntimesStarted ? 'yes' : 'no'}.`,
        nextAction: actions[0]?.label || 'Use ops:sandbox before executing untrusted code.',
      },
    };
  }

  public renderReport(input: ZavorthSandboxEnvelopeInput = {}): string {
    const snapshot = this.buildSnapshot(input);
    const lines = [
      'Sandbox forte lazy',
      '',
      snapshot.narrative.operatorSummary,
      `Postura: ${snapshot.summary.posture}.`,
      `Perfil preferido: ${snapshot.summary.preferredProfile}.`,
      `Doctor: ${snapshot.summary.doctorStatus}.`,
      `Rede default: ${snapshot.policy.defaultNetworkPolicy}.`,
      `Filesystem: temp-only=${snapshot.policy.filesystem.tempWorkspaceOnly ? 'yes' : 'no'} | host read-only=${snapshot.policy.filesystem.hostMountsReadOnly ? 'yes' : 'no'}.`,
      `Budget: ${snapshot.budgets.maxDurationMs}ms | memory ${snapshot.budgets.memoryMb} MB | network ${snapshot.budgets.maxNetworkCalls}.`,
      '',
      'Perfis:',
      ...snapshot.profiles.map((entry) => (
        `- ${entry.id}: ${entry.status} | canRun=${entry.canRun ? 'yes' : 'no'} | ${entry.detail}`
      )),
    ];
    if (snapshot.envelopePreview) {
      lines.push(
        '',
        'Envelope preview:',
        `- id: ${snapshot.envelopePreview.id}`,
        `- profile: ${snapshot.envelopePreview.sandboxProfile}`,
        `- status: ${snapshot.envelopePreview.status}`,
        `- risk: ${snapshot.envelopePreview.riskLevel}`,
      );
    }
    if (snapshot.actions.length > 0) {
      lines.push(
        '',
        'Actions sugeridas:',
        ...snapshot.actions.map((entry) => `- ${entry.label}: ${entry.reason}${entry.command ? ` | ${entry.command}` : ''}`),
      );
    }
    return lines.join('\n');
  }

  public buildRunEnvelope(
    input: ZavorthSandboxEnvelopeInput,
    profiles: ZavorthSandboxRuntimeProfile[] = this.buildProfiles(this.resolveLanguage(input)),
  ): ZavorthCapabilityRunEnvelope {
    const language = this.resolveLanguage(input);
    const code = this.resolveCode(input);
    const preferred = this.normalizePreferred(input.preferredProfile);
    const policy = this.policy.resolveCodeExecutionPolicy(
      language,
      code,
      preferred === 'auto' ? 'auto' : this.toPolicyPreference(preferred),
    );
    const sandboxProfile = this.resolveEnvelopeProfile(policy.securityLevel, preferred, profiles);
    const networkPolicy = input.networkPolicy || 'none';
    const riskLevel = this.resolveRisk(policy.securityLevel, networkPolicy, code);
    const requiresPlan = this.requiresMutationPlan(riskLevel, networkPolicy, sandboxProfile);
    const profileStatus = profiles.find((entry) => entry.id === sandboxProfile) || null;
    const canRunProfile = profileStatus?.canRun === true;
    const status: ZavorthCapabilityRunEnvelope['status'] =
      requiresPlan ? 'waiting_approval'
        : canRunProfile ? 'ready'
          : 'blocked';
    const reasons = [
      policy.reason,
      networkPolicy === 'none'
        ? 'Network disabled by default.'
        : `Network policy solicitada: ${networkPolicy}.`,
      canRunProfile ? `Perfil ${sandboxProfile} available.`
        : `Perfil ${sandboxProfile} unavailable: ${profileStatus?.detail || 'without runtime associado'}.`,
      requiresPlan ? 'Dangerous command or elevated network access requires MutationPlan and Trust Plane before apply.'
        : 'Execution can continue as preview/dry-run with budget and cleanup.',
    ];

    return {
      id: `sandbox-run:${this.hash([code, language, sandboxProfile, networkPolicy]).slice(0, 16)}`,
      capabilityId: 'sandbox-execution',
      requestedBy: this.nullableText(input.requestedBy),
      sourceSurface: this.nullableText(input.sourceSurface),
      mode: input.mode || 'preview',
      trustDecisionId: null,
      budget: this.defaultBudget(networkPolicy),
      sandboxProfile,
      networkPolicy,
      filesystemPolicy: {
        tempWorkspaceOnly: true,
        hostMountsReadOnly: true,
        deniedHostWrite: true,
        allowlistedMounts: [],
        artifactCollection: 'explicit',
      },
      inputRefs: [`inline:${this.hash(code).slice(0, 16)}`],
      outputRefs: [],
      cleanupPlan: {
        killOnTimeout: true,
        removeWorkspace: true,
        removeContainerOrVm: true,
        ttlMs: 24 * 60 * 60 * 1000,
        notes: [
          'Temporary workspace removed in finally.',
          'Container/VM/process closed on timeout or cancellation.',
          'Artifacts must be collected explicitly.',
        ],
      },
      auditId: `audit:sandbox:${this.hash([code, Date.now()]).slice(0, 12)}`,
      riskLevel,
      status,
      reasons,
    };
  }

  private buildProfiles(language: SandboxLanguage): ZavorthSandboxRuntimeProfile[] {
    const dockerEngine = this.getEngineStatusFromCRM('docker');
    const firecrackerEngine = this.getEngineStatusFromCRM('firecracker');
    const wasm = this.safeWasmStatus();
    const remoteConfigured = Boolean(
      String(this.env.ZAVORTH_REMOTE_SANDBOX_NODE || '').trim()
      || String(this.env.ZAVORTH_NODE_MESH_SANDBOX_NODE || '').trim(),
    );
    return [
      {
        id: 'process',
        label: 'Process local jail',
        securityLevel: 'local-jail',
        status: 'ready',
        canRun: true,
        installed: true,
        heavyRuntime: false,
        startsOnRead: false,
        detail: 'Ephemeral local jail available for low-risk code; it does not replace strong isolation.',
        recommendedAction: null,
      },
      this.fromEngineStatus('container', dockerEngine),
      this.fromGvisorStatus(dockerEngine),
      this.fromEngineStatus('firecracker', firecrackerEngine),
      {
        id: 'remote-node',
        label: 'Remote node sandbox',
        securityLevel: 'remote-node',
        status: remoteConfigured ? 'dormant' : 'disabled',
        canRun: false,
        installed: remoteConfigured,
        heavyRuntime: true,
        startsOnRead: false,
        detail: remoteConfigured ? 'Remote node configured, but remote execution stays dormant until explicit handshake.'
          : 'No node remote de sandbox configured on this host.',
        recommendedAction: remoteConfigured ? 'ops:distributed --verify' : 'Configure Federated Mesh before using remote-node.',
      },
      this.fromWasmStatus(wasm),
    ];
  }

  private fromEngineStatus(
    profile: 'container' | 'firecracker',
    engine: EngineStatusPort | null,
  ): ZavorthSandboxRuntimeProfile {
    if (!engine) {
      return {
        id: profile,
        label: profile === 'container' ? 'Docker container sandbox' : 'Firecracker MicroVM',
        securityLevel: profile === 'container' ? 'container' : 'microvm',
        status: 'not_installed',
        canRun: false,
        installed: false,
        heavyRuntime: true,
        startsOnRead: false,
        detail: `${profile} engine not registered in CRM.`,
        recommendedAction: `Register ${profile} engine via system_config.`,
      };
    }

    const normalized = this.normalizeEngineStatus(engine);
    return {
      id: profile,
      label: profile === 'container' ? 'Docker container sandbox' : 'Firecracker MicroVM',
      securityLevel: profile === 'container' ? 'container' : 'microvm',
      status: normalized.status,
      canRun: engine.available,
      installed: engine.available,
      heavyRuntime: true,
      startsOnRead: false,
      detail: engine.detail || `${profile} engine ${engine.available ? 'available' : 'not available'} via CRM.`,
      recommendedAction: normalized.recommendedAction,
    };
  }

  private fromGvisorStatus(engine: EngineStatusPort | null): ZavorthSandboxRuntimeProfile {
    const sandboxRuntime = engine?.sandboxRuntime || '';
    const configured = sandboxRuntime.toLowerCase() === 'runsc';
    return {
      id: 'gvisor',
      label: 'Docker + gVisor/runsc',
      securityLevel: 'container',
      status: configured && engine?.available ? 'ready' : configured ? 'degraded' : 'dormant',
      canRun: configured && engine?.available === true,
      installed: configured,
      heavyRuntime: true,
      startsOnRead: false,
      detail: configured ? 'gVisor/runsc configured; doctor profundo pode validate runtime real.'
        : 'gVisor/runsc not configured in ZAVORTH_DOCKER_SANDBOX_RUNTIME.',
      recommendedAction: configured ? 'npm run sandbox:doctor -- --deep' : 'Configure ZAVORTH_DOCKER_SANDBOX_RUNTIME=runsc.',
    };
  }

  private safeWasmStatus(): WasmSandboxStatus {
    try {
      return new WasmSandboxCapabilityService().getStatus('wasm');
    } catch {
      return { canRun: false, detail: 'Wasm capability service unavailable' };
    }
  }

  private fromWasmStatus(status: WasmSandboxStatus): ZavorthSandboxRuntimeProfile {
    return {
      id: 'wasm',
      label: 'Wasm sandbox',
      securityLevel: 'wasm',
      status: status.canRun ? 'ready' : 'dormant',
      canRun: status.canRun,
      installed: true,
      heavyRuntime: false,
      startsOnRead: false,
      detail: status.detail,
      recommendedAction: status.canRun ? null : 'Verify Wasm runtime availability.',
    };
  }

  private getEngineStatusFromCRM(engineName: string): EngineStatusPort | null {
    if (!this.crm) return null;
    try {
      const engines = this.crm.listEnginesSync ? this.crm.listEnginesSync() : [];
      const engine = engines.find((e) => e.name === engineName);
      if (!engine) return null;
      return {
        ...engine,
        image: engineName === 'docker' ? 'node:22-bullseye' : 'firecracker-kernel',
        sandboxRuntime: 'runc',
        daemonReachable: engine.available,
        canRun: engine.available,
        detail: engine.available ? `${engineName} engine available via CRM.` : `${engineName} engine not available via CRM.`,
      };
    } catch {
      return null;
    }
  }

  private normalizeEngineStatus(status: EngineStatusPort): { status: SandboxProfileStatus; recommendedAction: string | null } {
    if (status.canRun) {
      return { status: 'ready', recommendedAction: null };
    }
    if (!status.daemonReachable) {
      return { status: 'not_installed', recommendedAction: `Install and start ${status.name} engine.` };
    }
    return { status: 'degraded', recommendedAction: 'Check engine health via CRM.' };
  }

  private normalizeDockerStatus(status: EngineStatusPort): { status: SandboxProfileStatus; recommendedAction: string | null } {
    if (status.canRun) {
      return { status: 'ready', recommendedAction: null };
    }
    if (!status.daemonReachable) {
      return { status: 'not_installed', recommendedAction: 'Install and start Docker engine.' };
    }
    return { status: 'degraded', recommendedAction: 'Check Docker engine health via CRM.' };
  }

  private normalizeFirecrackerStatus(status: EngineStatusPort): { status: SandboxProfileStatus; recommendedAction: string | null } {
    if (status.canRun) {
      return { status: 'ready', recommendedAction: null };
    }
    if (!status.daemonReachable) {
      return { status: 'not_installed', recommendedAction: 'Install and start Firecracker engine with KVM access.' };
    }
    return { status: 'degraded', recommendedAction: 'Check Firecracker engine health via CRM.' };
  }

  private resolveLanguage(input: ZavorthSandboxEnvelopeInput): SandboxLanguage {
    return (input.language as SandboxLanguage) || 'javascript';
  }

  private resolveCode(input: ZavorthSandboxEnvelopeInput): string {
    return String(input.code || input.command || '').trim();
  }

  private normalizePreferred(preferred: ZavorthSandboxProfile | 'auto' | null): ZavorthSandboxProfile | 'auto' {
    return preferred === 'auto' || !preferred ? 'auto' : preferred;
  }

  private toPolicyPreference(preferred: ZavorthSandboxProfile | 'auto'): 'container' | 'microvm' | 'wasm' | 'local-jail' | 'auto' {
    switch (preferred) {
      case 'container': return 'container';
      case 'firecracker': return 'microvm';
      case 'wasm': return 'wasm';
      case 'local-jail': return 'local-jail';
      default: return 'auto';
    }
  }

  private resolveEnvelopeProfile(
    securityLevel: SandboxSecurityLevel,
    preferred: ZavorthSandboxProfile | 'auto',
    profiles: ZavorthSandboxRuntimeProfile[],
  ): ZavorthSandboxProfile {
    if (preferred !== 'auto') {
      const found = profiles.find((p) => p.id === preferred);
      if (found) return preferred;
    }
    const strong = profiles.find((p) => p.canRun && (p.id === 'firecracker' || p.id === 'container'));
    if (strong) return strong.id;
    const fallback = profiles.find((p) => p.canRun);
    return fallback?.id || 'local-jail';
  }

  private resolveRisk(
    securityLevel: SandboxSecurityLevel,
    networkPolicy: SandboxNetworkPolicy,
    code: string,
  ): ZavorthMutationRiskLevel {
    if (securityLevel === 'microvm') return 'critical';
    if (securityLevel === 'container' && networkPolicy !== 'none') return 'high';
    if (securityLevel === 'container') return 'medium';
    return 'low';
  }

  private requiresMutationPlan(
    riskLevel: ZavorthMutationRiskLevel,
    networkPolicy: SandboxNetworkPolicy,
    sandboxProfile: ZavorthSandboxProfile,
  ): boolean {
    return riskLevel === 'critical' || networkPolicy !== 'none' || sandboxProfile === 'firecracker';
  }

  private resolvePosture(
    profiles: ZavorthSandboxRuntimeProfile[],
    envelopePreview: ZavorthCapabilityRunEnvelope | null,
  ): SandboxPosture {
    const envelopeRisk = envelopePreview?.riskLevel;
    const strong = profiles.find((p) => p.canRun && (p.id === 'firecracker' || p.id === 'container'));
    if (envelopeRisk === 'critical' && strong?.id === 'firecracker') {
      return 'critical';
    }
    if (strong?.id === 'firecracker') return 'critical';
    if (strong?.id === 'container' || strong?.id === 'gvisor') return 'attention';
    if (profiles.some((p) => p.canRun && p.id === 'wasm')) return 'attention';
    return 'healthy';
  }

  private resolvePreferredProfile(profiles: ZavorthSandboxRuntimeProfile[]): ZavorthSandboxProfile {
    const firecracker = profiles.find((p) => p.id === 'firecracker' && p.canRun);
    if (firecracker) return firecracker.id;
    const container = profiles.find((p) => p.id === 'container' && p.canRun);
    if (container) return container.id;
    const gvisor = profiles.find((p) => p.id === 'gvisor' && p.canRun);
    if (gvisor) return gvisor.id;
    const wasm = profiles.find((p) => p.id === 'wasm' && p.canRun);
    if (wasm) return wasm.id;
    return 'local-jail';
  }

  private resolveDoctorStatus(profiles: ZavorthSandboxRuntimeProfile[]): SandboxProfileStatus {
    const firecracker = profiles.find((p) => p.id === 'firecracker');
    if (firecracker?.canRun) return 'ready';
    const container = profiles.find((p) => p.id === 'container');
    if (container?.canRun) return 'ready';
    const gvisor = profiles.find((p) => p.id === 'gvisor');
    if (gvisor?.canRun) return 'ready';
    const wasm = profiles.find((p) => p.id === 'wasm');
    if (wasm?.canRun) return 'degraded';
    return 'not_installed';
  }

  private buildDoctor(profiles: ZavorthSandboxRuntimeProfile[]) {
    const ready = profiles.filter((p) => p.canRun).map((p) => p.id);
    const dormant = profiles.filter((p) => !p.canRun && p.id !== 'local-jail').map((p) => p.id);
    const disabled = profiles.filter((p) => p.id === 'local-jail').map((p) => p.id);
    return { ready, dormant, disabled, notInstalled: [], unsupported: [], degraded: [], recommendedCommands: [] };
  }

  private buildActions(
    profiles: ZavorthSandboxRuntimeProfile[],
    summary: ZavorthSandboxControlPlaneSnapshot['summary'],
    envelopePreview: ZavorthCapabilityRunEnvelope | null,
    doctor: ReturnType<typeof this.buildDoctor>,
  ): ZavorthSandboxControlPlaneSnapshot['actions'] {
    const actions: ZavorthSandboxControlPlaneSnapshot['actions'] = [];
    if (!summary.strongProfilesReady) {
      actions.push({
        id: 'install-sandbox',
        label: 'Instalar engine de sandbox',
        severity: 'critical',
        reason: 'Nenhum runtime forte (Docker/Firecracker) disponível para execução não-confiável.',
        command: 'zavorth sandbox install',
      });
    }
    return actions;
  }

  private hasExecutableInput(input: ZavorthSandboxEnvelopeInput): boolean {
    return !!(input.code || input.command);
  }

  private defaultBudget(networkPolicy: SandboxNetworkPolicy | null): ZavorthCapabilityRunEnvelope['budget'] {
    return {
      maxDurationMs: networkPolicy === 'full-with-approval' ? 300000 : 120000,
      maxNetworkCalls: networkPolicy === 'none' ? 0 : 50,
      memoryMb: 512,
      cpuSeconds: 60,
    };
  }

  private hash(parts: (string | number)[]): string {
    return crypto.createHash('sha256').update(parts.join(':')).digest('hex');
  }

  private nullableText(value: string | null | undefined): string | null {
    const trimmed = String(value || '').trim();
    return trimmed || null;
  }
}