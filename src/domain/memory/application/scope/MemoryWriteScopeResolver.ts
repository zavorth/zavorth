/**
 * Write scope resolution — the application service that answers "where does
 * this fact belong?".
 *
 * It gathers the evidence available for the write and hands it to the domain
 * classifier. The service never decides by itself and never blocks: a port
 * that fails, a gateway that is down or a graph that knows nothing leaves the
 * write in the anchor, which is the scope that cannot leak into another
 * project.
 */

import {
  classifyMemoryWrite,
  type MemoryBoundEntity,
  type MemoryClassifierVerdict,
  type MemoryWriteDecision,
  type MemoryWriteEvidence,
} from '../../domain/scope/MemoryWriteEvidence.js';

export type { MemoryBoundEntity, MemoryClassifierVerdict };

/**
 * The evidence sources. Every method is allowed to fail: the resolver turns a
 * failure into "no evidence", never into a rejected write.
 */
export interface MemoryEvidencePort {
  /**
   * Entities the text is bound to: paths of the project (structural binding)
   * and entities the project graph reaches (graph reachability).
   */
  boundEntitiesFor(input: {
    scopeId: string;
    projectRoot: string | null;
    text: string;
  }): Promise<readonly MemoryBoundEntity[]>;
  /** Distinct anchors where this key was already written for this user. */
  distinctAnchorsFor(input: { userId: string; key: string }): Promise<number>;
  /**
   * The pluggable classifier. It answers null when it has nothing to say:
   * abstention is a valid answer and never blocks the write.
   */
  classify?(input: {
    userId: string;
    key: string;
    value: string;
    category: string;
    scopeId: string;
  }): Promise<MemoryClassifierVerdict | null>;
}

export type MemoryWriteScopeInput = {
  readonly userId: string;
  readonly key: string;
  readonly value: string;
  readonly category: string;
  /** The scope of the project the session is anchored to. */
  readonly anchorScopeId: string;
  /** The personal scope of the same profile. */
  readonly profileScopeId: string;
  /** Where the project lives on this machine, when it is known. */
  readonly projectRoot?: string | null;
};

export class MemoryWriteScopeResolver {
  constructor(private readonly evidence: MemoryEvidencePort | null = null) {}

  /**
   * The scope a write belongs to, and why. It never throws: a write is never
   * rejected because of its scope.
   */
  public async resolve(input: MemoryWriteScopeInput): Promise<MemoryWriteDecision> {
    const evidence = await this.gather(input);
    return classifyMemoryWrite(evidence);
  }

  private async gather(input: MemoryWriteScopeInput): Promise<MemoryWriteEvidence> {
    const base = {
      anchorScopeId: input.anchorScopeId,
      profileScopeId: input.profileScopeId,
      projectBoundEntities: [] as readonly string[],
      graphBoundEntities: [] as readonly string[],
      classifierVerdict: null as MemoryClassifierVerdict | null,
      distinctAnchorsOfReuse: 0,
    };

    if (!this.evidence) {
      return base;
    }

    const text = `${input.key}\n${input.value}`;
    const [entities, reuse, verdict] = await Promise.all([
      this.safely(() => this.evidence!.boundEntitiesFor({
        scopeId: input.anchorScopeId,
        projectRoot: input.projectRoot ?? null,
        text,
      }), [] as readonly MemoryBoundEntity[]),
      this.safely(() => this.evidence!.distinctAnchorsFor({
        userId: input.userId,
        key: input.key,
      }), 0),
      this.safely(
        async () => (await this.evidence!.classify?.({
          userId: input.userId,
          key: input.key,
          value: input.value,
          category: input.category,
          scopeId: input.anchorScopeId,
        })) ?? null,
        null as MemoryClassifierVerdict | null,
      ),
    ]);

    return {
      ...base,
      projectBoundEntities: entities.filter((entity) => entity.kind === 'structural').map((entity) => entity.id),
      graphBoundEntities: entities.filter((entity) => entity.kind === 'graph').map((entity) => entity.id),
      classifierVerdict: verdict,
      distinctAnchorsOfReuse: reuse,
    };
  }

  /** A failing evidence source leaves the write without that evidence. */
  private async safely<T>(read: () => Promise<T>, fallback: T): Promise<T> {
    try {
      return await read();
    } catch {
      return fallback;
    }
  }
}
