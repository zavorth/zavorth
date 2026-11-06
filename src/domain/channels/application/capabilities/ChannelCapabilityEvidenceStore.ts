/**
 * Channel Capability Evidence Store (Aditivo 1).
 *
 * Replaces static tables with an evidence-based capability registry backed by SQLite.
 * Precedence: observed > probed > declared, with TTL expiration.
 * Detects and reports capability drift when observed/probed state diverges from declared presets.
 *
 * Strictly typed (Zero any), English-First, and fail-closed.
 */

import Database from 'better-sqlite3';
import fs from 'node:fs';
import path from 'node:path';
import {
  SURFACE_AFFORDANCE_IDS,
  type SurfaceAffordanceId,
} from '../../../../contracts/surface/SurfaceAffordanceContract.js';
import { resolveChannelSurfaceOps } from '../surface-ports/ChannelSurfaceOpsResolver.js';
import { logger } from '../../../../logger.js';

export type ChannelCapabilityEvidenceSource = 'declared' | 'probed' | 'observed';

export interface ChannelCapabilityEvidenceRecord {
  readonly channelId: string;
  readonly chatId?: string | null;
  readonly affordanceId: SurfaceAffordanceId;
  readonly source: ChannelCapabilityEvidenceSource;
  readonly available: boolean;
  readonly reason?: string | null;
  readonly confidence: number;
  readonly observedAt: string;
  readonly expiresAt?: string | null;
}

export interface ResolvedChannelAffordance {
  readonly channelId: string;
  readonly chatId?: string | null;
  readonly affordanceId: SurfaceAffordanceId;
  readonly available: boolean;
  readonly source: ChannelCapabilityEvidenceSource;
  readonly confidence: number;
  readonly reason?: string | null;
  readonly driftDetected?: boolean;
  readonly driftNote?: string | null;
  readonly nextTurnHint?: string | null;
}

export interface ChannelCapabilityDegradationReceipt {
  readonly version: 'channel-capability-degradation/v1';
  readonly receiptId: string;
  readonly channelId: string;
  readonly chatId: string | null;
  readonly affordanceId: SurfaceAffordanceId;
  readonly reason: string;
  readonly errorCode?: string | null;
  readonly negativeCacheTtlMs: number;
  readonly nextTurnHint: string;
  readonly timestamp: string;
}

export interface ChannelCapabilityDriftReport {
  readonly channelId: string;
  readonly chatId?: string | null;
  readonly affordanceId: SurfaceAffordanceId;
  readonly declared: boolean;
  readonly actual: boolean;
  readonly actualSource: 'probed' | 'observed';
  readonly reason?: string | null;
  readonly timestamp: string;
}

export interface ChannelCapabilityProbeReading {
  readonly affordanceId: SurfaceAffordanceId;
  readonly available: boolean;
  readonly reason?: string | null;
  readonly confidence?: number;
}

/**
 * Read-only capability probe contributed by the layer that owns a live
 * channel client (gateway composition). The contract is strict: probes must
 * never send messages, reactions, or otherwise mutate user-visible state —
 * only read-only introspection (identity, registered commands, scopes).
 * Probes must never hardcode per-brand claims; what cannot be verified
 * stays on the declared profile and is corrected by observed evidence.
 */
export type ChannelCapabilityProbeFn = (input: {
  readonly channelId: string;
  readonly chatId: string | null;
}) => Promise<readonly ChannelCapabilityProbeReading[]>;

export const DEFAULT_PROBE_TIMEOUT_MS = 8000;
const DEFAULT_PROBE_CONFIDENCE = 0.85;

async function withProbeTimeout<T>(task: Promise<T>, timeoutMs: number): Promise<T> {
  let timer: ReturnType<typeof setTimeout> | undefined;
  try {
    return await Promise.race([
      task,
      new Promise<never>((_, reject) => {
        timer = setTimeout(() => {
          reject(new Error(`capability probe timed out after ${timeoutMs}ms`));
        }, timeoutMs);
      }),
    ]);
  } finally {
    if (timer !== undefined) {
      clearTimeout(timer);
    }
  }
}

interface RawDbRow {
  channel_id: string;
  chat_id: string;
  affordance_id: string;
  source: string;
  available: number;
  reason: string | null;
  confidence: number;
  observed_at: string;
  expires_at: string | null;
}

const DEFAULT_PROBED_TTL_MS = 24 * 60 * 60 * 1000; // 24 hours
const DEFAULT_OBSERVED_TTL_MS = 7 * 24 * 60 * 60 * 1000; // 7 days
const DEFAULT_NEGATIVE_CACHE_TTL_MS = 10 * 60 * 1000; // 10 minutes
const DEFAULT_NEGATIVE_CACHE_CONFIDENCE = 0.2;

export interface ChannelCapabilityEvidenceStoreOptions {
  readonly dbPath?: string;
  readonly now?: () => Date;
}

export class ChannelCapabilityEvidenceStore {
  private static instance: ChannelCapabilityEvidenceStore | null = null;

  private readonly db: Database.Database;
  private readonly now: () => Date;
  private readonly probes = new Map<string, ChannelCapabilityProbeFn>();

  constructor(options: ChannelCapabilityEvidenceStoreOptions = {}) {
    this.now = options.now ?? (() => new Date());
    const defaultPath = process.env.NODE_ENV === 'test' && !process.env.ZAVORTH_CAPABILITY_EVIDENCE_DB
      ? ':memory:'
      : path.join(process.cwd(), 'data', 'runtime', 'channel-capability-evidence.sqlite');
    const dbPath = options.dbPath ?? defaultPath;

    if (dbPath !== ':memory:') {
      const dir = path.dirname(dbPath);
      if (!fs.existsSync(dir)) {
        fs.mkdirSync(dir, { recursive: true });
      }
    }

    this.db = new Database(dbPath);
    this.initializeSchema();
  }

  public static getInstance(options?: ChannelCapabilityEvidenceStoreOptions): ChannelCapabilityEvidenceStore {
    if (!ChannelCapabilityEvidenceStore.instance) {
      ChannelCapabilityEvidenceStore.instance = new ChannelCapabilityEvidenceStore(options);
    }
    return ChannelCapabilityEvidenceStore.instance;
  }

  public static resetForTests(): void {
    if (ChannelCapabilityEvidenceStore.instance) {
      ChannelCapabilityEvidenceStore.instance.close();
      ChannelCapabilityEvidenceStore.instance = null;
    }
  }

  public close(): void {
    if (this.db.open) {
      this.db.close();
    }
  }

  private initializeSchema(): void {
    this.db.exec(`
      CREATE TABLE IF NOT EXISTS channel_capability_evidence (
        channel_id TEXT NOT NULL,
        chat_id TEXT NOT NULL DEFAULT '*',
        affordance_id TEXT NOT NULL,
        source TEXT NOT NULL,
        available INTEGER NOT NULL,
        reason TEXT,
        confidence REAL NOT NULL,
        observed_at TEXT NOT NULL,
        expires_at TEXT,
        PRIMARY KEY (channel_id, chat_id, affordance_id, source)
      );
      CREATE INDEX IF NOT EXISTS idx_cce_lookup ON channel_capability_evidence (channel_id, chat_id, affordance_id);
    `);

    try {
      const columns = this.db.prepare("PRAGMA table_info(channel_capability_evidence)").all() as { name: string }[];
      if (columns.length > 0 && !columns.some((c) => c.name === 'chat_id')) {
        this.db.exec(`ALTER TABLE channel_capability_evidence ADD COLUMN chat_id TEXT NOT NULL DEFAULT '*';`);
      }
    } catch {
      /* ignore if already present */
    }
  }

  /**
   * Records or updates a capability evidence record with optional chat-scoping.
   */
  public recordEvidence(record: {
    readonly channelId: string;
    readonly chatId?: string | null;
    readonly affordanceId: SurfaceAffordanceId;
    readonly source: ChannelCapabilityEvidenceSource;
    readonly available: boolean;
    readonly reason?: string | null;
    readonly confidence?: number;
    readonly ttlMs?: number | null;
  }): void {
    const channelId = record.channelId.toLowerCase().trim();
    const chatId = record.chatId ? record.chatId.trim() : '*';
    const affordanceId = record.affordanceId;
    const source = record.source;
    const available = record.available ? 1 : 0;
    const reason = record.reason ?? null;
    const nowTime = this.now();
    const observedAt = nowTime.toISOString();

    let expiresAt: string | null = null;
    if (record.ttlMs !== null) {
      const defaultTtl = record.available
        ? (source === 'observed' ? DEFAULT_OBSERVED_TTL_MS : DEFAULT_PROBED_TTL_MS)
        : DEFAULT_NEGATIVE_CACHE_TTL_MS;
      const ttl = record.ttlMs ?? defaultTtl;
      expiresAt = new Date(nowTime.getTime() + ttl).toISOString();
    }

    const defaultConfidence = record.available
      ? (source === 'observed' ? 1.0 : source === 'probed' ? 0.9 : 0.6)
      : DEFAULT_NEGATIVE_CACHE_CONFIDENCE;
    const confidence = record.confidence ?? defaultConfidence;

    const stmt = this.db.prepare(`
      INSERT INTO channel_capability_evidence (channel_id, chat_id, affordance_id, source, available, reason, confidence, observed_at, expires_at)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
      ON CONFLICT(channel_id, chat_id, affordance_id, source) DO UPDATE SET
        available = excluded.available,
        reason = excluded.reason,
        confidence = excluded.confidence,
        observed_at = excluded.observed_at,
        expires_at = excluded.expires_at
    `);

    stmt.run(channelId, chatId, affordanceId, source, available, reason, confidence, observedAt, expiresAt);
  }

  /**
   * Records an API error or degradation, demoting evidence to unavailable with a short negative TTL.
   */
  public recordFailure(
    channelId: string,
    affordanceId: SurfaceAffordanceId,
    options: {
      chatId?: string | null;
      reason?: string | null;
      errorCode?: string | null;
    } = {},
  ): ChannelCapabilityDegradationReceipt {
    const channel = channelId.toLowerCase().trim();
    const chat = options.chatId ? options.chatId.trim() : null;
    const reason = options.reason || options.errorCode || 'API execution error';
    const nextTurnHint = `${affordanceId.replace(/_/g, ' ')} unavailable in this ${chat ? 'chat' : 'channel'} (${reason}); use buttons or text fallback.`;

    this.recordEvidence({
      channelId: channel,
      chatId: chat,
      affordanceId,
      source: 'observed',
      available: false,
      confidence: DEFAULT_NEGATIVE_CACHE_CONFIDENCE,
      ttlMs: DEFAULT_NEGATIVE_CACHE_TTL_MS,
      reason,
    });

    const receipt: ChannelCapabilityDegradationReceipt = {
      version: 'channel-capability-degradation/v1',
      receiptId: `ccdr-${crypto.randomUUID().slice(0, 8)}`,
      channelId: channel,
      chatId: chat,
      affordanceId,
      reason,
      errorCode: options.errorCode ?? null,
      negativeCacheTtlMs: DEFAULT_NEGATIVE_CACHE_TTL_MS,
      nextTurnHint,
      timestamp: this.now().toISOString(),
    };

    return receipt;
  }

  /**
   * Convenience alias for recordFailure, returning a ChannelCapabilityDegradationReceipt.
   */
  public recordDegradation(input: {
    channelId: string;
    affordanceId: SurfaceAffordanceId;
    chatId?: string | null;
    reason?: string | null;
    errorCode?: string | null;
  }): ChannelCapabilityDegradationReceipt {
    return this.recordFailure(input.channelId, input.affordanceId, {
      chatId: input.chatId,
      reason: input.reason,
      errorCode: input.errorCode,
    });
  }

  /**
   * Collects active next-turn degradation hints for a channel and chat.
   */
  public getNextTurnHints(channelId: string, chatId?: string | null): string[] {
    const channel = channelId.toLowerCase().trim();
    const chat = chatId ? chatId.trim() : null;
    const nowIso = this.now().toISOString();

    const stmt = this.db.prepare(`
      SELECT channel_id, chat_id, affordance_id, source, available, reason, confidence, observed_at, expires_at
      FROM channel_capability_evidence
      WHERE channel_id = ? AND available = 0
    `);

    const rows = stmt.all(channel) as RawDbRow[];
    const validRows = rows.filter((r) => (!r.expires_at || r.expires_at > nowIso) && (!chat || r.chat_id === '*' || r.chat_id === chat));

    return validRows.map((r) =>
      `${r.affordance_id.replace(/_/g, ' ')} unavailable in this ${r.chat_id !== '*' ? 'chat' : 'channel'} (${r.reason || 'runtime failure'}); use buttons or text fallback.`,
    );
  }

  /**
   * Resolves whether an affordance is supported on a channel/chat by evaluating precedence:
   * observed (chat) > probed (chat) > declared (chat) > observed (*) > probed (*) > declared (*).
   */
  public resolveAffordance(
    channelId: string,
    affordanceId: SurfaceAffordanceId,
    chatId?: string | null,
  ): ResolvedChannelAffordance {
    const channel = channelId.toLowerCase().trim();
    const chat = chatId ? chatId.trim() : null;
    const nowIso = this.now().toISOString();

    const stmt = this.db.prepare(`
      SELECT channel_id, chat_id, affordance_id, source, available, reason, confidence, observed_at, expires_at
      FROM channel_capability_evidence
      WHERE channel_id = ? AND affordance_id = ?
    `);

    const rows = stmt.all(channel, affordanceId) as RawDbRow[];

    // Filter out expired rows
    const validRows = rows.filter((r) => !r.expires_at || r.expires_at > nowIso);

    // If chat specified, partition by chat-specific and channel-wide ('*')
    let chatRows: RawDbRow[] = [];
    if (chat && chat !== '*') {
      chatRows = validRows.filter((r) => r.chat_id === chat);
    }
    const defaultRows = validRows.filter((r) => r.chat_id === '*' || !r.chat_id);

    // Precedence: observed (chat) > probed (chat) > declared (chat) > observed (*) > probed (*) > declared (*)
    const chosenRow =
      chatRows.find((r) => r.source === 'observed') ||
      chatRows.find((r) => r.source === 'probed') ||
      chatRows.find((r) => r.source === 'declared') ||
      defaultRows.find((r) => r.source === 'observed') ||
      defaultRows.find((r) => r.source === 'probed') ||
      defaultRows.find((r) => r.source === 'declared');

    // Baseline declared support comes from declaration, in order: the adopted
    // plugin declaration (registration adoption), then a registered surface
    // profile. No static per-channel table; nothing registered fails closed.
    const declared = this.resolveDeclared(channel, affordanceId);
    const declaredSupport = declared.available;

    if (chosenRow) {
      const available = chosenRow.available === 1;
      const source = chosenRow.source as ChannelCapabilityEvidenceSource;
      let driftDetected = false;
      let driftNote: string | null = null;

      if ((source === 'observed' || source === 'probed') && available !== declaredSupport) {
        driftDetected = true;
        driftNote = `Drift detected: declared=${declaredSupport}, actual ${source}=${available}${chosenRow.reason ? ` (${chosenRow.reason})` : ''}`;
      }

      const nextTurnHint = !available
        ? `${affordanceId.replace(/_/g, ' ')} unavailable in this ${chat ? 'chat' : 'channel'} (${chosenRow.reason || source}); use buttons or text fallback.`
        : null;

      return {
        channelId: channel,
        chatId: chosenRow.chat_id !== '*' ? chosenRow.chat_id : chat,
        affordanceId,
        available,
        source,
        confidence: chosenRow.confidence,
        reason: chosenRow.reason,
        driftDetected,
        driftNote,
        nextTurnHint,
      };
    }

    return {
      channelId: channel,
      chatId: chat,
      affordanceId,
      available: declared.available,
      source: 'declared',
      confidence: declared.source === 'adopted' ? 0.6 : declared.source === 'profile' ? 0.5 : 0,
      reason: declared.reason,
      driftDetected: false,
      driftNote: null,
      nextTurnHint: null,
    };
  }

  /**
   * Scans for all active drift reports across all channels.
   */
  public listDrift(): ChannelCapabilityDriftReport[] {
    const nowIso = this.now().toISOString();
    const stmt = this.db.prepare(`
      SELECT channel_id, chat_id, affordance_id, source, available, reason, confidence, observed_at, expires_at
      FROM channel_capability_evidence
      WHERE source IN ('observed', 'probed')
    `);

    const rows = stmt.all() as RawDbRow[];
    const validRows = rows.filter((r) => !r.expires_at || r.expires_at > nowIso);
    const reports: ChannelCapabilityDriftReport[] = [];

    for (const row of validRows) {
      const affordanceId = row.affordance_id as SurfaceAffordanceId;
      const declared = this.resolveDeclaredFromProfile(row.channel_id, affordanceId);
      const actual = row.available === 1;

      if (declared !== actual) {
        reports.push({
          channelId: row.channel_id,
          chatId: row.chat_id !== '*' ? row.chat_id : null,
          affordanceId,
          declared,
          actual,
          actualSource: row.source as 'probed' | 'observed',
          reason: row.reason,
          timestamp: row.observed_at,
        });
      }
    }

    return reports;
  }

  /**
   * Registers a live, read-only capability probe for a channel. The probe is
   * contributed by the layer that owns a live channel client (gateway
   * composition), which is the only place allowed to touch the wire. Each
   * probe must only use read-only introspection and must never mutate
   * user-visible state. Returns false when replacing an existing probe.
   */
  public registerCapabilityProbe(channelId: string, probe: ChannelCapabilityProbeFn): boolean {
    const key = channelId.toLowerCase().trim();
    const replaced = this.probes.has(key);
    this.probes.set(key, probe);
    return !replaced;
  }

  public unregisterCapabilityProbe(channelId: string): boolean {
    return this.probes.delete(channelId.toLowerCase().trim());
  }

  public hasCapabilityProbe(channelId: string): boolean {
    return this.probes.has(channelId.toLowerCase().trim());
  }

  /**
   * Runs the registered live probe for a channel (when one exists) and
   * records its readings as 'probed' evidence. Affordances the probe does
   * not cover stay exactly as declared — nothing is ever asserted without
   * a live reading. Without a registered probe, every affordance resolves
   * from the declared profile with an honest reason, and nothing is written.
   * A failing or timing-out probe also writes nothing: stale or invented
   * evidence is worse than declared evidence.
   */
  public async probeChannelCapabilities(
    channel: string,
    chatId?: string | null,
    options: { timeoutMs?: number } = {},
  ): Promise<ResolvedChannelAffordance[]> {
    const channelId = channel.toLowerCase().trim();
    const chat = chatId ? String(chatId).trim() || null : null;
    const timeoutMs = options.timeoutMs ?? DEFAULT_PROBE_TIMEOUT_MS;
    const probe = this.probes.get(channelId);

    if (!probe) {
      return SURFACE_AFFORDANCE_IDS.map((affordanceId) => ({
        ...this.resolveAffordance(channelId, affordanceId, chat),
        reason: 'no live probe registered; using declared profile',
      }));
    }

    try {
      const readings = await withProbeTimeout(probe({ channelId, chatId: chat }), timeoutMs);
      for (const reading of readings) {
        if (!SURFACE_AFFORDANCE_IDS.includes(reading.affordanceId)) {
          continue;
        }
        this.recordEvidence({
          channelId,
          chatId: chat,
          affordanceId: reading.affordanceId,
          source: 'probed',
          available: reading.available,
          reason: reading.reason ?? null,
          confidence: reading.confidence ?? DEFAULT_PROBE_CONFIDENCE,
        });
      }
    } catch (err: unknown) {
      const reason = `live probe failed (${err instanceof Error ? err.message : String(err)}); using declared profile`;
      return SURFACE_AFFORDANCE_IDS.map((affordanceId) => ({
        ...this.resolveAffordance(channelId, affordanceId, chat),
        reason,
      }));
    }

    return SURFACE_AFFORDANCE_IDS.map((affordanceId) =>
      this.resolveAffordance(channelId, affordanceId, chat),
    );
  }

  private resolveDeclaredFromProfile(channelId: string, affordanceId: SurfaceAffordanceId): boolean {
    return this.resolveDeclared(channelId, affordanceId).available;
  }

  /**
   * Declared truth, in priority order: the adopted plugin declaration
   * (registration adoption writes one row per affordance), then the surface
   * profile registered by the channel plugin or surface owner. When neither
   * exists the answer is an honest, fail-closed "nobody declared this".
   */
  private resolveDeclared(
    channelId: string,
    affordanceId: SurfaceAffordanceId,
  ): { readonly available: boolean; readonly source: 'adopted' | 'profile' | 'none'; readonly reason: string } {
    const adopted = this.resolveDeclaredEvidence(channelId, affordanceId);
    if (adopted) {
      return {
        available: adopted.available === 1,
        source: 'adopted',
        reason: adopted.reason ?? 'declared by the adopted channel plugin',
      };
    }
    try {
      const ops = resolveChannelSurfaceOps();
      // Only a profile someone actually registered counts as a declaration.
      // `resolveProfileForChannel` synthesizes a default for any channel, and
      // crediting that default would answer for a channel whose owner never
      // declared anything - the exact leak the fail-closed branch below exists
      // to prevent. An adapter without the honest lookup declares nothing.
      const profile = ops.findRegisteredProfile?.(channelId) ?? null;
      if (profile) {
        return {
          available: ops.isAffordanceEnabled(profile, affordanceId),
          source: 'profile',
          reason: `declared by registered surface profile "${profile.id}"`,
        };
      }
    } catch (error: unknown) {
      logger.warn('[ChannelCapabilityEvidence] registered profile lookup failed; failing closed', {
        channelId,
        affordanceId,
        error: error instanceof Error ? error.message : String(error),
      });
    }
    return {
      available: false,
      source: 'none',
      reason: 'no channel plugin or surface owner declared this affordance (registration adoption required)',
    };
  }

  /**
   * Who declared this affordance for this channel: the adopted plugin
   * registration, a registered surface profile, or nobody.
   *
   * `resolveAffordance` reports both "the owner said no" and "no owner said
   * anything" as an unavailable declaration. A caller that renders on surfaces
   * nobody declared needs them apart - the first is a decision to respect, the
   * second is a capability question the surface profile can still answer.
   */
  public resolveDeclarationOwner(
    channelId: string,
    affordanceId: SurfaceAffordanceId,
  ): 'adopted' | 'profile' | 'none' {
    return this.resolveDeclared(channelId, affordanceId).source;
  }

  /**
   * The declared evidence row adopted at plugin registration (channel-wide
   * rows win over chat-scoped ones, mirroring the declared precedence).
   */
  private resolveDeclaredEvidence(
    channelId: string,
    affordanceId: SurfaceAffordanceId,
  ): RawDbRow | null {
    const nowIso = this.now().toISOString();
    const stmt = this.db.prepare(`
      SELECT channel_id, chat_id, affordance_id, source, available, reason, confidence, observed_at, expires_at
      FROM channel_capability_evidence
      WHERE channel_id = ? AND affordance_id = ? AND source = 'declared'
    `);
    const rows = stmt.all(channelId, affordanceId) as RawDbRow[];
    const valid = rows.filter((r) => !r.expires_at || r.expires_at > nowIso);
    return valid.find((r) => r.chat_id === '*') ?? valid[0] ?? null;
  }
}
