/**
 * Session anchor resolution — the single place that decides which scope a
 * session's memory belongs to.
 *
 * Surfaces only report facts (the project a session is bound to, the folder it
 * opened, the git remote of that folder). This module is the only decision
 * maker: the ladder is ordered, deterministic and recorded, so every memory
 * can be traced back to the evidence that placed it. A session that reports no
 * project degrades to the profile scope — never to a global scope shared across
 * projects.
 */

import {
  MemoryScope,
  canonicalScopeId,
  createPathScope,
  createProfileScope,
  createProjectScope,
  createRepositoryScope,
} from './MemoryScope.js';
import { CHANNEL_IDS } from '../../../channels/catalog/ChannelIdentifiers.js';

export const SESSION_ANCHOR_SURFACES = [
  'desktop',
  'cli',
  'tui',
  'web',
  CHANNEL_IDS.telegram,
  CHANNEL_IDS.discord,
  'whatsapp',
  'signal',
  'slack',
  'email',
  'voice',
  'test',
  'unknown',
] as const;

export type SessionAnchorSurface = (typeof SESSION_ANCHOR_SURFACES)[number];

/**
 * The surfaces that run inside a workspace the user opened.
 *
 * A channel has no workspace: nobody opened a folder, so the anchor of a
 * channel is the active project of the profile and, without one, the personal
 * profile. The folder the runtime itself runs from is not a workspace of the
 * user, and using it would pin every channel of every user to the same path.
 *
 * A dictation has no workspace either: it is triggered while the operator is
 * inside another application, so the voice surface resolves like a channel.
 */
export const WORKSPACE_ANCHOR_SURFACES = ['desktop', 'cli', 'tui', 'web'] as const;

/** Whether the surface works inside a workspace of the user. */
export const isWorkspaceAnchorSurface = (surface: SessionAnchorSurface): boolean =>
  (WORKSPACE_ANCHOR_SURFACES as readonly string[]).includes(surface);

export type SessionAnchorSource =
  | 'session-project'
  | 'cwd-project'
  | 'repository'
  | 'workspace-root'
  | 'profile-active-project'
  | 'profile-personal';

export type SessionAnchorFacts = {
  /** Untrusted surface input: validated and narrowed here, at the boundary. */
  surface: string;
  sessionId: string;
  profileId: string;
  /** Project this session is explicitly bound to (projects.db). */
  boundProjectId?: string | null;
  /** Project the gateway resolved for the session cwd (projects.for_cwd). */
  cwdProjectId?: string | null;
  /** Workspace root the runtime already enforces (allowedWorkspaceRoots / session.cwd). */
  workspaceRoot?: string | null;
  /** Signature of the git remote of the workspace root, when it is a repository. */
  repositorySignature?: string | null;
  /** Active project of the profile (projects.set_active). */
  activeProjectId?: string | null;
};

export type SessionAnchorDecision = {
  scope: MemoryScope;
  source: SessionAnchorSource;
};

export class InvalidSessionAnchorError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'InvalidSessionAnchorError';
  }
}

const requiredText = (value: string, field: string): string => {
  const trimmed = value.trim();
  if (!trimmed) {
    throw new InvalidSessionAnchorError(`session anchor requires a non-empty ${field}`);
  }
  return trimmed;
};

const optionalText = (value: string | null | undefined): string | null => {
  if (value === null || value === undefined) {
    return null;
  }
  const trimmed = value.trim();
  return trimmed.length > 0 ? trimmed : null;
};

const isKnownSurface = (value: string): value is SessionAnchorSurface =>
  (SESSION_ANCHOR_SURFACES as readonly string[]).includes(value);

export const resolveSessionAnchor = (facts: SessionAnchorFacts): SessionAnchorDecision => {
  const sessionId = requiredText(facts.sessionId, 'sessionId');
  const profileId = requiredText(facts.profileId, 'profileId');
  const surface = String(facts.surface ?? '').trim();
  if (!isKnownSurface(surface)) {
    throw new InvalidSessionAnchorError(
      `session anchor received an unknown surface "${surface}" for session ${sessionId}`,
    );
  }

  const boundProjectId = optionalText(facts.boundProjectId);
  const cwdProjectId = optionalText(facts.cwdProjectId);
  const workspaceRoot = optionalText(facts.workspaceRoot);
  const repositorySignature = optionalText(facts.repositorySignature);

  // The root of the project is a hint for evidence gathering, never part of
  // the identity: it tells the classifier which files belong to the project
  // the session is working in.
  if (boundProjectId) {
    return {
      scope: createProjectScope({
        profileId,
        projectId: boundProjectId,
        rootPath: workspaceRoot,
        label: boundProjectId,
      }),
      source: 'session-project',
    };
  }

  if (cwdProjectId) {
    return {
      scope: createProjectScope({
        profileId,
        projectId: cwdProjectId,
        rootPath: workspaceRoot,
        label: cwdProjectId,
      }),
      source: 'cwd-project',
    };
  }

  if (workspaceRoot && repositorySignature) {
    return {
      scope: createRepositoryScope({
        profileId,
        repositorySignature,
        rootPath: workspaceRoot,
        label: repositorySignature,
      }),
      source: 'repository',
    };
  }

  if (workspaceRoot) {
    return {
      scope: createPathScope({
        profileId,
        absolutePath: workspaceRoot,
        label: workspaceRoot,
      }),
      source: 'workspace-root',
    };
  }

  const activeProjectId = optionalText(facts.activeProjectId);
  if (activeProjectId) {
    return {
      scope: createProjectScope({ profileId, projectId: activeProjectId, label: activeProjectId }),
      source: 'profile-active-project',
    };
  }

  return {
    scope: createProfileScope({ profileId, label: `${profileId} (personal)` }),
    source: 'profile-personal',
  };
};

export type SessionAnchorBinding = SessionAnchorDecision & { canonicalScopeId: string };

/**
 * Holds the anchor of every live session. The first binding wins and is never
 * re-derived, which is what stops a session that wanders into another folder
 * from splitting its memory across scopes half way through.
 */
export class SessionAnchorRegistry {
  private readonly anchors = new Map<string, SessionAnchorBinding>();

  bind(sessionId: string, facts: SessionAnchorFacts): SessionAnchorBinding {
    const existing = this.anchors.get(sessionId);
    if (existing) {
      return existing;
    }

    const decision = resolveSessionAnchor({ ...facts, sessionId });
    const binding: SessionAnchorBinding = {
      ...decision,
      canonicalScopeId: canonicalScopeId(decision.scope),
    };
    this.anchors.set(sessionId, binding);
    return binding;
  }

  anchorFor(sessionId: string): SessionAnchorBinding | null {
    return this.anchors.get(sessionId) ?? null;
  }

  release(sessionId: string): void {
    this.anchors.delete(sessionId);
  }
}
