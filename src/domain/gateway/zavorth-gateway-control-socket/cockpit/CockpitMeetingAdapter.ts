import crypto from 'node:crypto';
import net from 'node:net';
import type { CockpitDatabase } from './CockpitDatabase.js';
import type { CockpitAdapterResult } from './CockpitSessionBranchAdapter.js';

export type MeetingBotMode = 'observe' | 'assist' | 'transcribe';
export type MeetingBotTransportKind = 'chrome' | 'chrome-node';

export type MeetingTranscriptLine = {
  readonly at: string;
  readonly speaker?: string;
  readonly text: string;
};

export type MeetingTranscriptSnapshot = {
  readonly droppedLines: number;
  readonly epoch?: string;
  readonly lines: readonly MeetingTranscriptLine[];
};

export type MeetingAudioBridgeHandle = {
  readonly type: 'command-pair' | 'node-command-pair';
  readonly provider?: string;
  readonly stop?: () => Promise<void> | void;
};

export type CockpitMeetingTransport = {
  readonly kind: MeetingBotTransportKind;
  isReady(): boolean | Promise<boolean>;
  launchSession(params: {
    readonly sessionId: string;
    readonly meetingUrl: string;
    readonly mode: MeetingBotMode;
    readonly agentId: string;
  }): Promise<{
    readonly launched: boolean;
    readonly tabId?: string;
    readonly nodeId?: string;
    readonly audioBackend?: string;
    readonly audioBridge?: MeetingAudioBridgeHandle;
    readonly note?: string;
  }>;
  leaveSession(params: {
    readonly sessionId: string;
    readonly meetingUrl: string;
    readonly tabId?: string;
    readonly nodeId?: string;
  }): Promise<{ readonly left: boolean; readonly note?: string }>;
  readTranscript?(params: {
    readonly sessionId: string;
    readonly meetingUrl: string;
    readonly tabId?: string;
    readonly nodeId?: string;
    readonly finalize?: boolean;
  }): Promise<MeetingTranscriptSnapshot>;
  refreshHealth?(params: {
    readonly sessionId: string;
    readonly meetingUrl: string;
    readonly tabId?: string;
    readonly nodeId?: string;
  }): Promise<{ readonly inCall: boolean; readonly note?: string }>;
};

export type MeetingBotSession = {
  readonly sessionId: string;
  readonly meetingUrl: string;
  readonly host: string;
  readonly title: string;
  readonly mode: MeetingBotMode;
  readonly transport: MeetingBotTransportKind;
  readonly status: 'active' | 'ended';
  readonly browserTabId?: string;
  readonly nodeId?: string;
  readonly audioBackend?: string;
  readonly browserLeft?: boolean;
  readonly notes: readonly string[];
  readonly joinedAt: number;
  readonly endedAt: number | null;
  readonly transcriptCount: number;
};

export interface CockpitMeetingAdapterDeps {
  readonly db: CockpitDatabase;
  readonly now: () => number;
  readonly sendEvent?: (type: string, payload: unknown) => void;
  readonly transport?: CockpitMeetingTransport | null;
  readonly defaultAgentId?: string;
}

function isDisallowedPrivateIp(host: string): boolean {
  const bare = host.replace(/^\[|\]$/g, '').toLowerCase();
  if (!bare) return true;
  if (
    bare === 'localhost' ||
    bare.endsWith('.localhost') ||
    bare.endsWith('.local') ||
    bare.endsWith('.internal')
  ) {
    return true;
  }
  const ipKind = net.isIP(bare);
  if (ipKind === 4) {
    const parts = bare.split('.').map((part) => Number(part));
    const [a, b] = parts;
    if (a === 10 || a === 127 || a === 0) return true;
    if (a === 100 && b >= 64 && b <= 127) return true;
    if (a === 169 && b === 254) return true;
    if (a === 172 && b >= 16 && b <= 31) return true;
    if (a === 192 && b === 168) return true;
    return false;
  }
  if (ipKind === 6) {
    if (bare === '::1' || bare === '::') return true;
    if (bare.startsWith('fc') || bare.startsWith('fd') || bare.startsWith('fe80:')) return true;
    if (bare.startsWith('::ffff:')) {
      return isDisallowedPrivateIp(bare.slice(7));
    }
  }
  return false;
}

export function validateMeetingUrl(
  rawUrl: string,
): { readonly ok: true; readonly url: URL; readonly normalizedUrl: string } | { readonly ok: false; readonly message: string } {
  let parsed: URL;
  try {
    parsed = new URL(rawUrl);
  } catch {
    return { ok: false, message: 'Invalid meeting URL.' };
  }
  if (parsed.protocol !== 'https:' && parsed.protocol !== 'http:') {
    return { ok: false, message: 'Meeting URL must use https: or http:.' };
  }
  if (parsed.username || parsed.password) {
    return { ok: false, message: 'Meeting URL must not contain embedded credentials.' };
  }
  if (isDisallowedPrivateIp(parsed.hostname)) {
    return { ok: false, message: 'Meeting URL host cannot target loopback or private network ranges.' };
  }
  const normalized = `${parsed.protocol}//${parsed.hostname.toLowerCase()}${parsed.port ? `:${parsed.port}` : ''}${parsed.pathname}`;
  return { ok: true, url: parsed, normalizedUrl: normalized };
}

function transcriptLineDedupKey(line: MeetingTranscriptLine): string {
  return crypto
    .createHash('sha256')
    .update(JSON.stringify([line.at ?? '', line.speaker ?? '', line.text]))
    .digest('hex');
}

/**
 * Canonical meeting runtime/session controller with SSRF validation,
 * serialized join/leave locking, transport readiness verification, and SQLite transcript storage.
 */
export class CockpitMeetingAdapter {
  readonly #db: CockpitDatabase;
  readonly #now: () => number;
  readonly #sendEvent?: (type: string, payload: unknown) => void;
  readonly #transport: CockpitMeetingTransport | null;
  readonly #defaultAgentId: string;
  readonly #locks = new Map<string, Promise<unknown>>();
  readonly #audioBridges = new Map<string, MeetingAudioBridgeHandle>();

  constructor(deps: CockpitMeetingAdapterDeps) {
    this.#db = deps.db;
    this.#now = deps.now;
    this.#sendEvent = deps.sendEvent;
    this.#transport = deps.transport ?? null;
    this.#defaultAgentId = deps.defaultAgentId ?? 'main';
  }

  async getStatus(): Promise<
    CockpitAdapterResult<{
      readonly runtimeReady: boolean;
      readonly transportKind: MeetingBotTransportKind | null;
      readonly activeCount: number;
      readonly totalCount: number;
      readonly activeSession: MeetingBotSession | null;
    }>
  > {
    const runtimeReady = await this.#isTransportReady();
    const sessions = this.#readAllSessions();
    const active = sessions.filter((session) => session.status === 'active');

    for (const session of active) {
      if (runtimeReady && this.#transport) {
        await this.#refreshActiveSession(session);
      }
    }

    const refreshed = this.#readAllSessions();
    const activeAfter = refreshed.filter((session) => session.status === 'active');
    return {
      ok: true,
      result: {
        runtimeReady,
        transportKind: this.#transport?.kind ?? null,
        activeCount: activeAfter.length,
        totalCount: refreshed.length,
        activeSession: activeAfter[0] ?? null,
      },
    };
  }

  listSessions(): CockpitAdapterResult<{ readonly sessions: MeetingBotSession[] }> {
    return {
      ok: true,
      result: {
        sessions: this.#readAllSessions(),
      },
    };
  }

  async joinMeeting(params: {
    readonly meetingUrl: string;
    readonly title?: string;
    readonly mode: MeetingBotMode;
  }): Promise<CockpitAdapterResult<{ readonly ok: true; readonly session: MeetingBotSession; readonly reused?: boolean }>> {
    const urlCheck = validateMeetingUrl(params.meetingUrl);
    if ('message' in urlCheck) {
      return { ok: false, code: 'ssrf_blocked', message: urlCheck.message };
    }

    const ready = await this.#isTransportReady();
    if (!this.#transport || !ready) {
      return {
        ok: false,
        code: 'meeting_runtime_unavailable',
        message: 'Meeting browser/audio transport is unavailable or not configured in this gateway runtime.',
      };
    }

    const transport = this.#transport;
    const lockKey = `${transport.kind}:${urlCheck.normalizedUrl}`;
    return this.#enqueue(lockKey, async () => {
      const existingActive = this.#readAllSessions().find(
        (candidate) =>
          candidate.status === 'active' &&
          candidate.meetingUrl.toLowerCase().startsWith(urlCheck.normalizedUrl) &&
          candidate.mode === params.mode &&
          candidate.transport === transport.kind,
      );
      if (existingActive) {
        return {
          ok: true,
          result: { ok: true, session: existingActive, reused: true },
        };
      }

      const sessionId = `meet-${crypto.randomUUID().slice(0, 8)}`;
      let launched: Awaited<ReturnType<CockpitMeetingTransport['launchSession']>>;
      try {
        launched = await transport.launchSession({
          sessionId,
          meetingUrl: urlCheck.url.toString(),
          mode: params.mode,
          agentId: this.#defaultAgentId,
        });
      } catch (error: unknown) {
        const message = error instanceof Error ? error.message : 'Meeting transport launch failed.';
        return { ok: false, code: 'meeting_join_failed', message };
      }

      if (!launched.launched) {
        return {
          ok: false,
          code: 'meeting_join_failed',
          message: launched.note || 'Meeting transport did not launch a browser/audio session.',
        };
      }

      if (launched.audioBridge) {
        this.#audioBridges.set(sessionId, launched.audioBridge);
      }

      const nowMs = this.#now();
      const notes = launched.note ? [launched.note] : [];
      const session: MeetingBotSession = {
        sessionId,
        meetingUrl: urlCheck.url.toString(),
        host: urlCheck.url.hostname,
        title: params.title?.trim() || urlCheck.url.hostname,
        mode: params.mode,
        transport: transport.kind,
        status: 'active',
        ...(launched.tabId ? { browserTabId: launched.tabId } : {}),
        ...(launched.nodeId ? { nodeId: launched.nodeId } : {}),
        ...(launched.audioBackend ? { audioBackend: launched.audioBackend } : {}),
        notes,
        joinedAt: nowMs,
        endedAt: null,
        transcriptCount: 0,
      };

      this.#db.db
        .prepare(
          `INSERT INTO cockpit_meeting_sessions (
            session_id, meeting_url, normalized_url, host, title, transport, mode, agent_id,
            status, browser_tab_id, node_id, audio_backend, browser_left, notes_json,
            joined_at, ended_at, updated_at
          ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 0, ?, ?, NULL, ?);`,
        )
        .run(
          session.sessionId,
          session.meetingUrl,
          urlCheck.normalizedUrl,
          session.host,
          session.title,
          session.transport,
          session.mode,
          this.#defaultAgentId,
          session.status,
          session.browserTabId ?? null,
          session.nodeId ?? null,
          session.audioBackend ?? null,
          JSON.stringify(session.notes),
          session.joinedAt,
          nowMs,
        );

      this.#sendEvent?.('meeting.session.updated', session);
      return { ok: true, result: { ok: true, session } };
    });
  }

  async leaveMeeting(
    sessionId: string,
  ): Promise<CockpitAdapterResult<{ readonly ok: true; readonly session: MeetingBotSession }>> {
    const cleanId = sessionId.trim();
    if (!cleanId) {
      return { ok: false, code: 'invalid_params', message: 'sessionId is required.' };
    }
    const existing = this.#readSession(cleanId);
    if (!existing) {
      return { ok: false, code: 'meeting_not_found', message: `Meeting session not found: ${cleanId}` };
    }

    const parsedUrl = validateMeetingUrl(existing.meetingUrl);
    const lockKey = parsedUrl.ok ? `${existing.transport}:${parsedUrl.normalizedUrl}` : cleanId;

    return this.#enqueue(lockKey, async () => {
      const current = this.#readSession(cleanId);
      if (!current) {
        return { ok: false, code: 'meeting_not_found', message: `Meeting session not found: ${cleanId}` };
      }

      const notes = [...current.notes];
      if (this.#transport?.readTranscript && current.status === 'active') {
        try {
          const snap = await this.#transport.readTranscript({
            sessionId: current.sessionId,
            meetingUrl: current.meetingUrl,
            tabId: current.browserTabId,
            nodeId: current.nodeId,
            finalize: true,
          });
          this.#ingestTranscriptSnapshot(current.sessionId, snap);
        } catch (error: unknown) {
          notes.push(
            `Final transcript capture failed: ${error instanceof Error ? error.message : String(error)}`,
          );
        }
      }

      const bridge = this.#audioBridges.get(cleanId);
      if (bridge) {
        this.#audioBridges.delete(cleanId);
        try {
          await bridge.stop?.();
        } catch (error: unknown) {
          notes.push(`Audio bridge stop failed: ${error instanceof Error ? error.message : String(error)}`);
        }
      }

      let browserLeft = current.browserLeft ?? false;
      if (this.#transport && current.status === 'active') {
        try {
          const leaveResult = await this.#transport.leaveSession({
            sessionId: current.sessionId,
            meetingUrl: current.meetingUrl,
            tabId: current.browserTabId,
            nodeId: current.nodeId,
          });
          browserLeft = leaveResult.left;
          if (leaveResult.note) notes.push(leaveResult.note);
        } catch (error: unknown) {
          browserLeft = false;
          notes.push(`Browser leave failed: ${error instanceof Error ? error.message : String(error)}`);
        }
      }

      const nowMs = this.#now();
      this.#db.db
        .prepare(
          `UPDATE cockpit_meeting_sessions
           SET status = 'ended', browser_left = ?, notes_json = ?, ended_at = COALESCE(ended_at, ?), updated_at = ?
           WHERE session_id = ?;`,
        )
        .run(browserLeft ? 1 : 0, JSON.stringify(notes), nowMs, nowMs, cleanId);

      const updated = this.#readSession(cleanId)!;
      this.#sendEvent?.('meeting.session.updated', updated);
      return { ok: true, result: { ok: true, session: updated } };
    });
  }

  async getTranscript(
    sessionId: string,
    sinceIndex = 0,
  ): Promise<
    CockpitAdapterResult<{
      readonly sessionId: string;
      readonly startIndex: number;
      readonly nextIndex: number;
      readonly lines: readonly MeetingTranscriptLine[];
    }>
  > {
    const cleanId = sessionId.trim();
    if (!cleanId) {
      return { ok: false, code: 'invalid_params', message: 'sessionId is required.' };
    }
    const session = this.#readSession(cleanId);
    if (!session) {
      return { ok: false, code: 'meeting_not_found', message: `Meeting session not found: ${cleanId}` };
    }
    if (session.status === 'active' && this.#transport?.readTranscript) {
      const snap = await this.#transport.readTranscript({
        sessionId: session.sessionId,
        meetingUrl: session.meetingUrl,
        tabId: session.browserTabId,
        nodeId: session.nodeId,
      });
      this.#ingestTranscriptSnapshot(session.sessionId, snap);
    }

    const rows = this.#db.db
      .prepare(
        `SELECT line_index, speaker, text, observed_at
         FROM cockpit_meeting_transcripts
         WHERE session_id = ? AND line_index >= ?
         ORDER BY line_index ASC;`,
      )
      .all(cleanId, Math.max(0, sinceIndex)) as unknown as Record<string, unknown>[];

    const lines: MeetingTranscriptLine[] = rows.map((row) => ({
      at: String(row.observed_at),
      ...(row.speaker !== null && row.speaker !== undefined ? { speaker: String(row.speaker) } : {}),
      text: String(row.text),
    }));
    const countRow = this.#db.db
      .prepare('SELECT COUNT(*) AS cnt FROM cockpit_meeting_transcripts WHERE session_id = ?;')
      .get(cleanId) as { cnt: number } | undefined;
    const total = Number(countRow?.cnt ?? 0);

    return {
      ok: true,
      result: {
        sessionId: cleanId,
        startIndex: Math.max(0, sinceIndex),
        nextIndex: total,
        lines,
      },
    };
  }

  async #isTransportReady(): Promise<boolean> {
    if (!this.#transport) return false;
    try {
      return Boolean(await this.#transport.isReady());
    } catch {
      return false;
    }
  }

  async #refreshActiveSession(session: MeetingBotSession): Promise<void> {
    if (!this.#transport) return;
    if (this.#transport.readTranscript) {
      try {
        const snap = await this.#transport.readTranscript({
          sessionId: session.sessionId,
          meetingUrl: session.meetingUrl,
          tabId: session.browserTabId,
          nodeId: session.nodeId,
        });
        this.#ingestTranscriptSnapshot(session.sessionId, snap);
      } catch {
        // Non-fatal capture error does not crash status aggregation.
      }
    }
    if (this.#transport.refreshHealth) {
      try {
        await this.#transport.refreshHealth({
          sessionId: session.sessionId,
          meetingUrl: session.meetingUrl,
          tabId: session.browserTabId,
          nodeId: session.nodeId,
        });
      } catch {
        // Non-fatal probe error keeps existing session state readable.
      }
    }
  }

  #ingestTranscriptSnapshot(sessionId: string, snapshot: MeetingTranscriptSnapshot): void {
    if (!snapshot.lines || snapshot.lines.length === 0) return;
    this.#db.runInTransaction(() => {
      const countRow = this.#db.db
        .prepare('SELECT COALESCE(MAX(line_index), -1) + 1 AS next_idx FROM cockpit_meeting_transcripts WHERE session_id = ?;')
        .get(sessionId) as { next_idx: number } | undefined;
      let nextIndex = Number(countRow?.next_idx ?? 0);
      for (const line of snapshot.lines) {
        const text = line.text.trim();
        if (!text) continue;
        const observedAt = line.at || new Date(this.#now()).toISOString();
        const normalized: MeetingTranscriptLine = {
          at: observedAt,
          ...(line.speaker ? { speaker: line.speaker } : {}),
          text,
        };
        const dedupKey = transcriptLineDedupKey(normalized);
        const res = this.#db.db
          .prepare(
            `INSERT OR IGNORE INTO cockpit_meeting_transcripts (
              session_id, line_index, speaker, text, observed_at, source_epoch, dedup_key
            ) VALUES (?, ?, ?, ?, ?, ?, ?);`,
          )
          .run(
            sessionId,
            nextIndex,
            normalized.speaker ?? null,
            normalized.text,
            normalized.at,
            snapshot.epoch ?? null,
            dedupKey,
          );
        if (Number(res.changes) > 0) {
          nextIndex += 1;
        }
      }
    });
  }

  #readAllSessions(): MeetingBotSession[] {
    const rows = this.#db.db
      .prepare('SELECT * FROM cockpit_meeting_sessions ORDER BY joined_at DESC LIMIT 100;')
      .all() as unknown as Record<string, unknown>[];
    return rows.map((row) => this.#sessionFromRow(row));
  }

  #readSession(sessionId: string): MeetingBotSession | null {
    const row = this.#db.db
      .prepare('SELECT * FROM cockpit_meeting_sessions WHERE session_id = ?;')
      .get(sessionId) as Record<string, unknown> | undefined;
    return row ? this.#sessionFromRow(row) : null;
  }

  #sessionFromRow(row: Record<string, unknown>): MeetingBotSession {
    const countRow = this.#db.db
      .prepare('SELECT COUNT(*) AS cnt FROM cockpit_meeting_transcripts WHERE session_id = ?;')
      .get(String(row.session_id)) as { cnt: number } | undefined;
    return {
      sessionId: String(row.session_id),
      meetingUrl: String(row.meeting_url),
      host: String(row.host),
      title: String(row.title),
      mode: String(row.mode) as MeetingBotMode,
      transport: String(row.transport) as MeetingBotTransportKind,
      status: String(row.status) as 'active' | 'ended',
      ...(row.browser_tab_id !== null && row.browser_tab_id !== undefined
        ? { browserTabId: String(row.browser_tab_id) }
        : {}),
      ...(row.node_id !== null && row.node_id !== undefined ? { nodeId: String(row.node_id) } : {}),
      ...(row.audio_backend !== null && row.audio_backend !== undefined
        ? { audioBackend: String(row.audio_backend) }
        : {}),
      browserLeft: Number(row.browser_left) === 1,
      notes: JSON.parse(String(row.notes_json)) as string[],
      joinedAt: Number(row.joined_at),
      endedAt:
        row.ended_at === null || row.ended_at === undefined ? null : Number(row.ended_at),
      transcriptCount: Number(countRow?.cnt ?? 0),
    };
  }

  async #enqueue<T>(key: string, task: () => Promise<T>): Promise<T> {
    const previous = this.#locks.get(key) ?? Promise.resolve();
    const run = previous.then(task, task);
    const settled = run.then(
      () => undefined,
      () => undefined,
    );
    this.#locks.set(key, settled);
    try {
      return await run;
    } finally {
      if (this.#locks.get(key) === settled) {
        this.#locks.delete(key);
      }
    }
  }
}
