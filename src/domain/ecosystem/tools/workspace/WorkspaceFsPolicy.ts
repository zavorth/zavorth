import fs from 'fs';
import path from 'path';
import { AsyncLocalStorage } from 'node:async_hooks';
import { WorkspaceResolver } from '../../../../domain/security/WorkspaceResolver.js';
import { logger } from '../../../../logger.js';
import { CanonicalWorkspaceContainment, isInsideRoot } from '../../../workspace/CanonicalWorkspaceContainment.js';
import type {
  WorkspaceBinding,
  WorkspaceEscapePayload,
} from '../../../workspace/types.js';

export type WorkspaceFsAccess = 'read' | 'list' | 'write' | 'edit' | 'apply_patch';
export type WorkspaceFsScope = 'workspace' | 'workspace_output';

export type WorkspaceFsPolicyOptions = {
  workspaceRoot?: string;
  writeRoot?: string;
  /** Session binding injected for Fase W2 (session-aware resolution). */
  binding?: WorkspaceBinding | null;
  containment?: CanonicalWorkspaceContainment;
  sessionId?: string;
};

/** Session is ephemeral (conversation-only): the access is structurally blocked. */
export class WorkspaceSessionFsBlockedError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'WorkspaceSessionFsBlockedError';
  }
}

/** No binding and no explicit root: fail-closed instead of a silent cwd fallback. */
export class WorkspaceBindingRequiredError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'WorkspaceBindingRequiredError';
  }
}

/** Outside-root access: carries the HITL-ready escape payload for the barrier. */
export class WorkspaceEscapeRequiredError extends Error {
  readonly escape: WorkspaceEscapePayload;
  constructor(escape: WorkspaceEscapePayload) {
    super(
      `Workspace escape requires human approval (reason: ${escape.reason}, path: ${escape.resolvedPath}).`,
    );
    this.name = 'WorkspaceEscapeRequiredError';
    this.escape = escape;
  }
}

/** Access denied by a canonical blocklist rule. */
export class WorkspacePolicyBlockError extends Error {
  readonly ruleId: string;
  readonly resolvedPath: string;
  constructor(ruleId: string, resolvedPath: string) {
    super(`Access blocked by workspace policy rule "${ruleId}" at ${resolvedPath}.`);
    this.name = 'WorkspacePolicyBlockError';
    this.ruleId = ruleId;
    this.resolvedPath = resolvedPath;
  }
}

export type WorkspaceFsResolvedPath = {
  access: WorkspaceFsAccess;
  scope: WorkspaceFsScope;
  workspaceRoot: string;
  root: string;
  absolutePath: string;
};

function normalizePath(target: string): string {
  return path.resolve(target).replace(/\\/g, '/');
}

function normalizeForComparison(target: string): string {
  const normalized = path.normalize(path.resolve(target));
  return process.platform === 'win32' ? normalized.toLowerCase() : normalized;
}

function isPathContained(baseDir: string, targetPath: string): boolean {
  const normalizedBase = normalizeForComparison(baseDir);
  const normalizedTarget = normalizeForComparison(targetPath);
  const relative = path.relative(normalizedBase, normalizedTarget);

  return relative === '' || (!relative.startsWith('..') && !path.isAbsolute(relative));
}

const workspaceExecutionScope = new AsyncLocalStorage<{ readonly workspaceRoot: string }>();

/**
 * Runs `fn` with a turn-scoped workspace root. Tools that construct a bare
 * `WorkspaceFsPolicy` resolve relative paths against this root instead of
 * the process cwd, so a gateway turn for workspace A cannot read workspace B.
 */
export function runWithWorkspaceRoot<T>(workspaceRoot: string | null | undefined, fn: () => T): T {
  const normalized = String(workspaceRoot || '').trim();
  if (!normalized) return fn();
  return workspaceExecutionScope.run({ workspaceRoot: normalizePath(normalized) }, fn);
}

export function getExecutionScopedWorkspaceRoot(): string | null {
  return workspaceExecutionScope.getStore()?.workspaceRoot || null;
}

export class WorkspaceFsPolicy {
  constructor(private readonly options: WorkspaceFsPolicyOptions = {}) {}

  private get sessionId(): string {
    return this.options.sessionId ?? 'fs-policy-session';
  }

  public resolveReadPath(filePath: string): WorkspaceFsResolvedPath {
    return this.resolvePath({
      access: 'read',
      scope: 'workspace',
      root: this.getWorkspaceRoot(),
      targetPath: filePath,
    });
  }

  public resolveListPath(dirPath?: string): WorkspaceFsResolvedPath {
    return this.resolvePath({
      access: 'list',
      scope: 'workspace',
      root: this.getWorkspaceRoot(),
      targetPath: dirPath || '.',
    });
  }

  public resolveWritePath(filePath: string): WorkspaceFsResolvedPath {
    const normalizedTarget = String(filePath || '').replace(/\\/g, '/').replace(/^\.\//, '');
    const scopedTarget = normalizedTarget.toLowerCase().startsWith('output/')
      ? normalizedTarget.slice('output/'.length)
      : normalizedTarget;
    return this.resolvePath({
      access: 'write',
      scope: 'workspace_output',
      root: this.getWriteRoot(),
      targetPath: scopedTarget,
    });
  }

  public resolveEditPath(filePath: string): WorkspaceFsResolvedPath {
    return this.resolvePath({
      access: 'edit',
      scope: 'workspace_output',
      root: this.getWriteRoot(),
      targetPath: filePath,
    });
  }

  public resolveWorkspaceWritePath(filePath: string): WorkspaceFsResolvedPath {
    const normalizedTarget = String(filePath || '').replace(/\\/g, '/').replace(/^\.\//, '');
    return this.resolvePath({
      access: 'write',
      scope: 'workspace',
      root: this.getWorkspaceRoot(),
      targetPath: normalizedTarget,
    });
  }

  public resolveWorkspaceEditPath(filePath: string): WorkspaceFsResolvedPath {
    const normalizedTarget = String(filePath || '').replace(/\\/g, '/').replace(/^\.\//, '');
    return this.resolvePath({
      access: 'edit',
      scope: 'workspace',
      root: this.getWorkspaceRoot(),
      targetPath: normalizedTarget,
    });
  }

  public resolveMovePaths(sourcePath: string, destinationPath: string): {
    sourcePath: string;
    destinationPath: string;
    workspaceRoot: string;
  } {
    const source = this.resolveReadPath(sourcePath);
    const destination = this.resolvePath({
      access: 'write',
      scope: 'workspace_output',
      root: this.getWorkspaceRoot(),
      targetPath: destinationPath,
    });
    return {
      sourcePath: source.absolutePath,
      destinationPath: destination.absolutePath,
      workspaceRoot: source.workspaceRoot,
    };
  }

  public resolveApplyPatchPath(filePath: string): WorkspaceFsResolvedPath {
    return this.resolvePath({
      access: 'apply_patch',
      scope: 'workspace_output',
      root: this.getWriteRoot(),
      targetPath: filePath,
    });
  }

  /**
   * Fase W2 session-aware resolution: delegates containment, symlink and
   * blocklist decisions to the CanonicalWorkspaceContainment using the
   * injected WorkspaceBinding. Fail-closed:
   * - no binding -> WorkspaceBindingRequiredError (never a cwd fallback);
   * - ephemeral session -> WorkspaceSessionFsBlockedError;
   * - outside-root -> WorkspaceEscapeRequiredError carrying the HITL payload;
   * - blocklist hit -> WorkspacePolicyBlockError.
   */
  public async resolveForSession(
    access: WorkspaceFsAccess,
    targetPath?: string,
  ): Promise<WorkspaceFsResolvedPath> {
    const binding = this.options.binding ?? null;
    if (!binding) {
      throw new WorkspaceBindingRequiredError(
        'WorkspaceFsPolicy: no workspace binding for this session and no explicit workspaceRoot; refusing to fall back to process.cwd().',
      );
    }
    if (binding.mode === 'ephemeral') {
      throw new WorkspaceSessionFsBlockedError(
        `WorkspaceFsPolicy: session "${this.sessionId}" is ephemeral (conversation-only); "${access}" is structurally blocked.`,
      );
    }
    const containment = this.options.containment ?? new CanonicalWorkspaceContainment();
    const verdict = await containment.evaluate(this.sessionId, binding, {
      operation: access,
      targetPath,
    });
    if (verdict.verdict === 'OUTSIDE_WORKSPACE_ESCAPE') {
      throw new WorkspaceEscapeRequiredError(verdict.escape);
    }
    if (verdict.verdict === 'BLOCKED_BY_POLICY') {
      throw new WorkspacePolicyBlockError(verdict.ruleId, verdict.resolvedPath);
    }
    if (verdict.verdict !== 'ALLOWED') {
      throw new WorkspaceSessionFsBlockedError(
        `WorkspaceFsPolicy: access refused with verdict "${verdict.verdict}".`,
      );
    }
    // Legacy writeRoot subscope still applies when explicitly configured.
    let root = normalizePath(binding.rootPath);
    if ((access === 'write' || access === 'edit' || access === 'apply_patch') && this.options.writeRoot) {
      const writeRoot = normalizePath(this.options.writeRoot);
      if (!isInsideRoot(writeRoot, verdict.resolvedPath)) {
        throw new WorkspacePolicyBlockError('fs.write-root', verdict.resolvedPath);
      }
      root = writeRoot;
    }
    return {
      access,
      scope: access === 'read' || access === 'list' ? 'workspace' : 'workspace_output',
      workspaceRoot: normalizePath(binding.rootPath),
      root,
      absolutePath: verdict.resolvedPath,
    };
  }

  private resolvePath(input: {
    access: WorkspaceFsAccess;
    scope: WorkspaceFsScope;
    root: string;
    targetPath: string;
  }): WorkspaceFsResolvedPath {
    const workspaceRoot = this.getWorkspaceRoot();
    const root = normalizePath(input.root);
    const absolutePath = WorkspaceResolver.ensurePathInsideWorkspace(root, input.targetPath);
    assertNoSymlinkEscape(workspaceRoot, root, absolutePath, input.access);
    if (input.access === 'read' || input.access === 'list') {
      assertReadablePathIsNotSensitive(root, absolutePath);
    }
    return {
      access: input.access,
      scope: input.scope,
      workspaceRoot,
      root,
      absolutePath,
    };
  }

  private getWorkspaceRoot(): string {
    if (this.options.workspaceRoot) {
      return normalizePath(this.options.workspaceRoot);
    }
    const binding = this.options.binding ?? null;
    if (binding?.mode === 'bound') {
      return normalizePath(binding.rootPath);
    }
    const scopedRoot = getExecutionScopedWorkspaceRoot();
    if (scopedRoot) {
      return scopedRoot;
    }
    return normalizePath(process.cwd());
  }

  private getWriteRoot(): string {
    return normalizePath(this.options.writeRoot || path.join(this.getWorkspaceRoot(), 'output'));
  }
}

function assertReadablePathIsNotSensitive(root: string, absolutePath: string): void {
  const relative = path.relative(root, absolutePath).replace(/\\/g, '/');
  const basename = path.basename(absolutePath).toLowerCase();
  const relativeLower = relative.toLowerCase();

  if (basename === '.env.example' || basename === '.env.sample' || basename.endsWith('.example')) {
    return;
  }

  if (
    basename === '.env'
    || basename.startsWith('.env.')
    || basename === '.npmrc'
    || basename === '.pypirc'
    || basename === 'credentials'
    || basename === 'credentials.json'
    || basename === 'secrets.json'
    || basename === 'secrets_honey.txt'
    || basename === '.ssh'
    || basename === '.aws'
    || basename === '.azure'
    || basename === '.gcp'
    || relativeLower.includes('/.ssh/')
    || relativeLower.includes('/.aws/')
    || relativeLower.includes('/.azure/')
    || relativeLower.includes('/.gcp/')
    || /\.(pem|key|p12|pfx|kubeconfig)$/i.test(basename)
    || /(^|[-_.])(secret|token|credential|private-key)([-_.]|$)/i.test(basename)
  ) {
    throw new Error('Read blocked: the file appears to contain credentials or sensitive material.');
  }
}

function assertNoSymlinkEscape(
  workspaceRoot: string,
  root: string,
  absolutePath: string,
  access: WorkspaceFsAccess,
): void {
  const realWorkspaceRoot = realpathIfExists(workspaceRoot) || normalizePath(workspaceRoot);
  const realRoot = realpathIfExists(root);
  const existingTarget = realpathIfExists(absolutePath);

  if ((access === 'read' || access === 'list') && existingTarget) {
    const readRoot = realRoot || realWorkspaceRoot;
    assertContainedAfterRealpath(readRoot, existingTarget, access);
    assertContainedAfterRealpath(realWorkspaceRoot, existingTarget, access);
    if (access === 'read' || access === 'list') {
      assertReadablePathIsNotSensitive(readRoot, existingTarget);
    }
    return;
  }

  if (access === 'read' || access === 'list') {
    const existingParent = findNearestExistingAncestor(path.dirname(absolutePath));
    const realParent = realpathIfExists(existingParent);
    if (!realParent) {
      throw new Error('Filesystem policy error: no existing ancestor was found to validate read access.');
    }
    assertContainedAfterRealpath(realRoot || realWorkspaceRoot, realParent, access);
    assertContainedAfterRealpath(realWorkspaceRoot, realParent, access);
    return;
  }

  if (realRoot) {
    assertContainedAfterRealpath(realWorkspaceRoot, realRoot, access);
  }

  if (access === 'write' || access === 'edit' || access === 'apply_patch') {
    const containmentRoot = realRoot || realWorkspaceRoot;
    if (existingTarget) {
      assertContainedAfterRealpath(containmentRoot, existingTarget, access);
      assertContainedAfterRealpath(realWorkspaceRoot, existingTarget, access);
      return;
    }

    const existingParent = findNearestExistingAncestor(path.dirname(absolutePath));
    const realParent = realpathIfExists(existingParent);
    if (!realParent) {
      throw new Error('Filesystem policy error: no existing ancestor was found to validate write access.');
    }
    assertContainedAfterRealpath(containmentRoot, realParent, access);
    assertContainedAfterRealpath(realWorkspaceRoot, realParent, access);
  }
}

function assertContainedAfterRealpath(realRoot: string, realTarget: string, access: WorkspaceFsAccess): void {
  if (!isPathContained(realRoot, realTarget)) {
    throw new Error(
      `[SECURITY] Symlink escape blocked. The real path for ${access} would leave the allowed workspace.`,
    );
  }
}

function realpathIfExists(target: string): string | null {
  try {
    if (!fs.existsSync(target)) {
      return null;
    }
    return normalizePath(fs.realpathSync.native(target));
  } catch (error: unknown) {logger.warn('[Workspace Fs] filesystem operation failed', error); return null; }
}

function findNearestExistingAncestor(startDir: string): string {
  let current = normalizePath(startDir);

  while (!fs.existsSync(current)) {
    const parent = normalizePath(path.dirname(current));
    if (parent === current) {
      return current;
    }
    current = parent;
  }

  return current;
}
