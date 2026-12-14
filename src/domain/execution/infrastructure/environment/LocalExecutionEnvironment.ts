import fs from 'node:fs';
import fsp from 'node:fs/promises';
import path from 'node:path';
import { spawn } from 'node:child_process';
import type {
  EnvironmentExecRequest,
  EnvironmentExecResult,
  EnvironmentFileStat,
  IEnvironmentFsPort,
  IEnvironmentPathCodec,
  IEnvironmentProcessPort,
  IExecutionEnvironment,
} from '../../domain/ports/IExecutionEnvironment.js';

const IS_WINDOWS = process.platform === 'win32';
const SHORT_83_SEGMENT = /~\d+(?:\.[^.]+)?$/;

function normalizeForComparison(p: string): string {
  return IS_WINDOWS ? p.toLowerCase() : p;
}

/**
 * Rejects Windows/POSIX path tricks before lexical or realpath resolution:
 * extended prefixes (`\\?\`), UNC paths (`\\server\share`), drive-relative
 * paths (`C:foo`), NTFS Alternate Data Streams (`file::$DATA`), trailing dots
 * or spaces (`AGENTS.md.`), and 8.3 short filenames (`PROGRA~1`).
 */
export function assertSafeRawPathInput(rawPath: string): void {
  if (!rawPath || typeof rawPath !== 'string' || rawPath.trim().length === 0) {
    throw new Error('Path must be a non-empty string.');
  }
  if (rawPath.includes('\0')) {
    throw new Error('Null byte in path is forbidden.');
  }
  if (/^\\\\\?\\/i.test(rawPath) || /^\\\\\.\\/i.test(rawPath) || /^\\\\[^\\]+\\/i.test(rawPath) || /^\/\/[^/]+\//i.test(rawPath)) {
    throw new Error(`UNC or Windows device path is forbidden: "${rawPath}"`);
  }
  if (/^[a-zA-Z]:(?![\\/])/.test(rawPath)) {
    throw new Error(`Drive-relative path is forbidden: "${rawPath}"`);
  }
  const withoutDrive = rawPath.replace(/^[a-zA-Z]:/, '');
  if (withoutDrive.includes(':')) {
    throw new Error(`NTFS Alternate Data Stream or colon in path is forbidden: "${rawPath}"`);
  }
  const segments = rawPath.split(/[\\/]+/).filter(Boolean);
  for (const segment of segments) {
    if (segment === '.' || segment === '..') {
      continue;
    }
    if (segment.endsWith('.') || segment.endsWith(' ')) {
      throw new Error(`Trailing dot or space in path segment is forbidden: "${segment}"`);
    }
    if (IS_WINDOWS && SHORT_83_SEGMENT.test(segment)) {
      throw new Error(`Windows 8.3 short filename segment is forbidden: "${segment}"`);
    }
  }
}

export class LocalEnvironmentPathCodec implements IEnvironmentPathCodec {
  private readonly canonicalRoot: string;

  public constructor(workspaceRoot: string) {
    const resolved = path.resolve(workspaceRoot);
    this.canonicalRoot = fs.realpathSync.native(resolved);
  }

  public getWorkspaceRoot(): string {
    return this.canonicalRoot;
  }

  public resolveContainedPath(inputPath: string, requireExisting = false): string {
    assertSafeRawPathInput(inputPath);
    const resolved = path.resolve(this.canonicalRoot, inputPath);
    this.assertLexicalContainment(resolved);

    if (fs.existsSync(resolved)) {
      const real = fs.realpathSync.native(resolved);
      this.assertLexicalContainment(real);
      return real;
    }

    if (requireExisting) {
      throw new Error(`Path does not exist: "${inputPath}"`);
    }

    // Verify nearest existing ancestor via realpath to defeat planted junctions/symlinks.
    let probe = path.dirname(resolved);
    while (!fs.existsSync(probe)) {
      const parent = path.dirname(probe);
      if (parent === probe) break;
      probe = parent;
    }
    if (fs.existsSync(probe)) {
      const realAncestor = fs.realpathSync.native(probe);
      this.assertLexicalContainment(realAncestor);
    }

    return resolved;
  }

  private assertLexicalContainment(target: string): void {
    const normRoot = normalizeForComparison(this.canonicalRoot);
    const normTarget = normalizeForComparison(path.resolve(target));
    if (normTarget !== normRoot && !normTarget.startsWith(normRoot + path.sep)) {
      throw new Error(`Path escapes workspace root: "${target}"`);
    }
  }
}

export class LocalExecutionEnvironment implements IExecutionEnvironment {
  public readonly environmentId: string;
  public readonly kind = 'local' as const;
  public readonly paths: IEnvironmentPathCodec;
  public readonly fs: IEnvironmentFsPort;
  public readonly process: IEnvironmentProcessPort;

  public constructor(workspaceRoot: string, environmentId = 'local') {
    this.environmentId = environmentId;
    const codec = new LocalEnvironmentPathCodec(workspaceRoot);
    this.paths = codec;

    this.fs = {
      readFile: async (inputPath: string) => {
        const safePath = codec.resolveContainedPath(inputPath, true);
        return fsp.readFile(safePath, 'utf8');
      },
      writeFile: async (inputPath: string, content: string) => {
        const safePath = codec.resolveContainedPath(inputPath, false);
        await fsp.mkdir(path.dirname(safePath), { recursive: true });
        await fsp.writeFile(safePath, content, 'utf8');
      },
      stat: async (inputPath: string): Promise<EnvironmentFileStat> => {
        const safePath = codec.resolveContainedPath(inputPath, true);
        const s = await fsp.stat(safePath);
        return {
          isFile: s.isFile(),
          isDirectory: s.isDirectory(),
          sizeBytes: s.size,
          mtimeMs: s.mtimeMs,
        };
      },
      exists: async (inputPath: string) => {
        try {
          const safePath = codec.resolveContainedPath(inputPath, false);
          return fs.existsSync(safePath);
        } catch {
          return false;
        }
      },
      listDirectory: async (inputPath: string) => {
        const safePath = codec.resolveContainedPath(inputPath, true);
        return fsp.readdir(safePath);
      },
    };

    this.process = {
      execArgv: async (request: EnvironmentExecRequest): Promise<EnvironmentExecResult> => {
        const startedAt = Date.now();
        const cwd = request.cwd
          ? codec.resolveContainedPath(request.cwd, true)
          : codec.getWorkspaceRoot();
        const timeoutMs = request.timeoutMs ?? 30_000;

        return new Promise<EnvironmentExecResult>((resolve) => {
          const child = spawn(request.command, [...(request.args ?? [])], {
            cwd,
            shell: false,
            env: request.env ? { ...process.env, ...request.env } : process.env,
            stdio: ['ignore', 'pipe', 'pipe'],
            windowsHide: true,
          });
          let stdout = '';
          let stderr = '';
          let settled = false;

          const timer = setTimeout(() => {
            if (!settled) {
              child.kill();
            }
          }, timeoutMs);

          child.stdout?.on('data', (chunk: Buffer) => {
            stdout += chunk.toString('utf8');
          });
          child.stderr?.on('data', (chunk: Buffer) => {
            stderr += chunk.toString('utf8');
          });
          child.on('error', (err: Error) => {
            if (settled) return;
            settled = true;
            clearTimeout(timer);
            resolve({
              stdout,
              stderr: stderr || err.message,
              exitCode: -1,
              durationMs: Date.now() - startedAt,
            });
          });
          child.on('close', (code: number | null) => {
            if (settled) return;
            settled = true;
            clearTimeout(timer);
            resolve({
              stdout,
              stderr,
              exitCode: typeof code === 'number' ? code : -1,
              durationMs: Date.now() - startedAt,
            });
          });
        });
      },
    };
  }
}
