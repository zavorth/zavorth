import crypto from 'node:crypto';
import type { CockpitDatabase } from './CockpitDatabase.js';
import type { CockpitAdapterResult } from './CockpitSessionBranchAdapter.js';

export type WorkboardItemStatus = 'todo' | 'in_progress' | 'done' | 'archived';
export type WorkboardItemPriority = 'low' | 'medium' | 'high';
export type WorkboardGrantState = 'none' | 'pending' | 'granted' | 'rejected';

export type WorkboardItem = {
  readonly id: string;
  readonly title: string;
  readonly status: WorkboardItemStatus;
  readonly priority: WorkboardItemPriority;
  readonly assignee?: string;
  readonly updatedAt: number;
};

export type WorkboardSnapshot = {
  readonly sessionKey: string;
  readonly title: string;
  readonly revision: number;
  readonly grantState: WorkboardGrantState;
  readonly declaredActions: readonly string[];
  readonly updatedAt: number;
  readonly items: WorkboardItem[];
};

export type WorkboardUpdateOp =
  | { readonly type: 'set_title'; readonly title: string }
  | { readonly type: 'remove'; readonly itemId: string }
  | { readonly type: 'move'; readonly itemId: string; readonly status: WorkboardItemStatus }
  | {
      readonly type: 'upsert';
      readonly item: {
        readonly id?: string;
        readonly title: string;
        readonly status: WorkboardItemStatus;
        readonly priority: WorkboardItemPriority;
        readonly assignee?: string;
      };
    }
  | { readonly type: 'declare_actions'; readonly actions: readonly string[] };

export interface CockpitWorkboardAdapterDeps {
  readonly db: CockpitDatabase;
  readonly now: () => number;
  readonly sendEvent?: (type: string, payload: unknown) => void;
  readonly resolveSessionExists?: (sessionKey: string) => boolean;
  readonly executeDeclaredAction?: (input: {
    readonly sessionKey: string;
    readonly action: string;
    readonly itemId?: string;
    readonly params: Record<string, unknown>;
  }) => Promise<{ readonly ok: boolean; readonly message?: string; readonly data?: unknown }>;
}

const BUILTIN_ITEM_ACTIONS: Readonly<Record<string, WorkboardItemStatus>> = {
  complete: 'done',
  reopen: 'todo',
  start: 'in_progress',
  archive: 'archived',
};

const MAX_ACTION_PARAMS_BYTES = 8 * 1024;

/**
 * Canonical SQLite-backed workboard adapter bound to session identity,
 * supporting optimistic revision conflict detection and declared action capability grants.
 */
export class CockpitWorkboardAdapter {
  readonly #db: CockpitDatabase;
  readonly #now: () => number;
  readonly #sendEvent?: (type: string, payload: unknown) => void;
  readonly #resolveSessionExists?: (sessionKey: string) => boolean;
  readonly #executeDeclaredAction?: CockpitWorkboardAdapterDeps['executeDeclaredAction'];

  constructor(deps: CockpitWorkboardAdapterDeps) {
    this.#db = deps.db;
    this.#now = deps.now;
    this.#sendEvent = deps.sendEvent;
    this.#resolveSessionExists = deps.resolveSessionExists;
    this.#executeDeclaredAction = deps.executeDeclaredAction;
  }

  getBoard(sessionKey: string): CockpitAdapterResult<WorkboardSnapshot> {
    const key = sessionKey.trim();
    if (!key) {
      return { ok: false, code: 'invalid_params', message: 'sessionKey is required.' };
    }
    if (!this.#sessionExists(key)) {
      return { ok: false, code: 'session_not_found', message: `Session not found: ${key}` };
    }
    const snapshot = this.#db.runInTransaction(() => this.#ensureBoardRow(key));
    return { ok: true, result: snapshot };
  }

  updateBoard(params: {
    readonly sessionKey: string;
    readonly title?: string;
    readonly expectedRevision?: number;
    readonly ops?: readonly WorkboardUpdateOp[];
  }): CockpitAdapterResult<WorkboardSnapshot> {
    const key = params.sessionKey.trim();
    if (!key) {
      return { ok: false, code: 'invalid_params', message: 'sessionKey is required.' };
    }
    if (!this.#sessionExists(key)) {
      return { ok: false, code: 'session_not_found', message: `Session not found: ${key}` };
    }

    const outcome = this.#db.runInTransaction((): CockpitAdapterResult<WorkboardSnapshot> => {
      const current = this.#ensureBoardRow(key);
      if (params.expectedRevision !== undefined && current.revision !== params.expectedRevision) {
        return {
          ok: false,
          code: 'revision_conflict',
          message: `Workboard revision conflict: expected ${params.expectedRevision}, current is ${current.revision}.`,
        };
      }

      const nowMs = this.#now();
      let title = params.title ?? current.title;
      let items = [...current.items];
      let declaredActions = [...current.declaredActions];
      let grantState = current.grantState;

      for (const op of params.ops ?? []) {
        if (op.type === 'set_title') {
          title = op.title;
        } else if (op.type === 'remove') {
          const prevLen = items.length;
          items = items.filter((item) => item.id !== op.itemId);
          if (items.length === prevLen) {
            return { ok: false, code: 'item_not_found', message: `Workboard item not found: ${op.itemId}` };
          }
        } else if (op.type === 'move') {
          const exists = items.some((item) => item.id === op.itemId);
          if (!exists) {
            return { ok: false, code: 'item_not_found', message: `Workboard item not found: ${op.itemId}` };
          }
          items = items.map((item) =>
            item.id === op.itemId ? { ...item, status: op.status, updatedAt: nowMs } : item,
          );
        } else if (op.type === 'upsert') {
          const itemId = op.item.id?.trim() || `wb-${crypto.randomUUID().slice(0, 8)}`;
          const nextItem: WorkboardItem = {
            id: itemId,
            title: op.item.title,
            status: op.item.status,
            priority: op.item.priority,
            ...(op.item.assignee ? { assignee: op.item.assignee } : {}),
            updatedAt: nowMs,
          };
          const index = items.findIndex((existing) => existing.id === itemId);
          if (index >= 0) {
            items[index] = nextItem;
          } else {
            items.push(nextItem);
          }
        } else if (op.type === 'declare_actions') {
          const normalized = [...new Set(op.actions.map((a) => a.trim()).filter(Boolean))].sort();
          const grantedSet = new Set(declaredActions);
          const subset = normalized.every((a) => grantedSet.has(a));
          declaredActions = normalized;
          if (normalized.length === 0) {
            grantState = 'none';
          } else if (!(grantState === 'granted' && subset)) {
            grantState = 'pending';
          }
        }
      }

      const nextRevision = current.revision + 1;
      const nextSnapshot: WorkboardSnapshot = {
        sessionKey: key,
        title,
        revision: nextRevision,
        grantState,
        declaredActions,
        updatedAt: nowMs,
        items,
      };
      this.#persistBoardSnapshot(nextSnapshot);
      return { ok: true, result: nextSnapshot };
    });

    if (outcome.ok) {
      this.#emitBoardEvents(key, outcome.result.revision);
    }
    return outcome;
  }

  async runAction(params: {
    readonly sessionKey: string;
    readonly action: string;
    readonly itemId?: string;
    readonly expectedRevision?: number;
    readonly decision?: 'granted' | 'rejected';
    readonly actionParams?: Record<string, unknown>;
  }): Promise<
    CockpitAdapterResult<{
      readonly ok: true;
      readonly action: string;
      readonly board: WorkboardSnapshot;
      readonly data?: unknown;
    }>
  > {
    const key = params.sessionKey.trim();
    const action = params.action.trim();
    if (!key || !action) {
      return { ok: false, code: 'invalid_params', message: 'sessionKey and action are required.' };
    }
    if (!this.#sessionExists(key)) {
      return { ok: false, code: 'session_not_found', message: `Session not found: ${key}` };
    }

    const actionParams = params.actionParams ?? {};
    if (Buffer.byteLength(JSON.stringify(actionParams), 'utf8') > MAX_ACTION_PARAMS_BYTES) {
      return {
        ok: false,
        code: 'invalid_operation',
        message: `Board action params exceed ${MAX_ACTION_PARAMS_BYTES} UTF-8 bytes.`,
      };
    }

    if (action === 'grant' || action === 'reject') {
      const decision: WorkboardGrantState =
        params.decision ?? (action === 'grant' ? 'granted' : 'rejected');
      const grantedOutcome = this.#db.runInTransaction((): CockpitAdapterResult<WorkboardSnapshot> => {
        const current = this.#ensureBoardRow(key);
        if (params.expectedRevision !== undefined && current.revision !== params.expectedRevision) {
          return {
            ok: false,
            code: 'revision_conflict',
            message: `Workboard revision conflict: expected ${params.expectedRevision}, current is ${current.revision}.`,
          };
        }
        const nextSnapshot: WorkboardSnapshot = {
          ...current,
          grantState: decision,
          revision: current.revision + 1,
          updatedAt: this.#now(),
        };
        this.#persistBoardSnapshot(nextSnapshot);
        return { ok: true, result: nextSnapshot };
      });
      if ('code' in grantedOutcome) return grantedOutcome;
      this.#emitBoardEvents(key, grantedOutcome.result.revision, action);
      return { ok: true, result: { ok: true, action, board: grantedOutcome.result } };
    }

    const builtinStatus = BUILTIN_ITEM_ACTIONS[action];
    if (builtinStatus) {
      const targetId = params.itemId?.trim();
      if (!targetId) {
        return { ok: false, code: 'invalid_params', message: `Action "${action}" requires itemId.` };
      }
      const itemOutcome = this.#db.runInTransaction((): CockpitAdapterResult<WorkboardSnapshot> => {
        const current = this.#ensureBoardRow(key);
        if (params.expectedRevision !== undefined && current.revision !== params.expectedRevision) {
          return {
            ok: false,
            code: 'revision_conflict',
            message: `Workboard revision conflict: expected ${params.expectedRevision}, current is ${current.revision}.`,
          };
        }
        const idx = current.items.findIndex((item) => item.id === targetId);
        if (idx < 0) {
          return { ok: false, code: 'item_not_found', message: `Workboard item not found: ${targetId}` };
        }
        const nowMs = this.#now();
        const items = current.items.map((item) =>
          item.id === targetId ? { ...item, status: builtinStatus, updatedAt: nowMs } : item,
        );
        const nextSnapshot: WorkboardSnapshot = {
          ...current,
          revision: current.revision + 1,
          updatedAt: nowMs,
          items,
        };
        this.#persistBoardSnapshot(nextSnapshot);
        return { ok: true, result: nextSnapshot };
      });
      if ('code' in itemOutcome) return itemOutcome;
      this.#emitBoardEvents(key, itemOutcome.result.revision, action);
      return { ok: true, result: { ok: true, action, board: itemOutcome.result } };
    }

    // Custom/privileged board actions require explicit capability declaration AND grant.
    const snapshot = this.#db.runInTransaction(() => this.#ensureBoardRow(key));
    if (params.expectedRevision !== undefined && snapshot.revision !== params.expectedRevision) {
      return {
        ok: false,
        code: 'revision_conflict',
        message: `Workboard revision conflict: expected ${params.expectedRevision}, current is ${snapshot.revision}.`,
      };
    }
    if (snapshot.grantState !== 'granted' || !snapshot.declaredActions.includes(action)) {
      return {
        ok: false,
        code: 'capability_not_granted',
        message: `Board action capability is not declared and granted: ${action}`,
      };
    }
    if (!this.#executeDeclaredAction) {
      return {
        ok: false,
        code: 'action_executor_unavailable',
        message: `No board action executor is configured for declared action: ${action}`,
      };
    }

    const execOutcome = await this.#executeDeclaredAction({
      sessionKey: key,
      action,
      ...(params.itemId?.trim() ? { itemId: params.itemId.trim() } : {}),
      params: actionParams,
    });
    if (!execOutcome.ok) {
      return {
        ok: false,
        code: 'action_execution_failed',
        message: execOutcome.message || `Board action failed: ${action}`,
      };
    }

    const afterOutcome = this.#db.runInTransaction((): CockpitAdapterResult<WorkboardSnapshot> => {
      const current = this.#ensureBoardRow(key);
      const nextSnapshot: WorkboardSnapshot = {
        ...current,
        revision: current.revision + 1,
        updatedAt: this.#now(),
      };
      this.#persistBoardSnapshot(nextSnapshot);
      return { ok: true, result: nextSnapshot };
    });
    if ('code' in afterOutcome) return afterOutcome;
    this.#emitBoardEvents(key, afterOutcome.result.revision, action);
    return {
      ok: true,
      result: {
        ok: true,
        action,
        board: afterOutcome.result,
        ...(execOutcome.data !== undefined ? { data: execOutcome.data } : {}),
      },
    };
  }

  #sessionExists(sessionKey: string): boolean {
    if (this.#db.hydrateSessionIfPresent(sessionKey, this.#now())) {
      return true;
    }
    return this.#resolveSessionExists ? this.#resolveSessionExists(sessionKey) : false;
  }

  #ensureBoardRow(sessionKey: string): WorkboardSnapshot {
    const existing = this.#readBoardSnapshot(sessionKey);
    if (existing) {
      return existing;
    }
    const nowMs = this.#now();
    const initial: WorkboardSnapshot = {
      sessionKey,
      title: 'Session Workboard',
      revision: 1,
      grantState: 'none',
      declaredActions: [],
      updatedAt: nowMs,
      items: [],
    };
    this.#db.db
      .prepare(
        `INSERT INTO cockpit_workboards (
          session_key, title, revision, declared_actions_json, grant_state, updated_at
        ) VALUES (?, ?, ?, '[]', 'none', ?);`,
      )
      .run(initial.sessionKey, initial.title, initial.revision, initial.updatedAt);
    return initial;
  }

  #readBoardSnapshot(sessionKey: string): WorkboardSnapshot | null {
    const row = this.#db.db
      .prepare('SELECT * FROM cockpit_workboards WHERE session_key = ?;')
      .get(sessionKey) as Record<string, unknown> | undefined;
    if (!row) return null;

    const itemRows = this.#db.db
      .prepare('SELECT * FROM cockpit_workboard_items WHERE session_key = ? ORDER BY position ASC;')
      .all(sessionKey) as unknown as Record<string, unknown>[];

    return {
      sessionKey: String(row.session_key),
      title: String(row.title),
      revision: Number(row.revision),
      grantState: String(row.grant_state) as WorkboardGrantState,
      declaredActions: JSON.parse(String(row.declared_actions_json)) as string[],
      updatedAt: Number(row.updated_at),
      items: itemRows.map((item) => ({
        id: String(item.id),
        title: String(item.title),
        status: String(item.status) as WorkboardItemStatus,
        priority: String(item.priority) as WorkboardItemPriority,
        ...(item.assignee !== null && item.assignee !== undefined ? { assignee: String(item.assignee) } : {}),
        updatedAt: Number(item.updated_at),
      })),
    };
  }

  #persistBoardSnapshot(snapshot: WorkboardSnapshot): void {
    this.#db.db
      .prepare(
        `INSERT INTO cockpit_workboards (
          session_key, title, revision, declared_actions_json, grant_state, updated_at
        ) VALUES (?, ?, ?, ?, ?, ?)
        ON CONFLICT (session_key) DO UPDATE SET
          title = excluded.title,
          revision = excluded.revision,
          declared_actions_json = excluded.declared_actions_json,
          grant_state = excluded.grant_state,
          updated_at = excluded.updated_at;`,
      )
      .run(
        snapshot.sessionKey,
        snapshot.title,
        snapshot.revision,
        JSON.stringify(snapshot.declaredActions),
        snapshot.grantState,
        snapshot.updatedAt,
      );

    this.#db.db.prepare('DELETE FROM cockpit_workboard_items WHERE session_key = ?;').run(snapshot.sessionKey);
    for (let index = 0; index < snapshot.items.length; index += 1) {
      const item = snapshot.items[index];
      this.#db.db
        .prepare(
          `INSERT INTO cockpit_workboard_items (
            id, session_key, title, status, priority, assignee, position, updated_at
          ) VALUES (?, ?, ?, ?, ?, ?, ?, ?);`,
        )
        .run(
          item.id,
          snapshot.sessionKey,
          item.title,
          item.status,
          item.priority,
          item.assignee ?? null,
          index,
          item.updatedAt,
        );
    }
  }

  #emitBoardEvents(sessionKey: string, revision: number, action?: string): void {
    this.#sendEvent?.('board.changed', {
      sessionKey,
      revision,
      ...(action ? { action } : {}),
    });
    this.#sendEvent?.('sessions.changed', {
      sessionKey,
      reason: 'board',
    });
  }
}
