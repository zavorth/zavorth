import type {
  ChannelTransportLimits,
  ChannelTransportPreset,
  LiveEditCheckResult,
  TransportChunk,
} from '../../contracts/ChannelTransportContracts.js';
import { SafeMarkdownChunkerService } from './SafeMarkdownChunkerService.js';

const DEFAULT_UNIVERSAL_LIMITS: Readonly<ChannelTransportLimits> = {
  maxChunkLength: 3500,
  minLiveEditIntervalMs: 800,
  safeSplitMode: 'markdown_ast',
  maxBatchUpdatesPerMinute: 60,
};

const BASELINE_PLATFORM_LIMITS: Readonly<Record<string, ChannelTransportLimits>> = {
  telegram: {
    maxChunkLength: 4096,
    minLiveEditIntervalMs: 1200,
    safeSplitMode: 'markdown_ast',
    maxBatchUpdatesPerMinute: 30,
  },
  discord: {
    maxChunkLength: 2000,
    minLiveEditIntervalMs: 1000,
    safeSplitMode: 'markdown_ast',
    maxBatchUpdatesPerMinute: 45,
  },
  slack: {
    maxChunkLength: 3500,
    minLiveEditIntervalMs: 1000,
    safeSplitMode: 'markdown_ast',
    maxBatchUpdatesPerMinute: 50,
  },
  whatsapp: {
    maxChunkLength: 4000,
    minLiveEditIntervalMs: 800,
    safeSplitMode: 'markdown_ast',
    maxBatchUpdatesPerMinute: 60,
  },
  cli: {
    maxChunkLength: 8000,
    minLiveEditIntervalMs: 200,
    safeSplitMode: 'line_break',
  },
};

/**
 * Universal transport service managing outbound message chunking and
 * rate-limit backpressure across all channel platforms.
 */
export class UniversalChannelTransportService {
  private static instance: UniversalChannelTransportService | null = null;
  private readonly chunker = SafeMarkdownChunkerService.getInstance();
  private readonly channelLimits = new Map<string, ChannelTransportLimits>();
  private readonly lastDispatchTimestamps = new Map<string, number>();

  constructor() {
    for (const [channel, limits] of Object.entries(BASELINE_PLATFORM_LIMITS)) {
      this.channelLimits.set(channel.toLowerCase(), { ...limits });
    }
  }

  public static getInstance(): UniversalChannelTransportService {
    if (!UniversalChannelTransportService.instance) {
      UniversalChannelTransportService.instance = new UniversalChannelTransportService();
    }
    return UniversalChannelTransportService.instance;
  }

  public getChannelLimits(channel: string): ChannelTransportLimits {
    const key = String(channel || '').toLowerCase().trim();
    const existing = this.channelLimits.get(key);
    if (existing) {
      return { ...existing };
    }
    return { ...DEFAULT_UNIVERSAL_LIMITS };
  }

  public updateChannelLimits(channel: string, partial: Partial<ChannelTransportLimits>): void {
    const key = String(channel || '').toLowerCase().trim();
    const current = this.getChannelLimits(key);
    const updated: ChannelTransportLimits = {
      maxChunkLength: partial.maxChunkLength ?? current.maxChunkLength,
      minLiveEditIntervalMs: partial.minLiveEditIntervalMs ?? current.minLiveEditIntervalMs,
      safeSplitMode: partial.safeSplitMode ?? current.safeSplitMode,
      maxBatchUpdatesPerMinute: partial.maxBatchUpdatesPerMinute ?? current.maxBatchUpdatesPerMinute,
    };
    this.channelLimits.set(key, updated);
  }

  public applyChannelPreset(channel: string, preset: ChannelTransportPreset): void {
    const key = String(channel || '').toLowerCase().trim();
    const baseline = BASELINE_PLATFORM_LIMITS[key] || DEFAULT_UNIVERSAL_LIMITS;

    switch (preset) {
      case 'safe':
        this.updateChannelLimits(key, {
          minLiveEditIntervalMs: Math.max(1500, Math.round(baseline.minLiveEditIntervalMs * 1.25)),
          maxChunkLength: Math.min(baseline.maxChunkLength, 3800),
        });
        break;
      case 'fast':
        this.updateChannelLimits(key, {
          minLiveEditIntervalMs: Math.max(500, Math.round(baseline.minLiveEditIntervalMs * 0.65)),
        });
        break;
      case 'balanced':
      default:
        this.updateChannelLimits(key, baseline);
        break;
    }
  }

  public checkLiveEditAffordance(channel: string, targetId: string, nowMs = Date.now()): LiveEditCheckResult {
    const limits = this.getChannelLimits(channel);
    const key = `${channel.toLowerCase()}:${targetId}`;
    const lastTimestamp = this.lastDispatchTimestamps.get(key) || 0;
    const elapsed = nowMs - lastTimestamp;

    if (lastTimestamp === 0 || elapsed >= limits.minLiveEditIntervalMs) {
      return { allowed: true, retryAfterMs: 0 };
    }

    return {
      allowed: false,
      retryAfterMs: limits.minLiveEditIntervalMs - elapsed,
    };
  }

  public recordLiveEditDispatch(channel: string, targetId: string, nowMs = Date.now()): void {
    const key = `${channel.toLowerCase()}:${targetId}`;
    this.lastDispatchTimestamps.set(key, nowMs);
  }

  public prepareOutboundChunks(channel: string, text: string): TransportChunk[] {
    const limits = this.getChannelLimits(channel);
    return this.chunker.chunkMarkdown(text, limits.maxChunkLength);
  }

  public getAllLimits(): Record<string, ChannelTransportLimits> {
    const result: Record<string, ChannelTransportLimits> = {};
    for (const [k, v] of this.channelLimits.entries()) {
      result[k] = { ...v };
    }
    return result;
  }

  public restoreAllLimits(state: Record<string, ChannelTransportLimits>): void {
    this.channelLimits.clear();
    for (const [k, v] of Object.entries(state)) {
      this.channelLimits.set(k.toLowerCase(), { ...v });
    }
  }
}
