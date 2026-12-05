/** One graph node in the star map (learned skill or memory chunk). */
export interface StarmapNode {
  readonly id: string;
  readonly label: string;
  readonly kind: 'memory' | 'skill';
  readonly memorySource?: 'memory' | 'profile';
  readonly timestamp?: null | number;
  readonly category: string;
  readonly useCount: number;
  readonly state: string;
  readonly createdBy: null | string;
  readonly pinned: boolean;
  readonly centrality?: number;
  readonly communityId?: number;
}

/** A link between two nodes (explicitly declared or semantically inferred). */
export interface StarmapEdge {
  readonly source: string;
  readonly target: string;
  readonly kind?: 'explicit' | 'semantic';
  readonly weight?: number;
}

export interface StarmapCluster {
  readonly category: string;
  readonly count: number;
}

/** Freeform memory rendered as a card in the inspector. */
export interface StarmapMemoryCard {
  readonly source: 'memory' | 'profile';
  readonly timestamp?: null | number;
  readonly title: string;
  readonly body: string;
  readonly fingerprint?: string;
}

export interface StarmapGraph {
  readonly nodes: readonly StarmapNode[];
  readonly edges: readonly StarmapEdge[];
  readonly clusters: readonly StarmapCluster[];
  readonly memory: readonly StarmapMemoryCard[];
  readonly stats: Readonly<Record<string, unknown>>;
}

export interface LearningNodeDetail {
  readonly ok: boolean;
  readonly content: string;
  readonly kind: 'memory' | 'skill';
  readonly label: string;
}
