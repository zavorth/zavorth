import { BaseTool } from './BaseTool.js';
import type { ToolParameter } from '../providers/ILlmProvider.js';
import type { AgentToolCapability, AgentRiskLevel, AgentToolSecurityDefinition } from '../security/AgentSecurityPolicyEngine.js';
import { ZavorthPersonalOpsRuntimeService } from '../services/ZavorthPersonalOpsRuntimeService.js';
import type {
  PersonalOpsCapabilityParameter,
  ZavorthPersonalOpsCapabilityDescriptor,
} from '../services/personal-ops/PersonalOpsCapabilityContract.js';
import type { ToolRegistry } from './ToolRegistry.js';

const CONTROL_PARAMETERS = ['connectorId', 'approvalId', 'approved', 'profile'] as const;

export function personalOpsToolName(operation: string): string {
  return `personalops_${operation.replace(/[^a-zA-Z0-9]+/g, '_')}`;
}

function toToolParameter(parameter: PersonalOpsCapabilityParameter): ToolParameter {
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

export class PersonalOpsCapabilityTool extends BaseTool {
  public readonly name: string;
  public readonly description: string;
  public readonly parameters: BaseTool['parameters'];
  public readonly capability: ZavorthPersonalOpsCapabilityDescriptor;
  private readonly runtimeFactory: () => ZavorthPersonalOpsRuntimeService;

  constructor(
    capability: ZavorthPersonalOpsCapabilityDescriptor,
    runtimeFactory: () => ZavorthPersonalOpsRuntimeService,
  ) {
    super();
    this.capability = capability;
    this.runtimeFactory = runtimeFactory;
    this.name = personalOpsToolName(capability.operation);
    this.description = `${capability.label} (governed personal operation, Personal Ops).`;

    const required = [...capability.parameters.filter((parameter) => parameter.required).map((parameter) => parameter.name), 'connectorId'];
    const properties: Record<string, ToolParameter> = {};
    for (const parameter of capability.parameters) {
      properties[parameter.name] = toToolParameter(parameter);
    }
    properties.connectorId = {
      type: 'string',
      description: 'Personal Ops connector identifier, e.g. email:ana-example-com.',
    };
    properties.approvalId = {
      type: 'string',
      description: 'Approval receipt identifier returned by the approval plane for this operation.',
    };
    properties.approved = {
      type: 'boolean',
      description: 'Set true only when the approval plane has approved this exact operation.',
    };
    properties.profile = {
      type: 'string',
      description: 'Personal Ops profile.',
      enum: ['personal', 'developer', 'operator', 'business'],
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
    const result = await runtime.executeOperation({
      operation: this.capability.operation,
      connectorId: typeof args.connectorId === 'string' ? args.connectorId : '',
      payload,
      approved: args.approved === true,
      approvalId: typeof args.approvalId === 'string' ? args.approvalId : null,
      profile: typeof args.profile === 'string' ? args.profile : null,
    });
    return JSON.stringify(
      {
        operation: this.capability.operation,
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

export function personalOpsToolSecurityDefinition(
  capability: ZavorthPersonalOpsCapabilityDescriptor,
): AgentToolSecurityDefinition {
  const name = personalOpsToolName(capability.operation);
  const base = {
    toolName: name,
    surface: 'native-tool' as const,
    description: `Personal Ops governed capability ${capability.operation} (${capability.label}).`,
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

export function buildPersonalOpsTools(
  runtimeFactory?: () => ZavorthPersonalOpsRuntimeService,
): PersonalOpsCapabilityTool[] {
  const factory = runtimeFactory || (() => new ZavorthPersonalOpsRuntimeService());
  const runtime = factory();
  return runtime.listCapabilities().map((capability) => new PersonalOpsCapabilityTool(capability, () => runtime));
}

export function registerPersonalOpsCapabilityTools(
  registry: ToolRegistry,
  runtimeFactory?: () => ZavorthPersonalOpsRuntimeService,
): PersonalOpsCapabilityTool[] {
  const tools = buildPersonalOpsTools(runtimeFactory);
  for (const tool of tools) {
    registry.register(tool, personalOpsToolSecurityDefinition(tool.capability));
  }
  return tools;
}
