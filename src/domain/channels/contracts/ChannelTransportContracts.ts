/**
 * Channel transport contracts for universal, cross-surface message delivery,
 * backpressure throttling, and AST-aware markdown chunking.
 *
 * Adheres to Clean Architecture, strict typing, zero vendor lock-in, and English-first guidelines.
 */

export type SafeSplitMode = 'markdown_ast' | 'line_break' | 'character';

export type ChannelTransportPreset = 'safe' | 'balanced' | 'fast';

export interface ChannelTransportLimits {
  readonly maxChunkLength: number;
  readonly minLiveEditIntervalMs: number;
  readonly safeSplitMode: SafeSplitMode;
  readonly maxBatchUpdatesPerMinute?: number;
}

export interface TransportChunk {
  readonly text: string;
  readonly chunkIndex: number;
  readonly totalChunks: number;
  readonly isFinal: boolean;
  readonly openFenceLanguage?: string;
}

export interface LiveEditCheckResult {
  readonly allowed: boolean;
  readonly retryAfterMs: number;
}

export interface ChannelTransportRegistryState {
  readonly channels: Record<string, ChannelTransportLimits>;
}
