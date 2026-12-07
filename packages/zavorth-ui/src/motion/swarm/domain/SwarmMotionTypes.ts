export type SwarmTaskCategory = 'layout' | 'copy' | 'ui' | 'visual' | 'code' | 'edge';

export interface SwarmPoint {
  readonly x: number;
  readonly y: number;
}

export interface SwarmRect {
  readonly left: number;
  readonly top: number;
  readonly width: number;
  readonly height: number;
}

export interface SwarmAgentDescriptor {
  readonly id: string;
  readonly name: string;
  readonly role: string;
  readonly color: string;
  readonly categories: readonly SwarmTaskCategory[];
}

export interface SwarmProgressSnapshot {
  readonly queued: number;
  readonly done: number;
  readonly total: number;
  readonly percent: number;
}

export interface SwarmMotionConfig {
  readonly agents: readonly SwarmAgentDescriptor[];
  readonly speedMultiplier?: number;
  readonly reducedMotion?: boolean;
  readonly onProgress?: (snapshot: SwarmProgressSnapshot) => void;
}
