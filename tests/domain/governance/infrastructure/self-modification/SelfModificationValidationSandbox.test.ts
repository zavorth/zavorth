import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { SelfModificationValidationSandbox } from '../../../../../src/domain/governance/infrastructure/self-modification/SelfModificationValidationSandbox';

// The suite lives five levels below the repo root
// (tests/domain/governance/infrastructure/self-modification).
const repoRoot = path.resolve(__dirname, '..', '..', '..', '..', '..');
const repoTscScript = path.join(repoRoot, 'node_modules', 'typescript', 'bin', 'tsc');

type FileSnapshot = {
  content: string;
  mtimeMs: number;
};

function snapshotFile(filePath: string): FileSnapshot {
  const stats = fs.statSync(filePath);
  return { content: fs.readFileSync(filePath, 'utf8'), mtimeMs: stats.mtimeMs };
}

function createSandboxInstance(
  projectRoot: string,
  overrides: { timeoutMs?: number; tscScriptPath?: string } = {},
): SelfModificationValidationSandbox {
  return new SelfModificationValidationSandbox({
    projectRoot,
    sandboxRootDir: path.join(projectRoot, 'tmp', 'selfmod-validation'),
    tscScriptPath: repoTscScript,
    ...overrides,
  });
}

describe('SelfModificationValidationSandbox', () => {
  let projectRoot: string;
  let sandboxRootDir: string;

  beforeEach(() => {
    projectRoot = fs.mkdtempSync(path.join(os.tmpdir(), 'zavorth-selfmod-sandbox-'));
    sandboxRootDir = path.join(projectRoot, 'tmp', 'selfmod-validation');
    fs.mkdirSync(path.join(projectRoot, 'src'), { recursive: true });
  });

  afterEach(() => {
    try {
      fs.rmSync(projectRoot, { recursive: true, force: true });
    } catch {
      // Best-effort temp cleanup; the sandbox itself must already be gone.
    }
  });

  it('typechecks a valid .ts proposal without touching the real file', async () => {
    const realFile = path.join(projectRoot, 'src', 'sample.ts');
    fs.writeFileSync(realFile, 'export const value = 1;\n', 'utf8');
    const before = snapshotFile(realFile);

    const report = await createSandboxInstance(projectRoot).validateChanges([
      { relativePath: 'src/sample.ts', content: 'export const value = 2;\n' },
    ]);

    expect(report.passes).toBe(true);
    expect(report.results).toHaveLength(1);
    expect(report.results[0]).toEqual(
      expect.objectContaining({ name: 'typecheck:sandbox', passes: true }),
    );

    const after = snapshotFile(realFile);
    expect(after.content).toBe(before.content);
    expect(after.mtimeMs).toBe(before.mtimeMs);

    expect(fs.existsSync(sandboxRootDir)).toBe(true);
    expect(fs.readdirSync(sandboxRootDir)).toHaveLength(0);
  }, 45_000);

  it('fails a .ts proposal with type errors and leaves the real file intact', async () => {
    const realFile = path.join(projectRoot, 'src', 'sample.ts');
    fs.writeFileSync(realFile, 'export const value = 1;\n', 'utf8');
    const before = snapshotFile(realFile);

    const report = await createSandboxInstance(projectRoot).validateChanges([
      { relativePath: 'src/sample.ts', content: 'export const value: number = "not a number";\n' },
    ]);

    expect(report.passes).toBe(false);
    expect(report.results[0]?.passes).toBe(false);
    expect(report.results[0]?.detail ?? '').toMatch(/TS2322/);

    const after = snapshotFile(realFile);
    expect(after.content).toBe(before.content);
    expect(after.mtimeMs).toBe(before.mtimeMs);

    expect(fs.readdirSync(sandboxRootDir)).toHaveLength(0);
  }, 45_000);

  it('rejects invalid .json proposals in memory without touching the real file', async () => {
    const realFile = path.join(projectRoot, 'config', 'app.json');
    fs.mkdirSync(path.dirname(realFile), { recursive: true });
    fs.writeFileSync(realFile, '{"a":1}', 'utf8');
    const before = snapshotFile(realFile);

    const report = await createSandboxInstance(projectRoot).validateChanges([
      { relativePath: 'config/app.json', content: '{"a": ' },
    ]);

    expect(report.passes).toBe(false);
    expect(report.results[0]?.name).toBe('config/app.json');
    expect(report.results[0]?.detail ?? '').toMatch(/JSON invalid/);

    const after = snapshotFile(realFile);
    expect(after.content).toBe(before.content);
    expect(after.mtimeMs).toBe(before.mtimeMs);

    // JSON candidates are parsed in memory: no sandbox copy is ever created.
    expect(fs.existsSync(sandboxRootDir)).toBe(false);
  });

  it('kills a hung compiler child on timeout, writes nothing real and cleans the sandbox', async () => {
    const realFile = path.join(projectRoot, 'src', 'sample.ts');
    fs.writeFileSync(realFile, 'export const value = 1;\n', 'utf8');
    const before = snapshotFile(realFile);

    const hungCompiler = path.join(projectRoot, 'hung-compiler.js');
    fs.writeFileSync(hungCompiler, 'setInterval(() => {}, 1000);\n', 'utf8');

    const sandbox = createSandboxInstance(projectRoot, {
      tscScriptPath: hungCompiler,
      timeoutMs: 750,
    });

    const startedAt = Date.now();
    const report = await sandbox.validateChanges([
      { relativePath: 'src/sample.ts', content: 'export const value = 2;\n' },
    ]);
    const durationMs = Date.now() - startedAt;

    expect(report.passes).toBe(false);
    expect(report.results[0]?.detail ?? '').toMatch(/timed out/i);
    // The child must die promptly: a leak here would hang previews for the
    // full timeout and keep jest alive after the suite.
    expect(durationMs).toBeLessThan(30_000);

    const after = snapshotFile(realFile);
    expect(after.content).toBe(before.content);
    expect(after.mtimeMs).toBe(before.mtimeMs);

    expect(fs.readdirSync(sandboxRootDir)).toHaveLength(0);
  }, 45_000);

  it('typechecks multi-file changesets together over the sandbox copies', async () => {
    const realBox = path.join(projectRoot, 'src', 'box.ts');
    const realUsesBox = path.join(projectRoot, 'src', 'uses-box.ts');
    fs.writeFileSync(realBox, 'export const box = 1;\n', 'utf8');
    fs.writeFileSync(realUsesBox, 'export const total = 1;\n', 'utf8');
    const beforeBox = snapshotFile(realBox);
    const beforeUsesBox = snapshotFile(realUsesBox);

    const passing = await createSandboxInstance(projectRoot).validateChanges([
      { relativePath: 'src/box.ts', content: 'export const box = 42;\n' },
      {
        relativePath: 'src/uses-box.ts',
        content: "import { box } from './box.js';\nexport const total: number = box + 1;\n",
      },
    ]);
    expect(passing.passes).toBe(true);

    expect(snapshotFile(realBox)).toEqual(beforeBox);
    expect(snapshotFile(realUsesBox)).toEqual(beforeUsesBox);
    expect(fs.readdirSync(sandboxRootDir)).toHaveLength(0);
  }, 45_000);

  it('fails multi-file changesets whose sandbox copies disagree on types', async () => {
    const realBox = path.join(projectRoot, 'src', 'box.ts');
    const realUsesBox = path.join(projectRoot, 'src', 'uses-box.ts');
    fs.writeFileSync(realBox, 'export const box = 1;\n', 'utf8');
    fs.writeFileSync(realUsesBox, 'export const total = 1;\n', 'utf8');
    const beforeBox = snapshotFile(realBox);
    const beforeUsesBox = snapshotFile(realUsesBox);

    const failing = await createSandboxInstance(projectRoot).validateChanges([
      { relativePath: 'src/box.ts', content: 'export const box = 42;\n' },
      {
        relativePath: 'src/uses-box.ts',
        content: "import { box } from './box.js';\nexport const total: string = box;\n",
      },
    ]);
    expect(failing.passes).toBe(false);
    expect(failing.results[0]?.detail ?? '').toMatch(/TS2322/);

    expect(snapshotFile(realBox)).toEqual(beforeBox);
    expect(snapshotFile(realUsesBox)).toEqual(beforeUsesBox);
    expect(fs.readdirSync(sandboxRootDir)).toHaveLength(0);
  }, 45_000);

  it('blocks candidates whose relative path escapes the project root', async () => {
    const report = await createSandboxInstance(projectRoot).validateChanges([
      { relativePath: '../outside.ts', content: 'export const value = 2;\n' },
    ]);

    expect(report.passes).toBe(false);
    expect(report.results[0]?.passes).toBe(false);
    expect(report.results[0]?.detail ?? '').toMatch(/escapes the project root/);
  });

  it('validates markdown docs-tier candidates in memory: valid passes, empty fails', async () => {
    const report = await createSandboxInstance(projectRoot).validateChanges([
      { relativePath: 'docs/guide.md', content: '# Guide\n\nDocs tier content.\n' },
    ]);

    expect(report.passes).toBe(true);
    expect(report.results[0]).toEqual(
      expect.objectContaining({ name: 'docs/guide.md', passes: true }),
    );

    const empty = await createSandboxInstance(projectRoot).validateChanges([
      { relativePath: 'docs/empty.md', content: '   \n' },
    ]);

    expect(empty.passes).toBe(false);
    expect(empty.results[0]?.name).toBe('docs/empty.md');
    expect(empty.results[0]?.detail ?? '').toMatch(/Markdown content is empty/);

    // Markdown candidates are checked in memory: no sandbox copy is ever created.
    expect(fs.existsSync(sandboxRootDir)).toBe(false);
  });

  it('validates yaml docs-tier candidates in memory: valid passes, broken yaml fails', async () => {
    const valid = await createSandboxInstance(projectRoot).validateChanges([
      { relativePath: 'config/pack.yml', content: 'name: pack-a\nversion: 0.2.0\n' },
    ]);

    expect(valid.passes).toBe(true);
    expect(valid.results[0]).toEqual(
      expect.objectContaining({ name: 'config/pack.yml', passes: true }),
    );

    const broken = await createSandboxInstance(projectRoot).validateChanges([
      { relativePath: 'config/pack.yaml', content: 'name: "unclosed quote\n' },
    ]);

    expect(broken.passes).toBe(false);
    expect(broken.results[0]?.name).toBe('config/pack.yaml');
    expect(broken.results[0]?.detail ?? '').toMatch(/YAML invalid/);

    // YAML candidates are parsed in memory: no sandbox copy is ever created.
    expect(fs.existsSync(sandboxRootDir)).toBe(false);
  });

  it('reports per-file docs-tier outcomes inside a mixed changeset', async () => {
    const report = await createSandboxInstance(projectRoot).validateChanges([
      { relativePath: 'docs/guide.md', content: '# Guide\n' },
      { relativePath: 'config/pack.yml', content: 'name: "unclosed quote\n' },
    ]);

    expect(report.passes).toBe(false);
    expect(report.results).toEqual([
      expect.objectContaining({ name: 'docs/guide.md', passes: true }),
      expect.objectContaining({ name: 'config/pack.yml', passes: false }),
    ]);
  });
});
