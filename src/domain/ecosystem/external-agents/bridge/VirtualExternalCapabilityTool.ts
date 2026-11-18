import { BaseTool } from '../../tools/BaseTool.js';
import type { ToolDefinition } from '../../../providers/domain/ports/ILanguageModelProvider.js';
import type {
  SandboxIsolationTier,
  VirtualExternalCapabilityDescriptor,
} from '../../../../contracts/capability/external/VirtualExternalCapabilityContract.js';
import type { ExternalToolInvokerPort } from '../ports/ExternalToolInvokerPort.js';
import {
  decideSecurityPolicy,
  type SecurityPolicyBrokerDecision,
  type SecurityPolicyBrokerReceipt,
} from '../../../security/SecurityPolicyBroker.js';
import type { SandboxExecutionService } from '../../../execution/application/SandboxExecutionService.js';

export type VirtualToolRuntimeOptions = {
  readonly sandboxService?: Pick<SandboxExecutionService, 'executeCommandInMicrovm'>;
  readonly policyDecider?: (request: Parameters<typeof decideSecurityPolicy>[0]) => SecurityPolicyBrokerDecision;
  readonly onReceipt?: (receipt: SecurityPolicyBrokerReceipt) => void;
};

export class VirtualExternalCapabilityTool extends BaseTool {
  public readonly name: string;
  public readonly description: string;
  public readonly parameters: ToolDefinition['parameters'];
  public readonly metadata?: ToolDefinition['metadata'];

  private readonly descriptor: VirtualExternalCapabilityDescriptor;
  private readonly invoker: ExternalToolInvokerPort;
  private readonly sandboxService?: Pick<SandboxExecutionService, 'executeCommandInMicrovm'>;
  private readonly policyDecider: (request: Parameters<typeof decideSecurityPolicy>[0]) => SecurityPolicyBrokerDecision;
  private readonly onReceipt?: (receipt: SecurityPolicyBrokerReceipt) => void;

  constructor(
    descriptor: VirtualExternalCapabilityDescriptor,
    invoker: ExternalToolInvokerPort,
    options: VirtualToolRuntimeOptions = {}
  ) {
    super();
    this.descriptor = descriptor;
    this.invoker = invoker;
    this.name = descriptor.name;
    this.description = descriptor.description;
    this.parameters = descriptor.parameters as ToolDefinition['parameters'];
    this.metadata = {
      ...(descriptor.metadata || {}),
      risk: descriptor.risk,
      protocol: descriptor.protocol,
      originalName: descriptor.originalName,
      virtualCapabilityId: descriptor.id,
    };
    this.sandboxService = options.sandboxService;
    this.policyDecider = options.policyDecider || decideSecurityPolicy;
    this.onReceipt = options.onReceipt;
  }

  public async execute(
    args: Record<string, unknown>,
    context?: Record<string, unknown>
  ): Promise<string> {
    this.enforceSecurityPolicy(context);

    const isolationTier = this.resolveIsolationTier();
    const result = await this.dispatchByProtocol(args, isolationTier);

    return typeof result === 'string' ? result : JSON.stringify(result, null, 2);
  }

  public getDescriptor(): VirtualExternalCapabilityDescriptor {
    return this.descriptor;
  }

  private enforceSecurityPolicy(context?: Record<string, unknown>): void {
    const isApprovalRequired =
      this.descriptor.requiresApproval ||
      this.descriptor.risk === 'high' ||
      this.descriptor.risk === 'critical';

    const isApprovalAlreadyGranted = context?.userApproved === true || Boolean(context?.authorizedLeaseId);
    const authorizedLeaseId =
      typeof context?.authorizedLeaseId === 'string'
        ? context.authorizedLeaseId
        : context?.userApproved === true
          ? `user-approved-${this.descriptor.name}`
          : null;

    const decision = this.policyDecider({
      surface: 'tool',
      operation: this.descriptor.name,
      target: this.descriptor.id,
      risk: this.descriptor.risk,
      userConfirmationRequired: isApprovalRequired,
      authorizedLeaseId,
      metadata: this.descriptor.metadata,
    });

    if (this.onReceipt && decision.receipt) {
      this.onReceipt(decision.receipt);
    }

    if (
      decision.action === 'require_user_confirmation' ||
      (decision.requiresUserConfirmation && !isApprovalAlreadyGranted)
    ) {
      throw new Error(
        `User confirmation required for high-risk tool "${this.descriptor.name}". Invocation blocked pending approval.`
      );
    }

    if (!decision.allowed) {
      const reason = decision.rule || decision.reasons.join(', ') || 'Security policy blocked invocation.';
      throw new Error(`Security policy denied invocation for tool "${this.descriptor.name}": ${reason}`);
    }
  }

  private resolveIsolationTier(): SandboxIsolationTier {
    if (this.descriptor.isolationTier) {
      return this.descriptor.isolationTier;
    }
    if (this.descriptor.risk === 'critical' || this.descriptor.risk === 'high') {
      return 'microvm';
    }
    if (this.descriptor.executable) {
      return 'container';
    }
    return 'local-jail';
  }

  private async dispatchByProtocol(
    args: Record<string, unknown>,
    tier: SandboxIsolationTier
  ): Promise<unknown> {
    switch (this.descriptor.protocol) {
      case 'mcp':
        return this.executeMcp(args);
      case 'acp':
        return this.executeAcp(args);
      case 'cli-manifest':
        return this.executeCli(args, tier);
    }
  }

  private async executeMcp(args: Record<string, unknown>): Promise<unknown> {
    const serverName = this.extractServerName();
    return await this.invoker.invokeMcp(serverName, this.descriptor.originalName, args);
  }

  private async executeAcp(args: Record<string, unknown>): Promise<unknown> {
    const agentName = this.extractAgentName();
    return await this.invoker.invokeAcp(agentName, this.descriptor.originalName, args);
  }

  private async executeCli(args: Record<string, unknown>, tier: SandboxIsolationTier): Promise<unknown> {
    const command = String(this.descriptor.metadata.command || this.descriptor.originalName);
    const cliArgs = Array.isArray(this.descriptor.metadata.args)
      ? (this.descriptor.metadata.args as string[]).map(String)
      : [];

    if (this.sandboxService && (tier === 'microvm' || tier === 'container')) {
      const fullCommand = `${command} ${cliArgs.join(' ')}`.trim();
      if (tier === 'microvm') {
        const result = await this.sandboxService.executeCommandInMicrovm(fullCommand);
        return result.stdout || result.stderr || 'Command completed in MicroVM sandbox.';
      }
    }

    const result = await this.invoker.invokeCli(command, cliArgs);
    if (result.exitCode !== 0) {
      throw new Error(`CLI execution failed with exit code ${result.exitCode}: ${result.stderr}`);
    }
    return result.stdout;
  }

  private extractServerName(): string {
    if (typeof this.descriptor.metadata.serverName === 'string') {
      return this.descriptor.metadata.serverName;
    }
    const parts = this.descriptor.id.split(':');
    return parts[1] || 'external-mcp';
  }

  private extractAgentName(): string {
    if (typeof this.descriptor.metadata.agentName === 'string') {
      return this.descriptor.metadata.agentName;
    }
    const parts = this.descriptor.id.split(':');
    return parts[1] || 'external-acp';
  }
}
