/**
 * The relevance gate of the read path — the service that decides which facts
 * of the shared profile may answer the current anchor.
 *
 * The read path is where a leak becomes visible to the operator, so this is
 * where the plane proves that a fact of the shared scope belongs to the
 * project of the anchor, or to no project at all. The proof is the same
 * evidence the write path uses: a path of a project mentioned in the text, or
 * a file the project graph knows. The list of projects comes from the
 * authority over projects, so a fact of a project the plane has never heard
 * of is still recognized.
 *
 * The service never throws and never blocks a read. Evidence it cannot reach
 * proves nothing, and a fact nothing proves is served as the operator's own.
 * The doctor re-homes what the gate kept out, so a fact is never lost — it is
 * only kept out of the project it does not belong to.
 */

import { parseScopeId } from '../../domain/scope/MemoryScope.js';
import { createProjectScope, canonicalScopeId } from '../../domain/scope/MemoryScope.js';
import { profileScopeId } from '../../domain/scope/MemoryScopeLadder.js';
import {
  decideMemoryRelevance,
  type MemoryRelevanceReason,
} from '../../domain/scope/MemoryRelevanceGate.js';
import type { MemoryEvidencePort } from './MemoryWriteScopeResolver.js';
import { logger } from '../../../../logger.js';

/** Where a project of the profile lives. */
export type MemoryProjectLocation = {
  readonly projectId: string;
  readonly rootPath: string | null;
};

/**
 * The projects of the profile.
 *
 * The authority over projects owns this list. A runtime without one has no
 * project directory, and the gate can then prove nothing about ownership.
 */
export interface MemoryProjectDirectoryPort {
  projectsForProfile(profileId: string): Promise<readonly MemoryProjectLocation[]>;
}

/** A fact a read offers, with the text the evidence is asked about. */
export type MemoryRelevanceCandidate = {
  /** The key of the fact inside its scope. */
  readonly key: string;
  /** The scope the fact is stored in. */
  readonly scopeId: string;
  /** The text of the fact. */
  readonly text: string;
};

/** What the gate decided about one candidate. */
export type MemoryRelevanceDecision = {
  readonly key: string;
  readonly scopeId: string;
  readonly admitted: boolean;
  readonly reason: MemoryRelevanceReason;
};

/** The gate the read path asks before it serves a fact. */
export interface MemoryRelevanceGatePort {
  decide(input: {
    readonly anchorScopeId: string;
    readonly candidates: readonly MemoryRelevanceCandidate[];
  }): Promise<readonly MemoryRelevanceDecision[]>;
}

export class MemoryRelevanceGateService implements MemoryRelevanceGatePort {
  constructor(
    private readonly directory: MemoryProjectDirectoryPort,
    private readonly evidence: MemoryEvidencePort,
  ) {}

  /**
   * Decides, for every candidate, whether it may answer the read.
   *
   * The decisions come back in the order of the candidates: a caller that
   * serves the facts keeps the ones that were admitted.
   */
  public async decide(input: {
    readonly anchorScopeId: string;
    readonly candidates: readonly MemoryRelevanceCandidate[];
  }): Promise<readonly MemoryRelevanceDecision[]> {
    const anchor = parseScopeId(input.anchorScopeId);
    if (!anchor) {
      // A read without a readable anchor has no scope: nothing may answer it.
      return input.candidates.map((candidate) => ({
        key: candidate.key,
        scopeId: candidate.scopeId,
        admitted: false,
        reason: 'foreign-scope' as const,
      }));
    }

    const profileId = anchor.identity.profileId;
    const anchorProjectId =
      anchor.identity.kind === 'project' ? anchor.identity.projectId : null;
    const sharedScopeId = this.sharedScopeOf(profileId);
    const projects = await this.projectsOf(profileId);

    const decisions: MemoryRelevanceDecision[] = [];
    for (const candidate of input.candidates) {
      const ownerProjectId =
        sharedScopeId !== null && candidate.scopeId === sharedScopeId
          ? await this.ownerProjectOf(profileId, candidate.text, projects)
          : null;
      const verdict = decideMemoryRelevance({
        factScopeId: candidate.scopeId,
        anchorScopeId: input.anchorScopeId,
        sharedScopeId,
        ownerProjectId,
        anchorProjectId,
      });
      decisions.push({
        key: candidate.key,
        scopeId: candidate.scopeId,
        admitted: verdict.admitted,
        reason: verdict.reason,
      });
    }

    return decisions;
  }

  /**
   * The project that owns the text, when exactly one project claims it.
   *
   * A text two projects claim belongs to neither of them alone: it is the
   * operator's own fact, and the gate serves it everywhere.
   */
  private async ownerProjectOf(
    profileId: string,
    text: string,
    projects: readonly MemoryProjectLocation[],
  ): Promise<string | null> {
    const owners: string[] = [];
    for (const project of projects) {
      const bound = await this.boundEntitiesOf(profileId, project, text);
      if (bound.length > 0) {
        owners.push(project.projectId);
      }
    }
    return owners.length === 1 ? owners[0] : null;
  }

  /** The entities the text is bound to inside one project. */
  private async boundEntitiesOf(
    profileId: string,
    project: MemoryProjectLocation,
    text: string,
  ): Promise<readonly { id: string; kind: 'structural' | 'graph' }[]> {
    try {
      return await this.evidence.boundEntitiesFor({
        scopeId: canonicalScopeId(
          createProjectScope({ profileId, projectId: project.projectId }),
        ),
        projectRoot: project.rootPath,
        text,
      });
    } catch {
      // Evidence that cannot be reached proves nothing: the fact is served as
      // personal, and the doctor re-homes it when the facts are back.
      return [];
    }
  }

  /** The scope shared by the projects of the profile. */
  private sharedScopeOf(profileId: string): string | null {
    try {
      return profileScopeId(profileId);
    } catch {
      return null;
    }
  }

  /** The projects of the profile, as the authority over projects reports them. */
  private async projectsOf(profileId: string): Promise<readonly MemoryProjectLocation[]> {
    try {
      const projects = await this.directory.projectsForProfile(profileId);
      return projects.filter((project) => project.projectId.trim().length > 0);
    } catch {
      // Without the directory of projects nothing can be proven about
      // ownership, and the gate keeps out nothing.
      return [];
    }
  }
}
