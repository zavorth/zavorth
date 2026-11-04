/**
 * Session anchor service — turns what the runtime knows about a turn into the
 * facts the domain resolver consumes.
 *
 * The runtime knows the working directory of the session. The gateway knows
 * which project that directory belongs to. The repository itself knows its
 * remote. This service asks each of them, in that order of strength, and
 * hands the result to the resolver, which decides and records the anchor.
 *
 * It never invents a project. When the gateway cannot answer, the anchor
 * falls back to the repository or the folder, and finally to the personal
 * scope of the profile — never to a scope shared with other projects.
 */

import {
  MemoryScopeResolver,
  ProjectFactsPort,
} from './MemoryScopeResolver.js';
import {
  SESSION_ANCHOR_SURFACES,
  SessionAnchorBinding,
  SessionAnchorSurface,
} from '../../domain/scope/SessionAnchorResolver.js';
import { RepositorySignatureReader } from '../../infrastructure/workspace/RepositorySignatureReader.js';

/** The default profile of a runtime that does not name one. */
export const DEFAULT_PROFILE_ID = 'default';

/** The profile of a session, or the default one when it is not named. */
export const resolveProfileId = (profileId?: string | null): string => {
  const trimmed = String(profileId ?? '').trim();
  return trimmed || DEFAULT_PROFILE_ID;
};

/**
 * The surface of a session, mapped to the ones the domain models.
 *
 * The surface is a label: it never takes part in the identity of a scope, so
 * a surface the domain does not know cannot widen a read. Bucketing it as
 * 'unknown' keeps a new channel working instead of breaking its memory.
 */
export const resolveAnchorSurface = (surface: string | null | undefined): SessionAnchorSurface => {
  const normalized = String(surface ?? '').trim().toLowerCase();
  if ((SESSION_ANCHOR_SURFACES as readonly string[]).includes(normalized)) {
    return normalized as SessionAnchorSurface;
  }
  return 'unknown';
};

export type SessionAnchorRequest = {
  sessionId: string;
  surface: string;
  profileId?: string | null;
  /** Project the session is explicitly bound to (projects.db). */
  boundProjectId?: string | null;
  /** Working directory of the session. */
  cwd?: string | null;
};

export class SessionAnchorService {
  constructor(
    private readonly resolver: MemoryScopeResolver,
    private readonly projectFacts: ProjectFactsPort | null,
    private readonly repositorySignatures: RepositorySignatureReader,
  ) {}

  /**
   * Resolve the anchor of a session. The first call fixes it; later calls
   * return the same anchor even when the facts change.
   */
  public async anchorFor(request: SessionAnchorRequest): Promise<SessionAnchorBinding> {
    const profileId = resolveProfileId(request.profileId);
    const cwd = String(request.cwd ?? '').trim() || null;

    const cwdProjectId = await this.projectForCwd(profileId, cwd);
    const repositorySignature = cwd ? this.repositorySignatures.signatureFor(cwd) : null;

    return this.resolver.anchorForSession({
      sessionId: request.sessionId,
      surface: resolveAnchorSurface(request.surface),
      profileId,
      boundProjectId: request.boundProjectId ?? null,
      cwdProjectId,
      workspaceRoot: cwd,
      repositorySignature,
    });
  }

  /** The project the gateway resolves for a working directory, if it can. */
  private async projectForCwd(
    profileId: string,
    cwd: string | null,
  ): Promise<string | null> {
    if (!cwd || !this.projectFacts) {
      return null;
    }
    try {
      const resolved = await this.projectFacts.projectForCwd(profileId, cwd);
      const projectId = resolved?.projectId;
      return typeof projectId === 'string' && projectId.trim().length > 0
        ? projectId.trim()
        : null;
    } catch {
      // The gateway cannot answer: the anchor keeps working with what the
      // runtime knows.
      return null;
    }
  }
}
