import fs from 'node:fs';
import path from 'node:path';
import os from 'node:os';
import { spawn, type ChildProcess } from 'node:child_process';
import process from 'node:process';
import { ZavorthProcessKillswitch } from '../../src/execution/ZavorthProcessKillswitch.js';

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
  });

  afterEach(async () => {
    for (const child of spawnedProcesses) {
      if (child.pid && killswitch.isProcessAlive(child.pid)) {
        try {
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
});
