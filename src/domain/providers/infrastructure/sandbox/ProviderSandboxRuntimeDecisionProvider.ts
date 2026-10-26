/**
 * The default wiring of the provider sandbox runtime decision.
 *
 * The decision service itself is pure and takes its ports by injection. This
 * module binds those ports to the platform's own systems: the sandbox
 * lifecycle manager (which runtime, which notices) and the unified approval
 * harness (the decision window).
 */

import { randomUUID } from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { ZavorthSandboxLifecycleManager } from '../../../infrastructure/application/ZavorthSandboxLifecycleManager.js';
import { ZavorthSandboxControlPlaneService } from '../../../security/application/ZavorthSandboxControlPlaneService.js';
import { getUnifiedApprovalHarness } from '../../../../domain/governance/infrastructure/approvals/UnifiedApprovalHarnessService.js';
import { GrantVaultSqliteStore } from '../../../../domain/governance/infrastructure/approvals/GrantVaultSqliteStore.js';
import { logger } from '../../../../logger.js';
import type { ApprovalPostureActiveLease } from '../../../../domain/governance/posture/ApprovalPostureContract.js';
import {
  PROVIDER_SANDBOX_RUN_CAPABILITY,
  ProviderSandboxRuntimeDecisionService,
  type ProviderSandboxApprovalPort,
  type ProviderSandboxLeasePort,
  type ProviderSandboxLifecycleOutcome,
  type ProviderSandboxLifecyclePort,
} from './ProviderSandboxRuntimeDecision.js';
import { DockerProviderExecutor } from './DockerProviderExecutor.js';
import { SupervisedProcessProviderExecutor } from './SupervisedProcessProviderExecutor.js';
import { ProviderSandboxExecutorRegistry } from './ProviderSandboxExecutorRegistry.js';
import type { ProviderSandboxExecutor } from './ProviderSandboxExecutorPort.js';

/** The action registered with the unified approval harness. */
export const PROVIDER_SANDBOX_RUN_ACTION = 'provider.sandbox.run';

/**
 * The runtime availability is a slowly changing fact: the plan probes the
 * runtimes, which costs half a second. The answer is cached for a minute, so
 * a provider call does not pay the probe on every session.
 */
const LIFECYCLE_PLAN_CACHE_MS = 60_000;

function createLifecyclePort(): ProviderSandboxLifecyclePort {
  // The manager is built on the first plan: it owns the control plane, and
  // registering a provider must not pay for the runtime inventory.
  let manager: ZavorthSandboxLifecycleManager | null = null;
  let cached: { at: number; outcome: ProviderSandboxLifecycleOutcome } | null = null;
  return {
    plan(request) {
      const now = Date.now();
      if (cached && now - cached.at < LIFECYCLE_PLAN_CACHE_MS) {
        return cached.outcome;
      }
      if (!manager) {
        manager = new ZavorthSandboxLifecycleManager();
      }
      // The provider path asks the plan which runtime fits the declared
      // requirement; it does not ask it to start a heavy runtime. The
      // executor does that, and the runtime-start approval belongs to it.
      const plan = manager.plan({
        text: `Run the provider plugin "${request.providerId}" in the sandbox runtime.`,
        live: false,
        sourceSurface: 'provider-sandbox',
        ...(request.approvalId ? { approvalId: request.approvalId } : {}),
      });
      const outcome: ProviderSandboxLifecycleOutcome = {
        selectedRuntime: plan.selectedRuntime,
        status: plan.status,
        approvalRequired: plan.approval.required,
        approvalReason: plan.approval.reason,
        notices: [plan.notices.beforeUse, plan.notices.afterUse].filter((notice) => notice.length > 0),
        canRunNow: plan.runtimeState.canRunNow,
        reason: plan.approval.reason
          ?? `The lifecycle plan selected the ${plan.selectedRuntime} runtime (${plan.runtimeState.status}).`,
      };
      cached = { at: now, outcome };
      return outcome;
    },
  };
}

function createApprovalPort(): ProviderSandboxApprovalPort {
  return {
    requestApproval(input): string {
      const harness = getUnifiedApprovalHarness();
      const approvalId = `provider-sandbox:${input.providerId}:${randomUUID()}`;
      harness.registerPendingApproval({
        approvalId,
        actionName: PROVIDER_SANDBOX_RUN_ACTION,
        sessionId: input.sessionId || 'default',
        riskLevel: input.riskLevel,
      });
      return approvalId;
    },
    isApproved(approvalId: string): boolean {
      if (!approvalId) {
        return false;
      }
      const receipt = getUnifiedApprovalHarness().getReceipt(approvalId);
      return receipt?.choice === 'allow';
    },
    isPending(approvalId: string): boolean {
      if (!approvalId) {
        return false;
      }
      return getUnifiedApprovalHarness().getPendingApproval(approvalId) !== null;
    },
  };
}

let decisionService: ProviderSandboxRuntimeDecisionService | null = null;

/**
 * The standing grants of the platform.
 *
 * A grant is read from the platform's own grant vault: the operator's answer
 * outlives the process. A vault that cannot be read yields no grant, which
 * means the operator is asked again — the safe side of the failure.
 */
function createLeasePort(): ProviderSandboxLeasePort {
  return {
    activeLease(input): ApprovalPostureActiveLease | null {
      try {
        const store = GrantVaultSqliteStore.getDefaultStore();
        const leases = store.findLeaseForSubjectToolWorkspace(
          input.providerId,
          PROVIDER_SANDBOX_RUN_CAPABILITY,
          input.workspaceId,
        );
        const now = Date.now();
        const valid = leases.filter((lease) => {
          if (lease.revokedAt) {
            return false;
          }
          const expiresAt = new Date(lease.expiresAt).getTime();
          return !Number.isNaN(expiresAt) && expiresAt > now;
        });
        const lease = valid[valid.length - 1];
        if (!lease) {
          return null;
        }
        return {
          leaseId: lease.leaseId,
          subjectId: lease.subjectId,
          workspaceId: lease.workspaceId,
          toolQualifiedName: lease.toolQualifiedName,
          durationMs: Math.max(
            0,
            new Date(lease.expiresAt).getTime() - new Date(lease.createdAt).getTime(),
          ),
          expiresAt: lease.expiresAt,
          riskClass: lease.riskClassAtGrant,
        };
      } catch (error: unknown) {
        logger.warn(
          `[ProviderSandbox] The standing grants could not be read: ${error instanceof Error ? error.message : String(error)}`,
        );
        return null;
      }
    },
  };
}

/**
 * The decision service of this process.
 *
 * The provider plugins are registered by the loaders, which run before any
 * composition root can inject a dependency; the service is therefore resolved
 * lazily and shared, exactly like the other process-wide platform services.
 */
export function getProviderSandboxRuntimeDecisionService(): ProviderSandboxRuntimeDecisionService {
  if (!decisionService) {
    decisionService = new ProviderSandboxRuntimeDecisionService({
      lifecycle: createLifecyclePort(),
      approval: createApprovalPort(),
      lease: createLeasePort(),
    });
  }
  return decisionService;
}

/** Replaces the decision service. Used by the composition root and by tests. */
export function setProviderSandboxRuntimeDecisionService(
  service: ProviderSandboxRuntimeDecisionService | null,
): void {
  decisionService = service;
}

let executorRegistry: ProviderSandboxExecutorRegistry | null = null;

/**
 * The runtimes that can serve a provider plugin, derived from the sandbox
 * control plane.
 *
 * The control plane is the platform's single list of runtimes: it is what the
 * natural surfaces (the lifecycle plan, the doctor, the auto-knowledge) read,
 * and it reflects what the platform is configured to have. The executor
 * registry is not a second opinion — it is the same list, with an executor
 * behind every runtime the provider path can actually run. When a runtime the
 * platform does not know shows up, it never reaches the provider path; when
 * the platform gains one, wiring its executor here is the only change.
 */
export function buildExecutorsFromControlPlane(): ProviderSandboxExecutor[] {
  const controlPlane = new ZavorthSandboxControlPlaneService();
  const snapshot = controlPlane.buildSnapshot({
    mode: 'preview',
    requestedBy: 'provider-sandbox',
    sourceSurface: 'provider-sandbox',
  });
  const profiles = new Set(snapshot.profiles.map((profile) => profile.id));
  const runtimeRoot = resolveCompiledRuntimeRoot();

  const executors: ProviderSandboxExecutor[] = [];
  if (profiles.has('gvisor')) {
    executors.push(new DockerProviderExecutor({ runtimeRoot, gvisor: true }));
  }
  if (profiles.has('container')) {
    executors.push(new DockerProviderExecutor({ runtimeRoot }));
  }
  executors.push(new SupervisedProcessProviderExecutor());
  return executors;
}

/**
 * The runtimes that can serve a provider plugin, in priority order.
 *
 * The strongest runtime the machine has comes first; the child process is
 * always there as the fallback. A new runtime — a microvm, a private cluster,
 * an enterprise sandbox — is one more executor in this list.
 */
export function getProviderSandboxExecutorRegistry(): ProviderSandboxExecutorRegistry {
  if (!executorRegistry) {
    executorRegistry = new ProviderSandboxExecutorRegistry(buildExecutorsFromControlPlane());
  }
  return executorRegistry;
}

/** Replaces the executor registry. Used by the composition root and by tests. */
export function setProviderSandboxExecutorRegistry(
  registry: ProviderSandboxExecutorRegistry | null,
): void {
  executorRegistry = registry;
}

/**
 * The root of the compiled runtime.
 *
 * The container executor mounts it read-only so the plugin host is available
 * inside the container with the same relative paths it has outside.
 */
function resolveCompiledRuntimeRoot(): string | null {
  const root = path.resolve(__dirname, '..', '..', '..', '..');
  return fs.existsSync(root) ? root : null;
}
