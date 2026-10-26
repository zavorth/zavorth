import { BaseTool } from './BaseTool.js';
import type { ToolParameter } from '../../../domain/providers/domain/ports/ILanguageModelProvider.ts';
import type { AgentToolCapability, AgentRiskLevel, AgentToolSecurityDefinition } from '../../../domain/security/AgentSecurityPolicyEngine.js';

import type { ZavorthCapabilityDescriptor, CapabilityParameter } from '../../../shared/runtime/capability/ZavorthCapabilityContract.js';
import type { ToolRegistry } from './ToolRegistry.js';

const CONTROL_PARAMETERS = ['connectionId', 'approvalId', 'approved', 'profile'] as const;

export type CapabilityToolRuntime = {
  execute(input: {
    capabilityId: string;
    connectionId: string;
    payload?: Record<string, unknown> | null;
    approved?: boolean | null;
    approvalId?: string | null;
  }): Promise<{
    ok: boolean;
    status: string;
    error: string | null;
    approval: { required: true; approved: boolean; approvalId: string | null };
    preview: unknown;
    receipt: unknown;
    result: Record<string, unknown> | null;
  }>;
};

export function capabilityToolName(capabilityId: string): string {
  return `cap_${capabilityId.replace(/[^a-zA-Z0-9]+/g, '_')}`;
}

function toToolParameter(parameter: CapabilityParameter): ToolParameter {
  if (parameter.type === 'string-array') {
    return {
      type: 'array',
      description: parameter.description,
      items: { type: 'string' },
    };
  }
  return {
    type: parameter.type,
    description: parameter.description,
  };
}

export class CapabilityGatewayTool extends BaseTool {
  public readonly name: string;
  public readonly description: string;
  public readonly parameters: BaseTool['parameters'];
  public readonly capability: ZavorthCapabilityDescriptor;
  private readonly runtimeFactory: () => CapabilityToolRuntime;

  constructor(
    capability: ZavorthCapabilityDescriptor,
    runtimeFactory: () => CapabilityToolRuntime,
  ) {
    super();
    this.capability = capability;
    this.runtimeFactory = runtimeFactory;
    this.name = capabilityToolName(capability.id);
    this.description = `${capability.label} (governed external capability).`;

    const required = [...capability.parameters.filter((parameter) => parameter.required).map((parameter) => parameter.name), 'connectionId'];
    const properties: Record<string, ToolParameter> = {};
    for (const parameter of capability.parameters) {
      properties[parameter.name] = toToolParameter(parameter);
    }
    properties.connectionId = {
      type: 'string',
      description: 'Capability connection identifier (e.g. google-mail:ana-example-com).',
    };
    properties.approvalId = {
      type: 'string',
      description: 'Approval receipt identifier returned by the approval plane for this capability.',
    };
    properties.approved = {
      type: 'boolean',
      description: 'Set true only when the approval plane has approved this exact capability.',
    };
    this.parameters = {
      type: 'object',
      properties,
      required,
    };
  }

  public async execute(args: Record<string, unknown>): Promise<string> {
    const payload: Record<string, unknown> = {};
    for (const [key, value] of Object.entries(args)) {
      if (!CONTROL_PARAMETERS.includes(key as (typeof CONTROL_PARAMETERS)[number])) {
        payload[key] = value;
      }
    }
    const runtime = this.runtimeFactory();
    const result = await runtime.execute({
      capabilityId: this.capability.id,
      connectionId: typeof args.connectionId === 'string' ? args.connectionId : '',
      payload,
      approved: args.approved === true,
      approvalId: typeof args.approvalId === 'string' ? args.approvalId : null,
    });
    return JSON.stringify(
      {
        capabilityId: this.capability.id,
        tool: this.name,
        status: result.status,
        ok: result.ok,
        error: result.error,
        approval: result.approval,
        preview: result.preview,
        result: result.result,
        receipt: result.receipt,
      },
      null,
      2,
    );
  }
}

export function capabilityToolSecurityDefinition(
  capability: ZavorthCapabilityDescriptor,
): AgentToolSecurityDefinition {
  const name = capabilityToolName(capability.id);
  const base = {
    toolName: name,
    surface: 'native-tool' as const,
    description: `Governed capability ${capability.id} (${capability.label}).`,
  };
  if (capability.riskClass === 'send') {
    return {
      ...base,
      capabilities: ['network', 'credential', 'external-send'] as AgentToolCapability[],
      defaultRisk: 'dangerous' as AgentRiskLevel,
      requiresConfirmation: true,
      canExfiltrateData: true,
    };
  }
  return {
    ...base,
    capabilities: ['network', 'credential'] as AgentToolCapability[],
    defaultRisk: 'review' as AgentRiskLevel,
    requiresConfirmation: capability.riskClass === 'write',
    canExfiltrateData: false,
  };
}

export function buildCapabilityTools(
  runtime: CapabilityToolRuntime,
  capabilities: readonly ZavorthCapabilityDescriptor[],
): CapabilityGatewayTool[] {
  return capabilities.map((capability) => new CapabilityGatewayTool(capability, () => runtime));
}

export function registerCapabilityTools(
  registry: ToolRegistry,
  runtime: CapabilityToolRuntime,
  capabilities: readonly ZavorthCapabilityDescriptor[],
): CapabilityGatewayTool[] {
  const tools = buildCapabilityTools(runtime, capabilities);
  for (const tool of tools) {
    registry.register(tool, capabilityToolSecurityDefinition(tool.capability));
  }
  return tools;
}
