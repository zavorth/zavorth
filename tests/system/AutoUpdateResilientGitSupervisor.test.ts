import fs from 'node:fs';
import path from 'node:path';
import os from 'node:os';
import {
  isWorktreeClean,
  isShallowRepository,
  unshallowRepositoryIfNeeded,
  buildSourceUpdateScript,
  buildDockerComposeUpdateScript,
  launchAutoUpdate,
  executeResilientAutoUpdate,
} from '../../src/ai-gateway/lib/system/autoUpdate.js';
import {
  ZavorthResilientUpdateSupervisor,
} from '../../src/shared/runtime/updater/ZavorthResilientUpdateSupervisor.js';

describe('Marco 0 — Frente 3: Resilient Auto-Update & Git Supervisor', () => {
  let tempDir: string;
  let backupDir: string;

  beforeEach(() => {
    tempDir = fs.mkdtempSync(path.join(os.tmpdir(), 'zv-autoupdate-test-'));
    backupDir = path.join(tempDir, 'backups');
    fs.mkdirSync(backupDir, { recursive: true });
  });

  afterEach(() => {
    if (fs.existsSync(tempDir)) {
      fs.rmSync(tempDir, { recursive: true, force: true });
    }
  });

  describe('Worktree Cleanliness & Shallow Repository Guards', () => {
    it('isWorktreeClean returns true when git status --porcelain is empty', async () => {
      const mockExecFile = jest.fn().mockResolvedValue({ stdout: '', stderr: '' }) as any;
      const clean = await isWorktreeClean(mockExecFile, tempDir);
      expect(clean).toBe(true);
      expect(mockExecFile).toHaveBeenCalledWith('git', ['status', '--porcelain'], expect.any(Object));
    });

    it('isWorktreeClean returns false when git status --porcelain has uncommitted changes', async () => {
      const mockExecFile = jest.fn().mockResolvedValue({
        stdout: ' M src/index.ts\n?? newfile.ts\n',
        stderr: '',
      }) as any;
      const clean = await isWorktreeClean(mockExecFile, tempDir);
      expect(clean).toBe(false);
    });

    it('isShallowRepository correctly identifies shallow clone state', async () => {
      const mockExecShallow = jest.fn().mockResolvedValue({ stdout: 'true\n', stderr: '' }) as any;
      const mockExecDeep = jest.fn().mockResolvedValue({ stdout: 'false\n', stderr: '' }) as any;

      expect(await isShallowRepository(mockExecShallow, tempDir)).toBe(true);
      expect(await isShallowRepository(mockExecDeep, tempDir)).toBe(false);
    });

    it('unshallowRepositoryIfNeeded fetches unshallow only when repository is shallow', async () => {
      const shallowExec = jest.fn()
        .mockResolvedValueOnce({ stdout: 'true\n', stderr: '' }) // isShallowRepository
        .mockResolvedValueOnce({ stdout: '', stderr: '' }); // git fetch --unshallow

      const unshallowed = await unshallowRepositoryIfNeeded(shallowExec, tempDir, 'origin');
      expect(unshallowed).toBe(true);
      expect(shallowExec).toHaveBeenCalledWith('git', ['fetch', '--unshallow', 'origin'], expect.any(Object));

      const deepExec = jest.fn().mockResolvedValueOnce({ stdout: 'false\n', stderr: '' });
      const deepUnshallowed = await unshallowRepositoryIfNeeded(deepExec, tempDir, 'origin');
      expect(deepUnshallowed).toBe(false);
      expect(deepExec).not.toHaveBeenCalledWith('git', ['fetch', '--unshallow', 'origin'], expect.any(Object));
    });
  });

  describe('Update Script Generation Security', () => {
    it('buildSourceUpdateScript rejects dirty worktree and handles shallow clones without blind stash', () => {
      const script = buildSourceUpdateScript('2.5.0', 'upstream');

      // Must NOT contain blind stash
      expect(script).not.toContain('git stash');

      // Must explicitly check worktree cleanliness
      expect(script).toContain('git status --porcelain');
      expect(script).toContain('Refusing update: git worktree has local changes');

      // Must check shallow clone and unshallow safely
      expect(script).toContain('git rev-parse --is-shallow-repository');
      expect(script).toContain('git fetch --unshallow');
      expect(script).toContain("upstream");
    });

    it('buildDockerComposeUpdateScript includes dirty check and shallow unshallow', () => {
      const script = buildDockerComposeUpdateScript({
        latest: '2.5.0',
        config: {
          mode: 'docker-compose',
          repoDir: '/workspace/app',
          composeFile: '/workspace/app/docker-compose.yml',
          composeProfile: 'cli',
          composeService: 'app-service',
          gitRemote: 'origin',
          patchCommits: [],
          logPath: '/tmp/update.log',
        },
        composeCommand: 'docker compose',
      });

      expect(script).toContain('git status --porcelain');
      expect(script).toContain('Refusing update: git worktree has local changes');
      expect(script).toContain('git rev-parse --is-shallow-repository');
      expect(script).toContain('git fetch --unshallow "$REMOTE"');
    });
  });

  describe('launchAutoUpdate Resilient Supervisor Wiring', () => {
    it('refuses update when worktree has uncommitted local changes in source mode', async () => {
      const mockExecFile = jest.fn((cmd: string, args: string[]) => {
        if (args && args[0] === '--version') return Promise.resolve({ stdout: 'git version 2.40.0', stderr: '' });
        if (args && args[0] === 'status') return Promise.resolve({ stdout: ' M dirty.txt\n', stderr: '' });
        return Promise.resolve({ stdout: '', stderr: '' });
      }) as any;

      const result = await launchAutoUpdate({
        latest: '3.0.0',
        env: {
          AUTO_UPDATE_MODE: 'source',
          AUTO_UPDATE_REPO_DIR: tempDir,
        },
        execFileImpl: mockExecFile,
        existsImpl: async () => true,
      });

      expect(result.started).toBe(false);
      expect(result.error).toContain('Refusing update: git worktree has uncommitted local changes');
    });

    it('creates pre-flight snapshot before spawning update process', async () => {
      const dummyEnvFile = path.join(tempDir, '.env');
      fs.writeFileSync(dummyEnvFile, 'SECRET=original_value\n', 'utf8');

      const supervisor = new ZavorthResilientUpdateSupervisor({
        baseDir: tempDir,
        backupDir,
        currentVersion: '2.0.0',
      });

      const mockExecFile = jest.fn((cmd: string, args: string[]) => {
        if (args && args[0] === '--version') return Promise.resolve({ stdout: 'git version 2.40.0', stderr: '' });
        if (args && args[0] === 'status') return Promise.resolve({ stdout: '', stderr: '' });
        if (args && args[0] === 'rev-parse') return Promise.resolve({ stdout: 'false\n', stderr: '' });
        return Promise.resolve({ stdout: '', stderr: '' });
      }) as any;

      const mockSpawn = jest.fn().mockReturnValue({ unref: jest.fn() }) as any;

      const result = await launchAutoUpdate({
        latest: '2.1.0',
        env: {
          AUTO_UPDATE_MODE: 'source',
          AUTO_UPDATE_REPO_DIR: tempDir,
          AUTO_UPDATE_LOG_PATH: path.join(tempDir, 'update.log'),
        },
        execFileImpl: mockExecFile,
        spawnImpl: mockSpawn,
        existsImpl: async () => true,
        supervisor,
        criticalSnapshotFiles: ['.env'],
      });

      expect(result.started).toBe(true);
      expect(mockSpawn).toHaveBeenCalled();

      // Verify physical backup directory contains the snapshot
      const backupDirs = fs.readdirSync(backupDir);
      expect(backupDirs.length).toBeGreaterThanOrEqual(1);
      const snapshotDir = path.join(backupDir, backupDirs[0]);
      expect(fs.existsSync(path.join(snapshotDir, '.env'))).toBe(true);
      expect(fs.readFileSync(path.join(snapshotDir, '.env'), 'utf8')).toBe('SECRET=original_value\n');
    });
  });

  describe('executeResilientAutoUpdate Postflight Health & Rollback', () => {
    it('applies update and verifies post-flight health successfully', async () => {
      const configFile = path.join(tempDir, 'package.json');
      fs.writeFileSync(configFile, JSON.stringify({ version: '2.0.0' }), 'utf8');

      const supervisor = new ZavorthResilientUpdateSupervisor({
        baseDir: tempDir,
        backupDir,
        currentVersion: '2.0.0',
      });

      const mockExecFile = jest.fn().mockImplementation((cmd: string, args: string[]) => {
        if (args && args[0] === 'status') return Promise.resolve({ stdout: '', stderr: '' });
        if (args && args[0] === 'rev-parse') return Promise.resolve({ stdout: 'false\n', stderr: '' });
        return Promise.resolve({ stdout: '', stderr: '' });
      }) as any;

      const result = await executeResilientAutoUpdate({
        targetVersion: '2.1.0',
        repoDir: tempDir,
        supervisor,
        criticalSnapshotFiles: ['package.json'],
        execFileImpl: mockExecFile,
        applyFn: async () => {
          fs.writeFileSync(configFile, JSON.stringify({ version: '2.1.0' }), 'utf8');
          return { ok: true, newVersion: '2.1.0' };
        },
        healthChecks: [
          async () => ({ name: 'http_gateway', ok: true }),
          async () => ({ name: 'sqlite_integrity', ok: true }),
        ],
      });

      expect(result.success).toBe(true);
      expect(result.applied).toBe(true);
      expect(result.previousVersion).toBe('2.0.0');
      expect(result.targetVersion).toBe('2.1.0');
      expect(result.rolledBack).toBe(false);
      expect(result.health?.healthy).toBe(true);

      const updated = JSON.parse(fs.readFileSync(configFile, 'utf8'));
      expect(updated.version).toBe('2.1.0');
    });

    it('triggers automatic rollback to preflight snapshot when post-flight health check fails', async () => {
      const configFile = path.join(tempDir, 'package.json');
      fs.writeFileSync(configFile, JSON.stringify({ version: '2.0.0', valid: true }), 'utf8');

      const supervisor = new ZavorthResilientUpdateSupervisor({
        baseDir: tempDir,
        backupDir,
        currentVersion: '2.0.0',
      });

      const mockExecFile = jest.fn().mockImplementation((cmd: string, args: string[]) => {
        if (args && args[0] === 'status') return Promise.resolve({ stdout: '', stderr: '' });
        if (args && args[0] === 'rev-parse') return Promise.resolve({ stdout: 'false\n', stderr: '' });
        return Promise.resolve({ stdout: '', stderr: '' });
      }) as any;

      const result = await executeResilientAutoUpdate({
        targetVersion: '2.2.0',
        repoDir: tempDir,
        supervisor,
        criticalSnapshotFiles: ['package.json'],
        execFileImpl: mockExecFile,
        applyFn: async () => {
          // Update corrupts the configuration file
          fs.writeFileSync(configFile, JSON.stringify({ version: '2.2.0', valid: false }), 'utf8');
          return { ok: true, newVersion: '2.2.0' };
        },
        healthChecks: [
          async () => ({ name: 'daemon_health', ok: false, message: 'Unhealthy response from daemon endpoint' }),
        ],
      });

      expect(result.success).toBe(false);
      expect(result.rolledBack).toBe(true);
      expect(result.error).toContain('Post-flight health verification failed');

      // Physical verification: original file content restored via rollback
      const restored = JSON.parse(fs.readFileSync(configFile, 'utf8'));
      expect(restored.version).toBe('2.0.0');
      expect(restored.valid).toBe(true);
    });
  });
});
