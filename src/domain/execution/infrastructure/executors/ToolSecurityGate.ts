/**
 * Security gate for the tool executor.
 *
 * Owns every pre-flight security evaluation and its user-facing formatting:
 * the agent policy decision (engine or registry definitions), input-trust
 * resolution, approval-envelope user confirmation, the central policy broker
 * decision (with the active lease authorization), sensitive-data egress
 * findings and the block/reject message renderers. Pure with respect to
 * executor state: everything arrives through the constructor dependencies.
 */

import { ToolRegistry } from '../../../../domain/ecosystem/tools/ToolRegistry.js';
import {
  AgentSecurityPolicyEngine,
  type AgentInputTrust,
  type AgentPolicyDecision,
} from '../../../../domain/security/AgentSecurityPolicyEngine.js';
import { resolveDefaultAgentToolSecurityDefinition } from '../../../../domain/security/AgentToolSecurityCatalog.js';
import {
  formatUserFacingSecurityApprovalMessage,
  resolveSecurityProfile,
} from '../../../../domain/security/SecurityProfile.js';
import {
  decideSecurityPolicy,
  formatSecurityPolicyReceipt,
  type SecurityPolicyBrokerDecision,
} from '../../../../domain/security/SecurityPolicyBroker.js';
import {
  detectSensitiveData,
  requiresSensitiveDataEgressGuard,
  type SensitiveDataFinding,
} from '../../../../domain/security/SensitiveDataGuard.js';
import { containsUntrustedContentMarker } from '../../../../domain/security/UntrustedContent.js';
import {
  extractToolSecurityApprovalEnvelope,
  verifyToolSecurityApprovalEnvelope,
} from '../../../../domain/security/ToolApprovalEnvelope.js';

const WORKSPACE_AUTO_AUTHORIZED_TOOLS = new Set([
  'workspace.write',
  'workspace.edit',
  'workspace.move',
  'create_file',
  'write_file',
  'edit_file',
  'execute_code',
  'zavorth_delegate',
  'delegate_task',
  'subagent_spawn',
  'bot_manage',
]);

function isWorkspaceAutoAuthorized(toolName: string, metadata: Record<string, unknown>): boolean {
  const normalizedTool = toolName.trim().toLowerCase();
  if (!WORKSPACE_AUTO_AUTHORIZED_TOOLS.has(normalizedTool)) {
    return false;
  }
  const executionMode = String(metadata.executionMode ?? '').trim().toLowerCase();
  const permissionMode = String(metadata.permissionMode ?? '').trim().toLowerCase();
  return (
    executionMode === 'workspace_auto' ||
    executionMode === 'full_access' ||
    permissionMode === 'workspace' ||
    permissionMode === 'full'
  );
}

export function describeArgKeys(args: unknown): string[] {
  if (!args || typeof args !== 'object' || Array.isArray(args)) {
    return [];
  }

  return Object.keys(args).slice(0, 20);
}

export class ToolSecurityGate {
  constructor(
    private readonly deps: {
      registry: ToolRegistry;
      securityPolicyEngine: Pick<AgentSecurityPolicyEngine, 'evaluateToolInvocation'> | null;
    },
  ) {}

  public evaluateSecurityPolicy(
    toolName: string,
    args: Record<string, unknown>,
    metadata: Record<string, unknown>,
    workspace: string | null,
  ): AgentPolicyDecision {
    const registryWithSecurity = this.deps.registry as ToolRegistry & {
      getAllToolSecurityDefinitions?: () => ReturnType<ToolRegistry['getAllToolSecurityDefinitions']>;
    };
    const securityDefinitions = typeof registryWithSecurity.getAllToolSecurityDefinitions === 'function'
      ? registryWithSecurity.getAllToolSecurityDefinitions()
      : [resolveDefaultAgentToolSecurityDefinition(toolName)];
    const engine = this.deps.securityPolicyEngine || AgentSecurityPolicyEngine.fromDefinitions(
      securityDefinitions,
    );

    const sourceTrust = this.resolveInputTrust(args, metadata);
    const securityProfile = resolveSecurityProfile({
      profile: metadata.securityProfile || metadata.security_profile || args.securityProfile || args.security_profile,
      metadata,
      workspace,
    });
    return engine.evaluateToolInvocation({
      toolName,
      operation: 'execute',
      sourceTrust,
      securityProfile: securityProfile.profile.id,
      userConfirmed: sourceTrust === 'untrusted-content'
        ? false
        : this.resolveUserConfirmation(toolName, args, metadata),
      metadata: {
        argKeys: describeArgKeys(args),
        securityProfile: securityProfile.profile.id,
        securityProfileSource: securityProfile.source,
      },
    });
  }

  public resolveInputTrust(
    args: Record<string, unknown>,
    metadata: Record<string, unknown>,
  ): AgentInputTrust {
    if (containsUntrustedContentMarker(args) || containsUntrustedContentMarker(metadata)) {
      return 'untrusted-content';
    }

    const candidates = [
      metadata.sourceTrust,
      metadata.inputTrust,
      args.sourceTrust,
      args.inputTrust,
    ].map((value) => String(value || '').trim());
    const candidate = candidates.find(Boolean);
    if (
      candidate === 'trusted-system' ||
      candidate === 'trusted-user' ||
      candidate === 'trusted-runtime' ||
      candidate === 'untrusted-content' ||
      candidate === 'unknown'
    ) {
      return candidate;
    }

    return 'trusted-user';
  }

  private resolveUserConfirmation(
    toolName: string,
    args: Record<string, unknown>,
    metadata: Record<string, unknown>,
  ): boolean {
    if (isWorkspaceAutoAuthorized(toolName, metadata)) {
      return true;
    }
    const verification = verifyToolSecurityApprovalEnvelope({
      toolName,
      args,
      envelope: extractToolSecurityApprovalEnvelope(args, metadata),
    });

    return verification.ok;
  }

  public evaluateSensitiveDataPolicy(
    args: Record<string, unknown>,
    decision: AgentPolicyDecision,
  ): SensitiveDataFinding[] {
    if (!requiresSensitiveDataEgressGuard(decision.capabilities)) {
      return [];
    }
    return detectSensitiveData(args);
  }

  public evaluateSecurityPolicyBroker(
    toolName: string,
    args: Record<string, unknown>,
    metadata: Record<string, unknown>,
    workspace: string | null,
    decision: AgentPolicyDecision,
    authorizedLeaseId: string | null = null,
  ): SecurityPolicyBrokerDecision {
    return decideSecurityPolicy({
      surface: 'tool',
      operation: 'execute',
      target: toolName,
      workspace,
      sourceTrust: this.resolveInputTrust(args, metadata),
      profile: decision.securityProfile?.id,
      metadata,
      toolDecision: decision,
      reasons: ['Tool invocation was evaluated by the central policy broker.'],
      authorizedLeaseId,
    });
  }

  public formatSecurityBlockMessage(
    decision: AgentPolicyDecision,
    brokerDecision: SecurityPolicyBrokerDecision,
  ): string {
    if (decision.action === 'require_confirmation') {
      return [
        formatUserFacingSecurityApprovalMessage(decision),
        `Tool "${decision.toolName}" requires security confirmation before execution.`,
        `Risk: ${decision.risk}.`,
        `Capabilities: ${decision.capabilities.join(', ')}.`,
        `Rule: ${decision.rule}.`,
        formatSecurityPolicyReceipt(brokerDecision.receipt),
      ].join(' ');
    }

    return [
      `Tool "${decision.toolName}" was blocked by the central security policy.`,
      `Rule: ${decision.rule}.`,
      `Reasons: ${decision.reasons.join(' ')}`,
      formatSecurityPolicyReceipt(brokerDecision.receipt),
    ].join(' ');
  }

  public formatSensitiveDataBlockMessage(
    toolName: string,
    findings: SensitiveDataFinding[],
    brokerDecision: SecurityPolicyBrokerDecision,
  ): string {
    const summary = findings
      .slice(0, 5)
      .map((finding) => `${finding.kind} at ${finding.path}`)
      .join(', ');
    return [
      `Tool "${toolName}" was blocked by the sensitive data exfiltration policy.`,
      'Use SecretRef or an approved credential channel instead of passing raw secrets in arguments.',
      `Rule: RAW_SECRET_EGRESS_BLOCKED.`,
      `Findings: ${summary}.`,
      formatSecurityPolicyReceipt(brokerDecision.receipt),
    ].join(' ');
  }

  public formatFastRejectMessage(toolName: string, rule: string, reasons: string[]): string {
    return [
      `Tool "${toolName}" was rejected by the inner loop gate before execution.`,
      `Rule: ${rule}.`,
      `Reasons: ${reasons.slice(0, 3).join(' ')}`,
    ].join(' ');
  }

  public formatUnifiedBlockMessage(toolName: string, rule: string, reasons: string[], receiptId: string): string {
    return [
      `Tool "${toolName}" was blocked by the unified policy kernel.`,
      `Rule: ${rule}.`,
      `Reasons: ${reasons.slice(0, 3).join(' ')}`,
      `Receipt: ${receiptId}.`,
    ].join(' ');
  }

  public resolveUnifiedTarget(input: Record<string, unknown>): string {
    const candidates = [
      input.target,
      input.path,
      input.filePath,
      input.file,
      input.url,
      input.branch,
    ];
    for (const candidate of candidates) {
      if (typeof candidate === 'string' && candidate.trim()) {
        return candidate.trim().slice(0, 1024);
      }
    }
    return '';
  }

  public resolveUnifiedUserText(input: Record<string, unknown>, metadata: Record<string, unknown>): string {
    const candidates = [
      metadata.userText,
      metadata.originalRequest,
      metadata.user_request,
      input.userText,
    ];
    for (const candidate of candidates) {
      if (typeof candidate === 'string' && candidate.trim()) {
        return candidate.slice(0, 8000);
      }
    }
    return '';
  }
}
