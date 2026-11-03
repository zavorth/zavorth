export type CapabilityReadinessState =
  | 'operational'
  | 'unconfigured'
  | 'partial_stub'
  | 'disabled_by_policy'
  | 'degraded';

export type IntrospectableCategory =
  | 'provider'
  | 'model'
  | 'task_route'
  | 'channel'
  | 'skill'
  | 'tool'
  | 'mod'
  | 'mod_plugin'
  | 'subsystem'
  | 'surface'
  | 'ui_extension'
  | 'visual_component'
  | 'path_grant'
  | 'connector';

export interface IIntrospectableResource {
  readonly id: string;
  readonly category: IntrospectableCategory;
  readonly readiness: CapabilityReadinessState;
  readonly summary: string;
  readonly missingRequirements?: readonly string[];
  readonly configSchema?: Readonly<Record<string, unknown>>;
  readonly sourceFiles?: readonly string[];
  readonly metadata?: Readonly<Record<string, unknown>>;
}

export interface SystemIntrospectionDigest {
  readonly timestamp: string;
  readonly counts: Readonly<Record<CapabilityReadinessState, number>>;
  readonly operationalCount: number;
  readonly unconfiguredCount: number;
  readonly partialStubCount: number;
  readonly degradedCount: number;
  readonly activeTaskRoutes: readonly {
    readonly taskKey: string;
    readonly provider: string;
    readonly model: string;
  }[];
  readonly activeGrantsCount: number;
  readonly activeChannels: readonly {
    readonly id: string;
    readonly readiness: CapabilityReadinessState;
  }[];
  readonly activeMods: readonly string[];
  readonly availableToolsCount: number;
  readonly executiveSummary: string;
}

export interface SystemIntrospectionFilter {
  readonly category?: IntrospectableCategory | string;
  readonly targetId?: string;
  readonly state?: CapabilityReadinessState;
  readonly includeSchemas?: boolean;
}

export interface SystemIntrospectionView {
  readonly digest: SystemIntrospectionDigest;
  readonly resources: readonly IIntrospectableResource[];
  readonly governance: {
    readonly approvalPosture: string;
    readonly activeGrantsCount: number;
    readonly activeLeasesCount: number;
  };
  readonly codebase: {
    readonly candidateRoots: readonly string[];
    readonly blockedPatterns: readonly string[];
  };
}
