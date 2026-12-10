import { createHash } from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { countTokens } from '../../../../../utils/tokenCounter.js';
import { logger } from '../../../../../logger.js';

export interface UsageAnchorRecord {
  readonly sessionId: string;
  readonly messageCount: number;
  readonly contentFingerprint: string;
  readonly promptTokens: number;
  readonly completionTokens: number;
  readonly reasoningTokens: number;
  readonly recordedAtIso: string;
}

export interface LearnedImageCostEntry {
  readonly tokensPerImage: number;
  readonly samples: number;
  readonly updatedAtIso: string;
}

const DEFAULT_FALLBACK_IMAGE_TOKENS = 1000;
const EMA_ALPHA = 0.35;

/**
 * Tracks provider-reported token usage anchors per session and adaptively learns
 * per-image token cost by `model@host` from real API prompt token residuals.
 */
export class SessionUsageAnchorService {
  private readonly anchors = new Map<string, UsageAnchorRecord>();
  private readonly learnedImageCosts = new Map<string, LearnedImageCostEntry>();
  private readonly cacheFilePath: string | null;

  constructor(options?: { readonly imageCostCachePath?: string }) {
    this.cacheFilePath = options?.imageCostCachePath ?? null;
    this.loadImageCostsFromDisk();
  }

  public computeFingerprint(messages: readonly { readonly role: string; readonly content: string }[]): string {
    const hash = createHash('sha256');
    for (const msg of messages) {
      hash.update(msg.role);
      hash.update('\0');
      hash.update(msg.content);
      hash.update('\n');
    }
    return hash.digest('hex').slice(0, 16);
  }

  public recordProviderUsage(input: {
    readonly sessionId: string;
    readonly messages: readonly { readonly role: string; readonly content: string }[];
    readonly promptTokens: number;
    readonly completionTokens: number;
    readonly reasoningTokens?: number;
    readonly now?: () => Date;
  }): UsageAnchorRecord {
    const record: UsageAnchorRecord = {
      sessionId: input.sessionId,
      messageCount: input.messages.length,
      contentFingerprint: this.computeFingerprint(input.messages),
      promptTokens: Math.max(0, Math.round(input.promptTokens)),
      completionTokens: Math.max(0, Math.round(input.completionTokens)),
      reasoningTokens: Math.max(0, Math.round(input.reasoningTokens ?? 0)),
      recordedAtIso: (input.now ?? (() => new Date()))().toISOString(),
    };
    this.anchors.set(input.sessionId, record);
    return record;
  }

  public getAnchor(sessionId: string): UsageAnchorRecord | null {
    return this.anchors.get(sessionId) ?? null;
  }

  /**
   * Estimates current context tokens anchored to the last real provider prompt_tokens,
   * adding only newly appended messages since the anchor.
   */
  public estimateAnchoredContextTokens(
    sessionId: string,
    currentMessages: readonly { readonly role: string; readonly content: string }[],
  ): { readonly tokens: number; readonly anchored: boolean } {
    const anchor = this.anchors.get(sessionId);
    if (!anchor || currentMessages.length < anchor.messageCount) {
      const rough = currentMessages.reduce((acc, m) => acc + countTokens(m.content) + 4, 0);
      return { tokens: rough, anchored: false };
    }

    const prefixSlice = currentMessages.slice(0, anchor.messageCount);
    if (this.computeFingerprint(prefixSlice) !== anchor.contentFingerprint) {
      const rough = currentMessages.reduce((acc, m) => acc + countTokens(m.content) + 4, 0);
      return { tokens: rough, anchored: false };
    }

    const deltaMessages = currentMessages.slice(anchor.messageCount);
    const deltaTokens = deltaMessages.reduce((acc, m) => acc + countTokens(m.content) + 4, 0);
    return {
      tokens: anchor.promptTokens + anchor.completionTokens + deltaTokens,
      anchored: true,
    };
  }

  /** Defers preflight compaction by one request when unanchored so real usage can be observed. */
  public shouldDeferPreflightToRealUsage(sessionId: string): boolean {
    return !this.anchors.has(sessionId);
  }

  /**
   * Learns per-image token cost for `model@host` from the residual between actual provider
   * prompt_tokens and estimated text-only tokens.
   */
  public learnImageTokenCost(input: {
    readonly modelKey: string;
    readonly actualPromptTokens: number;
    readonly estimatedTextTokens: number;
    readonly imageCount: number;
    readonly now?: () => Date;
  }): LearnedImageCostEntry | null {
    if (input.imageCount <= 0) return null;
    const residual = input.actualPromptTokens - input.estimatedTextTokens;
    if (residual <= 0) return null;

    const observedPerImage = Math.max(64, Math.min(8192, Math.round(residual / input.imageCount)));
    const key = input.modelKey.trim().toLowerCase();
    const prev = this.learnedImageCosts.get(key);
    const nextTokens = prev
      ? Math.round(prev.tokensPerImage * (1 - EMA_ALPHA) + observedPerImage * EMA_ALPHA)
      : observedPerImage;

    const entry: LearnedImageCostEntry = {
      tokensPerImage: nextTokens,
      samples: (prev?.samples ?? 0) + 1,
      updatedAtIso: (input.now ?? (() => new Date()))().toISOString(),
    };
    this.learnedImageCosts.set(key, entry);
    this.saveImageCostsToDisk();
    return entry;
  }

  public getLearnedImageTokenCost(modelKey: string): number {
    const key = modelKey.trim().toLowerCase();
    return this.learnedImageCosts.get(key)?.tokensPerImage ?? DEFAULT_FALLBACK_IMAGE_TOKENS;
  }

  private loadImageCostsFromDisk(): void {
    if (!this.cacheFilePath || !fs.existsSync(this.cacheFilePath)) return;
    try {
      const parsed = JSON.parse(fs.readFileSync(this.cacheFilePath, 'utf8')) as Record<
        string,
        LearnedImageCostEntry
      >;
      for (const [k, v] of Object.entries(parsed)) {
        if (v && typeof v.tokensPerImage === 'number' && Number.isFinite(v.tokensPerImage)) {
          this.learnedImageCosts.set(k, v);
        }
      }
    } catch (error) { logger.debug('Ignore corrupt cache file and start clean', error); }
  }

  private saveImageCostsToDisk(): void {
    if (!this.cacheFilePath) return;
    try {
      fs.mkdirSync(path.dirname(this.cacheFilePath), { recursive: true });
      const obj: Record<string, LearnedImageCostEntry> = {};
      for (const [k, v] of this.learnedImageCosts) {
        obj[k] = v;
      }
      fs.writeFileSync(this.cacheFilePath, `${JSON.stringify(obj, null, 2)}\n`, 'utf8');
    } catch (error) { logger.debug('Non-fatal persistence failure', error); }
  }
}
