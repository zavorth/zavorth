import crypto from 'node:crypto';
import type { CockpitDatabase } from '../cockpit/CockpitDatabase.js';
import type { CockpitAdapterResult } from '../cockpit/CockpitSessionBranchAdapter.js';
import type {
  CanonicalMeetingSetupResult,
  MeetingSetupAction,
} from '../../../meeting/MeetingSetupContract.js';
import {
  validateMeetingProviderUrl,
  type MeetingUrlPolicy,
} from '../../../meeting/MeetingProviderCatalog.js';

import type {
  MeetingAudioBridgeHandle,
  MeetingBotMode,
  MeetingBotSession,
  MeetingBotTransportKind,
  MeetingTranscriptLine,
  MeetingTranscriptSnapshot,
  MeetingTransport,
} from '../../../meeting/MeetingGatewayContract.js';
import { logger } from '../../../../logger.js';

export type {
  MeetingAudioBridgeHandle,
  MeetingBotMode,
  MeetingBotSession,
  MeetingBotTransportKind,
  MeetingTranscriptLine,
  MeetingTranscriptSnapshot,
} from '../../../meeting/MeetingGatewayContract.js';

export type MeetingControlTransport = MeetingTransport;

export interface MeetingControlAdapterDeps {
  readonly db: CockpitDatabase;
  readonly now: () => number;
  readonly sendEvent?: (type: string, payload: unknown) => void;
  readonly transport?: MeetingControlTransport | null;
  readonly defaultAgentId?: string;
  /** Explicit Meeting URL policy seam (extra allowed hosts); never a global switch. */
  readonly meetingUrlPolicy?: MeetingUrlPolicy;
}

/**
 * Unified Meeting URL policy owned by the canonical provider catalog:
 * HTTPS only, no embedded credentials, no loopback/private targets, and only
 * canonical provider hosts (plus hosts injected through the explicit policy).
 */
export function validateMeetingUrl(
  rawUrl: string,
  policy?: MeetingUrlPolicy,
): { readonly ok: true; readonly url: URL; readonly normalizedUrl: string } | { readonly ok: false; readonly message: string } {
  return validateMeetingProviderUrl(rawUrl, policy);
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
export class MeetingControlAdapter {
  readonly #db: CockpitDatabase;
  readonly #now: () => number;
  readonly #sendEvent?: (type: string, payload: unknown) => void;
  readonly #transport: MeetingControlTransport | null;
  readonly #defaultAgentId: string;
  readonly #meetingUrlPolicy: MeetingUrlPolicy | undefined;
  readonly #locks = new Map<string, Promise<unknown>>();
  readonly #audioBridges = new Map<string, MeetingAudioBridgeHandle>();

  constructor(deps: MeetingControlAdapterDeps) {
    this.#db = deps.db;
    this.#now = deps.now;
    this.#sendEvent = deps.sendEvent;
    this.#transport = deps.transport ?? null;
    this.#defaultAgentId = deps.defaultAgentId ?? 'main';
    this.#meetingUrlPolicy = deps.meetingUrlPolicy;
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

  async setupProvider(params: {
    readonly providerId: string;
    readonly action: MeetingSetupAction;
    readonly mode?: MeetingBotMode;
  }): Promise<CockpitAdapterResult<CanonicalMeetingSetupResult>> {
    if (!this.#transport?.setupProvider || !(await this.#isTransportReady())) {
      return {
        ok: false,
        code: 'meeting_runtime_unavailable',
        message: 'Meeting guided setup is unavailable because no Plugin OS Meeting adapter is ready.',
      };
    }
    try {
      return { ok: true, result: await this.#transport.setupProvider(params) };
    } catch (error: unknown) {
      return {
        ok: false,
        code: 'meeting_setup_failed',
        message: error instanceof Error ? error.message : 'Meeting guided setup failed.',
      };
    }
  }

  async joinMeeting(params: {
    readonly meetingUrl: string;
    readonly title?: string;
    readonly mode: MeetingBotMode;
  }): Promise<CockpitAdapterResult<{ readonly ok: true; readonly session: MeetingBotSession; readonly reused?: boolean }>> {
    const urlCheck = validateMeetingUrl(params.meetingUrl, this.#meetingUrlPolicy);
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
      let launched: Awaited<ReturnType<MeetingControlTransport['launchSession']>>;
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

    const parsedUrl = validateMeetingUrl(existing.meetingUrl, this.#meetingUrlPolicy);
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
          if (leaveResult.transcript) {
            this.#ingestTranscriptSnapshot(current.sessionId, leaveResult.transcript);
          }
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
      } catch (error) { logger.debug('Non-fatal capture error does not crash status aggregation.', error); }
    }
    if (this.#transport.refreshHealth) {
      try {
        const health = await this.#transport.refreshHealth({
          sessionId: session.sessionId,
          meetingUrl: session.meetingUrl,
          tabId: session.browserTabId,
          nodeId: session.nodeId,
        });
        if (!health.inCall && this.#readSession(session.sessionId)?.status === 'active') {
          await this.leaveMeeting(session.sessionId);
        }
      } catch (error) { logger.debug('Non-fatal probe error keeps existing session state readable.', error); }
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
