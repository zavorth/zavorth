export type AegisStateId =
  | 'idle'
  | 'working'
  | 'thinking'
  | 'searching'
  | 'approval'
  | 'question'
  | 'error'
  | 'finished'
  | 'sleeping'
  | 'ratelimit'
  | 'dizzy'
  | 'streaming'
  | 'listening';

export type AegisEmoteId =
  | 'love'
  | 'happy'
  | 'proud'
  | 'wink'
  | 'surprised'
  | 'yawn'
  | 'annoyed';

export type EyeShapeId =
  | 'pill'
  | 'wide'
  | 'dot'
  | 'flat'
  | 'happy'
  | 'closed'
  | 'spiral'
  | 'tired'
  | 'wink';

export interface StateConfig {
  readonly label: AegisStateId;
  readonly col: string;
  readonly tint: number;
  readonly eye: EyeShapeId;
  readonly badge: readonly [type: 'dots' | 'dot' | 'bang' | 'q', color: string] | null;
  readonly tilt?: number;
  readonly look?: readonly [x: number, y: number];
  readonly breathes?: boolean;
  readonly bounces?: boolean;
  readonly scans?: boolean;
  readonly streams?: boolean;
  readonly listens?: boolean;
  readonly zz?: boolean;
  readonly sweat?: boolean;
}

export const CANONICAL_STATES: Record<AegisStateId, StateConfig> = {
  idle: { label: 'idle', col: '#E6E9EE', tint: 0, eye: 'pill', badge: null, breathes: true },
  working: { label: 'working', col: '#3B9EFF', tint: 0.72, eye: 'pill', badge: ['dots', '#3B9EFF'] },
  thinking: { label: 'thinking', col: '#8B5CF6', tint: 0.72, eye: 'pill', badge: ['dots', '#8B5CF6'], look: [0.55, 0.55] },
  searching: { label: 'searching', col: '#6366F1', tint: 0.72, eye: 'pill', badge: ['dots', '#6366F1'], scans: true },
  approval: { label: 'approval', col: '#F5A524', tint: 0.78, eye: 'wide', badge: ['bang', '#F5A524'], bounces: true },
  question: { label: 'question', col: '#22D3EE', tint: 0.75, eye: 'pill', badge: ['q', '#22D3EE'], tilt: 0.17 },
  error: { label: 'error', col: '#F4505E', tint: 0.78, eye: 'flat', badge: ['dot', '#F4505E'] },
  finished: { label: 'finished', col: '#34D399', tint: 0.35, eye: 'happy', badge: ['dot', '#34D399'] },
  sleeping: { label: 'sleeping', col: '#94A3B8', tint: 0.32, eye: 'closed', badge: null, breathes: true, zz: true },
  ratelimit: { label: 'ratelimit', col: '#FB923C', tint: 0.72, eye: 'tired', badge: ['dot', '#FB923C'], sweat: true },
  dizzy: { label: 'dizzy', col: '#F472B6', tint: 0.7, eye: 'spiral', badge: null },
  streaming: { label: 'streaming', col: '#10B981', tint: 0.72, eye: 'pill', badge: ['dots', '#10B981'], streams: true },
  listening: { label: 'listening', col: '#06B6D4', tint: 0.72, eye: 'pill', badge: ['dots', '#06B6D4'], listens: true },
};
