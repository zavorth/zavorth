// @vitest-environment node
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import { CodebaseIndexService } from '../electron/services/CodebaseIndexService';
import {
  createGitWorktree,
  listGitWorktrees,
  mergeGitWorktreeBranch,
  parseGitWorktreePorcelain,
  removeGitWorktree,
} from '../electron/services/GitWorktreeService';
import { IdeLspService, LspMessageParser, encodeLspMessage } from '../electron/services/IdeLspService';
import {
  acceptAllStagedPatches,
  acceptStagedPatch,
  appliedPatchBatchesStore,
  multiFilePatchQueueStore,
  rejectAllStagedPatches,
  rollbackLastAppliedBatch,
  stageMultiFilePatches,
} from '../src/core/workbench/MultiFilePatchQueue';

const tempDirs: string[] = [];

function makeTempDir(prefix: string): string {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), prefix));
  tempDirs.push(dir);
  return dir;
}

afterEach(() => {
  rejectAllStagedPatches();
  appliedPatchBatchesStore.set([]);
  while (tempDirs.length > 0) {
    const dir = tempDirs.pop();
    if (dir && fs.existsSync(dir)) {
      fs.rmSync(dir, { recursive: true, force: true });
    }
  }
});

describe('IDE Next Evolution Services', () => {
  it('encodes and parses fragmented LSP JSON-RPC frames cleanly', () => {
    const parser = new LspMessageParser();
    const frame1 = encodeLspMessage({ jsonrpc: '2.0', id: 1, result: { ok: true } });
    const frame2 = encodeLspMessage({ jsonrpc: '2.0', id: 2, result: { line: 42 } });
    const combined = Buffer.concat([frame1, frame2]);

    const partA = combined.subarray(0, 12);
    const partB = combined.subarray(12);

    expect(parser.push(partA)).toEqual([]);
    const decoded = parser.push(partB);
    expect(decoded).toHaveLength(2);
    expect(decoded[0]?.id).toBe(1);
    expect(decoded[1]?.id).toBe(2);
  });

  it('degrades gracefully when typescript-language-server is absent in workspace', async () => {
    const tmp = makeTempDir('zavorth-lsp-');
    const service = new IdeLspService();
    const status = await service.getStatus(tmp, 'typescript');
    expect(status.available).toBe(false);
    const def = await service.definition(tmp, path.join(tmp, 'a.ts'), 'const x = 1;', 1, 1);
    expect(def).toBeNull();
    service.shutdownAll();
  });

  it('stages, accepts, and atomically rolls back multi-file agent patches', () => {
    const applied = new Map<string, string>([
      ['src/a.ts', 'const a = 1;'],
      ['src/b.ts', 'const b = 2;'],
    ]);

    stageMultiFilePatches([
      {
        batchId: 'batch-1',
        filePath: 'src/a.ts',
        originalContent: 'const a = 1;',
        proposedContent: 'const a = 10;',
        description: 'Update a',
        source: 'chat',
      },
      {
        batchId: 'batch-1',
        filePath: 'src/b.ts',
        originalContent: 'const b = 2;',
        proposedContent: 'const b = 20;',
        description: 'Update b',
        source: 'subagent',
      },
    ]);

    expect(multiFilePatchQueueStore.get()).toHaveLength(2);

    const acceptedCount = acceptAllStagedPatches((filePath, content) => {
      applied.set(filePath, content);
    });
    expect(acceptedCount).toBe(2);
    expect(applied.get('src/a.ts')).toBe('const a = 10;');
    expect(applied.get('src/b.ts')).toBe('const b = 20;');
    expect(multiFilePatchQueueStore.get()).toHaveLength(0);

    const rolledBack = rollbackLastAppliedBatch((filePath, content) => {
      applied.set(filePath, content);
    });
    expect(rolledBack?.rollbackEntries).toHaveLength(2);
    expect(applied.get('src/a.ts')).toBe('const a = 1;');
    expect(applied.get('src/b.ts')).toBe('const b = 2;');

    stageMultiFilePatches([
      {
        batchId: 'batch-2',
        filePath: 'src/a.ts',
        originalContent: 'const a = 1;',
        proposedContent: 'const a = 99;',
        description: 'Single accept',
        source: 'ctrl-k',
      },
    ]);
    expect(acceptStagedPatch('src/a.ts', (p, c) => applied.set(p, c))).toBe(true);
    expect(applied.get('src/a.ts')).toBe('const a = 99;');
  });

  it('indexes workspace symbols and import edges locally', async () => {
    const tmp = makeTempDir('zavorth-index-');
    fs.mkdirSync(path.join(tmp, 'src'), { recursive: true });
    fs.writeFileSync(
      path.join(tmp, 'src', 'math.ts'),
      "export function computeVectorNorm(x: number) { return Math.abs(x); }\nexport interface VectorPoint { x: number; }\n",
      'utf8',
    );
    fs.writeFileSync(
      path.join(tmp, 'src', 'app.ts'),
      "import { computeVectorNorm } from './math';\nexport class AppRunner {}\n",
      'utf8',
    );

    const indexer = new CodebaseIndexService();
    const stats = await indexer.buildIndex(tmp);
    expect(stats.fileCount).toBe(2);
    expect(stats.symbolCount).toBe(3);
    expect(stats.edgeCount).toBe(1);

    const result = await indexer.query(tmp, 'computeVectorNorm');
    expect(result.symbols[0]?.name).toBe('computeVectorNorm');
    expect(result.symbols[0]?.relativePath).toBe('src/math.ts');
    expect(result.relatedEdges[0]?.specifier).toBe('./math');
  });

  it('parses porcelain output and creates/lists/merges/removes real git worktrees', async () => {
    const parsed = parseGitWorktreePorcelain(
      'worktree /repo\nHEAD abcdef123456\nbranch refs/heads/main\n\nworktree /repo/.zavorth/worktrees/feat\nHEAD 1234567890ab\nbranch refs/heads/feat\n',
      '/repo',
    );
    expect(parsed).toHaveLength(2);
    expect(parsed[0]?.isMain).toBe(true);
    expect(parsed[1]?.branch).toBe('feat');

    const repo = makeTempDir('zavorth-wt-');
    const cleanEnv: NodeJS.ProcessEnv = { ...process.env };
    delete cleanEnv.GIT_DIR;
    delete cleanEnv.GIT_WORK_TREE;
    delete cleanEnv.GIT_INDEX_FILE;
    delete cleanEnv.GIT_OBJECT_DIRECTORY;
    delete cleanEnv.GIT_ALTERNATE_OBJECT_DIRECTORIES;
    delete cleanEnv.GIT_COMMON_DIR;
    execFileSync('git', ['init'], { cwd: repo, env: cleanEnv });
    execFileSync('git', ['config', 'user.email', 'test@zavorth.local'], { cwd: repo, env: cleanEnv });
    execFileSync('git', ['config', 'user.name', 'Zavorth Test'], { cwd: repo, env: cleanEnv });
    fs.writeFileSync(path.join(repo, 'README.md'), 'init\n', 'utf8');
    execFileSync('git', ['add', '.'], { cwd: repo, env: cleanEnv });
    execFileSync('git', ['commit', '-m', 'init'], { cwd: repo, env: cleanEnv });

    const created = await createGitWorktree(repo, 'agent/isolated-task');
    expect(created.ok).toBe(true);
    expect(created.createdPath && fs.existsSync(created.createdPath)).toBe(true);

    const list = await listGitWorktrees(repo);
    expect(list.some((w) => w.branch === 'agent/isolated-task')).toBe(true);

    fs.writeFileSync(path.join(created.createdPath!, 'feature.txt'), 'done\n', 'utf8');
    execFileSync('git', ['add', '.'], { cwd: created.createdPath!, env: cleanEnv });
    execFileSync('git', ['commit', '-m', 'agent work'], { cwd: created.createdPath!, env: cleanEnv });

    const merged = await mergeGitWorktreeBranch(repo, 'agent/isolated-task');
    expect(merged.ok).toBe(true);
    expect(fs.existsSync(path.join(repo, 'feature.txt'))).toBe(true);

    const removed = await removeGitWorktree(repo, created.createdPath!, 'agent/isolated-task');
    expect(removed.ok).toBe(true);
  });
});
