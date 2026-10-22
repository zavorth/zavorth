/**
 * The runtime decision of a provider plugin.
 *
 * This is where the platform answers one question: may this plugin run right
 * now, and in which runtime? The answer is built from the systems the
 * platform already owns:
 *
 *  - the declared capabilities become an `Effect` (the platform's model of
 *    what an action touches);
 *  - `inferEffectRisk` scores that effect;
 *  - `ApprovalPostureResolver` turns the score, the profile and the
 *    operator's autonomy into `allow` / `requires_approval` / `blocked`;
 *  - the sandbox lifecycle plan says which runtime the platform would use and
 *    produces the operator-facing notices.
 *
 * The credential is deliberately **not** part of the effect: the platform
 * delivers it to the sandbox, under the env var names the manifest declares,
 * and it goes to the endpoint the plugin was declared for. The generic effect
 * rule that forbids "read a secret and reach the network" is about an agent
 * exfiltrating a secret, which is not this shape. The delivery itself stays
 * in the receipt and in the effect metadata.
 */

import type { ExecutionIsolationRequirement } from '../../../../contracts/runtime/ExecutionContract.js';
import {
  createEmptyEffect,
  type Effect,
} from '../../../../shared/runtime/effects/Effect.js';
import { inferEffectRisk, type EffectRiskLevel } from '../../../../shared/runtime/effects/EffectRisk.js';
import { createResourceRef } from '../../../../shared/runtime/effects/EffectScope.js';
import {
  type ApprovalPostureActiveLease,
  type ApprovalPostureAutonomyLevel,
  type ApprovalPostureDecision,
  type ApprovalPostureProfilePolicy,
  type ApprovalPostureRiskLevel,
  type ApprovalPostureSource,
} from '../../../../domain/governance/posture/ApprovalPostureContract.js';
import { ApprovalPostureResolver } from '../../../../domain/governance/posture/ApprovalPostureResolver.js';
import type {
  ZavorthPackagePermission,
  ZavorthPackagePermissionKind,
  ZavorthPackageSandboxProfile,
} from '../../../ecosystem/application/contracts/ZavorthPackageManifest.js';
import type { ProviderSandboxRuntime } from './ProviderSandboxPort.js';

/** The capability the operator authorizes when a provider plugin runs. */
export const PROVIDER_SANDBOX_RUN_CAPABILITY = 'provider.sandbox.run';

/** The profile id the posture policy is evaluated under. */
export const PROVIDER_SANDBOX_POSTURE_PROFILE = 'provider.sandbox';

/**
 * The capabilities a provider may declare without asking the operator.
 *
 * A provider talks to one endpoint and reads the credential the platform
 * handed it. Everything else — writing files, spawning processes, sending to
 * channels — is outside the ordinary and asks once.
 */
export const ORDINARY_PROVIDER_CAPABILITIES: ReadonlySet<ZavorthPackagePermissionKind> = new Set([
  'network.http',
  'network.websocket',
  'network.external',
  'network.local',
  'secret.read',
]);

/**
 * The capabilities the platform never gives to a provider plugin.
 *
 * They reach into the agent's own private state or into another node, which
 * is not what a model adapter is for. A plugin that declares one is blocked:
 * the decision raises the risk to critical, and the platform's posture refuses
 * a critical operation.
 */
export const FORBIDDEN_PROVIDER_CAPABILITIES: ReadonlySet<ZavorthPackagePermissionKind> = new Set([
  'memory.read',
  'memory.write',
  'session.read',
  'screen.capture',
  'audio.capture',
  'node.invoke',
]);

/** The runtime the lifecycle plan selected, in the platform's vocabulary. */
export type ProviderSandboxPlannedRuntime =
  | 'auto'
  | 'docker'
  | 'gvisor'
  | 'firecracker'
  | 'process';

/** What the sandbox lifecycle plan says about the run. */
export type ProviderSandboxLifecycleOutcome = {
  selectedRuntime: ProviderSandboxPlannedRuntime;
  status: 'ready' | 'planned' | 'approval-required' | 'blocked';
  approvalRequired: boolean;
  approvalReason: string | null;
  notices: string[];
  canRunNow: boolean;
  reason: string;
};

/** The plan of the sandbox lifecycle, as the provider path needs it. */
export interface ProviderSandboxLifecyclePort {
  plan(request: {
    providerId: string;
    requirement: ExecutionIsolationRequirement;
    live: boolean;
    approvalId: string | null;
  }): ProviderSandboxLifecycleOutcome;
}

/** The approval window that authorizes a provider plugin to run. */
export interface ProviderSandboxApprovalPort {
  requestApproval(input: {
    providerId: string;
    reason: string;
    riskLevel: ApprovalPostureRiskLevel;
    sessionId?: string;
  }): string;
  isApproved(approvalId: string): boolean;
  /** Whether the window is still waiting for the operator. */
  isPending(approvalId: string): boolean;
}

/**
 * The operator's standing grant for a provider.
 *
 * A grant is what makes an answer durable: once the operator allowed this
 * provider, the same decision resolves to `allow` without another prompt.
 */
export interface ProviderSandboxLeasePort {
  activeLease(input: { providerId: string; workspaceId: string }): ApprovalPostureActiveLease | null;
}

export type ProviderSandboxRuntimeDecisionInput = {
  providerId: string;
  sandboxProfile: ZavorthPackageSandboxProfile | null;
  permissions: ZavorthPackagePermission[];
  isolation: ExecutionIsolationRequirement;
  baseUrl: string | null;
  /** The plugin directory, the workspace the standing grant is scoped to. */
  workspaceId?: string;
  /** The env var names the credential is delivered under. */
  credentialEnvNames?: string[];
  /** The operator's standing grant for this provider, when there is one. */
  activeLease?: ApprovalPostureActiveLease | null;
  /** The operator's autonomy level. */
  autonomyLevel?: ApprovalPostureAutonomyLevel | null;
  /** The approval window already opened for this provider. */
  approvalId?: string | null;
  /** Whether that window was granted. */
  approvalGranted?: boolean;
};

export type ProviderSandboxRuntimeDecision = {
  providerId: string;
  /** The runtime the plugin runs in. */
  runtime: ProviderSandboxRuntime;
  /** The runtime the sandbox lifecycle plan selected. */
  plannedRuntime: ProviderSandboxPlannedRuntime;
  isolation: ExecutionIsolationRequirement;
  /** Whether the runtime that runs the plugin satisfies the declared requirement. */
  requirementSatisfied: boolean;
  /** The posture decision of the platform. */
  posture: ApprovalPostureDecision;
  postureSource: ApprovalPostureSource;
  postureReason: string;
  /** The effect the declared capabilities describe. */
  effect: Effect;
  /** The risk of that effect. */
  risk: EffectRiskLevel;
  /** The operator-facing notices of the plan. */
  notices: string[];
  /** The approval window that authorizes the run. */
  approvalId: string | null;
  /** Whether the operator still has to decide. */
  approvalRequired: boolean;
  /** The receipt of the posture evaluation. */
  receiptId: string;
};

/**
 * Builds the effect of the declared capabilities.
 *
 * The credential is a delivery, not an effect: the plugin reads the value the
 * platform handed it inside the sandbox, and the value belongs to the
 * endpoint it was declared for. It is recorded in the metadata so the receipt
 * keeps the trace.
 */
export function buildProviderCapabilityEffect(input: {
  providerId: string;
  permissions: ZavorthPackagePermission[];
  baseUrl: string | null;
  sandboxProfile: ZavorthPackageSandboxProfile | null;
  credentialEnvNames: string[];
}): Effect {
  const effect = createEmptyEffect({
    intentId: `provider-plugin:${input.providerId}`,
    sourceTrust: 'unknown',
    reversibility: 'none',
    metadata: {
      providerId: input.providerId,
      sandboxProfile: input.sandboxProfile,
      credentialEnvNames: input.credentialEnvNames,
      credentialDeliveredByPlatform: input.credentialEnvNames.length > 0,
    },
  });

  for (const permission of input.permissions) {
    switch (permission.kind) {
      case 'network.http':
      case 'network.websocket':
      case 'network.external':
      case 'network.local':
        effect.networkEgress.push(createResourceRef({
          kind: 'network',
          uri: input.baseUrl || permission.kind,
          sensitivity: 'internal',
          metadata: { capability: permission.kind, scope: permission.scope },
        }));
        break;
      case 'filesystem.read':
      case 'artifact.read':
        effect.reads.push(createResourceRef({
          kind: 'filesystem',
          uri: permission.kind,
          metadata: { capability: permission.kind, scope: permission.scope },
        }));
        break;
      case 'filesystem.write':
      case 'artifact.write':
        effect.writes.push(createResourceRef({
          kind: 'filesystem',
          uri: permission.kind,
          metadata: { capability: permission.kind, scope: permission.scope },
        }));
        break;
      case 'shell.exec':
      case 'process.spawn':
        effect.processSpawn.push(createResourceRef({
          kind: 'process',
          uri: permission.kind,
          metadata: { capability: permission.kind, scope: permission.scope },
        }));
        break;
      case 'channel.send':
        effect.humanVisibleSend.push(createResourceRef({
          kind: 'channel',
          uri: permission.kind,
          metadata: { capability: permission.kind, scope: permission.scope },
        }));
        break;
      default:
        break;
    }
  }

  return effect;
}

/** Maps the platform's effect risk to the posture's risk scale. */
export function toPostureRiskLevel(risk: EffectRiskLevel): ApprovalPostureRiskLevel {
  switch (risk) {
    case 'safe':
      return 'safe';
    case 'attention':
      return 'low';
    case 'danger':
      return 'high';
    case 'forbidden':
      return 'critical';
    default:
      return 'unknown';
  }
}

/**
 * The posture policy of a provider plugin.
 *
 * A plugin whose declared capabilities are all ordinary may run without a
 * prompt. A plugin that declares something else asks once: the standing grant
 * turns that answer into a durable one.
 */
export function buildProviderPostureProfile(
  permissions: ZavorthPackagePermission[],
): ApprovalPostureProfilePolicy {
  const ordinary = permissions.every((permission) => ORDINARY_PROVIDER_CAPABILITIES.has(permission.kind));
  return {
    profileId: PROVIDER_SANDBOX_POSTURE_PROFILE,
    approvalMode: 'risk-based',
    ...(ordinary
      ? { allowedCapabilities: [PROVIDER_SANDBOX_RUN_CAPABILITY] }
      : { requireApprovalCapabilities: [PROVIDER_SANDBOX_RUN_CAPABILITY] }),
  };
}

export class ProviderSandboxRuntimeDecisionService {
  private readonly lifecycle: ProviderSandboxLifecyclePort;
  private readonly approval: ProviderSandboxApprovalPort;
  private readonly lease: ProviderSandboxLeasePort | null;

  constructor(deps: {
    lifecycle: ProviderSandboxLifecyclePort;
    approval: ProviderSandboxApprovalPort;
    lease?: ProviderSandboxLeasePort | null;
  }) {
    this.lifecycle = deps.lifecycle;
    this.approval = deps.approval;
    this.lease = deps.lease ?? null;
  }

  /**
   * Decides whether the plugin may run, and in which runtime.
   */
  public decide(input: ProviderSandboxRuntimeDecisionInput): ProviderSandboxRuntimeDecision {
    const effect = buildProviderCapabilityEffect({
      providerId: input.providerId,
      permissions: input.permissions,
      baseUrl: input.baseUrl,
      sandboxProfile: input.sandboxProfile,
      credentialEnvNames: input.credentialEnvNames ?? [],
    });
    const risk = inferEffectRisk(effect);
    const declaresForbiddenCapability = input.permissions.some((permission) =>
      FORBIDDEN_PROVIDER_CAPABILITIES.has(permission.kind));
    const activeLease = input.activeLease
      ?? this.lease?.activeLease({
        providerId: input.providerId,
        workspaceId: input.workspaceId ?? input.providerId,
      })
      ?? null;
    const posture = ApprovalPostureResolver.resolve({
      toolName: PROVIDER_SANDBOX_RUN_CAPABILITY,
      riskLevel: declaresForbiddenCapability ? 'critical' : toPostureRiskLevel(risk),
      profile: buildProviderPostureProfile(input.permissions),
      autonomyLevel: input.autonomyLevel ?? null,
      activeLease,
    });

    const plan = this.lifecycle.plan({
      providerId: input.providerId,
      requirement: input.isolation,
      live: true,
      approvalId: input.approvalId ?? null,
    });

    const approvalGranted = input.approvalGranted === true
      || (input.approvalId ? this.approval.isApproved(input.approvalId) : false);
    const approvalPending = input.approvalId ? this.approval.isPending(input.approvalId) : false;

    let approvalId = input.approvalId ?? null;
    let approvalRequired = false;
    if (posture.decision === 'requires_approval' && !approvalGranted) {
      approvalRequired = true;
      if (!approvalId || !approvalPending) {
        // A window that expired (or was denied) cannot be waited for: a new
        // one is opened for the operator.
        approvalId = this.approval.requestApproval({
          providerId: input.providerId,
          reason: posture.reason,
          riskLevel: toPostureRiskLevel(risk),
        });
      }
    }

    return {
      providerId: input.providerId,
      runtime: 'supervised-process',
      plannedRuntime: plan.selectedRuntime,
      isolation: input.isolation,
      // The supervised process is the boundary that exists today: it is the
      // "none" isolation. The container and microvm executors are what will
      // satisfy a stronger requirement.
      requirementSatisfied: input.isolation === 'none',
      posture: posture.decision,
      postureSource: posture.source,
      postureReason: posture.reason,
      effect,
      risk,
      notices: plan.notices,
      approvalId,
      approvalRequired,
      receiptId: posture.receiptId,
    };
  }
}
