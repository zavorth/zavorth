import { spawn, type ChildProcess } from 'node:child_process';
import process from 'node:process';
import {
  ZavorthProcessKillswitch,
} from '../../src/execution/ZavorthProcessKillswitch.js';

describe('ZavorthProcessKillswitch', () => {
  jest.setTimeout(20000);
  let killswitch: ZavorthProcessKillswitch;
  const spawnedProcesses: ChildProcess[] = [];

  const spawnLongRunningChild = (): ChildProcess => {
    // Spawns a real detached / background node process that keeps running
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
  });

  afterEach(async () => {
    // Clean up any remaining test subprocesses
    for (const child of spawnedProcesses) {
      if (child.pid && killswitch.isProcessAlive(child.pid)) {
        try {
          await killswitch.terminateProcessTree(child.pid, { gracefulTimeoutMs: 0 });
        } catch {
          // Suppress cleanup errors
        }
      }
    }
    spawnedProcesses.length = 0;
    killswitch.clear();
  });

  describe('Registration & Tracking', () => {
    it('should register and track a process PID', () => {
      const child = spawnLongRunningChild();
      const pid = child.pid!;

      killswitch.registerProcess(pid, 'node child task', process.pid);

      const tracked = killswitch.getTrackedProcesses();
      expect(tracked).toHaveLength(1);
      expect(tracked[0]?.pid).toBe(pid);
      expect(tracked[0]?.command).toBe('node child task');
      expect(tracked[0]?.parentPid).toBe(process.pid);
      expect(tracked[0]?.status).toBe('RUNNING');
    });

    it('should unregister a process', () => {
      const child = spawnLongRunningChild();
      const pid = child.pid!;

      killswitch.registerProcess(pid, 'node test');
      expect(killswitch.getTrackedProcesses()).toHaveLength(1);

      killswitch.unregisterProcess(pid);
      expect(killswitch.getTrackedProcesses()).toHaveLength(0);
    });

    it('should reject registration of invalid PIDs', () => {
      expect(() => {
        killswitch.registerProcess(-1);
      }).toThrow('Invalid PID for registration: -1');

      expect(() => {
        killswitch.registerProcess(0);
      }).toThrow('Invalid PID for registration: 0');
    });

    it('should reject registration of protected PIDs', () => {
      expect(() => {
        killswitch.registerProcess(process.pid);
      }).toThrow(`Refusing to register protected process PID: ${process.pid}`);

      expect(() => {
        killswitch.registerProcess(4);
      }).toThrow('Refusing to register protected process PID: 4');
    });
  });

  describe('Protection Invariants', () => {
    it('should recognize system and parent PIDs as protected', () => {
      expect(killswitch.isProtectedPid(process.pid)).toBe(true);
      expect(killswitch.isProtectedPid(process.ppid)).toBe(true);
      expect(killswitch.isProtectedPid(1)).toBe(true);
      expect(killswitch.isProtectedPid(4)).toBe(true);
      expect(killswitch.isProtectedPid(9999999)).toBe(false);
    });

    it('should recognize protected process names', () => {
      expect(ZavorthProcessKillswitch.isProtectedProcess('explorer.exe')).toBe(true);
      expect(ZavorthProcessKillswitch.isProtectedProcess('svchost.exe')).toBe(true);
      expect(ZavorthProcessKillswitch.isProtectedProcess('systemd')).toBe(true);
      expect(ZavorthProcessKillswitch.isProtectedProcess('node.exe')).toBe(false);
      expect(ZavorthProcessKillswitch.isProtectedProcess(process.pid)).toBe(true);
    });

    it('should refuse to terminate protected PIDs', async () => {
      await expect(
        killswitch.terminateProcessTree(process.pid),
      ).rejects.toThrow(`Security invariant violation: Cannot terminate protected PID ${process.pid}.`);
    });
  });

  describe('Liveness & Discovery', () => {
    it('should correctly report liveness of current process and nonexistent PID', () => {
      expect(killswitch.isProcessAlive(process.pid)).toBe(true);
      expect(killswitch.isProcessAlive(99999999)).toBe(false);
      expect(killswitch.isProcessAlive(-1)).toBe(false);
    });

    it('should discover process tree for an active child process', async () => {
      const child = spawnLongRunningChild();
      const pid = child.pid!;

      const tree = await killswitch.discoverProcessTree(pid);
      expect(tree).toContain(pid);
    });

    it('should return empty tree for dead PID', async () => {
      const tree = await killswitch.discoverProcessTree(99999999);
      expect(tree).toEqual([]);
    });
  });

  describe('Process Termination & Escalation', () => {
    it('should gracefully terminate an active subprocess', async () => {
      const child = spawnLongRunningChild();
      const pid = child.pid!;

      killswitch.registerProcess(pid, 'node graceful test');
      expect(killswitch.isProcessAlive(pid)).toBe(true);

      const result = await killswitch.terminateProcessTree(pid, { gracefulTimeoutMs: 100 });

      expect(result.success).toBe(true);
      expect(result.killedPids).toContain(pid);
      expect(killswitch.isProcessAlive(pid)).toBe(false);

      const tracked = killswitch.getTrackedProcesses();
      expect(tracked[0]?.status).toBe('TERMINATED');
    });

    it('should forcefully terminate an active subprocess when graceful timeout is 0', async () => {
      const child = spawnLongRunningChild();
      const pid = child.pid!;

      killswitch.registerProcess(pid, 'node force test');
      expect(killswitch.isProcessAlive(pid)).toBe(true);

      const result = await killswitch.terminateProcessTree(pid, { gracefulTimeoutMs: 0 });

      expect(result.success).toBe(true);
      expect(killswitch.isProcessAlive(pid)).toBe(false);
    });

    it('should handle terminating an already dead PID gracefully', async () => {
      const result = await killswitch.terminateProcessTree(99999999);
      expect(result.success).toBe(true);
      expect(result.killedPids).toEqual([]);
    });
  });

  describe('Emergency Stop All', () => {
    it('should terminate all tracked subprocesses in emergency stop', async () => {
      const child1 = spawnLongRunningChild();
      const child2 = spawnLongRunningChild();

      const pid1 = child1.pid!;
      const pid2 = child2.pid!;

      killswitch.registerProcess(pid1, 'node worker 1');
      killswitch.registerProcess(pid2, 'node worker 2');

      expect(killswitch.isProcessAlive(pid1)).toBe(true);
      expect(killswitch.isProcessAlive(pid2)).toBe(true);

      const stopResult = await killswitch.emergencyStopAll();

      expect(stopResult.errors).toEqual([]);
      expect(stopResult.totalTerminated).toBeGreaterThanOrEqual(2);

      expect(killswitch.isProcessAlive(pid1)).toBe(false);
      expect(killswitch.isProcessAlive(pid2)).toBe(false);
      expect(killswitch.getTrackedProcesses()).toHaveLength(0);
    });
  });

  describe('Exit Hooks & Singleton', () => {
    it('should install and uninstall exit hooks without error', () => {
      expect(() => {
        killswitch.installExitHooks();
        killswitch.installExitHooks(); // Idempotent
        killswitch.uninstallExitHooks();
        killswitch.uninstallExitHooks(); // Idempotent
      }).not.toThrow();
    });

    it('should provide a global singleton instance', () => {
      const instance1 = ZavorthProcessKillswitch.getInstance();
      const instance2 = ZavorthProcessKillswitch.getInstance();

      expect(instance1).toBe(instance2);
      expect(instance1).toBeInstanceOf(ZavorthProcessKillswitch);
    });
  });
});
