/**
 * The provenance evidence that justifies a durable memory.
 *
 * A memory without evidence is refused. The citation names the artifacts that
 * produced the fact, never the fact itself, so a stored citation can never
 * carry untrusted text that a later reader could replay as an instruction.
 */

import type { MemoryOriginClass } from '../../../contracts/memory/ZavorthMemoryLearningLoopContract.js';

/**
 * Where the evidence comes from. It reuses the origin vocabulary the memory
 * plane already classifies writes with, so a citation and the trust ledger
 * never disagree about who produced the fact.
 */
export type MemoryCitationOrigin = MemoryOriginClass;

export type MemoryCitation = {
  readonly origin: MemoryCitationOrigin;
  /**
   * Identifiers of the concrete artifacts that justify the memory.
   * At least one: a memory with no event proves nothing.
   */
  readonly eventIds: readonly string[];
  /**
   * Pointers to those artifacts (session, surface, file, topic).
   * At least one: evidence that cannot be located cannot be verified.
   */
  readonly references: readonly string[];
};

/**
 * The typed refusal for a memory write without complete provenance. It stays a
 * `TypeError` so every caller that already treats an invalid memory argument
 * as a type error keeps working unchanged.
 */
export class MissingMemoryCitationError extends TypeError {
  constructor(message: string) {
    super(message);
    this.name = 'MissingMemoryCitationError';
  }
}

const ORIGINS: readonly MemoryCitationOrigin[] = ['owner', 'agent', 'system', 'untrusted'];

export type MemoryCitationInput = {
  readonly origin: MemoryCitationOrigin;
  readonly eventIds: readonly (string | number | null | undefined)[];
  readonly references: readonly (string | number | null | undefined)[];
};

const normalizeList = (
  values: readonly (string | number | null | undefined)[] | null | undefined,
): string[] => (Array.isArray(values) ? values : [])
  .map((value) => String(value ?? '').trim())
  .filter((value) => value.length > 0);

/**
 * Validates a citation and returns it normalized. The refusal is explicit:
 * the caller receives a typed error naming the missing evidence.
 */
export function validateMemoryCitation(citation: MemoryCitation | null | undefined): MemoryCitation {
  if (!citation) {
    throw new MissingMemoryCitationError(
      'Memory write requires a provenance citation: the fact must name the events and references that justify it.',
    );
  }
  if (!ORIGINS.includes(citation.origin)) {
    throw new MissingMemoryCitationError(
      `Memory provenance origin "${String(citation.origin)}" is not a known origin.`,
    );
  }
  const eventIds = normalizeList(citation.eventIds);
  if (eventIds.length === 0) {
    throw new MissingMemoryCitationError(
      'Memory provenance requires at least one event id.',
    );
  }
  const references = normalizeList(citation.references);
  if (references.length === 0) {
    throw new MissingMemoryCitationError(
      'Memory provenance requires at least one reference.',
    );
  }
  return { origin: citation.origin, eventIds, references };
}

/**
 * Builds a validated citation. Call sites construct the evidence where they
 * own it, so an invalid citation fails at the origin instead of inside the
 * store.
 */
export function createMemoryCitation(input: MemoryCitationInput): MemoryCitation {
  return validateMemoryCitation({
    origin: input.origin,
    eventIds: normalizeList(input.eventIds),
    references: normalizeList(input.references),
  });
}

/**
 * The single event a receipt can name. A memory with many events still has
 * one primary event, and the receipt is written for that one.
 */
export function primaryCitationEventId(citation: MemoryCitation): string {
  return validateMemoryCitation(citation).eventIds[0];
}
