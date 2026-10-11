/**
 * WorkspaceMcpSessionRoots — Fase W2 multi-workspace support for the
 * workspace MCP server: resolves the effective workspace root per call from
 * an optional session binding provider, falling back to the server's default
 * root when no session binding exists. Ephemeral sessions are structurally
 * blocked (conversation-only). Guards are cached per resolved root so many
 * sessions sharing a workspace reuse one guard instance.
 */

import path from 'path';
import { WorkspacePathGuard } from './WorkspacePathGuard.js';
import type { WorkspaceBinding } from '../../../workspace/types.js';

/** Structural provider of session workspace bindings (e.g. WorkspaceRegistry). */
export interface McpSessionBindingProvider {
  getBinding(sessionId: string): WorkspaceBinding | null;
}

export type McpSessionRootResolution =
  | { status: 'default'; root: string; workspaceId: null }
  | { status: 'session-bound'; root: string; workspaceId: string }
  | { status: 'ephemeral-blocked' };

export class WorkspaceMcpSessionRoots {
  private readonly defaultRoot: string;
  private readonly bindingProvider: McpSessionBindingProvider | undefined;
  private readonly guardCache = new Map<string, WorkspacePathGuard>();

  constructor(options: { defaultRoot: string; bindingProvider?: McpSessionBindingProvider }) {
    this.defaultRoot = path.resolve(options.defaultRoot);
    this.bindingProvider = options.bindingProvider;
  }

  /**
   * Resolves the effective root for a tool call. No sessionId, no provider
   * or an unbound session resolves to the server default root; ephemeral
   * bindings block the call; bound sessions resolve to their own root.
   */
  resolveRootForSession(sessionId?: string): McpSessionRootResolution {
    if (!sessionId || !this.bindingProvider) {
      return { status: 'default', root: this.defaultRoot, workspaceId: null };
    }
    const binding = this.bindingProvider.getBinding(sessionId) ?? null;
    if (!binding) {
      return { status: 'default', root: this.defaultRoot, workspaceId: null };
    }
    if (binding.mode === 'ephemeral') {
      return { status: 'ephemeral-blocked' };
    }
    return { status: 'session-bound', root: binding.rootPath, workspaceId: binding.workspaceId };
  }

  /** Returns a cached guard for the given root (creating it on first use). */
  guardForRoot(root: string): WorkspacePathGuard {
    const resolved = path.resolve(root);
    const cached = this.guardCache.get(resolved);
    if (cached) {
      return cached;
    }
    const guard = new WorkspacePathGuard(resolved);
    this.guardCache.set(resolved, guard);
    return guard;
  }
}
