export type ResourceDimensionCategory =
  | 'system'
  | 'compute'
  | 'financial'
  | 'network'
  | 'agentic'
  | 'custom';

export type ResourceResetFrequency = 'daily' | 'hourly' | 'session' | 'never';

export interface ResourceDimensionDescriptor {
  readonly id: string;
  readonly name: string;
  readonly description: string;
  readonly category: ResourceDimensionCategory;
  readonly unit: string;
  readonly resetFrequency: ResourceResetFrequency;
  readonly defaultLimits: Readonly<Record<string, number>>;
  readonly hardCeiling?: number;
  readonly warningThresholdPercentage?: number;
}

export class ResourceDimensionRegistry {
  private readonly dimensions = new Map<string, ResourceDimensionDescriptor>();

  public register(descriptor: ResourceDimensionDescriptor): void {
    if (!descriptor.id || descriptor.id.trim() === '') {
      throw new Error('Resource dimension must have a non-empty id');
    }
    this.dimensions.set(descriptor.id.toLowerCase().trim(), descriptor);
  }

  public get(id: string): ResourceDimensionDescriptor | undefined {
    return this.dimensions.get(id.toLowerCase().trim());
  }

  public list(): readonly ResourceDimensionDescriptor[] {
    return Array.from(this.dimensions.values());
  }

  public listByCategory(category: ResourceDimensionCategory): readonly ResourceDimensionDescriptor[] {
    return Array.from(this.dimensions.values()).filter((d) => d.category === category);
  }

  public has(id: string): boolean {
    return this.dimensions.has(id.toLowerCase().trim());
  }
}

export const BUILTIN_RESOURCE_DIMENSIONS: readonly ResourceDimensionDescriptor[] = [
  {
    id: 'diskMutations',
    name: 'Disk Mutations',
    description: 'File creation, updates, and disk writes performed by tools.',
    category: 'system',
    unit: 'writes',
    resetFrequency: 'daily',
    defaultLimits: { observer: 0, operator: 200, autopilot: 2000 },
    warningThresholdPercentage: 80,
  },
  {
    id: 'shellCommands',
    name: 'Shell Commands',
    description: 'Terminal and bash commands executed in sandbox or host.',
    category: 'system',
    unit: 'executions',
    resetFrequency: 'daily',
    defaultLimits: { observer: 0, operator: 100, autopilot: 1000 },
    warningThresholdPercentage: 80,
  },
  {
    id: 'networkSends',
    name: 'Network Outbound Requests',
    description: 'External HTTP, webhook, and network requests sent.',
    category: 'network',
    unit: 'requests',
    resetFrequency: 'daily',
    defaultLimits: { observer: 10, operator: 500, autopilot: 5000 },
    warningThresholdPercentage: 80,
  },
  {
    id: 'modelCostUnits',
    name: 'Model Cost Units',
    description: 'Aggregated inference cost units across model providers.',
    category: 'compute',
    unit: 'mcu',
    resetFrequency: 'daily',
    defaultLimits: { observer: 50, operator: 1000, autopilot: 10000 },
    warningThresholdPercentage: 85,
  },
  {
    id: 'spendUsd',
    name: 'Financial Spend',
    description: 'Monetary transactions and purchases initiated by value rails.',
    category: 'financial',
    unit: 'usd',
    resetFrequency: 'daily',
    defaultLimits: { observer: 0, operator: 20, autopilot: 200 },
    hardCeiling: 1000,
    warningThresholdPercentage: 75,
  },
  {
    id: 'memoryMb',
    name: 'Process RSS Memory',
    description: 'Memory ceiling allowed for runtime node process execution.',
    category: 'compute',
    unit: 'mb',
    resetFrequency: 'never',
    defaultLimits: { observer: 2048, operator: 4096, autopilot: 8192 },
    hardCeiling: 16384,
  },
  {
    id: 'subagentSpawns',
    name: 'Subagent Swarm Spawns',
    description: 'Concurrent autonomous subagents spawned in a single mission.',
    category: 'agentic',
    unit: 'agents',
    resetFrequency: 'session',
    defaultLimits: { observer: 0, operator: 3, autopilot: 10 },
    hardCeiling: 20,
    warningThresholdPercentage: 80,
  },
];

export const globalResourceDimensionRegistry = new ResourceDimensionRegistry();
for (const dim of BUILTIN_RESOURCE_DIMENSIONS) {
  globalResourceDimensionRegistry.register(dim);
}
