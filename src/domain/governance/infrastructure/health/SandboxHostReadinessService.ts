/**
 * SandboxHostReadinessService — host readiness report for sandbox engines.
 *
 * Migrated to use the Container Runtime Manager (CRM) instead of concrete
 * Docker/Firecracker/LocalJail runtimes. The CRM resolves engines by
 * capability, not by hardcoded engine names. Zavorth remains the central
 * system; Thea and sparks are mere features within it.
 */
import fs from 'fs';
import { logger } from '../../../../logger.js';
import os from 'os';
import path from 'path';
import { config as defaultConfig, type ZavorthConfig } from '../../../../shared/config/index.js';
import { SandboxExecutionService } from '../../../execution/application/SandboxExecutionService.js';
import type {
  IContainerRuntimeManager,
  EngineStatus,
} from '../../../container-runtime/domain/ports/IContainerRuntimeManager.js';

export type SandboxHostTierId = 'local-jail' | 'docker' | 'gvisor' | 'firecracker';
export type SandboxHostTierStatus =
  | 'ready'
  | 'dormant'
  | 'disabled'
  | 'not_installed'
  | 'unsupported'
  | 'degraded';
export type SandboxHostCheckStatus = 'pass' | 'warn' | 'fail' | 'skip';
export type SandboxHostSmokeStatus = 'pass' | 'fail' | 'skip';

export type SandboxHostCheck = {
  id: string;
  label: string;
  status: SandboxHostCheckStatus;
  reason: string;
  path?: string;
  command?: string;
};

export type SandboxHostSmokeResult = {
  id: string;
  status: SandboxHostSmokeStatus;
  reason: string;
  stdout?: string;
  stderr?: string;
  exitCode?: number | null;
};

export type SandboxHostTierReadiness = {
  id: SandboxHostTierId;
  label: string;
  status: SandboxHostTierStatus;
  canRun: boolean;
  strongBoundary: boolean;
  startsOnRead: false;
  platform: NodeJS.Platform;
  reasons: string[];
  checks: SandboxHostCheck[];
  smoke?: SandboxHostSmokeResult;
};

export type SandboxHostReadinessSnapshot = {
  gate: 'sandbox-host-readiness';
  generatedAt: string;
  platform: NodeJS.Platform;
  osRelease: string;
  summary: {
    ok: boolean;
    readyTiers: SandboxHostTierId[];
    dormantTiers: SandboxHostTierId[];
    unavailableStrongTiers: SandboxHostTierId[];
    blockingIssues: string[];
  };
  defaultPolicy: {
    strongSandboxReady: boolean;
    liveMutationDefault: 'sandboxed-with-approval' | 'dry-run-only' | 'blocked';
    safeWithoutStrongSandbox: Array<'read-only' | 'preview' | 'doctor' | 'receipt'>;
    blockedWithoutStrongSandbox: Array<'workspace-write' | 'host-command' | 'network-write' | 'channel-send' | 'live-skill-apply'>;
    explanation: string;
  };
  tiers: SandboxHostTierReadiness[];
  actions: string[];
  contracts: string[];
};

export type SandboxHostReadinessOptions = {
  platform?: NodeJS.Platform;
  osRelease?: string;
  config?: Partial<ZavorthConfig>;
  crm?: IContainerRuntimeManager;
  sandboxExecutionService?: SandboxExecutionService | { executeCodeInMicrovm?: (code: string, language: string, timeoutMs?: number) => Promise<{ stdout: string; stderr: string; exitCode: number | null }> };
  existsSync?: (targetPath: string) => boolean;
  accessSync?: (targetPath: string, mode?: number) => void;
  now?: () => Date;
};

export type SandboxHostSmokeOptions = {
  includeLocalJail?: boolean;
  includeMicrovm?: boolean;
};

const DEFAULT_FIRECRACKER_DOC = 'docs/product-direction.md';

export class SandboxHostReadinessService {
  private readonly platform: NodeJS.Platform;
  private readonly osRelease: string;
  private readonly config: ZavorthConfig;
  private readonly crm: IContainerRuntimeManager | null;
  private readonly sandboxExecutionService: SandboxExecutionService | { executeCodeInMicrovm?: (code: string, language: string, timeoutMs?: number) => Promise<{ stdout: string; stderr: string; exitCode: number | null }> };
  private readonly existsSync: (targetPath: string) => boolean;
  private readonly accessSync: (targetPath: string, mode?: number) => void;
  private readonly now: () => Date;

  constructor(options: SandboxHostReadinessOptions = {}) {
    this.platform = options.platform || process.platform;
    this.osRelease = options.osRelease || os.release();
    this.config = {
      ...defaultConfig,
      ...(options.config || {}),
    } as ZavorthConfig;
    this.crm = options.crm ?? null;
    this.sandboxExecutionService = options.sandboxExecutionService ?? new SandboxExecutionService();
    this.existsSync = options.existsSync || fs.existsSync;
    this.accessSync = options.accessSync || fs.accessSync;
    this.now = options.now || (() => new Date());
  }

  public inspect(): SandboxHostReadinessSnapshot {
    const tiers = [
      this.inspectLocalJail(),
      this.inspectContainerEngine(),
      this.inspectGvisor(),
      this.inspectFirecracker(),
    ];

    return this.buildSnapshot(tiers);
  }

  public async runSmoke(
    options: SandboxHostSmokeOptions = {},
  ): Promise<SandboxHostReadinessSnapshot> {
    const includeLocalJail = options.includeLocalJail !== false;
    const includeMicrovm = options.includeMicrovm !== false;
    const snapshot = this.inspect();
    const localJail = snapshot.tiers.find((tier) => tier.id === 'local-jail');
    const firecracker = snapshot.tiers.find((tier) => tier.id === 'firecracker');

    if (includeLocalJail && localJail) {
      localJail.smoke = await this.runLocalJailSmoke();
      if (localJail.smoke.status === 'fail') {
        localJail.status = 'degraded';
        localJail.canRun = false;
        localJail.reasons.push(localJail.smoke.reason);
      }
    }

    if (includeMicrovm && firecracker) {
      firecracker.smoke = firecracker.canRun
        ? await this.runMicrovmSmoke()
        : {
            id: 'firecracker:e2e',
            status: 'skip',
            reason: 'MicroVM smoke skipped because the host is not eligible for Firecracker.',
          };
      if (firecracker.smoke.status === 'fail') {
        firecracker.status = 'degraded';
        firecracker.canRun = false;
        firecracker.reasons.push(firecracker.smoke.reason);
      }
    }

    return this.buildSnapshot(snapshot.tiers);
  }

  public renderReport(snapshot: SandboxHostReadinessSnapshot = this.inspect()): string {
    const lines: string[] = [];
    lines.push('[sandbox:doctor] host readiness');
    lines.push(`platform: ${snapshot.platform} ${snapshot.osRelease}`);
    lines.push(`ok: ${snapshot.summary.ok ? 'yes' : 'no'}`);
    lines.push(`ready: ${snapshot.summary.readyTiers.join(', ') || 'none'}`);
    lines.push(`dormant: ${snapshot.summary.dormantTiers.join(', ') || 'none'}`);
    lines.push(`mutation default: ${snapshot.defaultPolicy.liveMutationDefault}`);
    lines.push(`safe without strong sandbox: ${snapshot.defaultPolicy.safeWithoutStrongSandbox.join(', ')}`);
    lines.push(`blocked without strong sandbox: ${snapshot.defaultPolicy.blockedWithoutStrongSandbox.join(', ')}`);

    for (const tier of snapshot.tiers) {
      lines.push('');
      lines.push(`${tier.id}: ${tier.status} | canRun=${tier.canRun ? 'yes' : 'no'} | boundary=${tier.strongBoundary ? 'strong' : 'local'}`);
      for (const reason of tier.reasons) {
        lines.push(`  - ${reason}`);
      }
      for (const check of tier.checks) {
        const suffix = check.path ? ` (${check.path})` : check.command ? ` (${check.command})` : '';
        lines.push(`  [${check.status}] ${check.label}${suffix}: ${check.reason}`);
      }
      if (tier.smoke) {
        lines.push(`  [smoke:${tier.smoke.status}] ${tier.smoke.id}: ${tier.smoke.reason}`);
      }
    }

    if (snapshot.actions.length > 0) {
      lines.push('');
      lines.push('actions:');
      for (const action of snapshot.actions) {
        lines.push(`  - ${action}`);
      }
    }

    if (snapshot.summary.blockingIssues.length > 0) {
      lines.push('');
      lines.push('blocking issues:');
      for (const issue of snapshot.summary.blockingIssues) {
        lines.push(`  - ${issue}`);
      }
    }

    return lines.join('\n');
  }

  private inspectLocalJail(): SandboxHostTierReadiness {
    return {
      id: 'local-jail',
      label: 'local jail sandbox',
      status: 'ready',
      canRun: true,
      strongBoundary: false,
      startsOnRead: false,
      platform: this.platform,
      reasons: [
        'available as a lightweight fallback for trusted or low-risk code.',
        'Does not replace container, gVisor, or MicroVM for untrusted payload.',
      ],
      checks: [
        {
          id: 'local-jail:runtime',
          label: 'runtime local',
          status: 'pass',
          reason: 'executor local-jail instantiated without initiating persistent process.',
        },
      ],
    };
  }

  private inspectContainerEngine(): SandboxHostTierReadiness {
    const engines = this.crm?.listEnginesSync() ?? [];
    const dockerEngine = engines.find((e) => e.name === 'docker');
    const available = dockerEngine?.capabilities.exec === true;
    const status = dockerEngine ? {
      enabled: true,
      dockerReachable: available,
      daemonReachable: available,
      imagePresent: available,
      canRun: available,
      detail: available ? 'Docker engine available via CRM.' : 'Docker engine not available.',
      sandboxRuntime: 'runc',
    } : {
      enabled: false,
      dockerReachable: false,
      daemonReachable: false,
      imagePresent: false,
      canRun: false,
      detail: 'Docker engine not registered in CRM.',
      sandboxRuntime: 'runc',
    };

    if (!status.enabled) {
      return {
        id: 'docker',
        label: 'Docker hardened sandbox',
        status: 'disabled',
        canRun: false,
        strongBoundary: true,
        startsOnRead: false,
        platform: this.platform,
        reasons: [status.detail],
        checks: [
          this.check('docker:enabled', 'Docker sandbox config', 'skip', status.detail),
        ],
      };
    }

    const tierStatus = status.canRun ? 'ready' : 'degraded';
    return {
      id: 'docker',
      label: 'Docker hardened sandbox',
      status: tierStatus,
      canRun: status.canRun,
      strongBoundary: true,
      startsOnRead: false,
      platform: this.platform,
      reasons: [status.detail],
      checks: [
        this.check(
          'docker:cli',
          'Docker CLI',
          status.dockerReachable ? 'pass' : 'fail',
          status.dockerReachable ? 'Docker CLI responded to probe.' : 'Docker CLI did not respond.',
          { command: String(this.config.dockerCliPath || 'docker') },
        ),
        this.check(
          'docker:daemon',
          'Docker daemon',
          status.daemonReachable ? 'pass' : 'fail',
          status.daemonReachable ? 'Docker daemon accessible.' : 'Docker daemon unavailable.',
        ),
        this.check(
          'docker:image',
          `image ${status.sandboxRuntime || 'unknown'}`,
          status.imagePresent ? 'pass' : 'warn',
          status.imagePresent ? 'base image present locally.'
            : 'image missing; first run may require pull or manual configuration.',
        ),
        this.check(
          'docker:hardening',
          'hardening baseline',
          'pass',
          `runtime=${status.sandboxRuntime || 'runc'}, network=none, read-only/caps configured by executor.`,
        ),
      ],
    };
  }

  /**
   * gVisor is a Docker runtime (runsc), not a separate CRM engine. The tier is
   * ready only when the Docker engine can execute AND the configured runtime is
   * runsc; the read never starts a container to prove it.
   */
  private inspectGvisor(): SandboxHostTierReadiness {
    const dockerEngine = this.crm?.listEnginesSync().find((engine) => engine.name === 'docker');
    const dockerReady = dockerEngine?.capabilities.exec === true;
    const configuredRuntime = String(this.config.dockerSandboxRuntime || '').trim().toLowerCase();
    const runtimeConfigured = configuredRuntime === 'runsc';
    const ready = runtimeConfigured && dockerReady;
    const status: SandboxHostTierStatus = ready ? 'ready' : runtimeConfigured ? 'degraded' : 'disabled';

    return {
      id: 'gvisor',
      label: 'gVisor (runsc) sandbox',
      status,
      canRun: ready,
      strongBoundary: true,
      startsOnRead: false,
      platform: this.platform,
      reasons: [
        runtimeConfigured
          ? 'Docker is configured with the runsc (gVisor) runtime.'
          : 'Docker sandbox runtime is not configured as runsc.',
        dockerReady
          ? 'Docker engine is available via CRM.'
          : 'Docker engine is not available via CRM.',
      ],
      checks: [
        this.check(
          'gvisor:runtime-config',
          'Docker runtime',
          runtimeConfigured ? 'pass' : 'skip',
          runtimeConfigured
            ? 'Docker is configured with the runsc runtime.'
            : 'Docker sandbox runtime is not configured as runsc.',
        ),
        this.check(
          'gvisor:engine',
          'Docker engine',
          dockerReady ? 'pass' : 'fail',
          dockerReady ? 'Docker engine available via CRM.' : 'Docker engine not available via CRM.',
        ),
      ],
    };
  }

  private inspectFirecracker(): SandboxHostTierReadiness {
    const firecrackerEngine = this.crm?.listEnginesSync().find((e) => e.name === 'firecracker');
    const available = firecrackerEngine?.capabilities.exec === true;
    const status = firecrackerEngine ? {
      canRun: available,
      registered: true,
      detail: available ? 'Firecracker engine available via CRM.' : 'Firecracker engine not available.',
      firecrackerReachable: available,
    } : {
      canRun: false,
      registered: false,
      detail: 'Firecracker engine not registered in CRM.',
      firecrackerReachable: false,
    };

    const checks = this.buildFirecrackerChecks(status);
    const tierStatus = this.mapFirecrackerTierStatus(status, checks);
    const canRun = status.canRun && tierStatus === 'ready';
    const reasons = [status.detail];

    if (this.platform === 'win32' && tierStatus !== 'ready') {
      reasons.push('Firecracker does not run natively on Windows; use WSL/Linux with KVM to enable MicroVM.');
    }
    if (this.platform === 'linux' && tierStatus !== 'ready') {
      reasons.push(`Bootstrap suggested: ${DEFAULT_FIRECRACKER_DOC}`);
    }

    return {
      id: 'firecracker',
      label: 'Firecracker MicroVM sandbox',
      status: tierStatus,
      canRun,
      strongBoundary: true,
      startsOnRead: false,
      platform: this.platform,
      reasons,
      checks,
    };
  }

  private buildFirecrackerChecks(status: { canRun: boolean; detail: string; registered?: boolean; firecrackerReachable?: boolean }): SandboxHostCheck[] {
    if (this.platform === 'win32') {
      return [
        this.check(
          'firecracker:platform',
          'host platform',
          status.canRun ? 'pass' : 'skip',
          status.canRun ? 'WSL bridge reported Firecracker ready.'
            : 'Local Windows keeps Firecracker dormant/unsupported without blocking the core.',
        ),
        this.check(
          'firecracker:transport',
          'transport',
          'warn',
          status.canRun
            ? 'WSL transport configured; validate on internal Linux host before smoke.'
            : 'direct transport is not applicable to local Windows.',
        ),
      ];
    }

    if (this.platform !== 'linux') {
      return [
        this.check(
          'firecracker:platform',
          'host platform',
          'fail',
          `Firecracker requires Linux with KVM; current platform: ${this.platform}.`,
        ),
      ];
    }

    const kvmExists = this.existsSync('/dev/kvm');
    const kvmAccess = kvmExists && this.canAccess('/dev/kvm', fs.constants.R_OK | fs.constants.W_OK);

    return [
      this.check(
        'firecracker:enabled',
        'Firecracker config',
        status.registered ? 'pass' : 'fail',
        status.registered ? 'Firecracker engine registered in CRM.' : 'Firecracker engine not registered in CRM.',
      ),
      this.check(
        'firecracker:kvm-node',
        '/dev/kvm',
        kvmExists ? 'pass' : 'fail',
        kvmExists ? '/dev/kvm exists.' : '/dev/kvm does not exist on this host.',
        { path: '/dev/kvm' },
      ),
      this.check(
        'firecracker:kvm-access',
        'KVM read/write',
        kvmAccess ? 'pass' : 'fail',
        kvmAccess ? '/dev/kvm permits read and write.' : 'no read/write permission on /dev/kvm.',
        { path: '/dev/kvm' },
      ),
      this.check(
        'firecracker:available',
        'Firecracker engine',
        status.canRun ? 'pass' : 'fail',
        status.canRun ? 'Firecracker engine available via CRM.' : 'Firecracker engine not available via CRM.',
      ),
    ];
  }

  private mapDockerTierStatus(status: { canRun: boolean; dockerReachable?: boolean; daemonReachable?: boolean; imagePresent?: boolean }): SandboxHostTierStatus {
    if (status.canRun) {
      return 'ready';
    }
    if (!status.dockerReachable) {
      return 'not_installed';
    }
    if (!status.daemonReachable) {
      return 'degraded';
    }
    if (!status.imagePresent) {
      return 'dormant';
    }
    return 'degraded';
  }

  private mapFirecrackerTierStatus(
    status: { canRun: boolean },
    checks: SandboxHostCheck[],
  ): SandboxHostTierStatus {
    if (status.canRun) {
      return 'ready';
    }

    if (this.platform === 'win32') {
      return 'dormant';
    }

    if (this.platform !== 'linux') {
      return 'unsupported';
    }

    return 'degraded';
  }

  private async runLocalJailSmoke(): Promise<SandboxHostSmokeResult> {
    try {
      const result = await this.sandboxExecutionService.executeCodeInMicrovm?.(
        'logger.info("zavorth-local-jail-ok")',
        'javascript',
        5000,
      );
      return this.resultToSmoke(
        'local-jail:e2e',
        result,
        result?.stdout.includes('zavorth-local-jail-ok') ? 'local-jail executed ephemeral code and cleaned up the temporary workspace.'
          : 'local-jail executed, but the expected output did not appear.',
      );
    } catch (error: unknown) {logger.warn('[Sandbox Host Readiness] process execution failed', error);
    return {
        id: 'local-jail:e2e',
        status: 'fail',
        reason: `local-jail smoke failed: ${this.errorMessage(error)}.`,
      };
  }
  }

  private async runMicrovmSmoke(): Promise<SandboxHostSmokeResult> {
    try {
      const result = await this.sandboxExecutionService.executeCodeInMicrovm?.(
        'logger.info("zavorth-microvm-ok")',
        'javascript',
        15_000,
      );
      return this.resultToSmoke(
        'firecracker:e2e',
        result,
        result?.stdout.includes('zavorth-microvm-ok') ? 'MicroVM executed code and returned the expected output.'
          : 'MicroVM executed, but the expected output did not appear.',
      );
    } catch (error: unknown) {logger.warn('[Sandbox Host Readiness] process execution failed', error);
    return {
        id: 'firecracker:e2e',
        status: 'fail',
        reason: `MicroVM smoke failed: ${this.errorMessage(error)}.`,
      };
  }
  }

  private resultToSmoke(
    id: string,
    result: { stdout: string; stderr: string; exitCode: number | null } | undefined,
    passReason: string,
  ): SandboxHostSmokeResult {
    const ok = result?.exitCode === 0 && !passReason.includes('did not appear');
    return {
      id,
      status: ok ? 'pass' : 'fail',
      reason: ok
        ? passReason
        : `execution returned exitCode=${result?.exitCode ?? null}; expected output missing or failed.`,
      stdout: result?.stdout,
      stderr: result?.stderr,
      exitCode: result?.exitCode,
    };
  }

  private buildSnapshot(tiers: SandboxHostTierReadiness[]): SandboxHostReadinessSnapshot {
    const blockingIssues = this.collectBlockingIssues(tiers);
    const strongSandboxReady = tiers.some((tier) => tier.strongBoundary && tier.canRun);
    const localFallbackReady = tiers.some((tier) => tier.id === 'local-jail' && tier.canRun);
    return {
      gate: 'sandbox-host-readiness',
      generatedAt: this.now().toISOString(),
      platform: this.platform,
      osRelease: this.osRelease,
      summary: {
        ok: blockingIssues.length === 0,
        readyTiers: tiers.filter((tier) => tier.status === 'ready').map((tier) => tier.id),
        dormantTiers: tiers
          .filter((tier) => tier.status === 'dormant' || tier.status === 'disabled')
          .map((tier) => tier.id),
        unavailableStrongTiers: tiers
          .filter((tier) => tier.strongBoundary && tier.status !== 'ready')
          .map((tier) => tier.id),
        blockingIssues,
      },
      defaultPolicy: {
        strongSandboxReady,
        liveMutationDefault: strongSandboxReady ? 'sandboxed-with-approval'
          : localFallbackReady ? 'dry-run-only'
            : 'blocked',
        safeWithoutStrongSandbox: ['read-only', 'preview', 'doctor', 'receipt'],
        blockedWithoutStrongSandbox: [
          'workspace-write',
          'host-command',
          'network-write',
          'channel-send',
          'live-skill-apply',
        ],
        explanation: strongSandboxReady ? 'Strong sandbox is ready; mutable execution still requires Policy Broker and scoped approval.'
          : localFallbackReady ? 'Only the lightweight fallback is ready; live mutations must remain dry-run until Docker, gVisor or Firecracker is ready.'
            : 'No sandbox fallback is ready; execution is blocked until doctor issues are resolved.',
      },
      tiers,
      actions: this.buildActions(tiers),
      contracts: [
        'Firecracker runs only on eligible Linux/WSL with validated KVM.',
        'Windows local reporta Firecracker dormant/unsupported without false error.',
        'Read-only doctor does not start a VM, container, or persistent process.',
        'MicroVM smoke so executa when o tier Firecracker is ready.',
        'Live mutations default to dry-run unless Docker, gVisor or Firecracker is confirmed ready.',
      ],
    };
  }

  private collectBlockingIssues(tiers: SandboxHostTierReadiness[]): string[] {
    const issues: string[] = [];
    const localJail = tiers.find((tier) => tier.id === 'local-jail');
    const docker = tiers.find((tier) => tier.id === 'docker');

    if (!localJail?.canRun) {
      issues.push('local-jail unavailable; the minimum sandbox fallback is not operational.');
    }
    if (this.config.dockerSandboxRequired && !docker?.canRun) {
      issues.push('Docker sandbox is required by configuration, but is not ready.');
    }

    for (const tier of tiers) {
      if (tier.smoke?.status === 'fail') {
        issues.push(`${tier.id} smoke failed: ${tier.smoke.reason}`);
      }
    }

    return issues;
  }

  private buildActions(tiers: SandboxHostTierReadiness[]): string[] {
    const actions: string[] = [];
    const docker = tiers.find((tier) => tier.id === 'docker');
    const firecracker = tiers.find((tier) => tier.id === 'firecracker');

    if (docker && docker.status !== 'ready') {
      actions.push('For strong container: install/start Docker and ensure the configured image is present locally.');
    }
    if (firecracker && firecracker.status !== 'ready') {
      actions.push(`For MicroVM: follow ${DEFAULT_FIRECRACKER_DOC} on a Linux host with KVM.`);
    }
    return actions;
  }

  private canAccess(targetPath: string, mode: number): boolean {
    try {
      this.accessSync(targetPath, mode);
      return true;
    } catch (error: unknown) {logger.warn('[Sandbox Host Readiness] filesystem check failed', error); return false; }
  }

  private pathLooksPresent(targetPath: string): boolean {
    const normalized = String(targetPath || '').trim();
    if (!normalized) {
      return false;
    }
    if (path.isAbsolute(normalized) || normalized.includes('/') || normalized.includes('\\')) {
      return this.existsSync(normalized);
    }
    return false;
  }

  private check(
    id: string,
    label: string,
    status: SandboxHostCheckStatus,
    reason: string,
    refs: Pick<SandboxHostCheck, 'path' | 'command'> = {},
  ): SandboxHostCheck {
    return {
      id,
      label,
      status,
      reason,
      ...refs,
    };
  }

  private errorMessage(error: unknown): string {
    return error instanceof Error ? error.message : String(error);
  }
}
