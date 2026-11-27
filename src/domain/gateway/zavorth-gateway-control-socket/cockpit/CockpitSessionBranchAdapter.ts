import crypto from 'node:crypto';
import type { CockpitDatabase } from './CockpitDatabase.js';

export type CockpitTranscriptRole = 'user' | 'assistant' | 'system' | 'tool';

export type CockpitTranscriptEntryType =
  | 'message'
  | 'leaf'
  | 'label'
  | 'branch_summary'
  | 'compaction'
  | 'reset'
  | 'custom';

export type CockpitTranscriptEntryRecord = {
  readonly id: string;
  readonly sessionKey: string;
  readonly seq: number;
  readonly parentId: string | null;
  readonly entryType: CockpitTranscriptEntryType;
  readonly role: CockpitTranscriptRole | null;
  readonly content: unknown;
  readonly targetId: string | null;
  readonly label: string | null;
  readonly createdAt: number;
};

export type CockpitSessionHeadRecord = {
  readonly sessionKey: string;
  readonly sessionId: string;
  readonly activeLeafId: string | null;
  readonly lifecycleRevision: string;
  readonly archivedAt: number | null;
  readonly lockedModelSelection: boolean;
  readonly createdAt: number;
  readonly updatedAt: number;
};

export type CockpitBranchEntry = {
  readonly id: string;
  readonly label: string;
  readonly parentEntryId: string | null;
  readonly createdAt: number;
  readonly messageCount: number;
  readonly isActive: boolean;
};

export type CockpitRewindPoint = {
  readonly id: string;
  readonly sessionKey: string;
  readonly entryId: string;
  readonly branchId: string;
  readonly label: string;
  readonly createdAt: number;
};

export type CockpitAdapterResult<T = unknown> =
  | { readonly ok: true; readonly result: T }
  | { readonly ok: false; readonly code: string; readonly message: string };

type TreeNode = {
  readonly entry: CockpitTranscriptEntryRecord;
  readonly id: string;
  readonly parentId: string | null;
  readonly isLeafControl: boolean;
  readonly index: number;
};

type ScannedTree = {
  readonly nodes: readonly TreeNode[];
  readonly byId: ReadonlyMap<string, TreeNode>;
  readonly leafId: string | null;
  readonly referencedParents: ReadonlySet<string>;
};

export interface CockpitSessionBranchAdapterDeps {
  readonly db: CockpitDatabase;
  readonly now: () => number;
  readonly sendEvent?: (type: string, payload: unknown) => void;
  readonly onActiveTranscriptChanged?: (
    sessionKey: string,
    activeMessages: CockpitTranscriptEntryRecord[],
    reason: 'branch.switch' | 'session.rewind',
  ) => void;
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return Boolean(value) && typeof value === 'object' && !Array.isArray(value);
}

function extractTextFromContent(content: unknown): string | undefined {
  if (typeof content === 'string') {
    const trimmed = content.trim();
    return trimmed || undefined;
  }
  if (Array.isArray(content)) {
    const parts: string[] = [];
    for (const block of content) {
      if (typeof block === 'string' && block.trim()) {
        parts.push(block.trim());
      } else if (isRecord(block) && block.type === 'text' && typeof block.text === 'string' && block.text.trim()) {
        parts.push(block.text.trim());
      }
    }
    if (parts.length > 0) {
      return parts.join('\n');
    }
  }
  if (isRecord(content) && typeof content.text === 'string' && content.text.trim()) {
    return content.text.trim();
  }
  return undefined;
}

function summarizeBranchLabel(node: TreeNode): string {
  if (node.entry.label?.trim()) {
    return node.entry.label.trim();
  }
  const text = extractTextFromContent(node.entry.content);
  if (text) {
    return text.length <= 48 ? text : `${text.slice(0, 45)}...`;
  }
  return `Branch (${node.id.slice(0, 12)})`;
}

/**
 * Resolves the transcript tree DAG from SQLite entries in sequence order,
 * mirroring Cockpit's append-only leaf-control navigation semantics.
 */
function scanTranscriptTree(entries: readonly CockpitTranscriptEntryRecord[]): ScannedTree {
  const nodes: TreeNode[] = [];
  const byId = new Map<string, TreeNode>();
  const referencedParents = new Set<string>();
  let leafId: string | null = null;

  const resolveCanonicalParentId = (rawParentId: string | null): string | null => {
    const seen = new Set<string>();
    let current = rawParentId;
    while (current !== null) {
      if (seen.has(current)) return current;
      const parentNode = byId.get(current);
      if (!parentNode || !parentNode.isLeafControl) {
        return current;
      }
      seen.add(current);
      current = parentNode.parentId;
    }
    return null;
  };

  for (let index = 0; index < entries.length; index += 1) {
    const entry = entries[index];
    const isLeafControl = entry.entryType === 'leaf';
    const rawParent = isLeafControl ? entry.targetId : entry.parentId;
    const resolvedParent = resolveCanonicalParentId(rawParent);

    if (isLeafControl) {
      const targetKnown = entry.targetId === null || (byId.has(entry.targetId) && !byId.get(entry.targetId)?.isLeafControl);
      const node: TreeNode = {
        entry,
        id: entry.id,
        parentId: targetKnown ? resolvedParent : rawParent,
        isLeafControl: true,
        index,
      };
      nodes.push(node);
      byId.set(node.id, node);
      if (targetKnown) {
        leafId = entry.targetId;
      }
      continue;
    }

    const node: TreeNode = {
      entry,
      id: entry.id,
      parentId: resolvedParent,
      isLeafControl: false,
      index,
    };
    nodes.push(node);
    byId.set(node.id, node);
    if (resolvedParent !== null) {
      referencedParents.add(resolvedParent);
    }
    leafId = entry.id;
  }

  return { nodes, byId, leafId, referencedParents };
}

function selectActivePathNodes(tree: ScannedTree, targetLeafId: string | null): TreeNode[] {
  const pathNodes: TreeNode[] = [];
  const seen = new Set<string>();
  let currentId = targetLeafId;
  while (currentId) {
    if (seen.has(currentId)) {
      return [];
    }
    seen.add(currentId);
    const node = tree.byId.get(currentId);
    if (!node) break;
    if (!node.isLeafControl) {
      pathNodes.push(node);
    }
    currentId = node.parentId;
  }
  return pathNodes.reverse();
}

function selectBranchTipNodes(tree: ScannedTree): TreeNode[] {
  return tree.nodes.filter(
    (node) => !node.isLeafControl && (node.id === tree.leafId || !tree.referencedParents.has(node.id)),
  );
}

/**
 * Canonical SQLite-backed transcript tree, rewind, fork, and branch adapter.
 */
export class CockpitSessionBranchAdapter {
  readonly #db: CockpitDatabase;
  readonly #now: () => number;
  readonly #sendEvent?: (type: string, payload: unknown) => void;
  readonly #onActiveTranscriptChanged?: CockpitSessionBranchAdapterDeps['onActiveTranscriptChanged'];
  readonly #syncInProgress = new Set<string>();

  constructor(deps: CockpitSessionBranchAdapterDeps) {
    this.#db = deps.db;
    this.#now = deps.now;
    this.#sendEvent = deps.sendEvent;
    this.#onActiveTranscriptChanged = deps.onActiveTranscriptChanged;
  }

  /**
   * Synchronizes canonical session transcript messages into the SQLite DAG
   * without duplicating already-recorded entry IDs.
   */
  syncExternalMessages(
    sessionKey: string,
    messages: ReadonlyArray<{
      readonly id: string;
      readonly role: string;
      readonly content: unknown;
      readonly createdAt?: string | number | null;
    }>,
  ): void {
    const key = sessionKey.trim();
    if (!key || this.#syncInProgress.has(key)) {
      return;
    }
    this.#syncInProgress.add(key);
    try {
      this.#db.runInTransaction(() => {
        this.#db.hydrateSessionIfPresent(key, this.#now());
        let head = this.getSessionHead(key) ?? this.ensureSession(key);
        const existingRows = this.#db.db
          .prepare('SELECT id FROM cockpit_transcript_entries WHERE session_key = ?;')
          .all(key) as Array<{ id: string }>;
        const knownIds = new Set(existingRows.map((row) => String(row.id)));
        const seqRow = this.#db.db
          .prepare('SELECT COALESCE(MAX(seq), 0) AS max_seq FROM cockpit_transcript_entries WHERE session_key = ?;')
          .get(key) as { max_seq: number } | undefined;
        let nextSeq = Number(seqRow?.max_seq ?? 0);
        let activeLeafId = head.activeLeafId;

        for (const msg of messages) {
          const msgId = String(msg.id || '').trim();
          if (!msgId || knownIds.has(msgId)) {
            continue;
          }
          knownIds.add(msgId);
          nextSeq += 1;
          const role: CockpitTranscriptRole =
            msg.role === 'user' || msg.role === 'system' || msg.role === 'tool'
              ? msg.role
              : msg.role === 'toolResult'
                ? 'tool'
                : 'assistant';
          const parsedTs =
            typeof msg.createdAt === 'number'
              ? msg.createdAt
              : typeof msg.createdAt === 'string' && msg.createdAt.trim()
                ? Date.parse(msg.createdAt)
                : NaN;
          const createdAt = Number.isFinite(parsedTs) ? parsedTs : this.#now();

          this.#db.db
            .prepare(
              `INSERT INTO cockpit_transcript_entries (
                id, session_key, seq, parent_id, entry_type, role, content_json, target_id, label, created_at
              ) VALUES (?, ?, ?, ?, 'message', ?, ?, NULL, NULL, ?);`,
            )
            .run(
              msgId,
              key,
              nextSeq,
              activeLeafId,
              role,
              JSON.stringify(msg.content ?? ''),
              createdAt,
            );
          activeLeafId = msgId;
          this.#db.db
            .prepare('UPDATE cockpit_session_heads SET active_leaf_id = ?, updated_at = ? WHERE session_key = ?;')
            .run(activeLeafId, createdAt, key);
          head = { ...head, activeLeafId, updatedAt: createdAt };
        }
      });
    } finally {
      this.#syncInProgress.delete(key);
    }
  }

  /**
   * Ensures a canonical session head exists in SQLite (used by gateway session
   * lifecycle initialization and integration setups).
   */
  ensureSession(
    sessionKey: string,
    options: { archivedAt?: number | null; lockedModelSelection?: boolean } = {},
  ): CockpitSessionHeadRecord {
    const key = sessionKey.trim();
    if (!key) {
      throw new Error('sessionKey must not be empty.');
    }
    const existing = this.getSessionHead(key);
    if (existing) {
      return existing;
    }
    const nowMs = this.#now();
    const head: CockpitSessionHeadRecord = {
      sessionKey: key,
      sessionId: crypto.randomUUID(),
      activeLeafId: null,
      lifecycleRevision: crypto.randomUUID(),
      archivedAt: options.archivedAt ?? null,
      lockedModelSelection: options.lockedModelSelection ?? false,
      createdAt: nowMs,
      updatedAt: nowMs,
    };
    this.#db.db
      .prepare(
        `INSERT INTO cockpit_session_heads (
          session_key, session_id, active_leaf_id, lifecycle_revision,
          archived_at, locked_model_selection, created_at, updated_at
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?);`,
      )
      .run(
        head.sessionKey,
        head.sessionId,
        head.activeLeafId,
        head.lifecycleRevision,
        head.archivedAt,
        head.lockedModelSelection ? 1 : 0,
        head.createdAt,
        head.updatedAt,
      );
    return head;
  }

  /**
   * Appends a transcript message onto the session's current active leaf in SQLite.
   */
  appendMessage(
    sessionKey: string,
    input: {
      readonly id?: string;
      readonly role: CockpitTranscriptRole;
      readonly content: unknown;
      readonly parentId?: string | null;
      readonly label?: string | null;
      readonly createdAt?: number;
    },
  ): CockpitTranscriptEntryRecord {
    const key = sessionKey.trim();
    return this.#db.runInTransaction(() => {
      this.#db.hydrateSessionIfPresent(key, this.#now());
      const head = this.getSessionHead(key) ?? this.ensureSession(key);
      const id = input.id?.trim() || `msg-${crypto.randomUUID()}`;
      const seqRow = this.#db.db
        .prepare('SELECT COALESCE(MAX(seq), 0) + 1 AS next_seq FROM cockpit_transcript_entries WHERE session_key = ?;')
        .get(key) as { next_seq: number } | undefined;
      const seq = Number(seqRow?.next_seq ?? 1);
      const parentId = input.parentId !== undefined ? input.parentId : head.activeLeafId;
      const createdAt = input.createdAt ?? this.#now();

      this.#db.db
        .prepare(
          `INSERT INTO cockpit_transcript_entries (
            id, session_key, seq, parent_id, entry_type, role, content_json, target_id, label, created_at
          ) VALUES (?, ?, ?, ?, 'message', ?, ?, NULL, ?, ?);`,
        )
        .run(
          id,
          key,
          seq,
          parentId,
          input.role,
          JSON.stringify(input.content ?? ''),
          input.label ?? null,
          createdAt,
        );

      this.#db.db
        .prepare('UPDATE cockpit_session_heads SET active_leaf_id = ?, updated_at = ? WHERE session_key = ?;')
        .run(id, createdAt, key);

      return {
        id,
        sessionKey: key,
        seq,
        parentId,
        entryType: 'message',
        role: input.role,
        content: input.content,
        targetId: null,
        label: input.label ?? null,
        createdAt,
      };
    });
  }

  getSessionHead(sessionKey: string): CockpitSessionHeadRecord | null {
    const row = this.#db.db
      .prepare('SELECT * FROM cockpit_session_heads WHERE session_key = ?;')
      .get(sessionKey.trim()) as Record<string, unknown> | undefined;
    if (!row) return null;
    return {
      sessionKey: String(row.session_key),
      sessionId: String(row.session_id),
      activeLeafId: row.active_leaf_id === null || row.active_leaf_id === undefined ? null : String(row.active_leaf_id),
      lifecycleRevision: String(row.lifecycle_revision),
      archivedAt: row.archived_at === null || row.archived_at === undefined ? null : Number(row.archived_at),
      lockedModelSelection: Number(row.locked_model_selection) === 1,
      createdAt: Number(row.created_at),
      updatedAt: Number(row.updated_at),
    };
  }

  listTranscriptEntries(sessionKey: string): CockpitTranscriptEntryRecord[] {
    const rows = this.#db.db
      .prepare('SELECT * FROM cockpit_transcript_entries WHERE session_key = ? ORDER BY seq ASC;')
      .all(sessionKey.trim()) as unknown as Record<string, unknown>[];
    return rows.map((row) => ({
      id: String(row.id),
      sessionKey: String(row.session_key),
      seq: Number(row.seq),
      parentId: row.parent_id === null || row.parent_id === undefined ? null : String(row.parent_id),
      entryType: String(row.entry_type) as CockpitTranscriptEntryType,
      role: row.role === null || row.role === undefined ? null : (String(row.role) as CockpitTranscriptRole),
      content: JSON.parse(String(row.content_json)) as unknown,
      targetId: row.target_id === null || row.target_id === undefined ? null : String(row.target_id),
      label: row.label === null || row.label === undefined ? null : String(row.label),
      createdAt: Number(row.created_at),
    }));
  }

  getActiveMessages(sessionKey: string): CockpitTranscriptEntryRecord[] {
    const entries = this.listTranscriptEntries(sessionKey);
    const tree = scanTranscriptTree(entries);
    return selectActivePathNodes(tree, tree.leafId).map((node) => node.entry);
  }

  listRewinds(sessionKey: string): CockpitRewindPoint[] {
    const rows = this.#db.db
      .prepare('SELECT * FROM cockpit_session_rewinds WHERE session_key = ? ORDER BY created_at DESC LIMIT 50;')
      .all(sessionKey.trim()) as unknown as Record<string, unknown>[];
    return rows.map((row) => ({
      id: String(row.id),
      sessionKey: String(row.session_key),
      entryId: String(row.entry_id),
      branchId: String(row.branch_id),
      label: String(row.label),
      createdAt: Number(row.created_at),
    }));
  }

  listBranches(sessionKey: string): CockpitAdapterResult<{
    sessionKey: string;
    activeBranchId: string;
    activeLeafEntryId: string | null;
    branches: CockpitBranchEntry[];
    rewinds: CockpitRewindPoint[];
  }> {
    const key = sessionKey.trim();
    if (!key) {
      return { ok: false, code: 'invalid_params', message: 'sessionKey is required.' };
    }
    if (!this.#db.hydrateSessionIfPresent(key, this.#now())) {
      return { ok: false, code: 'session_not_found', message: `Session not found: ${key}` };
    }

    const entries = this.listTranscriptEntries(key);
    const tree = scanTranscriptTree(entries);
    const branches = this.#buildBranchesFromTree(tree);
    const rewinds = this.listRewinds(key);

    return {
      ok: true,
      result: {
        sessionKey: key,
        activeBranchId: tree.leafId ?? '',
        activeLeafEntryId: tree.leafId,
        branches,
        rewinds,
      },
    };
  }

  switchBranch(params: {
    sessionKey: string;
    targetId: string;
  }): CockpitAdapterResult<{
    ok: true;
    sessionKey: string;
    activeBranchId: string;
    activeLeafEntryId: string;
    branches: CockpitBranchEntry[];
  }> {
    const key = params.sessionKey.trim();
    const targetId = params.targetId.trim();
    if (!key || !targetId) {
      return { ok: false, code: 'invalid_params', message: 'sessionKey and branchId/leafEntryId are required.' };
    }

    const outcome = this.#db.runInTransaction((): CockpitAdapterResult<{
      ok: true;
      sessionKey: string;
      activeBranchId: string;
      activeLeafEntryId: string;
      branches: CockpitBranchEntry[];
    }> => {
      if (!this.#db.hydrateSessionIfPresent(key, this.#now())) {
        return { ok: false, code: 'session_not_found', message: `Session not found: ${key}` };
      }
      const head = this.getSessionHead(key);
      if (!head) {
        return { ok: false, code: 'session_not_found', message: `Session not found: ${key}` };
      }
      if (head.archivedAt !== null) {
        return { ok: false, code: 'session_archived', message: 'Branch switch is unavailable for archived sessions.' };
      }
      if (head.lockedModelSelection) {
        return { ok: false, code: 'model_selection_locked', message: 'Session history changes are unavailable while model selection is locked.' };
      }

      const entries = this.listTranscriptEntries(key);
      const tree = scanTranscriptTree(entries);
      const targetNode = tree.byId.get(targetId);
      if (!targetNode) {
        return { ok: false, code: 'branch_not_found', message: `Branch entry not found: ${targetId}` };
      }
      if (targetNode.isLeafControl) {
        return { ok: false, code: 'not_branch_tip', message: `Entry is not a branch tip: ${targetId}` };
      }
      const tips = selectBranchTipNodes(tree);
      if (!tips.some((tip) => tip.id === targetId)) {
        return { ok: false, code: 'not_branch_tip', message: `Entry is not a branch tip: ${targetId}` };
      }
      if (tree.leafId === targetId) {
        return { ok: false, code: 'already_active', message: `Branch is already active: ${targetId}` };
      }

      const nowMs = this.#now();
      const nextSeq = (entries.at(-1)?.seq ?? 0) + 1;
      const leafControlId = `leaf-${crypto.randomUUID()}`;
      this.#db.db
        .prepare(
          `INSERT INTO cockpit_transcript_entries (
            id, session_key, seq, parent_id, entry_type, role, content_json, target_id, label, created_at
          ) VALUES (?, ?, ?, ?, 'leaf', NULL, '{}', ?, NULL, ?);`,
        )
        .run(leafControlId, key, nextSeq, entries.at(-1)?.id ?? null, targetId, nowMs);

      const nextSessionId = crypto.randomUUID();
      this.#db.db
        .prepare('UPDATE cockpit_session_heads SET session_id = ?, active_leaf_id = ?, updated_at = ? WHERE session_key = ?;')
        .run(nextSessionId, targetId, nowMs, key);

      const nextTree = scanTranscriptTree(this.listTranscriptEntries(key));
      this.#syncOperationalMessagesActivePath(key, nextTree);
      const branches = this.#buildBranchesFromTree(nextTree);

      return {
        ok: true,
        result: {
          ok: true,
          sessionKey: key,
          activeBranchId: targetId,
          activeLeafEntryId: targetId,
          branches,
        },
      };
    });

    if (outcome.ok) {
      this.#onActiveTranscriptChanged?.(key, this.getActiveMessages(key), 'branch.switch');
      this.#sendEvent?.('session.branches.changed', {
        sessionKey: key,
        activeBranchId: outcome.result.activeBranchId,
        activeLeafEntryId: outcome.result.activeLeafEntryId,
      });
      this.#sendEvent?.('sessions.changed', {
        sessionKey: key,
        reason: 'branch-switch',
      });
    }

    return outcome;
  }

  rewindSession(params: {
    sessionKey: string;
    entryId: string;
    label?: string;
    editorText?: string;
  }): CockpitAdapterResult<{
    ok: true;
    sessionKey: string;
    rewoundToEntryId: string;
    activeBranchId: string;
    activeLeafEntryId: string | null;
    editorText?: string;
    rewindPoint: CockpitRewindPoint;
    branches: CockpitBranchEntry[];
  }> {
    const key = params.sessionKey.trim();
    const entryId = params.entryId.trim();
    if (!key || !entryId) {
      return { ok: false, code: 'invalid_params', message: 'sessionKey and entryId are required for rewind.' };
    }

    const outcome = this.#db.runInTransaction((): CockpitAdapterResult<{
      ok: true;
      sessionKey: string;
      rewoundToEntryId: string;
      activeBranchId: string;
      activeLeafEntryId: string | null;
      editorText?: string;
      rewindPoint: CockpitRewindPoint;
      branches: CockpitBranchEntry[];
    }> => {
      if (!this.#db.hydrateSessionIfPresent(key, this.#now())) {
        return { ok: false, code: 'session_not_found', message: `Session not found: ${key}` };
      }
      const head = this.getSessionHead(key);
      if (!head) {
        return { ok: false, code: 'session_not_found', message: `Session not found: ${key}` };
      }
      if (head.archivedAt !== null) {
        return { ok: false, code: 'session_archived', message: 'Rewind is unavailable for archived sessions.' };
      }
      if (head.lockedModelSelection) {
        return { ok: false, code: 'model_selection_locked', message: 'Session history changes are unavailable while model selection is locked.' };
      }

      const entries = this.listTranscriptEntries(key);
      const tree = scanTranscriptTree(entries);
      const targetNode = tree.byId.get(entryId);
      if (!targetNode) {
        return { ok: false, code: 'branch_not_found', message: `Message entry not found: ${entryId}` };
      }
      if (targetNode.entry.entryType !== 'message' || targetNode.entry.role !== 'user') {
        return { ok: false, code: 'not_user_message', message: `Entry is not a user message: ${entryId}` };
      }

      const activePath = selectActivePathNodes(tree, tree.leafId);
      const targetIndex = activePath.findIndex((node) => node.id === entryId);
      if (targetIndex < 0) {
        return { ok: false, code: 'not_on_active_path', message: `Message entry is not on the active path: ${entryId}` };
      }

      const nowMs = this.#now();
      const newLeafId = targetNode.parentId;
      const nextSeq = (entries.at(-1)?.seq ?? 0) + 1;
      const leafControlId = `leaf-${crypto.randomUUID()}`;
      const label = params.label?.trim() || `Rewind (${entryId.slice(0, 16)})`;

      this.#db.db
        .prepare(
          `INSERT INTO cockpit_transcript_entries (
            id, session_key, seq, parent_id, entry_type, role, content_json, target_id, label, created_at
          ) VALUES (?, ?, ?, ?, 'leaf', NULL, '{}', ?, ?, ?);`,
        )
        .run(leafControlId, key, nextSeq, entries.at(-1)?.id ?? null, newLeafId, label, nowMs);

      const nextSessionId = crypto.randomUUID();
      this.#db.db
        .prepare('UPDATE cockpit_session_heads SET session_id = ?, active_leaf_id = ?, updated_at = ? WHERE session_key = ?;')
        .run(nextSessionId, newLeafId, nowMs, key);

      const rewindPoint: CockpitRewindPoint = {
        id: `rw-${crypto.randomUUID().slice(0, 8)}`,
        sessionKey: key,
        entryId,
        branchId: newLeafId ?? '',
        label,
        createdAt: nowMs,
      };
      this.#db.db
        .prepare(
          `INSERT INTO cockpit_session_rewinds (id, session_key, entry_id, branch_id, label, created_at)
           VALUES (?, ?, ?, ?, ?, ?);`,
        )
        .run(rewindPoint.id, key, entryId, rewindPoint.branchId, label, nowMs);

      const nextTree = scanTranscriptTree(this.listTranscriptEntries(key));
      this.#syncOperationalMessagesActivePath(key, nextTree);
      const branches = this.#buildBranchesFromTree(nextTree);
      const editorText = params.editorText ?? extractTextFromContent(targetNode.entry.content);

      return {
        ok: true,
        result: {
          ok: true,
          sessionKey: key,
          rewoundToEntryId: entryId,
          activeBranchId: newLeafId ?? '',
          activeLeafEntryId: newLeafId,
          ...(editorText ? { editorText } : {}),
          rewindPoint,
          branches,
        },
      };
    });

    if (outcome.ok) {
      this.#onActiveTranscriptChanged?.(key, this.getActiveMessages(key), 'session.rewind');
      this.#sendEvent?.('session.rewound', {
        sessionKey: key,
        rewoundToEntryId: entryId,
        activeBranchId: outcome.result.activeBranchId,
        activeLeafEntryId: outcome.result.activeLeafEntryId,
      });
      this.#sendEvent?.('sessions.changed', {
        sessionKey: key,
        reason: 'rewind',
      });
    }

    return outcome;
  }

  forkSession(params: {
    sessionKey: string;
    entryId: string;
    targetSessionKey?: string;
    editorText?: string;
  }): CockpitAdapterResult<{
    ok: true;
    sessionKey: string;
    sourceSessionKey: string;
    editorText?: string;
    messageCount: number;
  }> {
    const key = params.sessionKey.trim();
    const entryId = params.entryId.trim();
    if (!key || !entryId) {
      return { ok: false, code: 'invalid_params', message: 'sessionKey and entryId are required for fork.' };
    }

    const outcome = this.#db.runInTransaction((): CockpitAdapterResult<{
      ok: true;
      sessionKey: string;
      sourceSessionKey: string;
      editorText?: string;
      messageCount: number;
    }> => {
      if (!this.#db.hydrateSessionIfPresent(key, this.#now())) {
        return { ok: false, code: 'session_not_found', message: `Session not found: ${key}` };
      }
      const head = this.getSessionHead(key);
      if (!head) {
        return { ok: false, code: 'session_not_found', message: `Session not found: ${key}` };
      }
      if (head.lockedModelSelection) {
        return { ok: false, code: 'model_selection_locked', message: 'Session history changes are unavailable while model selection is locked.' };
      }

      const entries = this.listTranscriptEntries(key);
      const tree = scanTranscriptTree(entries);
      const targetNode = tree.byId.get(entryId);
      if (!targetNode) {
        return { ok: false, code: 'branch_not_found', message: `Message entry not found: ${entryId}` };
      }
      if (targetNode.entry.entryType !== 'message' || targetNode.entry.role !== 'user') {
        return { ok: false, code: 'not_user_message', message: `Entry is not a user message: ${entryId}` };
      }

      const activePath = selectActivePathNodes(tree, tree.leafId);
      const targetIndex = activePath.findIndex((node) => node.id === entryId);
      if (targetIndex < 0) {
        return { ok: false, code: 'not_on_active_path', message: `Message entry is not on the active path: ${entryId}` };
      }

      const prefix = activePath.slice(0, targetIndex);
      const targetKey = params.targetSessionKey?.trim() || `${key}:fork:${crypto.randomUUID().slice(0, 8)}`;
      const nowMs = this.#now();
      const newLeafId = prefix.at(-1)?.id ?? null;

      this.#db.db
        .prepare(
          `INSERT INTO cockpit_session_heads (
            session_key, session_id, active_leaf_id, lifecycle_revision,
            archived_at, locked_model_selection, created_at, updated_at
          ) VALUES (?, ?, ?, ?, NULL, 0, ?, ?);`,
        )
        .run(targetKey, crypto.randomUUID(), newLeafId, crypto.randomUUID(), nowMs, nowMs);

      let seq = 1;
      for (const node of prefix) {
        this.#db.db
          .prepare(
            `INSERT INTO cockpit_transcript_entries (
              id, session_key, seq, parent_id, entry_type, role, content_json, target_id, label, created_at
            ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?);`,
          )
          .run(
            node.id,
            targetKey,
            seq,
            node.parentId,
            node.entry.entryType,
            node.entry.role,
            JSON.stringify(node.entry.content ?? ''),
            node.entry.targetId,
            node.entry.label,
            node.entry.createdAt,
          );
        seq += 1;
      }

      const editorText = params.editorText ?? extractTextFromContent(targetNode.entry.content);
      return {
        ok: true,
        result: {
          ok: true,
          sessionKey: targetKey,
          sourceSessionKey: key,
          ...(editorText ? { editorText } : {}),
          messageCount: prefix.length,
        },
      };
    });

    if (outcome.ok) {
      this.#sendEvent?.('sessions.changed', {
        sessionKey: outcome.result.sessionKey,
        reason: 'fork',
      });
    }

    return outcome;
  }

  #buildBranchesFromTree(tree: ScannedTree): CockpitBranchEntry[] {
    const tips = selectBranchTipNodes(tree);
    return tips.map((tip) => {
      const path = selectActivePathNodes(tree, tip.id);
      return {
        id: tip.id,
        label: summarizeBranchLabel(tip),
        parentEntryId: tip.parentId,
        createdAt: tip.entry.createdAt,
        messageCount: path.length,
        isActive: tip.id === tree.leafId,
      };
    });
  }

  #syncOperationalMessagesActivePath(sessionKey: string, tree: ScannedTree): void {
    if (!this.#db.hasTable('zavorth_messages')) return;
    const activeIds = new Set(selectActivePathNodes(tree, tree.leafId).map((node) => node.id));
    const rows = this.#db.db
      .prepare('SELECT id FROM zavorth_messages WHERE session_id = ?;')
      .all(sessionKey) as Array<{ id: string }>;
    for (const row of rows) {
      this.#db.db
        .prepare('UPDATE zavorth_messages SET active = ? WHERE id = ? AND session_id = ?;')
        .run(activeIds.has(row.id) ? 1 : 0, row.id, sessionKey);
    }
  }
}
