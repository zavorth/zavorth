/**
 * Virtual Capability Bridge Service
 *
 * Bridges intake-approved candidates into ToolRegistry as VirtualExternalCapabilityTools
 * backed by SecurityPolicyBroker and isolation tiers.
 *
 * Adheres to:
 * - /arquiteto: ADR-005 (Virtual Tool Bridge & Sandbox Tiers).
 * - /clean-code: Strict typing, zero 'any', English-first.
 * - /codigo-limpo: Small functions (< 20 lines), clear contracts.
 */

import crypto from 'node:crypto';
import type { ToolRegistry } from '../../tools/ToolRegistry.js';
import type {
  CapabilityIntakeCandidate,
  CapabilityIntakeResult,
} from '../../../../contracts/capability/CapabilityIntakePort.js';
import type {
  SandboxIsolationTier,
  VirtualExternalCapabilityDescriptor,
} from '../../../../contracts/capability/external/VirtualExternalCapabilityContract.js';
import type { ExternalToolInvokerPort } from '../ports/ExternalToolInvokerPort.js';
import {
  VirtualExternalCapabilityTool,
  type VirtualToolRuntimeOptions,
} from './VirtualExternalCapabilityTool.js';
import type {
  AgentToolCapability,
  AgentToolSecurityDefinition,
  AgentSecuritySurface,
} from '../../../security/AgentSecurityPolicyEngine.js';
import { normalizeAgentToolSecurityDefinition } from '../../../security/AgentSecurityPolicyEngine.js';

/** Security surface per bridged protocol — the vocabulary the policy engine accepts. */
const EXTERNAL_AGENT_SECURITY_SURFACE: Record<
  VirtualExternalCapabilityDescriptor['protocol'],
  AgentSecuritySurface
> = {
  mcp: 'mcp-tool',
  acp: 'runtime-adapter',
  'cli-manifest': 'plugin',
};

/** Capabilities per bridged protocol — every bridged tool reaches outbound and runs sandboxed. */
const EXTERNAL_AGENT_CAPABILITIES: Record<
  VirtualExternalCapabilityDescriptor['protocol'],
  AgentToolCapability[]
> = {
  mcp: ['mcp'],
  acp: ['network'],
  'cli-manifest': ['execution'],
};

export type BridgeOptions = {
  readonly namespace?: string;
  readonly defaultIsolationTier?: SandboxIsolationTier;
  readonly runtimeOptions?: VirtualToolRuntimeOptions;
};

export type BridgeResult = {
  readonly bridgeSessionId: string;
  readonly registeredCount: number;
  readonly toolNames: readonly string[];
  readonly tools: readonly VirtualExternalCapabilityTool[];
};

export class VirtualCapabilityBridgeService {
  private readonly activeSessions = new Map<string, string[]>();

  constructor(private readonly toolRegistry: ToolRegistry) {}

  public bridgeIntakeResult(
    intakeResult: CapabilityIntakeResult,
    invoker: ExternalToolInvokerPort,
    options: BridgeOptions = {}
  ): BridgeResult {
    const validCandidates = intakeResult.candidates.filter(
      (c) => c.trustState !== 'denied' && !c.instructionOnly
    );

    return this.bridgeCandidates(validCandidates, invoker, {
      ...options,
      namespace: options.namespace || intakeResult.namespace,
    });
  }

  public bridgeCandidates(
    candidates: readonly CapabilityIntakeCandidate[],
    invoker: ExternalToolInvokerPort,
    options: BridgeOptions = {}
  ): BridgeResult {
    const sessionId = crypto.randomUUID();
    const registeredNames: string[] = [];
    const createdTools: VirtualExternalCapabilityTool[] = [];

    for (const candidate of candidates) {
      const descriptor = this.createDescriptor(candidate, options);
      const tool = new VirtualExternalCapabilityTool(descriptor, invoker, options.runtimeOptions);
      const securityDef = this.createSecurityDefinition(descriptor);

      this.toolRegistry.register(tool, securityDef);
      registeredNames.push(tool.name);
      createdTools.push(tool);
    }

    this.activeSessions.set(sessionId, registeredNames);

    return {
      bridgeSessionId: sessionId,
      registeredCount: registeredNames.length,
      toolNames: registeredNames,
      tools: createdTools,
    };
  }

  public async unbridge(sessionId: string): Promise<boolean> {
    const toolNames = this.activeSessions.get(sessionId);
    if (!toolNames) return false;

    for (const name of toolNames) {
      await this.toolRegistry.unregister(name);
    }

    this.activeSessions.delete(sessionId);
    return true;
  }

  public getSessionTools(sessionId: string): readonly string[] | undefined {
    return this.activeSessions.get(sessionId);
  }

  private createDescriptor(
    candidate: CapabilityIntakeCandidate,
    options: BridgeOptions
  ): VirtualExternalCapabilityDescriptor {
    const namespace = options.namespace || 'external';
    const protocol = this.inferProtocol(candidate);
    const sanitizedName = this.formatToolName(namespace, candidate.name);

    return {
      id: candidate.id,
      name: sanitizedName,
      originalName: candidate.name,
      namespace,
      protocol,
      kind: candidate.kind,
      description: candidate.description,
      parameters: { type: 'object', properties: {} },
      risk: candidate.risk,
      executable: candidate.executableCodeDetected,
      isolationTier: options.defaultIsolationTier || this.inferIsolationTier(candidate),
      requiresApproval: candidate.risk === 'high' || candidate.risk === 'critical',
      metadata: {
        ...(candidate.metadata || {}),
        tags: candidate.tags,
        relativeEntry: candidate.relativeEntry,
      },
    };
  }

  private inferProtocol(candidate: CapabilityIntakeCandidate): 'mcp' | 'acp' | 'cli-manifest' {
    if (candidate.id.startsWith('acp:') || candidate.kind === 'acp') return 'acp';
    if (candidate.id.startsWith('cli:') || candidate.kind === 'plugin') return 'cli-manifest';
    return 'mcp';
  }

  private inferIsolationTier(candidate: CapabilityIntakeCandidate): SandboxIsolationTier {
    if (candidate.risk === 'critical' || candidate.risk === 'high') return 'microvm';
    if (candidate.executableCodeDetected) return 'container';
    return 'local-jail';
  }

  private formatToolName(namespace: string, rawName: string): string {
    const cleanNs = namespace.replace(/[^a-zA-Z0-9_]/g, '_').toLowerCase();
    const cleanName = rawName.replace(/[^a-zA-Z0-9_]/g, '_').toLowerCase();
    return `ext_${cleanNs}_${cleanName}`;
  }

  private createSecurityDefinition(
    descriptor: VirtualExternalCapabilityDescriptor
  ): AgentToolSecurityDefinition {
    const isDangerous = descriptor.risk === 'high' || descriptor.risk === 'critical';

    return normalizeAgentToolSecurityDefinition({
      toolName: descriptor.name,
      surface: EXTERNAL_AGENT_SECURITY_SURFACE[descriptor.protocol],
      capabilities: [
        'external-send',
        'sandbox',
        ...EXTERNAL_AGENT_CAPABILITIES[descriptor.protocol],
      ],
      defaultRisk: isDangerous ? 'dangerous' : 'review',
      requiresConfirmation: descriptor.requiresApproval,
      canExfiltrateData: descriptor.protocol === 'mcp' || descriptor.protocol === 'acp',
      description: descriptor.description,
      source: 'inferred',
    });
  }
}
