import fs from 'fs';
import os from 'os';
import path from 'path';
import crypto from 'crypto';
import { logger } from '../../../../../src/logger.js';
import { SelfModificationValidationSandbox } from '../../../../../src/domain/governance/infrastructure/self-modification/SelfModificationValidationSandbox';
import {
  APPLY_BUILD_GATE_TIMEOUT_MS,
  type SelfmodIsolatedCommandRun,
  type SelfmodIsolationPlaneLike,
} from '../../../../../src/domain/governance/infrastructure/self-modification/SelfModificationValidationSupport';
import { SelfModificationApplySupport } from '../../../../../src/domain/governance/infrastructure/self-modification/SelfModificationApplySupport';
import { SelfModificationPathPolicyService } from '../../../../../src/domain/governance/infrastructure/self-modification/SelfModificationPathPolicyService';
import type { ChangeSetManifest } from '../../../../../src/domain/governance/infrastructure/self-modification/SelfModificationCommandTypes';

const POLICY_FIXTURE = {
  schemaVersion: 'zavorth.selfmod-path-policy.v1',
  allowedExtensions: ['.ts', '.md'],
  rules: [
    { id: 'skills', pattern: 'skills/**', tier: 'standard' },
    { id: 'src-core', pattern: 'src/**', tier: 'core', requiresBuildMode: true, requiresOwnerOrTrusted: true },
  ],
  blocked: ['node_modules/**', '.git/**', '.env', '.env.*', 'dist/**'],
  validationCommands: [],
  requireValidationCommandsOnApply: false,
  skipDeepBuildValidationForTiers: ['standard'],
  promoteHintOnApply: true,
};

function sha256(content: string): string {
  return crypto.createHash('sha256').update(content, 'utf8').digest('hex');
}

describe('SelfModificationValidationSandbox orphan sweep (A1)', () => {
  const fixedNow = new Date('2026-10-04T12:00:00.000Z');
  const threeDaysAgo = new Date('2026-10-01T12:00:00.000Z');
  const recent = new Date('2026-10-04T11:00:00.000Z');
  let projectRoot: string;
  let sandboxRootDir: string;

  beforeEach(() => {
    projectRoot = fs.mkdtempSync(path.join(os.tmpdir(), 'zavorth-selfmod-orphans-'));
    sandboxRootDir = path.join(projectRoot, 'tmp', 'selfmod-validation');
    fs.mkdirSync(path.join(sandboxRootDir, 'old-orphan'), { recursive: true });
    fs.mkdirSync(path.join(sandboxRootDir, 'fresh-run'), { recursive: true });
    fs.mkdirSync(path.join(sandboxRootDir, 'locked-orphan'), { recursive: true });
    fs.writeFileSync(path.join(sandboxRootDir, 'notes.txt'), 'loose file, never a sandbox run', 'utf8');
    fs.utimesSync(path.join(sandboxRootDir, 'old-orphan'), threeDaysAgo, threeDaysAgo);
    fs.utimesSync(path.join(sandboxRootDir, 'locked-orphan'), threeDaysAgo, threeDaysAgo);
    fs.utimesSync(path.join(sandboxRootDir, 'fresh-run'), recent, recent);
  });

  afterEach(() => {
    jest.restoreAllMocks();
    try {
      fs.rmSync(projectRoot, { recursive: true, force: true });
    } catch {
      // best-effort cleanup
    }
  });

  it('removes sandbox run directories older than the TTL and keeps fresh ones and loose files', () => {
    expect(() => {
      new SelfModificationValidationSandbox({ projectRoot, sandboxRootDir, now: () => fixedNow });
    }).not.toThrow();

    expect(fs.existsSync(path.join(sandboxRootDir, 'old-orphan'))).toBe(false);
    expect(fs.existsSync(path.join(sandboxRootDir, 'fresh-run'))).toBe(true);
    expect(fs.existsSync(path.join(sandboxRootDir, 'notes.txt'))).toBe(true);
  });

  it('warns (typed, non-fatal) when one orphan cannot be removed and keeps sweeping', () => {
    const warnSpy = jest.spyOn(logger, 'warn').mockImplementation(() => {});
    const realRmSync = fs.rmSync.bind(fs);
    jest.spyOn(fs, 'rmSync').mockImplementation(((target: fs.PathLike, options?: fs.RmOptions) => {
      if (String(target).includes('locked-orphan')) {
        throw new Error('EBUSY: resource locked by another process');
      }
      return realRmSync(target, options);
    }) as typeof fs.rmSync);

    expect(() => {
      new SelfModificationValidationSandbox({ projectRoot, sandboxRootDir, now: () => fixedNow });
    }).not.toThrow();

    // The locked orphan survived this pass but did not stop the sweep.
    expect(fs.existsSync(path.join(sandboxRootDir, 'locked-orphan'))).toBe(true);
    expect(fs.existsSync(path.join(sandboxRootDir, 'old-orphan'))).toBe(false);
    expect(warnSpy).toHaveBeenCalled();
    const warnMessage = String(
      warnSpy.mock.calls.find(([message]) => String(message).includes('orphan sandbox'))?.[0] || '',
    );
    expect(warnMessage).toContain('[Self Modification Validation Sandbox] failed to remove orphan sandbox directory');

    // Next construction (lock released) sweeps the leftover orphan too.
    jest.restoreAllMocks();
    new SelfModificationValidationSandbox({ projectRoot, sandboxRootDir, now: () => fixedNow });
    expect(fs.existsSync(path.join(sandboxRootDir, 'locked-orphan'))).toBe(false);
  });

  it('constructs safely when the sandbox root does not exist yet', () => {
    expect(() => {
      new SelfModificationValidationSandbox({
        projectRoot,
        sandboxRootDir: path.join(projectRoot, 'tmp', 'not-created-yet'),
        now: () => fixedNow,
      });
    }).not.toThrow();
  });
});

describe('SelfModificationApplySupport isolated core-tier build gate (A2)', () => {
  let projectRoot: string;
  let isolatedRoot: string;
  let historyDir: string;

  type PrepareInput = Parameters<SelfmodIsolationPlaneLike['prepare']>[0];
  type PreparedIsolation = Awaited<ReturnType<SelfmodIsolationPlaneLike['prepare']>>;
  type DisposeInput = Parameters<SelfmodIsolationPlaneLike['dispose']>[0];
  type IsolatedRunnerInput = {
    command: string;
    cwd: string;
    env: NodeJS.ProcessEnv;
    timeoutMs: number;
  };

  type GateFixture = {
    applySupport: SelfModificationApplySupport;
    plane: {
      prepare: jest.Mock<Promise<PreparedIsolation>, [PrepareInput]>;
      dispose: jest.Mock<Promise<boolean>, [DisposeInput]>;
    };
    runIsolatedCommand: jest.Mock<Promise<SelfmodIsolatedCommandRun>, [IsolatedRunnerInput]>;
    safeApply: jest.Mock<Promise<{ success: boolean; reason: string }>, [string, string]>;
    artifact: ChangeSetManifest;
  };

  function createFixture(config: {
    paths: Array<{ relativePath: string; currentContent: string; nextContent: string }>;
    validationCommands?: string[];
    requireValidationCommandsOnApply?: boolean;
    withRunCommandRunner?: boolean;
  }): GateFixture {
    const previewId = 'gate-preview-1';
    const artifact: ChangeSetManifest = {
      kind: 'goal',
      previewId,
      goal: 'fixture goal',
      summary: 'Fixture changeset.',
      createdAt: new Date().toISOString(),
      requestedBy: '42',
      resourceImpact: { ramIdleMb: 0, diskMb: 0, processCount: 0 },
      validationPlan: [],
      shadowWorkspaceDir: path.join(projectRoot, 'tmp', 'shadow'),
      ...(config.validationCommands ? { validationCommands: config.validationCommands } : {}),
      ...(config.requireValidationCommandsOnApply ? { requireValidationCommandsOnApply: true } : {}),
      changes: config.paths.map((entry) => ({
        relativePath: entry.relativePath,
        absolutePath: path.join(projectRoot, entry.relativePath),
        instruction: 'fixture instruction',
        summary: 'Fixture change.',
        generatedContent: entry.nextContent,
        currentContent: entry.currentContent,
        originalHash: sha256(entry.currentContent),
        originalExists: true,
      })),
      validations: [],
    };

    for (const entry of config.paths) {
      fs.mkdirSync(path.dirname(path.join(projectRoot, entry.relativePath)), { recursive: true });
      fs.writeFileSync(path.join(projectRoot, entry.relativePath), entry.currentContent, 'utf8');
    }

    const plane = {
      prepare: jest.fn(async (_input: PrepareInput) => ({
        workspace: { kind: 'copy' as const, path: isolatedRoot, createdAt: new Date().toISOString() },
        receipt: { backend: 'copy', fallbackFrom: null, workspacePath: isolatedRoot },
      })),
      dispose: jest.fn(async (_workspace: DisposeInput) => true),
    };
    const runIsolatedCommand = jest.fn(async (_input: IsolatedRunnerInput) => ({
      status: 0,
      stdout: '',
      stderr: '',
      timedOut: false,
      spawnFailed: false,
    }));
    const safeApply = jest.fn(async (targetPath: string, content: string) => {
      fs.mkdirSync(path.dirname(targetPath), { recursive: true });
      fs.writeFileSync(targetPath, content, 'utf8');
      return { success: true, reason: 'applied by fixture' };
    });

    const applySupport = new SelfModificationApplySupport({
      projectRoot,
      safeModificationService: {
        safeApply,
        validateCandidate: () => ({ passes: true, output: '' }),
      },
      selfmodPatternMemory: {
        rememberApply: () => undefined,
        rememberRollback: () => undefined,
      },
      readPreviewArtifact: () => artifact,
      deletePreviewArtifact: () => undefined,
      tryDeletePreviewArtifact: () => undefined,
      getHistoryArtifactPath: (changeId: string) => path.join(historyDir, `${changeId}.json`),
      hashContent: sha256,
      tryGenerateDiff: () => undefined,
      policyValidationCommands: () => [],
      requirePolicyValidationOnApply: () => false,
      promoteHintEnabled: () => false,
      pathPolicy: new SelfModificationPathPolicyService({ projectRoot }),
      isolationPlane: plane,
      ...(config.withRunCommandRunner ? {} : { runIsolatedCommand }),
    });

    return { applySupport, plane, runIsolatedCommand, safeApply, artifact };
  }

  beforeEach(() => {
    projectRoot = fs.mkdtempSync(path.join(os.tmpdir(), 'zavorth-selfmod-gate-'));
    isolatedRoot = fs.mkdtempSync(path.join(os.tmpdir(), 'zavorth-selfmod-gate-iso-'));
    historyDir = path.join(projectRoot, 'data', 'runtime', 'selfmod-history');
    fs.mkdirSync(historyDir, { recursive: true });
    fs.mkdirSync(path.join(projectRoot, 'config'), { recursive: true });
    fs.writeFileSync(
      path.join(projectRoot, 'config', 'selfmod-path-policy.json'),
      JSON.stringify(POLICY_FIXTURE, null, 2),
      'utf8',
    );
  });

  afterEach(() => {
    try {
      fs.rmSync(projectRoot, { recursive: true, force: true });
      fs.rmSync(isolatedRoot, { recursive: true, force: true });
    } catch {
      // best-effort cleanup
    }
  });

  it('blocks a core-tier changeset whose isolated gate fails, keeping the real workspace untouched', async () => {
    const currentContent = 'export const value = 1;\n';
    const nextContent = 'export const value = 2;\n';
    const fixture = createFixture({
      paths: [{ relativePath: 'src/sample.ts', currentContent, nextContent }],
      validationCommands: ['node -e 0'],
      requireValidationCommandsOnApply: true,
    });
    fixture.runIsolatedCommand.mockResolvedValue({
      status: 1,
      stdout: 'src/sample.ts(1,26): error TS1005: expected semicolon\nline two\nline three',
      stderr: '',
      timedOut: false,
      spawnFailed: false,
    });

    const result = await fixture.applySupport.applyPreview(fixture.artifact.previewId, '42');

    expect(result.success).toBe(false);
    expect(result.mode).toBe('goal');
    expect(result.summary).toContain('Apply blocked: the isolated build gate failed (node -e 0, exit 1)');
    expect(result.summary).toContain('error TS1005');
    // Byte-identical real workspace: the gate ran before any real mutation.
    expect(fs.readFileSync(path.join(projectRoot, 'src', 'sample.ts'), 'utf8')).toBe(currentContent);
    expect(fixture.safeApply).not.toHaveBeenCalled();
    // The proposed content was proven inside the isolated workspace only.
    expect(fs.readFileSync(path.join(isolatedRoot, 'src', 'sample.ts'), 'utf8')).toBe(nextContent);
    expect(fixture.plane.dispose).toHaveBeenCalledTimes(1);
    // Self-contained provisioning: the gate owns its target tree so dispose
    // removes exactly what prepare created (no round husks left behind).
    expect(fixture.plane.prepare).toHaveBeenCalledWith(
      expect.objectContaining({
        workspaceRoot: projectRoot,
        runId: 'selfmod-build-gate-gate-preview-1',
        targetPath: expect.stringContaining(path.join('selfmod-build-gate', 'gate-preview-1')),
      }),
    );
    expect(fixture.runIsolatedCommand).toHaveBeenCalledWith(
      expect.objectContaining({
        command: 'node -e 0',
        cwd: isolatedRoot,
        timeoutMs: APPLY_BUILD_GATE_TIMEOUT_MS,
      }),
    );
  });

  it('lets a core-tier changeset through when the isolated gate passes', async () => {
    const fixture = createFixture({
      paths: [
        { relativePath: 'src/sample.ts', currentContent: 'export const value = 1;\n', nextContent: 'export const value = 2;\n' },
      ],
      validationCommands: ['node -e 0'],
      requireValidationCommandsOnApply: true,
    });

    const result = await fixture.applySupport.applyPreview(fixture.artifact.previewId, '42');

    expect(result.success).toBe(true);
    expect(result.changeId).toBeTruthy();
    expect(fs.readFileSync(path.join(projectRoot, 'src', 'sample.ts'), 'utf8')).toBe('export const value = 2;\n');
    expect(fixture.safeApply).toHaveBeenCalledTimes(1);
    expect(fixture.plane.dispose).toHaveBeenCalledTimes(1);
  });

  it('skips the gate entirely for standard-tier changesets', async () => {
    const fixture = createFixture({
      paths: [
        {
          relativePath: 'skills/pack-a/SKILL.md',
          currentContent: '# Pack A\n',
          nextContent: '# Pack A (updated)\n',
        },
      ],
    });

    const result = await fixture.applySupport.applyPreview(fixture.artifact.previewId, '42');

    expect(result.success).toBe(true);
    expect(fs.readFileSync(path.join(projectRoot, 'skills', 'pack-a', 'SKILL.md'), 'utf8')).toBe('# Pack A (updated)\n');
    expect(fixture.plane.prepare).not.toHaveBeenCalled();
    expect(fixture.runIsolatedCommand).not.toHaveBeenCalled();
  });

  it('blocks fail-closed when the isolation plane cannot provision a workspace', async () => {
    const currentContent = 'export const value = 1;\n';
    const fixture = createFixture({
      paths: [{ relativePath: 'src/sample.ts', currentContent, nextContent: 'export const value = 2;\n' }],
    });
    fixture.plane.prepare.mockRejectedValue(new Error('copy quota exceeded'));

    const result = await fixture.applySupport.applyPreview(fixture.artifact.previewId, '42');

    expect(result.success).toBe(false);
    expect(result.summary).toContain('Apply blocked: the isolated build gate could not run');
    expect(result.summary).toContain('copy quota exceeded');
    expect(fs.readFileSync(path.join(projectRoot, 'src', 'sample.ts'), 'utf8')).toBe(currentContent);
    expect(fixture.safeApply).not.toHaveBeenCalled();
    expect(fixture.plane.dispose).not.toHaveBeenCalled();
  });

  it('passes with an honest skip when the isolated workspace defines no validation command', async () => {
    const fixture = createFixture({
      paths: [
        { relativePath: 'src/sample.ts', currentContent: 'export const value = 1;\n', nextContent: 'export const value = 2;\n' },
      ],
    });

    const result = await fixture.applySupport.applyPreview(fixture.artifact.previewId, '42');

    expect(result.success).toBe(true);
    expect(fixture.runIsolatedCommand).not.toHaveBeenCalled();
    expect(fixture.safeApply).toHaveBeenCalledTimes(1);
    expect(fixture.plane.dispose).toHaveBeenCalledTimes(1);
  });

  it('runs the real isolated runner end to end: command passes on the real workspace but fails in isolation', async () => {
    // The real-workspace gate passes (check.js exits 0 in projectRoot), then the
    // same command genuinely fails inside the isolated copy (no check.js there).
    fs.writeFileSync(path.join(projectRoot, 'check.js'), 'process.exit(0);\n', 'utf8');
    const currentContent = 'export const value = 1;\n';
    const fixture = createFixture({
      paths: [{ relativePath: 'src/sample.ts', currentContent, nextContent: 'export const value = 2;\n' }],
      validationCommands: ['node ./check.js'],
      requireValidationCommandsOnApply: true,
      withRunCommandRunner: true,
    });

    const result = await fixture.applySupport.applyPreview(fixture.artifact.previewId, '42');

    expect(result.success).toBe(false);
    expect(result.summary).toContain('Apply blocked: the isolated build gate failed');
    expect(result.summary).toMatch(/Cannot find module|MODULE_NOT_FOUND/i);
    expect(fs.readFileSync(path.join(projectRoot, 'src', 'sample.ts'), 'utf8')).toBe(currentContent);
    expect(fixture.safeApply).not.toHaveBeenCalled();
  });
});
