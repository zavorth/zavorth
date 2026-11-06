/**
 * The garbage collector of the memory plane — which facts the plane may
 * demote for not being used.
 *
 * The personal profile is shared by every project of the operator, so a fact
 * that stopped being useful keeps declaring itself everywhere it is read. The
 * collector takes it out of the shared scope: the fact loses priority and
 * stays recoverable, because a fact of the user is never erased by a rule.
 *
 * The rule answers one question: has this fact been used lately? A use is a
 * read that served it, or a write that re-affirmed it. A fact that was never
 * used and was written more than the grace period ago is a fact nobody needs
 * in the shared scope anymore. Everything the rule cannot date is left alone:
 * a fact the plane cannot measure is never demoted on a guess.
 */

/** How long a fact may sit unused before the plane stops sharing it. */
export const MEMORY_GC_IDLE_DAYS = 90;

/** A fact of the plane, as the collector sees it. */
export type MemoryGcFact = {
  readonly id: number;
  /** The scope the fact lives in. */
  readonly scopeId: string;
  /** The level of that scope: only the personal profile is shared. */
  readonly level: 'session' | 'anchor' | 'profile';
  readonly createdAt: string;
  readonly updatedAt: string;
  /** When the fact was last served. Null: it was never served. */
  readonly lastRecalledAt: string | null;
};

export type MemoryGcVerdict = {
  readonly id: number;
  readonly scopeId: string;
  /** True when the fact may be demoted out of the shared scope. */
  readonly stale: boolean;
  /** How many days since the fact was last used, or null when it cannot be dated. */
  readonly idleDays: number | null;
  /** How many days since the fact was written, or null when it cannot be dated. */
  readonly ageDays: number | null;
};

const oneDayMs = 24 * 60 * 60 * 1000;

/** The date a stamp stands for, or null when the stamp is not a date. */
const parseStamp = (value: string | null | undefined): Date | null => {
  if (typeof value !== 'string' || value.trim().length === 0) {
    return null;
  }
  const parsed = new Date(value);
  return Number.isNaN(parsed.getTime()) ? null : parsed;
};

/** Whole days between two dates, never negative. */
const daysBetween = (from: Date, to: Date): number =>
  Math.max(0, Math.floor((to.getTime() - from.getTime()) / oneDayMs));

/**
 * Decides which facts the plane may demote.
 *
 * A fact is demoted when it lives in the personal profile, it has been around
 * longer than the grace period, and nothing has used it for longer than the
 * grace period. A fact of a project is not the subject of this rule: it
 * belongs to the project, and the doctor decides its scope elsewhere.
 */
export const decideMemoryGarbageCollection = (
  facts: readonly MemoryGcFact[],
  now: Date,
): readonly MemoryGcVerdict[] =>
  facts.map((fact) => {
    const created = parseStamp(fact.createdAt);
    const updated = parseStamp(fact.updatedAt);
    const recalled = parseStamp(fact.lastRecalledAt);

    const ageDays = created ? daysBetween(created, now) : null;
    const lastUse = recalled && (!updated || recalled.getTime() >= updated.getTime())
      ? recalled
      : updated;
    const idleDays = lastUse ? daysBetween(lastUse, now) : null;

    const stale =
      fact.level === 'profile' &&
      ageDays !== null &&
      idleDays !== null &&
      ageDays >= MEMORY_GC_IDLE_DAYS &&
      idleDays >= MEMORY_GC_IDLE_DAYS;

    return {
      id: fact.id,
      scopeId: fact.scopeId,
      stale,
      idleDays,
      ageDays,
    };
  });
