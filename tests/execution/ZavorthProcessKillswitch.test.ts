import { spawn, type ChildProcess } from 'node:child_process';
import net from 'node:net';
import process from 'node:process';
import {
  ZavorthProcessKillswitch,
} from '../../src/domain/execution/infrastructure/killswitch/ZavorthProcessKillswitch.js';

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

  /**
   * Spawns a real child that LISTENS on an ephemeral TCP port and reports the
   * port number on stdout. Used by the port-reaper safety tests.
   */
  const spawnListeningChild = async (): Promise<{ child: ChildProcess; port: number }> => {
    const child = spawn(
      process.execPath,
      [
        '-e',
        "const s = require('net').createServer(); " +
          "s.listen(0, '127.0.0.1', () => process.stdout.write(String(s.address().port) + '\\n')); " +
          'setInterval(() => {}, 1000);',
      ],
      { stdio: ['ignore', 'pipe', 'ignore'] },
    );
    spawnedProcesses.push(child);

    const port = await new Promise<number>((resolve, reject) => {
      const timeout = setTimeout(() => reject(new Error('listener child did not report its port')), 10000);
      let buffer = '';
      child.stdout?.on('data', (chunk: Buffer) => {
        buffer += chunk.toString();
        const match = buffer.match(/(\d+)/);
        if (match) {
          clearTimeout(timeout);
          resolve(parseInt(match[1], 10));
        }
      });
      child.on('exit', () => {
        clearTimeout(timeout);
        reject(new Error('listener child exited before reporting its port'));
      });
    });

    // Wait until the listener is actually reachable (netstat shows LISTENING).
    const deadline = Date.now() + 10000;
    for (;;) {
      const reachable = await new Promise<boolean>((resolve) => {
        const socket = net.connect({ port, host: '127.0.0.1' });
        socket.on('connect', () => {
          socket.destroy();
          resolve(true);
        });
        socket.on('error', () => resolve(false));
      });
      if (reachable) {
        return { child, port };
      }
      if (Date.now() > deadline) {
        throw new Error(`listener child on port ${port} never became reachable`);
      }
      await new Promise((resolve) => setTimeout(resolve, 100));
    }
  };

  beforeEach(() => {
    killswitch = new ZavorthProcessKillswitch();
  });

  afterEach(async () => {
    // Clean up any remaining test subprocesses. The ownership guard only
    // allows terminating PIDs the killswitch knows, so children that were not
    // registered by their test are registered here first.
    for (const child of spawnedProcesses) {
      if (child.pid && killswitch.isProcessAlive(child.pid)) {
        try {
          killswitch.registerProcess(child.pid, 'test-cleanup');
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

  describe('Ancestry Guard (H6)', () => {
    it('should walk the ppid chain of the current process starting at the direct parent', async () => {
      const chain = await killswitch.walkPpidChain(process.pid);
      expect(chain[0]).toBe(process.ppid);
      // No duplicates or cycles in the walked chain.
      expect(new Set(chain).size).toBe(chain.length);
    });

    it('should classify every walked ancestor as our ancestor', async () => {
      const chain = await killswitch.walkPpidChain(process.pid);
      expect(chain.length).toBeGreaterThan(0);
      for (const ancestor of chain) {
        expect(await killswitch.isOurAncestor(ancestor)).toBe(true);
      }
    });

    it('should not treat an unrelated child PID as our ancestor', async () => {
      const child = spawnLongRunningChild();
      expect(await killswitch.isOurAncestor(child.pid!)).toBe(false);
    });

    it('should refuse to terminate a registered ancestor PID with an audited error', async () => {
      const errorSpy = jest.spyOn(console, 'error').mockImplementation(() => {});
      killswitch.TEST_ONLY_setDryRunKill(true); // zero blast radius even if the guard regresses
      try {
        const chain = await killswitch.walkPpidChain(process.pid);
        const ancestor = chain.find((pid) => pid !== process.ppid);
        expect(ancestor).toBeDefined();

        // Simulate a lying subagent claiming our ancestor as its own process.
        killswitch.registerProcess(ancestor!, 'lying-subagent-claim');

        await expect(killswitch.terminateProcessTree(ancestor!)).rejects.toThrow(
          /is an ancestor of the current process/,
        );
        expect(killswitch.isProcessAlive(ancestor!)).toBe(true);
        expect(errorSpy.mock.calls.some((c) => String(c[0]).includes('ancestor'))).toBe(true);
        expect(
          killswitch.getAuditLog().some((r) => r.event === 'refused_ancestor_pid' && r.pid === ancestor),
        ).toBe(true);
      } finally {
        killswitch.TEST_ONLY_setDryRunKill(false);
        errorSpy.mockRestore();
      }
    });
  });

  describe('Ownership Guard (H5)', () => {
    it('should verify registered roots and reject untracked candidates', async () => {
      const trackedChild = spawnLongRunningChild();
      const trackedPid = trackedChild.pid!;
      killswitch.registerProcess(trackedPid, 'tracked-root');

      const strangerChild = spawnLongRunningChild();
      const strangerPid = strangerChild.pid!;

      expect(await killswitch.verifyOwnedPid(trackedPid, trackedPid)).toBe(true);
      expect(await killswitch.verifyOwnedPid(trackedPid, strangerPid)).toBe(false);
      expect(await killswitch.verifyOwnedPid(strangerPid, strangerPid)).toBe(false);
      expect(await killswitch.verifyOwnedPid(0, 0)).toBe(false);
    });

    it('should verify a deep descendant of a tracked root as owned', async () => {
      const root = spawn(
        process.execPath,
        [
          '-e',
          'const cp = require("child_process"); ' +
            'cp.spawn(process.execPath, ["-e", "setInterval(() => {}, 1000)"], { stdio: "ignore" }); ' +
            'setInterval(() => {}, 1000);',
        ],
        { stdio: 'ignore' },
      );
      spawnedProcesses.push(root);
      const rootPid = root.pid!;
      killswitch.registerProcess(rootPid, 'tree-root');

      // Wait until the grandchild shows up in the discovered tree.
      let grandchildPid: number | undefined;
      const deadline = Date.now() + 10000;
      while (Date.now() < deadline) {
        const tree = await killswitch.discoverProcessTree(rootPid);
        grandchildPid = tree.find((pid) => pid !== rootPid);
        if (grandchildPid) {
          break;
        }
        await new Promise((resolve) => setTimeout(resolve, 100));
      }
      expect(grandchildPid).toBeDefined();
      expect(await killswitch.verifyOwnedPid(rootPid, grandchildPid!)).toBe(true);
    });

    it('should refuse to terminate an untracked live PID and log a warning', async () => {
      const child = spawnLongRunningChild();
      const pid = child.pid!;
      const warnSpy = jest.spyOn(console, 'warn').mockImplementation(() => {});
      try {
        const result = await killswitch.terminateProcessTree(pid, { gracefulTimeoutMs: 0 });

        expect(result.success).toBe(false);
        expect(result.killedPids).toEqual([]);
        expect(killswitch.isProcessAlive(pid)).toBe(true);
        expect(
          warnSpy.mock.calls.some((c) => String(c[0]).includes(`PID ${pid} is not registered`)),
        ).toBe(true);
        expect(
          killswitch.getAuditLog().some((r) => r.event === 'refused_untracked_pid' && r.pid === pid),
        ).toBe(true);
      } finally {
        warnSpy.mockRestore();
      }
    });
  });

  describe('Port Reaping Safety (C1)', () => {
    it('parses netstat output with exact port matching (scan unit test)', () => {
      const fixture = [
        '  Proto  Local Address          Foreign Address        State           PID',
        '  TCP    127.0.0.1:8080         0.0.0.0:0              LISTENING       4242',
        '  TCP    0.0.0.0:808           0.0.0.0:0              LISTENING       9999',
        '  TCP    [::1]:8080            [::]:0                 LISTENING       4243',
        '  TCP    192.168.0.10:5152     93.184.216.34:443      ESTABLISHED     7777',
      ].join('\r\n');

      // Exact-port match: dual-stack listeners on 8080 are both reported.
      expect(
        ZavorthProcessKillswitch.TEST_ONLY.parseNetstatListeningPidsForPort(fixture, 8080).sort(),
      ).toEqual([4242, 4243]);
      // The historical substring bug: ':80' must NOT match the ':8080' listener.
      expect(ZavorthProcessKillswitch.TEST_ONLY.parseNetstatListeningPidsForPort(fixture, 808)).toEqual([
        9999,
      ]);
      // ESTABLISHED client sockets are never treated as listeners.
      expect(ZavorthProcessKillswitch.TEST_ONLY.parseNetstatListeningPidsForPort(fixture, 443)).toEqual([]);
      expect(ZavorthProcessKillswitch.TEST_ONLY.parseNetstatListeningRows(fixture)).toHaveLength(3);
    });

    it('parses lsof -t output (scan unit test)', () => {
      expect(ZavorthProcessKillswitch.TEST_ONLY.parseLsofListeningPids('4242\n4243\n')).toEqual([
        4242,
        4243,
      ]);
      expect(ZavorthProcessKillswitch.TEST_ONLY.parseLsofListeningPids('')).toEqual([]);
      expect(ZavorthProcessKillswitch.TEST_ONLY.parseLsofListeningPids('not-a-pid')).toEqual([]);
    });

    it('should attempt to reap a port owned by the tracked listener (TEST_ONLY dry-run kill attempt)', async () => {
      const { child, port } = await spawnListeningChild();
      const pid = child.pid!;
      killswitch.registerProcess(pid, 'listening-child');
      killswitch.registerAssociatedPort(pid, port);

      killswitch.TEST_ONLY_setDryRunKill(true);
      try {
        const result = await killswitch.reapListeningPorts(pid);
        // The owner is provably inside the tracked set, so a kill is attempted...
        expect(result.freedPids).toContain(pid);
        // ...but the dry-run means nothing was actually terminated.
        expect(killswitch.isProcessAlive(pid)).toBe(true);
      } finally {
        killswitch.TEST_ONLY_setDryRunKill(false);
      }
    });

    it('should refuse to kill a foreign PID that owns a registered port', async () => {
      const { child: foreignListener, port } = await spawnListeningChild();
      const foreignPid = foreignListener.pid!; // never registered, not in any tracked tree

      const bystander = spawnLongRunningChild();
      const bystanderPid = bystander.pid!;
      killswitch.registerProcess(bystanderPid, 'tracked-nonlistener');
      // The port is (deliberately mis)registered under a tracked PID that does
      // not own it - the port's real owner is a foreign process.
      killswitch.registerAssociatedPort(bystanderPid, port);

      const warnSpy = jest.spyOn(console, 'warn').mockImplementation(() => {});
      try {
        const result = await killswitch.reapListeningPorts(bystanderPid);

        expect(result.freedPids).toEqual([]);
        expect(result.releasedPorts).toEqual([]);
        expect(killswitch.isProcessAlive(foreignPid)).toBe(true);
        expect(
          warnSpy.mock.calls.some((c) => String(c[0]).includes('outside the tracked process tree')),
        ).toBe(true);
        expect(
          killswitch
            .getAuditLog()
            .some((r) => r.event === 'refused_foreign_port_owner' && r.pid === foreignPid),
        ).toBe(true);
      } finally {
        warnSpy.mockRestore();
      }
    });

    it('should release a port owned by our tracked child (real reap integration)', async () => {
      const { child, port } = await spawnListeningChild();
      const pid = child.pid!;
      killswitch.registerProcess(pid, 'listening-child');
      killswitch.registerAssociatedPort(pid, port);

      const result = await killswitch.reapListeningPorts(pid);

      expect(result.freedPids).toContain(pid);
      expect(result.releasedPorts).toContain(port);
      expect(killswitch.isProcessAlive(pid)).toBe(false);
      expect(killswitch.getAssociatedPorts(pid)).toEqual([]);
    });
  });

  describe('TEST_ONLY Dry-Run Mode', () => {
    it('should simulate a kill without terminating a registered child', async () => {
      const child = spawnLongRunningChild();
      const pid = child.pid!;
      killswitch.registerProcess(pid, 'dry-run-target');

      killswitch.TEST_ONLY_setDryRunKill(true);
      try {
        const result = await killswitch.terminateProcessTree(pid, { gracefulTimeoutMs: 100 });
        expect(result.killedPids).toContain(pid);
        expect(result.success).toBe(true);
        expect(killswitch.isProcessAlive(pid)).toBe(true);
      } finally {
        killswitch.TEST_ONLY_setDryRunKill(false);
      }

      // Real kill still works after dry-run is disabled.
      const real = await killswitch.terminateProcessTree(pid, { gracefulTimeoutMs: 0 });
      expect(real.success).toBe(true);
      expect(killswitch.isProcessAlive(pid)).toBe(false);
    });

    it('should reset dry-run mode via clear()', () => {
      killswitch.TEST_ONLY_setDryRunKill(true);
      killswitch.clear();
      expect(killswitch.TEST_ONLY_isDryRunKill()).toBe(false);
    });
  });

  describe('Audit Ledger', () => {
    it('should record refusal events with timestamps and reasons', async () => {
      const child = spawnLongRunningChild();
      const pid = child.pid!;

      // Untracked + alive -> refused (and recorded).
      await killswitch.terminateProcessTree(pid, { gracefulTimeoutMs: 0 });

      const entries = killswitch.getAuditLog();
      expect(entries.length).toBeGreaterThan(0);
      const refusal = entries.find((r) => r.event === 'refused_untracked_pid');
      expect(refusal).toBeDefined();
      expect(refusal?.timestamp).toBeGreaterThan(0);
      expect(refusal?.reason).toContain(String(pid));
    });
  });
});
