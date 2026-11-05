/**
 * Contract of the learning plane — the facts the agent learns, and the
 * receipts that prove how it learned them.
 *
 * The learning plane has one owner: the memory path (`user_memory`, scoped).
 * There is no second table and no second rule. A layer says how long a fact
 * lives, not where it is stored: `session` expires, `persistent` does not.
 */

/** How long a learned fact lives. The scope says where it belongs. */
export type ZavorthLearningMemoryLayer = 'session' | 'persistent';

export type ZavorthLearningMemoryRisk = 'low' | 'medium' | 'high';

export type ZavorthLearningMemoryDecision =
  | 'accepted'
  | 'accepted_session_only'
  | 'requires_review'
  | 'rejected';

export type ZavorthLearningMemoryReceipt = {
  id: string;
  generatedAt: string;
  layer: ZavorthLearningMemoryLayer;
  decision: ZavorthLearningMemoryDecision;
  risk: ZavorthLearningMemoryRisk;
  summary: string;
  reasons: string[];
  entryId: string | null;
  /**
   * The scope the write belongs to. Null only when the write never happened
   * (rejected or waiting for review): a stored fact always has one.
   */
  scopeId: string | null;
  redaction: {
    rawTranscriptPersisted: false;
    rawSecretsPersisted: false;
  };
  controls: {
    topKOnly: true;
    untrustedOnRecall: true;
    /** The recall is bound to the scope: it never reads another project. */
    scopedRecall: true;
    canForget: true;
    canCorrect: true;
  };
};

/** Trust classification of a memory entry's origin. */
export type MemoryOriginClass = 'owner' | 'agent' | 'system' | 'untrusted';

export type ZavorthLearningMemoryEntry = {
  id: string;
  layer: ZavorthLearningMemoryLayer;
  userId: string | null;
  sessionId: string | null;
  /** The scope of the fact. Never null: an unscoped fact cannot exist. */
  scopeId: string;
  /** Human-readable scope, for display only. */
  scopeLabel: string;
  key: string;
  content: string;
  source: string;
  confidence: number;
  risk: ZavorthLearningMemoryRisk;
  createdAt: string;
  updatedAt: string;
  expiresAt: string | null;
  originClass?: MemoryOriginClass;
  /**
   * How many times the fact was learned: the active row plus every version it
   * superseded. The repetition is the signal the dream sweep promotes on.
   */
  occurrences: number;
  /** The sessions the fact was learned in. */
  sessions: string[];
  /** The distinct contents the fact was learned with, newest first. */
  variants: string[];
  metadata: Record<string, unknown>;
};

export type ZavorthLearningMemorySearchResult = {
  generatedAt: string;
  query: string;
  limit: number;
  total: number;
  entries: Array<ZavorthLearningMemoryEntry & {
    score: number;
    trustBoundary: 'untrusted_memory';
  }>;
  receipt: ZavorthLearningMemoryReceipt;
};

export type ZavorthSkillMemoryCandidateAssessment = {
  generatedAt: string;
  intent: string;
  decision: 'allow_skill_candidate' | 'procedure_only' | 'reject_skill_candidate';
  scores: {
    generality: number;
    determinism: number;
    risk: ZavorthLearningMemoryRisk;
  };
  reasons: string[];
  receipt: ZavorthLearningMemoryReceipt;
};
