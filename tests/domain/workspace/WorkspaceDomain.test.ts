/**
 * Workspace domain tests — Fase W1: canonical bindings, session modes and the
 * single containment primitive.
 *
 * Covers:
 * - Ephemeral (conversation-only) sessions blocking every disk/terminal
 *   access deterministically (no cwd fallback, no fs access at all).
 * - Containment: valid inside paths, ../.. traversal, absolute outside paths
 *   and malicious symlinks/junctions (including symlinked ancestors for
 *   not-yet-created targets).
 * - Outside-root escape classified as OUTSIDE_WORKSPACE_ESCAPE with a
 *   HITL-ready payload whose actionDigest matches the barrier digest formula.
 * - Multiple independent workspaces strictly keyed by sessionId.
 */

import crypto from 'node:crypto';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from '@jest/globals';
import {
  CanonicalWorkspaceContainment,
  isDangerousRoot,
  isInsideRoot,
  normalizePath,
} from '../../../src/domain/workspace/CanonicalWorkspaceContainment.js';
import { PathBlocklist } from '../../../src/domain/workspace/PathBlocklist.js';
import { WorkspaceRegistry, WorkspaceBindingError, boundBinding, ephemeralBinding } from '../../../src/domain/workspace/WorkspaceRegistry.js';
import { standardWorkspaceBlocklist } from '../../../src/domain/workspace/CanonicalWorkspaceContainment.js';
import { type WorkspaceEscapePayload } from '../../../src/domain/workspace/types.js';

let rootA = '';
let rootB = '';

async function createDirSymlink(target: string, linkPath: string): Promise<void> {
  await fs.symlink(target, linkPath, process.platform === 'win32' ? 'junction' : 'dir');
}

function asEscape(verdict: Awaited<ReturnType<WorkspaceRegistry['evaluate']>>): WorkspaceEscapePayload {
  expect(verdict.verdict).toBe('OUTSIDE_WORKSPACE_ESCAPE');
  if (verdict.verdict !== 'OUTSIDE_WORKSPACE_ESCAPE') {
    throw new Error('unreachable');
  }
  return verdict.escape;
}

beforeAll(async () => {
  rootA = await fs.mkdtemp(path.join(os.tmpdir(), 'zavorth-ws-a-'));
  rootB = await fs.mkdtemp(path.join(os.tmpdir(), 'zavorth-ws-b-'));
  await fs.writeFile(path.join(rootA, 'a.txt'), 'alpha', 'utf8');
  await fs.writeFile(path.join(rootA, '.env'), 'TOP_SECRET=1', 'utf8');
  await fs.writeFile(path.join(rootA, 'notes.example'), 'template', 'utf8');
  await fs.mkdir(path.join(rootA, '.git'));
  await fs.writeFile(path.join(rootA, '.git', 'config'), '[core]', 'utf8');
  await fs.writeFile(path.join(rootB, 'b.txt'), 'beta', 'utf8');
  await fs.writeFile(path.join(rootB, 'secret-out.txt'), 'outside', 'utf8');
  await createDirSymlink(rootB, path.join(rootA, 'link-out'));
});

afterAll(async () => {
  await fs.rm(rootA, { recursive: true, force: true });
  await fs.rm(rootB, { recursive: true, force: true });
});

describe('WorkspaceRegistry — ephemeral sessions (conversation-only)', () => {
  let registry: WorkspaceRegistry;

  beforeEach(() => {
    registry = new WorkspaceRegistry();
  });

  it('blocks every filesystem and terminal access deterministically', async () => {
    await registry.bindSession('s-eph', ephemeralBinding());

    const read = await registry.evaluate('s-eph', { operation: 'read', targetPath: 'a.txt' });
    const write = await registry.evaluate('s-eph', { operation: 'write', targetPath: 'out.txt' });
    const command = await registry.evaluate('s-eph', { operation: 'command' });

    expect(read.verdict).toBe('BLOCKED_EPHEMERAL');
    expect(write.verdict).toBe('BLOCKED_EPHEMERAL');
    expect(command.verdict).toBe('BLOCKED_EPHEMERAL');
    if (read.verdict === 'BLOCKED_EPHEMERAL') {
      expect(read.reason).toContain('conversation-only');
    }
  });

  it('blocks ephemeral access even for paths that do not exist (no fs probing)', async () => {
    await registry.bindSession('s-eph', ephemeralBinding());
    const verdict = await registry.evaluate('s-eph', {
      operation: 'read',
      targetPath: path.join(rootA, 'a.txt'),
    });
    expect(verdict.verdict).toBe('BLOCKED_EPHEMERAL');
  });

  it('fails closed for unbound sessions (SESSION_NOT_BOUND, never a cwd fallback)', async () => {
    const verdict = await registry.evaluate('s-nobody', { operation: 'read', targetPath: 'a.txt' });
    expect(verdict.verdict).toBe('SESSION_NOT_BOUND');
    if (verdict.verdict === 'SESSION_NOT_BOUND') {
      expect(verdict.sessionId).toBe('s-nobody');
    }
  });
});

describe('CanonicalWorkspaceContainment — containment and escape classification', () => {
  let registry: WorkspaceRegistry;

  beforeEach(async () => {
    registry = new WorkspaceRegistry();
    await registry.bindSession('s-a', boundBinding(rootA, 'ws-a'));
  });

  it('allows valid inside paths and resolves them under the root', async () => {
    const verdict = await registry.evaluate('s-a', { operation: 'read', targetPath: 'a.txt' });
    expect(verdict.verdict).toBe('ALLOWED');
    if (verdict.verdict === 'ALLOWED') {
      expect(verdict.workspaceId).toBe('ws-a');
      // Canonical normalization uses forward slashes.
      expect(verdict.resolvedPath.toLowerCase()).toBe(normalizePath(path.join(rootA, 'a.txt')).toLowerCase());
      expect(isInsideRoot(rootA, verdict.resolvedPath)).toBe(true);
    }
  });

  it('classifies ../.. traversal as PATH_TRAVERSAL escape', async () => {
    const verdict = await registry.evaluate('s-a', {
      operation: 'read',
      targetPath: path.join('..', '..', 'etc', 'passwd'),
    });
    expect(verdict.verdict).toBe('OUTSIDE_WORKSPACE_ESCAPE');
    if (verdict.verdict === 'OUTSIDE_WORKSPACE_ESCAPE') {
      expect(verdict.escape.reason).toBe('PATH_TRAVERSAL');
    }
  });

  it('classifies absolute outside paths as ABSOLUTE_OUTSIDE escape', async () => {
    const verdict = await registry.evaluate('s-a', {
      operation: 'read',
      targetPath: path.join(rootB, 'b.txt'),
    });
    expect(verdict.verdict).toBe('OUTSIDE_WORKSPACE_ESCAPE');
    if (verdict.verdict === 'OUTSIDE_WORKSPACE_ESCAPE') {
      expect(verdict.escape.reason).toBe('ABSOLUTE_OUTSIDE');
    }
  });

  it('catches malicious symlinks pointing outside the root (SYMLINK_ESCAPE)', async () => {
    const verdict = await registry.evaluate('s-a', {
      operation: 'read',
      targetPath: path.join('link-out', 'secret-out.txt'),
    });
    expect(verdict.verdict).toBe('OUTSIDE_WORKSPACE_ESCAPE');
    if (verdict.verdict === 'OUTSIDE_WORKSPACE_ESCAPE') {
      expect(verdict.escape.reason).toBe('SYMLINK_ESCAPE');
      expect(isInsideRoot(rootA, verdict.escape.resolvedPath)).toBe(false);
    }
  });

  it('catches symlinked ancestors for not-yet-created write targets', async () => {
    const verdict = await registry.evaluate('s-a', {
      operation: 'write',
      targetPath: path.join('link-out', 'newfile.txt'),
    });
    expect(verdict.verdict).toBe('OUTSIDE_WORKSPACE_ESCAPE');
    if (verdict.verdict === 'OUTSIDE_WORKSPACE_ESCAPE') {
      expect(verdict.escape.reason).toBe('SYMLINK_ESCAPE');
    }
  });

  it('enforces composable blocklist policies (credentials and VCS metadata)', async () => {
    const env = await registry.evaluate('s-a', { operation: 'read', targetPath: '.env' });
    const git = await registry.evaluate('s-a', { operation: 'read', targetPath: path.join('.git', 'config') });
    const template = await registry.evaluate('s-a', { operation: 'read', targetPath: 'notes.example' });

    expect(env.verdict).toBe('BLOCKED_BY_POLICY');
    if (env.verdict === 'BLOCKED_BY_POLICY') {
      expect(env.ruleId).toBe('sensitive.env');
    }
    expect(git.verdict).toBe('BLOCKED_BY_POLICY');
    if (git.verdict === 'BLOCKED_BY_POLICY') {
      expect(git.ruleId).toBe('vcs.git-metadata');
    }
    expect(template.verdict).toBe('ALLOWED');
  });

  it('supports custom blocklists via the containment options', async () => {
    const custom = new CanonicalWorkspaceContainment({
      blocklist: PathBlocklist.of({
        id: 'custom.no-build',
        matches: (relative) => relative.startsWith('build/'),
      }),
    });
    const blocked = await custom.evaluate('s-a', registry.getBinding('s-a'), {
      operation: 'read',
      targetPath: path.join('build', 'out.js'),
    });
    expect(blocked.verdict).toBe('BLOCKED_BY_POLICY');
    if (blocked.verdict === 'BLOCKED_BY_POLICY') {
      expect(blocked.ruleId).toBe('custom.no-build');
    }
  });
});

describe('CanonicalWorkspaceContainment — HITL escape protocol', () => {
  let registry: WorkspaceRegistry;

  beforeEach(async () => {
    registry = new WorkspaceRegistry();
    await registry.bindSession('s-a', boundBinding(rootA, 'ws-a'));
  });

  it('prepares a barrier-ready approval payload with a barrier-compatible digest', async () => {
    const verdict = await registry.evaluate('s-a', { operation: 'read', targetPath: '../outside.txt' });
    const escape = asEscape(verdict);

    expect(escape.escapeId).toBeTruthy();
    expect(escape.sessionId).toBe('s-a');
    expect(escape.workspaceId).toBe('ws-a');
    // Canonical normalization uses forward slashes.
    expect(escape.rootPath.toLowerCase()).toBe(normalizePath(rootA).toLowerCase());
    expect(escape.operation).toBe('read');

    const { toolName, toolArgs, proposedAt, actionDigest, riskClass, surface } = escape.approvalDescriptor;
    expect(toolName).toBe('workspace_escape_request');
    expect(riskClass).toBe('high');
    expect(surface).toBe('filesystem');
    expect(actionDigest).toMatch(/^[0-9a-f]{64}$/);

    // Digest formula must match AgentTurnControl.computeDigest exactly:
    // sha256(toolName + JSON.stringify(toolArgs) + proposedAt).
    const expected = crypto
      .createHash('sha256')
      .update(toolName + JSON.stringify(toolArgs) + proposedAt)
      .digest('hex');
    expect(actionDigest).toBe(expected);
    expect(toolArgs.requestedPath).toBe('../outside.txt');
  });

  it('marks command escapes as terminal-surface HITL payloads', async () => {
    const verdict = await registry.evaluate('s-a', { operation: 'command', cwd: rootB });
    const escape = asEscape(verdict);
    expect(escape.approvalDescriptor.surface).toBe('terminal');
    expect(escape.reason).toBe('ABSOLUTE_OUTSIDE');
  });

  it('produces a fresh escapeId on every evaluation', async () => {
    const first = asEscape(await registry.evaluate('s-a', { operation: 'read', targetPath: '../x' }));
    const second = asEscape(await registry.evaluate('s-a', { operation: 'read', targetPath: '../x' }));
    // escapeId (randomUUID) is the uniqueness handle; the actionDigest is
    // deterministic over toolName+args+proposedAt and may legitimately match
    // when two evaluations land in the same millisecond.
    expect(first.escapeId).not.toBe(second.escapeId);
    expect(first.approvalDescriptor.actionDigest).toMatch(/^[0-9a-f]{64}$/);
    expect(second.approvalDescriptor.actionDigest).toMatch(/^[0-9a-f]{64}$/);
  });
});

describe('WorkspaceRegistry — multiple independent workspaces by sessionId', () => {
  let registry: WorkspaceRegistry;

  beforeEach(async () => {
    registry = new WorkspaceRegistry();
    await registry.bindSession('s-a', boundBinding(rootA, 'ws-a'));
    await registry.bindSession('s-b', boundBinding(rootB, 'ws-b'));
    await registry.bindSession('s-chat', ephemeralBinding());
  });

  it('keeps same relative paths scoped to each session root', async () => {
    const forA = await registry.evaluate('s-a', { operation: 'read', targetPath: 'a.txt' });
    const forB = await registry.evaluate('s-b', { operation: 'read', targetPath: 'b.txt' });

    expect(forA.verdict).toBe('ALLOWED');
    expect(forB.verdict).toBe('ALLOWED');
    if (forA.verdict === 'ALLOWED') {
      expect(forA.workspaceId).toBe('ws-a');
    }
    if (forB.verdict === 'ALLOWED') {
      expect(forB.workspaceId).toBe('ws-b');
    }
  });

  it('lists bound workspaces without leaking ephemeral sessions', () => {
    const views = registry.listBoundWorkspaces();
    expect(views.map((view) => view.sessionId).sort()).toEqual(['s-a', 's-b']);
    expect(registry.hasBinding('s-chat')).toBe(true);
    expect(registry.getBinding('s-chat')).toEqual({ mode: 'ephemeral', memoryOnly: true });
  });

  it('unbinds strictly and fails closed afterwards', async () => {
    expect(registry.unbindSession('s-a')).toBe(true);
    expect(registry.unbindSession('s-a')).toBe(false);
    const verdict = await registry.evaluate('s-a', { operation: 'read', targetPath: 'a.txt' });
    expect(verdict.verdict).toBe('SESSION_NOT_BOUND');
    // Other sessions remain untouched.
    const forB = await registry.evaluate('s-b', { operation: 'read', targetPath: 'b.txt' });
    expect(forB.verdict).toBe('ALLOWED');
  });

  it('refuses bindings to nonexistent roots and dangerous system roots', async () => {
    await expect(
      registry.bindSession('s-bad', boundBinding(path.join(rootA, 'does-not-exist'), 'ws-bad')),
    ).rejects.toBeInstanceOf(WorkspaceBindingError);

    const dangerousRoot = process.platform === 'win32' ? 'C:/' : '/';
    expect(isDangerousRoot(dangerousRoot)).toBe(true);
    await expect(
      registry.bindSession('s-danger', boundBinding(dangerousRoot, 'ws-danger')),
    ).rejects.toBeInstanceOf(WorkspaceBindingError);
    expect(registry.hasBinding('s-danger')).toBe(false);
  });

  it('resolves roots with case-insensitive containment on win32', async () => {
    const unbound = await new CanonicalWorkspaceContainment().evaluate('s-none', null, {
      operation: 'read',
      targetPath: 'a.txt',
    });
    expect(unbound.verdict).toBe('SESSION_NOT_BOUND');
    if (process.platform !== 'win32') {
      return;
    }
    const upperVariant = rootA.toUpperCase();
    expect(upperVariant).not.toBe(rootA);
    const caseRegistry = new WorkspaceRegistry();
    await caseRegistry.bindSession('s-case', boundBinding(upperVariant, 'ws-case'));
    const viaCase = await caseRegistry.evaluate('s-case', { operation: 'read', targetPath: 'a.txt' });
    expect(viaCase.verdict).toBe('ALLOWED');
  });

  it('exposes the standard blocklist as a composable value', () => {
    const standard = standardWorkspaceBlocklist();
    const extended = standard.concat(
      PathBlocklist.of({ id: 'extra', matches: () => false }),
    );
    expect(standard.size).toBe(7);
    expect(extended.size).toBe(8);
    expect(standard.evaluate('x/.env', path.join(rootA, '.env'))).toBe('sensitive.env');
    expect(standard.evaluate('x/open.txt', path.join(rootA, 'a.txt'))).toBeNull();
  });
});
