import type { CapabilityImpactEstimatorService } from '../services/CapabilityImpactEstimatorService.js';
import type { CompanionImpactEstimatorService } from '../services/CompanionImpactEstimatorService.js';
import type { CapabilityLifecycleService, DesktopResourcePlaneService } from '../contracts/ExecutionRuntimePort.js';
import { createCapabilityImpactEstimator, createCompanionImpactEstimator } from '../contracts/ExecutionRuntimePort.js';
import type { CompanionActionId, CompanionId } from '../../../../contracts/external/CompanionControlContract.js';
import type {
  ZavorthExecutionBudget,
  CapabilityImpactEstimate,
  CompanionImpactEstimate,
  TaskResourceImpact,
} from '../../../../contracts/core/TaskResourcePlannerContract.js';

import { logger } from '../../../../logger.js';

type DesktopResourcePort = Pick<DesktopResourcePlaneService, 'readLatest' | 'inspectLive'>;
type CapabilityLifecyclePort = Pick<CapabilityLifecycleService, 'getManifest'>;

type TaskResourcePlannerRuntime = {
  now?: () => Date;
  capabilityLifecycle?: CapabilityLifecyclePort | null;
  desktopResources?: DesktopResourcePort | null;
  capabilityEstimator?: CapabilityImpactEstimatorService;
  companionEstimator?: CompanionImpactEstimatorService;
};

type PlanOptions = {
  preferCachedWithinMs?: number;
  requestedBy?: string | null;
};

export class TaskResourcePlannerService {
  private readonly now: () => Date;
  private readonly desktopResources: DesktopResourcePort | null;
  private readonly capabilityEstimator: CapabilityImpactEstimatorService;
  private readonly companionEstimator: CompanionImpactEstimatorService;

  constructor(runtime: TaskResourcePlannerRuntime = {}) {
    this.now = runtime.now || (() => new Date());
    this.desktopResources = runtime.desktopResources || null;
    this.capabilityEstimator = runtime.capabilityEstimator || createCapabilityImpactEstimator({
      capabilityLifecycle: runtime.capabilityLifecycle || null,
    });
    this.companionEstimator = runtime.companionEstimator || createCompanionImpactEstimator();
  }

  public async planChatTask(
    message: string,
    options: PlanOptions = {},
  ): Promise<TaskResourceImpact> {
    const normalized = String(message || '').trim();
    const capabilityIds = this.detectCapabilityIds(normalized);
    const capabilityEstimates = capabilityIds
      .map((capabilityId) => this.capabilityEstimator.estimateCapability(capabilityId))
      .filter((entry): entry is CapabilityImpactEstimate => Boolean(entry));
    const companionEstimates = this.detectCompanionDependencies(capabilityEstimates)
      .map((companionId) => this.companionEstimator.estimateAction(companionId, 'inspect'));
    return this.buildImpact('chat', normalized, capabilityEstimates, companionEstimates, options);
  }

  public async planCapabilityEnable(
    capabilityId: string,
    options: PlanOptions & { intent?: string | null } = {},
  ): Promise<TaskResourceImpact | null> {
    const estimate = this.capabilityEstimator.estimateCapability(String(capabilityId || '').trim());
    if (!estimate) {
      return null;
    }
    const companionEstimates = estimate.companionDependencies.map((companionId) =>
      this.companionEstimator.estimateAction(companionId, 'resume'));
    return this.buildImpact(
      'capability',
      String(options.intent || `enable ${capabilityId}`).trim(),
      [estimate],
      companionEstimates,
      options,
    );
  }

  public async planCompanionAction(
    companionId: CompanionId,
    actionId: CompanionActionId,
    options: PlanOptions & { intent?: string | null } = {},
  ): Promise<TaskResourceImpact> {
    const estimate = this.companionEstimator.estimateAction(companionId, actionId);
    return this.buildImpact(
      'companion',
      String(options.intent || `${actionId} ${companionId}`).trim(),
      [],
      [estimate],
      options,
    );
  }

  public renderImpactSummary(impact: TaskResourceImpact | null): string {
    if (!impact) {
      return 'No relevant impact expected; Zavorth stays on the lightweight core.';
    }

    const lines = [
      impact.userFacingSummary,
      `RAM: ${this.formatSignedNumber(impact.budget.ramMb)} MB | CPU: ${this.formatSignedNumber(impact.budget.cpuPercent)}% | Disk: ${this.formatSignedNumber(impact.budget.diskMb)} MB | Processes: ${this.formatSignedNumber(impact.budget.processCount)}.`,
      `Exposure: ${impact.budget.externalExposure}.`,
      impact.budget.companionDependencies.length > 0
        ? `Companions involved: ${impact.budget.companionDependencies.join(', ')}.`
        : 'Companions involved: none.',
      `Lightweight fallback: ${impact.budget.fallback}.`,
    ];

    if (impact.warnings.length > 0) {
      lines.push(`Warnings: ${impact.warnings.join(' | ')}.`);
    }
    return lines.join('\n');
  }

  public toMutationResourceImpact(impact: TaskResourceImpact | null): {
    ramMb: number;
    diskMb: number;
    processCount: number;
    externalExposure: 'none' | 'local' | 'network' | 'public';
    recurring: boolean;
    notes: string[];
  } {
    if (!impact) {
      return {
        ramMb: 0,
        diskMb: 0,
        processCount: 0,
        externalExposure: 'none',
        recurring: false,
        notes: ['Planner did not identify relevant cost beyond the core.'],
      };
    }
    return {
      ramMb: Math.max(0, impact.budget.ramMb),
      diskMb: Math.max(0, impact.budget.diskMb),
      processCount: Math.max(0, impact.budget.processCount),
      externalExposure: impact.budget.externalExposure,
      recurring: impact.budget.recurring,
      notes: [...impact.budget.notes, ...impact.warnings],
    };
  }

  private async buildImpact(
    taskKind: TaskResourceImpact['taskKind'],
    intent: string,
    capabilityEstimates: CapabilityImpactEstimate[],
    companionEstimates: CompanionImpactEstimate[],
    options: PlanOptions,
  ): Promise<TaskResourceImpact> {
    const hostPressure = await this.readHostPressure(options.preferCachedWithinMs);
    const budget = this.buildBudget(capabilityEstimates, companionEstimates);
    const heavy = capabilityEstimates.some((entry) => entry.approvalRequired || entry.ramMb >= 96)
      || companionEstimates.some((entry) => entry.ramDeltaMb >= 200 || entry.requiresApproval);
    const approvalRequired = capabilityEstimates.some((entry) => entry.approvalRequired)
      || companionEstimates.some((entry) => entry.requiresApproval);
    const warnings = [
      hostPressure && hostPressure !== 'low'
        ? `Host under ${hostPressure} pressure.`
        : null,
      budget.companionDependencies.includes('docker-desktop') && budget.companionDependencies.includes('wsl')
        ? 'Heavier sandbox execution may wake Docker Desktop and WSL together.'
        : null,
      budget.externalExposure === 'public'
        ? 'The task can expose resources publicly.'
        : null,
    ].filter(Boolean) as string[];

    const summary = capabilityEstimates.length === 0 && companionEstimates.length === 0
      ? 'No heavy capability expected; Zavorth should continue only with the core.'
      : `Planner detected ${capabilityEstimates.length} capability(ies) and ${companionEstimates.length} relevant companion dependency(ies).`;
    const userFacingSummary = capabilityEstimates.length === 0 && companionEstimates.length === 0
      ? 'To satisfy this, I should stay in the lightweight core without enabling heavy tracks.'
      : `To satisfy this, I may need ${this.describeNeeds(capabilityEstimates, companionEstimates)}.`;

    return {
      generatedAt: this.now().toISOString(),
      taskKind,
      intent,
      heavy,
      approvalRequired,
      summary,
      userFacingSummary,
      budget,
      capabilityEstimates,
      companionEstimates,
      warnings,
    };
  }

  private buildBudget(
    capabilityEstimates: CapabilityImpactEstimate[],
    companionEstimates: CompanionImpactEstimate[],
  ): ZavorthExecutionBudget {
    const companionDependencies = new Set<string>();
    const capabilityIds = capabilityEstimates.map((entry) => entry.capabilityId);
    let ramMb = 0;
    let cpuPercent = 0;
    let diskMb = 0;
    let processCount = 0;
    let externalExposure: ZavorthExecutionBudget['externalExposure'] = 'none';
    let recurring = false;
    const notes: string[] = [];
    let fallback = 'Continue only with the lightweight core.';
    let capabilityFallbackResolved = false;

    for (const estimate of capabilityEstimates) {
      ramMb += estimate.ramMb;
      cpuPercent += estimate.cpuPercent;
      diskMb += estimate.diskMb;
      processCount += estimate.processCount;
      estimate.companionDependencies.forEach((entry) => companionDependencies.add(entry));
      externalExposure = this.maxExposure(externalExposure, estimate.externalExposure);
      if (estimate.fallback) {
        fallback = estimate.fallback;
        capabilityFallbackResolved = true;
      }
      notes.push(...estimate.notes);
      recurring = recurring || estimate.capabilityId === 'recurring-automation';
    }

    for (const estimate of companionEstimates) {
      ramMb += estimate.ramDeltaMb;
      cpuPercent += estimate.cpuDeltaPercent;
      diskMb += estimate.diskDeltaMb;
      processCount += estimate.processDelta;
      companionDependencies.add(estimate.companionId);
      externalExposure = this.maxExposure(externalExposure, estimate.externalExposure);
      if (!capabilityFallbackResolved && estimate.fallback) {
        fallback = estimate.fallback;
      }
      notes.push(...estimate.notes);
    }

    return {
      ramMb,
      cpuPercent,
      diskMb,
      processCount,
      externalExposure,
      recurring,
      companionDependencies: Array.from(companionDependencies) as ZavorthExecutionBudget['companionDependencies'],
      capabilityIds,
      fallback,
      notes: Array.from(new Set(notes)).slice(0, 8),
    };
  }

  private detectCapabilityIds(message: string): string[] {
    const normalized = String(message || '').toLowerCase();
    const capabilityIds = new Set<string>();
    const watchTokens = ['watch mode', 'computer use', 'clicar', 'click'];
    const visualTokens = ['screenshot', 'captura', 'visual', 'playwright', 'browser', 'navegador', 'site', 'pagina', ...watchTokens];
    if (visualTokens.some((token) => normalized.includes(token))) {
      capabilityIds.add(watchTokens.some((token) => normalized.includes(token)) ? 'watch-mode' : 'qa');
    }
    const mediaTokens = ['audio', 'video', 'mp3', 'wav', 'transcri', 'tts', 'voz', 'pdf', 'youtube'];
    if (mediaTokens.some((token) => normalized.includes(token))) {
      capabilityIds.add('media');
    }
    const sandboxTokens = ['sandbox', 'docker', 'container', 'wsl', 'isola', 'firecracker', 'untrusted'];
    if (sandboxTokens.some((token) => normalized.includes(token))) {
      capabilityIds.add('sandbox');
    }
    const remoteTokens = ['tunel', 'túnel', 'tunnel', 'cloudflare', 'public url', 'acesso remoto', 'remote sidecar', 'expor'];
    if (remoteTokens.some((token) => normalized.includes(token))) {
      capabilityIds.add(normalized.includes('public') || normalized.includes('cloudflare') ? 'public-tunnel' : 'remote');
    }
    const recurringTokens = ['recorrente', 'agendar', 'schedule', 'cron', 'todo dia', 'automaticamente', 'automacao recorrente'];
    if (recurringTokens.some((token) => normalized.includes(token))) {
      capabilityIds.add('recurring-automation');
    }
    return Array.from(capabilityIds);
  }

  private detectCompanionDependencies(
    capabilityEstimates: CapabilityImpactEstimate[],
  ): CompanionId[] {
    const values = new Set<CompanionId>();
    for (const estimate of capabilityEstimates) {
      for (const dependency of estimate.companionDependencies) {
        values.add(dependency as CompanionId);
      }
    }
    return Array.from(values);
  }

  private async readHostPressure(preferCachedWithinMs = 15_000): Promise<string | null> {
    if (!this.desktopResources) {
      return null;
    }
    const cached = this.desktopResources.readLatest?.();
    if (cached) {
      const ageMs = Math.max(0, this.now().getTime() - new Date(cached.generatedAt).getTime());
      if (ageMs <= Math.max(0, Number(preferCachedWithinMs || 0) || 0)) {
        return cached.host.pressure;
      }
    }
    try {
      const snapshot = await this.desktopResources.inspectLive?.({ preferCachedWithinMs });
      return snapshot?.host?.pressure || null;
    } catch (error: unknown) {logger.warn('[Task Resource Planner] cache operation failed', error); return null; }
  }

  private maxExposure(
    left: ZavorthExecutionBudget['externalExposure'],
    right: ZavorthExecutionBudget['externalExposure'],
  ): ZavorthExecutionBudget['externalExposure'] {
    const order: ZavorthExecutionBudget['externalExposure'][] = ['none', 'local', 'network', 'public'];
    return order[Math.max(order.indexOf(left), order.indexOf(right))] || 'none';
  }

  private describeNeeds(
    capabilityEstimates: CapabilityImpactEstimate[],
    companionEstimates: CompanionImpactEstimate[],
  ): string {
    const labels = [
      ...capabilityEstimates.map((entry) => entry.label),
      ...companionEstimates
        .filter((entry) => entry.actionId === 'resume')
        .map((entry) => entry.companionId),
    ];
    return Array.from(new Set(labels)).join(', ') || 'mais recursos locais';
  }

  private formatSignedNumber(value: number): string {
    const numeric = Number(value || 0);
    if (numeric > 0) {
      return `+${numeric}`;
    }
    return String(numeric);
  }
}
