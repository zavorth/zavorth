export type PrismDataProvenanceBasis = 'read' | 'given' | 'own-knowledge';

export interface PrismDataProvenanceSource {
  readonly label: string;
  readonly url?: string;
}

export interface PrismDataProvenance {
  readonly basis: PrismDataProvenanceBasis;
  readonly sources?: readonly PrismDataProvenanceSource[];
  readonly asOf?: string;
}

export interface PrismCustomComponentDefinition {
  readonly slug: string;
  readonly toolName: string;
  readonly title: string;
  readonly description: string;
  readonly html: string;
  readonly css: string;
  readonly jsFunctions: string;
  readonly inputSchema: Readonly<Record<string, unknown>>;
  readonly sampleArgs: Readonly<Record<string, unknown>>;
  readonly status: 'draft' | 'published';
  readonly version: number;
  readonly updatedAt: string;
}

export interface PrismComponentAuditEntry {
  readonly timestamp: string;
  readonly agentId: string;
  readonly componentName: string;
  readonly decision: 'allow' | 'deny';
  readonly reason: string;
  readonly executionMode: 'interactive' | 'headless';
}

export interface PrismDataFunctionContext {
  readonly workspaceId: string;
  readonly sessionId?: string;
  readonly agentId?: string;
}

export type PrismDataFunctionHandler = (
  args: Readonly<Record<string, unknown>>,
  ctx: PrismDataFunctionContext,
) => Promise<Readonly<Record<string, unknown>>> | Readonly<Record<string, unknown>>;

export interface PrismDataFunctionDescriptor {
  readonly id: string;
  readonly description: string;
  readonly handler: PrismDataFunctionHandler;
}

export interface PrismHeadlessCallResult {
  readonly ok: boolean;
  readonly componentName: string;
  readonly normalizedArgs?: Readonly<Record<string, unknown>>;
  readonly serverData?: Readonly<Record<string, unknown>>;
  readonly error?: string;
}
