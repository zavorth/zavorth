/**
 * WorkspaceRegistry — canonical multi-workspace registry (Fase W1).
 *
 * Binds sessions to workspace bindings with strict sessionId keying: there
 * is NO implicit 'default' session and NO silent fallback to process.cwd().
 * Unbound sessions evaluate to a typed SESSION_NOT_BOUND verdict. Many
 * sessions may share one workspace; one session binds exactly one workspace.
 */

import fsp from 'node:fs/promises';
import path from 'node:path';
import {
  CanonicalWorkspaceContainment,
  isDangerousRoot,
  normalizePath,
} from './CanonicalWorkspaceContainment.js';
import type {
  WorkspaceAccessRequest,
  WorkspaceAccessVerdict,
  WorkspaceBinding,
} from './types.js';

export interface WorkspaceRegistryOptions {
  containment?: CanonicalWorkspaceContainment;
}

/** Error thrown when a binding operation is invalid (typed, fail-closed). */
export class WorkspaceBindingError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'WorkspaceBindingError';
  }
}

export interface BoundWorkspaceView {
  sessionId: string;
  workspaceId: string;
  rootPath: string;
}

export class WorkspaceRegistry {
  private readonly bindings = new Map<string, WorkspaceBinding>();
  private readonly containment: CanonicalWorkspaceContainment;

  constructor(options: WorkspaceRegistryOptions = {}) {
    this.containment = options.containment ?? new CanonicalWorkspaceContainment();
  }

  /**
   * Binds a session to a workspace binding. Bound roots are validated
   * (absolute, existing, real directory, never a dangerous system root).
   */
  async bindSession(sessionId: string, binding: WorkspaceBinding): Promise<void> {
    const trimmedSession = String(sessionId ?? '').trim();
    if (!trimmedSession) {
      throw new WorkspaceBindingError('WorkspaceRegistry: sessionId is required.');
    }
    if (binding.mode === 'ephemeral') {
      this.bindings.set(trimmedSession, binding);
      return;
    }
    const rootPath = normalizePath(binding.rootPath);
    if (isDangerousRoot(rootPath)) {
      throw new WorkspaceBindingError(
        `WorkspaceRegistry: refusing to bind dangerous system root "${rootPath}".`,
      );
    }
    const stat = await fsp.stat(rootPath).catch(() => null);
    if (!stat || !stat.isDirectory()) {
      throw new WorkspaceBindingError(
        `WorkspaceRegistry: workspace root does not exist or is not a directory: "${rootPath}".`,
      );
    }
    const trimmedWorkspaceId = String(binding.workspaceId ?? '').trim();
    if (!trimmedWorkspaceId) {
      throw new WorkspaceBindingError('WorkspaceRegistry: workspaceId is required for bound workspaces.');
    }
    this.bindings.set(trimmedSession, { mode: 'bound', rootPath, workspaceId: trimmedWorkspaceId });
  }

  /** Removes a session binding. Returns true when a binding was removed. */
  unbindSession(sessionId: string): boolean {
    return this.bindings.delete(sessionId);
  }

  /** Strict lookup: null when the session has no binding (never a default). */
  getBinding(sessionId: string): WorkspaceBinding | null {
    return this.bindings.get(sessionId) ?? null;
  }

  hasBinding(sessionId: string): boolean {
    return this.bindings.has(sessionId);
  }

  /** All bound sessions (ephemeral bindings excluded). */
  listBoundWorkspaces(): BoundWorkspaceView[] {
    const views: BoundWorkspaceView[] = [];
    for (const [sessionId, binding] of this.bindings.entries()) {
      if (binding.mode === 'bound') {
        views.push({ sessionId, workspaceId: binding.workspaceId, rootPath: binding.rootPath });
      }
    }
    return views;
  }

  /**
   * Evaluates an access request against the session binding. Unbound
   * sessions fail closed with SESSION_NOT_BOUND (structural refusal, no
   * cwd fallback).
   */
  async evaluate(sessionId: string, request: WorkspaceAccessRequest): Promise<WorkspaceAccessVerdict> {
    return this.containment.evaluate(sessionId, this.bindings.get(sessionId) ?? null, request);
  }

  /** Removes every binding (test isolation and shutdown helper). */
  clear(): void {
    this.bindings.clear();
  }
}

/** Convenience factory for the conversation-only binding. */
export function ephemeralBinding(): WorkspaceBinding {
  return { mode: 'ephemeral', memoryOnly: true };
}

/** Convenience factory for a bound binding. */
export function boundBinding(rootPath: string, workspaceId: string): WorkspaceBinding {
  return { mode: 'bound', rootPath: path.resolve(rootPath), workspaceId };
}
