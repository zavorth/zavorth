import fs from 'node:fs';
import path from 'node:path';
import os from 'node:os';
import { spawn, type ChildProcess } from 'node:child_process';
import process from 'node:process';
import { ZavorthProcessKillswitch } from '../../src/domain/execution/infrastructure/killswitch/ZavorthProcessKillswitch.js';

describe('SentinelProcessKillswitchSanitizer', () => {
  let killswitch: ZavorthProcessKillswitch;
  let tempDir: string;
  const spawnedProcesses: ChildProcess[] = [];

  const spawnChild = (): ChildProcess => {
    const child = spawn(
      process.execPath,
      ['-e', 'setInterval(() => {}, 1000)'],
      { stdio: 'ignore' },
    );
    spawnedProcesses.push(child);
    return child;
  };

  beforeEach(() => {
    killswitch = new ZavorthProcessKillswitch();
    tempDir = fs.mkdtempSync(path.join(os.tmpdir(), 'zavorth-killswitch-test-'));
    // The purge guard is an allowlist: register this suite's scratch directory.
    killswitch.registerScratchRoot(tempDir);
  });

  afterEach(async () => {
    for (const child of spawnedProcesses) {
      if (child.pid && killswitch.isProcessAlive(child.pid)) {
        try {
          killswitch.registerProcess(child.pid, 'test-cleanup');
          await killswitch.terminateProcessTree(child.pid, { gracefulTimeoutMs: 0 });
        } catch {
          // cleanup
        }
      }
    }
    spawnedProcesses.length = 0;
    killswitch.clear();

    if (fs.existsSync(tempDir)) {
      try {
        fs.rmSync(tempDir, { recursive: true, force: true });
      } catch {
        // cleanup
      }
    }
  });

  describe('Associated Resource Sanitization', () => {
    it('should register and retrieve associated temporary resources', () => {
      const child = spawnChild();
      const pid = child.pid!;

      const scratchFile = path.join(tempDir, 'scratch.txt');
      fs.writeFileSync(scratchFile, 'temporary data');

      killswitch.registerAssociatedResource(pid, scratchFile);
      const resources = killswitch.getAssociatedResources(pid);

      expect(resources).toHaveLength(1);
      expect(resources[0]).toBe(path.resolve(scratchFile));
    });

    it('should purge associated temporary files upon request', async () => {
      const child = spawnChild();
      const pid = child.pid!;

      const scratchFile = path.join(tempDir, 'scratch.txt');
      fs.writeFileSync(scratchFile, 'temporary data');
      killswitch.registerAssociatedResource(pid, scratchFile);

      expect(fs.existsSync(scratchFile)).toBe(true);

      const result = await killswitch.purgeAssociatedResources(pid);
      expect(result.purged).toContain(path.resolve(scratchFile));
      expect(result.failed).toHaveLength(0);
      expect(fs.existsSync(scratchFile)).toBe(false);
    });

    it('should refuse to purge unsafe system paths', async () => {
      const child = spawnChild();
      const pid = child.pid!;

      expect(killswitch.isSafeToPurgePath('C:\\Windows\\System32')).toBe(false);
      expect(killswitch.isSafeToPurgePath('/etc/passwd')).toBe(false);
      expect(killswitch.isSafeToPurgePath('/')).toBe(false);
      expect(killswitch.isSafeToPurgePath('C:\\')).toBe(false);

      killswitch.registerAssociatedResource(pid, 'C:\\Windows\\System32');
      const result = await killswitch.purgeAssociatedResources(pid);

      expect(result.failed).toContain(path.resolve('C:\\Windows\\System32'));
      expect(result.purged).not.toContain(path.resolve('C:\\Windows\\System32'));
    });
  });

  describe('TCP Port Management', () => {
    it('should register and retrieve associated TCP ports', () => {
      const child = spawnChild();
      const pid = child.pid!;

      killswitch.registerAssociatedPort(pid, 8080);
      killswitch.registerAssociatedPort(pid, 3000);

      const ports = killswitch.getAssociatedPorts(pid);
      expect(ports).toContain(8080);
      expect(ports).toContain(3000);
      expect(ports).toHaveLength(2);
    });

    it('should ignore invalid port registrations', () => {
      const child = spawnChild();
      const pid = child.pid!;

      killswitch.registerAssociatedPort(pid, -1);
      killswitch.registerAssociatedPort(pid, 70000);

      expect(killswitch.getAssociatedPorts(pid)).toHaveLength(0);
    });
  });

  describe('Integrated Termination with Sanitization', () => {
    it('should automatically purge temporary resources during terminateProcessTree', async () => {
      const child = spawnChild();
      const pid = child.pid!;

      const tempSubdir = path.join(tempDir, 'subagent_scratch');
      fs.mkdirSync(tempSubdir);
      const dataFile = path.join(tempSubdir, 'intermediate.bin');
      fs.writeFileSync(dataFile, 'artifact data');

      killswitch.registerProcess(pid, 'node test child');
      killswitch.registerAssociatedResource(pid, tempSubdir);

      expect(fs.existsSync(dataFile)).toBe(true);

      const killResult = await killswitch.terminateProcessTree(pid, {
        gracefulTimeoutMs: 100,
        sanitizeResources: true,
      });

      expect(killResult.success).toBe(true);
      expect(killResult.purgedResources).toContain(path.resolve(tempSubdir));
      expect(fs.existsSync(tempSubdir)).toBe(false);
    });
  });

  describe('Scratch Root Allowlist (C2)', () => {
    it('should allow purging only paths strictly inside registered scratch roots', () => {
      expect(killswitch.isSafeToPurgePath(path.join(tempDir, 'scratch.txt'))).toBe(true);
      expect(killswitch.isSafeToPurgePath(path.join(tempDir, 'nested', 'deeper', 'file.bin'))).toBe(true);
      // The scratch root itself is never purgeable (strictly-inside rule).
      expect(killswitch.isSafeToPurgePath(tempDir)).toBe(false);
    });

    it('should deny cwd, home, repo-root ancestor, drive roots (any letter), UNC and tmp siblings', () => {
      expect(killswitch.isSafeToPurgePath(process.cwd())).toBe(false);
      expect(killswitch.isSafeToPurgePath(os.homedir())).toBe(false);
      // Ancestor of cwd (outside any scratch root).
      expect(killswitch.isSafeToPurgePath(path.resolve(process.cwd(), '..'))).toBe(false);
      // Drive root of the cwd drive.
      expect(killswitch.isSafeToPurgePath(path.parse(process.cwd()).root)).toBe(false);
      // Non-cwd drive roots and paths on them.
      expect(killswitch.isSafeToPurgePath('C:\\')).toBe(false);
      expect(killswitch.isSafeToPurgePath('D:\\')).toBe(false);
      expect(killswitch.isSafeToPurgePath('Z:\\some\\worker')).toBe(false);
      // UNC paths are outside every configured scratch root.
      expect(killswitch.isSafeToPurgePath('\\\\server\\share\\scratch')).toBe(false);
      // The OS temp dir itself and siblings of the default scratch root.
      expect(killswitch.isSafeToPurgePath(os.tmpdir())).toBe(false);
      expect(killswitch.isSafeToPurgePath(path.join(os.tmpdir(), 'zavorth-other-dir'))).toBe(false);
    });

    it('should still deny classic system paths', () => {
      expect(killswitch.isSafeToPurgePath('C:\\Windows\\System32')).toBe(false);
      expect(killswitch.isSafeToPurgePath('/etc/passwd')).toBe(false);
      expect(killswitch.isSafeToPurgePath('/')).toBe(false);
      expect(killswitch.isSafeToPurgePath('')).toBe(false);
    });

    it('should support configuring an additional scratch root via ZAVORTH_SCRATCH_ROOT', () => {
      const envRoot = fs.mkdtempSync(path.join(os.tmpdir(), 'zavorth-env-scratch-'));
      const previousValue = process.env.ZAVORTH_SCRATCH_ROOT;
      process.env.ZAVORTH_SCRATCH_ROOT = envRoot;
      try {
        expect(killswitch.isSafeToPurgePath(path.join(envRoot, 'worker-data'))).toBe(true);
        // Previously registered roots keep working alongside the env root.
        expect(killswitch.isSafeToPurgePath(path.join(tempDir, 'registered-root-file'))).toBe(true);
        // Unrelated tmp siblings are still denied.
        expect(killswitch.isSafeToPurgePath(path.join(os.tmpdir(), 'unrelated-env-neighbor'))).toBe(false);
      } finally {
        if (previousValue === undefined) {
          delete process.env.ZAVORTH_SCRATCH_ROOT;
        } else {
          process.env.ZAVORTH_SCRATCH_ROOT = previousValue;
        }
        fs.rmSync(envRoot, { recursive: true, force: true });
      }
    });

    it('should register explicit scratch roots and reject invalid ones', () => {
      const manualRoot = path.join(os.tmpdir(), 'zavorth-manual-scratch');
      const resolved = killswitch.registerScratchRoot(manualRoot);
      expect(resolved).toBe(path.resolve(manualRoot));
      expect(killswitch.getScratchRoots()).toContain(resolved!);
      expect(killswitch.isSafeToPurgePath(path.join(manualRoot, 'payload'))).toBe(true);

      expect(killswitch.registerScratchRoot('')).toBeNull();
      // Drive roots can never become scratch roots.
      expect(killswitch.registerScratchRoot('C:\\')).toBeNull();
      expect(killswitch.registerScratchRoot('D:\\')).toBeNull();
    });

    it('purge() with an unsafe path invokes NO fs.rm and logs a warning', async () => {
      const child = spawnChild();
      const pid = child.pid!;
      const rmSpy = jest
        .spyOn(fs.promises, 'rm')
        .mockImplementation((async () => undefined) as typeof fs.promises.rm);
      const warnSpy = jest.spyOn(console, 'warn').mockImplementation(() => {});
      try {
        killswitch.registerAssociatedResource(pid, process.cwd());
        killswitch.registerAssociatedResource(pid, os.homedir());

        const result = await killswitch.purgeAssociatedResources(pid);

        expect(result.purged).toEqual([]);
        expect(result.failed).toContain(path.resolve(process.cwd()));
        expect(result.failed).toContain(path.resolve(os.homedir()));
        expect(rmSpy).not.toHaveBeenCalled();
        expect(
          warnSpy.mock.calls.some((c) => String(c[0]).includes('outside the configured scratch roots')),
        ).toBe(true);
        expect(
          killswitch.getAuditLog().some((r) => r.event === 'refused_purge_outside_scratch'),
        ).toBe(true);
      } finally {
        rmSpy.mockRestore();
        warnSpy.mockRestore();
      }
    });

    it('should purge registered scratch-root paths via fs.rm (allowlist positive control)', async () => {
      const child = spawnChild();
      const pid = child.pid!;
      const rmSpy = jest.spyOn(fs.promises, 'rm');
      try {
        const scratchFile = path.join(tempDir, 'allowlisted.txt');
        fs.writeFileSync(scratchFile, 'data');
        killswitch.registerAssociatedResource(pid, scratchFile);

        const purgeResult = await killswitch.purgeAssociatedResources(pid);

        expect(purgeResult.purged).toContain(path.resolve(scratchFile));
        expect(purgeResult.failed).toEqual([]);
        expect(rmSpy).toHaveBeenCalledTimes(1);
        expect(fs.existsSync(scratchFile)).toBe(false);
      } finally {
        rmSpy.mockRestore();
      }
    });
  });
});
