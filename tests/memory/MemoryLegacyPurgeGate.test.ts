import { execFileSync, spawnSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

const REPO_ROOT = path.resolve(__dirname, '..', '..');
const GATE_SOURCE = path.join(REPO_ROOT, 'scripts', 'check-memory-legacy-purge.ts');
const TSX_CLI = path.join(REPO_ROOT, 'node_modules', 'tsx', 'dist', 'cli.mjs');

jest.setTimeout(120_000);

type GateResult = { status: number; stdout: string; stderr: string };

const runGate = (repository: string): GateResult => {
  const result = spawnSync(process.execPath, [TSX_CLI, 'scripts/check-memory-legacy-purge.ts'], {
    cwd: repository,
    encoding: 'utf8',
  });
  return { status: result.status ?? -1, stdout: result.stdout ?? '', stderr: result.stderr ?? '' };
};

const createRepository = (files: Record<string, string>): string => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'zavorth-memory-purge-gate-'));
  execFileSync('git', ['init', '--quiet'], { cwd: root });
  execFileSync('git', ['config', 'user.email', 'gate@zavorth.test'], { cwd: root });
  execFileSync('git', ['config', 'user.name', 'Zavorth Gate'], { cwd: root });

  fs.mkdirSync(path.join(root, 'scripts'), { recursive: true });
  fs.copyFileSync(GATE_SOURCE, path.join(root, 'scripts', 'check-memory-legacy-purge.ts'));
  fs.writeFileSync(path.join(root, 'package.json'), JSON.stringify({ type: 'module' }), 'utf8');

  for (const [relative, content] of Object.entries(files)) {
    const absolute = path.join(root, relative);
    fs.mkdirSync(path.dirname(absolute), { recursive: true });
    fs.writeFileSync(absolute, content, 'utf8');
  }

  // The fixture is a throwaway repository: every file of the fixture is
  // tracked on purpose, because the gate judges the tracked tree.
  execFileSync('git', ['add', '--all'], { cwd: root });
  return root;
};

const CLEAN_FILE = 'export const scope = (identity: string): string => identity;\n';

/**
 * The name of the parallel store, assembled at runtime.
 *
 * The gate reads every tracked file, this test included: a test that named
 * the dead table in full would be the first residue the gate reports.
 */
const PARALLEL_STORE = ['zavorth', 'learning', 'memory'].join('_');

describe('the memory purge gate', () => {
  const repositories: string[] = [];

  afterAll(() => {
    for (const repository of repositories) {
      fs.rmSync(repository, { recursive: true, force: true });
    }
  });

  const repository = (files: Record<string, string>): string => {
    const root = createRepository(files);
    repositories.push(root);
    return root;
  };

  it('passes when the tracked tree carries no residue', () => {
    const result = runGate(repository({ 'src/domain/memory/application/ProbeService.ts': CLEAN_FILE }));

    expect(result.status).toBe(0);
    expect(result.stdout).toContain('[memory-legacy-purge] OK');
  });

  it('fails when a recall contract brings the workspace hint back', () => {
    const result = runGate(
      repository({
        'src/contracts/memory/ProbeContract.ts': 'export type Probe = { workspaceHint?: string };\n',
      }),
    );

    expect(result.status).toBe(1);
    expect(result.stderr).toContain('the workspace hint on a recall');
    expect(result.stderr).toContain('src/contracts/memory/ProbeContract.ts');
  });

  it('fails when the parallel learning store comes back', () => {
    const result = runGate(
      repository({
        'src/domain/memory/application/ProbeService.ts':
          'export const rows = (db: { prepare: (sql: string) => { all: () => unknown[] } }) =>\n' +
          `  db.prepare('SELECT * FROM ${PARALLEL_STORE}').all();\n`,
      }),
    );

    expect(result.status).toBe(1);
    expect(result.stderr).toContain('the parallel learning store');
  });

  it('allows the line that drops the parallel learning store', () => {
    const result = runGate(
      repository({
        'src/domain/memory/application/ProbeService.ts':
          "export const drop = (db: { prepare: (sql: string) => { run: () => unknown } }) =>\n" +
          `  db.prepare('DROP TABLE IF EXISTS ${PARALLEL_STORE}').run();\n`,
      }),
    );

    expect(result.status).toBe(0);
  });

  it('fails when a file name keeps a dead path alive', () => {
    const result = runGate(repository({ 'src/domain/memory/application/LegacyProbe.ts': CLEAN_FILE }));

    expect(result.status).toBe(1);
    expect(result.stderr).toContain('the name of a file that keeps a dead path alive');
  });

  it('ignores the build output that the repository does not ship', () => {
    const root = repository({ 'src/domain/memory/application/ProbeService.ts': CLEAN_FILE });
    const compiled = path.join(root, 'src', 'domain', 'memory', 'application', 'ProbeService.js');
    fs.writeFileSync(compiled, 'export const scope = (hint) => hint.workspaceHint;\n', 'utf8');

    const result = runGate(root);

    expect(result.status).toBe(0);
    expect(result.stdout).toContain('[memory-legacy-purge] OK');
  });
});
