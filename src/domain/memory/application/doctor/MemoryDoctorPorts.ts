/**
 * Doctor of the memory plane — the facts it needs from the outside.
 *
 * The doctor reads the memory plane and the receipts, and it writes only
 * through these ports. Nothing here knows SQLite, files or Chroma: the
 * infrastructure implements the ports, and the doctor stays a decision
 * maker.
 */

/** One memory of the plane, as the doctor sees it. */
export type MemoryDoctorRow = {
  readonly id: number;
  readonly userId: string;
  readonly scopeId: string;
  readonly scopeIdentity: string;
  readonly scopeLabel: string;
  readonly key: string;
  readonly value: string;
  readonly category: string;
  readonly createdAt: string;
  readonly updatedAt: string;
  readonly deletedAt: string | null;
  readonly metadata: Readonly<Record<string, unknown>>;
  /** How many times the fact was served. Importance is earned, never declared. */
  readonly recallCount: number;
  /**
   * When the fact was last served (ISO). Null: it was never served.
   *
   * The collector asks how long a fact went unused, and a count alone cannot
   * answer it: the date is the only signal that dates the last use.
   */
  readonly lastRecalledAt: string | null;
};

/** The health of the scope columns and of the composite index. */
export type MemoryScopeIndexHealth = {
  /** The memory table exists. */
  readonly tableExists: boolean;
  /** The table carries the scope columns of the current schema. */
  readonly scopedColumns: boolean;
  /** The composite index that makes a scoped read fast exists. */
  readonly compositeIndex: boolean;
  /** Rows without a scope: impossible by schema, counted to prove it. */
  readonly rowsWithoutScope: number;
  readonly totalRows: number;
};

export interface MemoryDoctorDataPort {
  /** Every memory of the plane, or of one operator. */
  listMemories(input: { userId?: string | null }): Promise<readonly MemoryDoctorRow[]>;
  /**
   * Hides a memory without destroying it: the row stays and can be brought
   * back. The garbage collector only demotes, it never erases.
   */
  shadowMemory(input: { id: number; at: string }): Promise<void>;
  /** Moves a memory to another scope, keeping its history. */
  moveMemory(input: {
    id: number;
    toScopeId: string;
    toScopeIdentity: string;
    toScopeLabel: string;
    at: string;
  }): Promise<void>;
  /** The health of the scope columns and of the composite index. */
  scopeIndexHealth(): Promise<MemoryScopeIndexHealth>;
  /** Recreates the composite index when it is missing. Returns true when it exists after the call. */
  ensureScopeIndex(): Promise<boolean>;
}

/** A provenance receipt, as the doctor sees it. */
export type MemoryReceiptRecord = {
  readonly memoryId: string;
  /** The scope the receipt proves the memory belongs to. */
  readonly scopeId: string | null;
  readonly sessionId: string | null;
  readonly confidence: number | null;
  readonly references: readonly string[];
};

export interface MemoryReceiptPort {
  /** The receipt of one memory, or null when it has none. */
  findReceipt(input: { memoryId: string }): Promise<MemoryReceiptRecord | null>;
  /** Writes the receipt of a memory that was written without one. */
  writeReceipt(input: {
    memoryId: string;
    userId: string;
    key: string;
    value: string;
    category: string;
    scopeId: string;
    sessionId?: string | null;
    confidence?: number | null;
  }): Promise<void>;
}

/** The evidence the doctor needs to tell a project fact from a personal one. */
export interface MemoryDoctorEvidencePort {
  /**
   * Where the project of a scope lives.
   *
   * It answers null when the facts are known and the project is gone (a
   * folder that moved), and throws when the facts cannot be reached (the
   * gateway is offline). The doctor never turns "I could not ask" into "the
   * project is gone".
   */
  projectRootFor(input: { scopeId: string }): Promise<string | null>;
  /** The entities a text is bound to, inside a scope. */
  boundEntitiesFor(input: {
    scopeId: string;
    projectRoot: string | null;
    text: string;
  }): Promise<readonly { id: string; kind: 'structural' | 'graph' }[]>;
  /**
   * The projects of the profile, as the authority over projects reports them.
   *
   * The doctor needs the whole list to review the shared scope: a fact of a
   * project the plane has never held a fact for is still that project's fact.
   *
   * It throws when the authority cannot be reached. The question of ownership
   * is then unknown, and the doctor reports the check as skipped instead of
   * healthy.
   */
  projectsForProfile(
    profileId: string,
  ): Promise<readonly { projectId: string; rootPath: string | null }[]>;
}

/** The collections the vector vault holds, one per scope. */
export interface MnemosScopeCatalogPort {
  collections(): Promise<readonly { scopeId: string; collection: string; documents: number }[]>;
}
