import fs from 'fs';
import path from 'path';
import { standardWorkspaceBlocklist } from '../../../workspace/index.js';
import { assertSafeRawPathInput } from '../../../execution/infrastructure/environment/LocalExecutionEnvironment.js';

export class WorkspacePathGuard {
  private readonly rootPath: string;
  /** Canonical composable blocklist shared with the local FS tools. */
  private readonly blocklist = standardWorkspaceBlocklist();

  constructor(workspaceRoot: string) {
    if (!workspaceRoot) {
      throw new Error('Workspace root path is required.');
    }

    const resolvedRoot = path.resolve(workspaceRoot);
    if (!fs.existsSync(resolvedRoot)) {
      throw new Error(`Workspace root path does not exist: ${workspaceRoot}`);
    }

    const stat = fs.statSync(resolvedRoot);
    if (!stat.isDirectory()) {
      throw new Error(`Workspace root path is not a directory: ${workspaceRoot}`);
    }

    // Get realpath of root
    this.rootPath = fs.realpathSync.native(resolvedRoot);

    // Reject dangerous system/filesystem roots
    const normalizedRoot = this.rootPath.replace(/\\/g, '/').toLowerCase();

    // Check for Windows system root (e.g. C:/)
    if (/^[a-z]:\/$/i.test(normalizedRoot) || normalizedRoot === '/' || normalizedRoot === 'c:/windows' || normalizedRoot === 'c:/windows/system32') {
      throw new Error(`Workspace root path is a dangerous system directory: ${workspaceRoot}`);
    }
  }

  public getRoot(): string {
    return this.rootPath;
  }

  private validateContainment(targetPath: string): void {
    const resolved = path.resolve(targetPath);
    const isWin = process.platform === 'win32';
    const normRoot = isWin ? this.rootPath.toLowerCase() : this.rootPath;
    const normResolved = isWin ? resolved.toLowerCase() : resolved;
    const relative = path.relative(normRoot, normResolved);
    if (relative.startsWith('..') || path.isAbsolute(relative)) {
      throw new Error('Path traversal detected or path outside workspace');
    }
    if (!normResolved.startsWith(normRoot + path.sep) && normResolved !== normRoot) {
      throw new Error('Path traversal detected or path outside workspace');
    }
  }

  /**
   * Lexical containment already passed, so an escaping realpath can only come
   * from a link/junction planted inside the workspace. Name that threat
   * explicitly instead of reporting a plain traversal.
   */
  private validateRealPathContainment(realPath: string, inputPath: string): void {
    try {
      this.validateContainment(realPath);
    } catch (error) {
      if (error instanceof Error && error.message.includes('Path traversal detected')) {
        throw new Error(`Dangerous symlink outside workspace detected: ${inputPath}`);
      }
      throw error;
    }
  }

  private validateBlocklist(targetPath: string): void {
    const relative = path.relative(this.rootPath, targetPath).replace(/\\/g, '/');
    const ruleId = this.blocklist.evaluate(relative, targetPath);
    if (ruleId === null) {
      return;
    }
    if (ruleId.startsWith('vcs.')) {
      throw new Error('Access to Git metadata directory is blocked.');
    }
    const basename = targetPath.replace(/\\/g, '/').split('/').pop() ?? targetPath;
    throw new Error(`Access to sensitive file "${basename}" is blocked.`);
  }

  /**
   * Resolves and validates an existing path inside the workspace root.
   */
  public resolveExisting(inputPath: string): string {
    if (!inputPath) {
      throw new Error('Input path is required.');
    }
    assertSafeRawPathInput(inputPath);
    const resolvedPath = path.resolve(this.rootPath, inputPath);
    this.validateContainment(resolvedPath);
    if (!fs.existsSync(resolvedPath)) {
      throw new Error(`Path does not exist: ${inputPath}`);
    }
    const realPath = fs.realpathSync.native(resolvedPath);
    this.validateRealPathContainment(realPath, inputPath);
    this.validateBlocklist(resolvedPath);
    this.validateBlocklist(realPath);
    return realPath;
  }

  /**
   * Resolves and validates a path for writing inside the workspace root.
   * Recursively validates parent directories if the path itself does not exist.
   */
  public resolveForWrite(inputPath: string): string {
    if (!inputPath) {
      throw new Error('Input path is required.');
    }
    const resolvedPath = path.resolve(this.rootPath, inputPath);

    // Recursively check first existing parent directory
    let current = resolvedPath;
    let parent = path.dirname(current);
    while (parent !== current && !fs.existsSync(parent)) {
      current = parent;
      parent = path.dirname(current);
    }

    const realParent = fs.realpathSync(parent);
    // Lexical containment first: a plain `../` or absolute outside path is a
    // traversal, not a symlink. Only a lexically-contained path whose real
    // target escapes can be attributed to a planted link/junction.
    this.validateContainment(resolvedPath);
    this.validateRealPathContainment(realParent, inputPath);
    this.validateBlocklist(resolvedPath);

    // If target itself exists, validate its resolved realpath too
    if (fs.existsSync(resolvedPath)) {
      const realPath = fs.realpathSync(resolvedPath);
      this.validateRealPathContainment(realPath, inputPath);
      this.validateBlocklist(realPath);
    }

    return resolvedPath;
  }

  /**
   * Resolves and validates input path inside the workspace root.
   * Throws Error if traversal or blocklisted files are accessed.
   */
  public resolve(inputPath: string): string {
    return this.resolveForWrite(inputPath);
  }

  /**
   * Checks if directory or file should be pruned/ignored during listings or searches.
   */
  public shouldPrune(relativePath: string): boolean {
    const parts = relativePath.replace(/\\/g, '/').toLowerCase().split('/');
    const pruneDirs = ['node_modules', 'dist', 'build', '.next', '.cache', 'coverage', '.git'];
    return parts.some(part => pruneDirs.includes(part));
  }
}
