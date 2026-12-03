import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import process from 'node:process';
import {
  WindowsAclDoctor,
  WindowsAclErrorCode,
  WindowsAclSandboxError,
  assertDisjointSandboxPaths,
  isDangerousWindowsRoot,
  type IWindowsIsolationDriver,
  type WindowsConfinedExecParams,
  type WindowsConfinedExecResult,
} from '../../../../src/domain/governance/infrastructure/sandbox/windows/WindowsAclDoctor.js';
import {
  WindowsAclSandboxRuntime,
} from '../../../../src/domain/governance/infrastructure/sandbox/windows/WindowsAclSandboxRuntime.js';
import {
  SecurityOrchestratorEngine,
} from '../../../../src/domain/governance/infrastructure/sandbox/SecurityOrchestratorEngine.js';

describe('WindowsAclSandboxRuntime & WindowsAclDoctor', () => {
  const isWindows = process.platform === 'win32';
  const testBaseDir = path.join(os.tmpdir(), `zavorth-win-test-${Date.now()}`);

  beforeAll(() => {
    fs.mkdirSync(testBaseDir, { recursive: true });
  });

  afterAll(() => {
    if (fs.existsSync(testBaseDir)) {
      try {
        fs.rmSync(testBaseDir, { recursive: true, force: true });
      } catch {
        // Ignore cleanup failure in global teardown
      }
    }
  });

  describe('Boundary validation and fail-closed behaviors', () => {
    it('fails closed when instantiated on non-Windows platform', async () => {
      const mockDriver = {
        isSupportedSync: () => false,
        runConfined: jest.fn(),
      } as unknown as IWindowsIsolationDriver;
      const runtime = new WindowsAclSandboxRuntime({
        platform: 'linux',
        driver: mockDriver,
      });

      expect(runtime.isAvailable()).toBe(false);

      await expect(
        runtime.execute({
          code: 'console.log("hello")',
          language: 'javascript',
        }),
      ).rejects.toThrow(WindowsAclSandboxError);

      try {
        await runtime.execute({
          code: 'console.log("hello")',
          language: 'javascript',
        });
      } catch (err) {
        expect(err).toBeInstanceOf(WindowsAclSandboxError);
        const aclErr = err as WindowsAclSandboxError;
        expect(aclErr.aclCode).toBe(WindowsAclErrorCode.OS_NOT_SUPPORTED);
        expect(aclErr.recoveryAction).toContain('Run on Windows');
      }
    });

    it('rejects wasm execution with structured fail-closed error', async () => {
      const runtime = new WindowsAclSandboxRuntime({
        platform: 'win32',
      });

      await expect(
        runtime.execute({
          code: 'binary data',
          language: 'wasm',
        }),
      ).rejects.toThrow(WindowsAclSandboxError);

      try {
        await runtime.execute({
          code: 'binary data',
          language: 'wasm',
        });
      } catch (err) {
        expect(err).toBeInstanceOf(WindowsAclSandboxError);
        const aclErr = err as WindowsAclSandboxError;
        expect(aclErr.aclCode).toBe(WindowsAclErrorCode.UNSUPPORTED_LANGUAGE);
      }
    });

    it('assertDisjointSandboxPaths detects identical or overlapping paths', () => {
      const dirA = path.join(testBaseDir, 'scopeA');
      const dirB = path.join(testBaseDir, 'scopeA', 'nested');

      expect(() => assertDisjointSandboxPaths(dirA, dirA)).toThrow(WindowsAclSandboxError);
      expect(() => assertDisjointSandboxPaths(dirA, dirB)).toThrow(WindowsAclSandboxError);
      expect(() => assertDisjointSandboxPaths(dirB, dirA)).toThrow(WindowsAclSandboxError);
    });

    (isWindows ? it : it.skip)('isDangerousWindowsRoot flags dangerous roots', () => {
      expect(Boolean(isDangerousWindowsRoot('C:\\'))).toBe(true);
      expect(Boolean(isDangerousWindowsRoot('C:\\Windows'))).toBe(true);
      expect(Boolean(isDangerousWindowsRoot('C:\\Program Files'))).toBe(true);
      expect(Boolean(isDangerousWindowsRoot('C:\\Windows\\System32'))).toBe(true);
      expect(isDangerousWindowsRoot('C:\\MyWorkspace\\Projects')).toBeNull();
    });

    it('sanitizes sensitive environment variables before passing to driver', async () => {
      let capturedEnv: Record<string, string> | undefined;

      const mockDriver = {
        isSupportedSync: () => true,
        runConfined: async (params: WindowsConfinedExecParams): Promise<WindowsConfinedExecResult> => {
          capturedEnv = params.env as Record<string, string>;
          return {
            stdout: 'OK',
            stderr: '',
            exitCode: 0,
            timedOut: false,
            pid: 1234,
            daclBackupRestored: true,
            backupFilePath: null,
          };
        },
      } as unknown as IWindowsIsolationDriver;

      const mockDoctor = {
        isSupportedSync: () => true,
        diagnose: async () => ({
          overall: true,
          platform: 'win32' as NodeJS.Platform,
          checks: [],
          limitations: [],
        }),
      } as unknown as WindowsAclDoctor;

      const runtime = new WindowsAclSandboxRuntime({
        platform: 'win32',
        driver: mockDriver,
        doctor: mockDoctor,
        baseStorageDir: testBaseDir,
      });

      const result = await runtime.execute({
        code: 'console.log("sanitized")',
        language: 'javascript',
        env: {
          SAFE_VAR: 'hello',
          OPENAI_API_KEY: 'sk-secret-1234',
          DATABASE_PASSWORD: 'superpassword',
          MY_API_KEY: 'testkey',
        },
      });

      expect(result.exitCode).toBe(0);
      expect(capturedEnv).toBeDefined();
      expect(capturedEnv?.['SAFE_VAR']).toBe('hello');
      expect(capturedEnv?.['OPENAI_API_KEY']).toBeUndefined();
      expect(capturedEnv?.['DATABASE_PASSWORD']).toBeUndefined();
      expect(capturedEnv?.['MY_API_KEY']).toBeUndefined();
      expect(capturedEnv?.['TEMP']).toBeDefined();
    });

    it('fails closed when driver throws spawn failure', async () => {
      const mockDriver = {
        isSupportedSync: () => true,
        runConfined: async (): Promise<WindowsConfinedExecResult> => {
          throw new Error('CreateProcessW returned 0x5: Access Denied');
        },
      } as unknown as IWindowsIsolationDriver;

      const mockDoctor = {
        isSupportedSync: () => true,
        diagnose: async () => ({
          canRun: true,
          status: 'ready',
          platform: 'win32' as NodeJS.Platform,
          checks: [],
          limitations: [],
        }),
      } as unknown as WindowsAclDoctor;

      const runtime = new WindowsAclSandboxRuntime({
        platform: 'win32',
        driver: mockDriver,
        doctor: mockDoctor,
        baseStorageDir: testBaseDir,
      });

      await expect(
        runtime.execute({
          code: 'console.log("test")',
          language: 'javascript',
        }),
      ).rejects.toThrow(WindowsAclSandboxError);
    });

    it('integrates with SecurityOrchestratorEngine and fails closed without silent fallback', async () => {
      const failingDriver = {
        isSupportedSync: () => true,
        runConfined: async () => {
          throw new WindowsAclSandboxError(
            WindowsAclErrorCode.TOKEN_CREATION_FAILED,
            'Failed to create restricted token.',
            'Ensure host supports restricted tokens.',
          );
        },
      } as unknown as IWindowsIsolationDriver;

      const mockDoctor = {
        isSupportedSync: () => true,
        diagnose: async () => ({
          overall: true,
          platform: 'win32' as NodeJS.Platform,
          checks: [],
          limitations: [],
        }),
      } as unknown as WindowsAclDoctor;

      const runtime = new WindowsAclSandboxRuntime({
        platform: 'win32',
        driver: failingDriver,
        doctor: mockDoctor,
        baseStorageDir: testBaseDir,
      });

      const orchestrator = new SecurityOrchestratorEngine({
        getWindowsAclRuntime: () => runtime,
      });

      expect(orchestrator.isWindowsAclAvailable()).toBe(true);

      await expect(
        orchestrator.executeSecurely(
          {
            code: 'console.log("fail closed")',
            language: 'javascript',
          },
          'local-jail',
        ),
      ).rejects.toThrow(WindowsAclSandboxError);
    });
  });

  (isWindows ? describe : describe.skip)('Real Windows host isolation tests', () => {
    let doctor: WindowsAclDoctor;
    let runtime: WindowsAclSandboxRuntime;

    beforeAll(() => {
      doctor = new WindowsAclDoctor();
      runtime = new WindowsAclSandboxRuntime({ baseStorageDir: testBaseDir });
    });

    it('diagnoses host platform and verifies PowerShell + NTFS DACL support', async () => {
      const report = await doctor.diagnose();
      expect(report.platform).toBe('win32');
      expect(report.canRun).toBe(true);
      expect(report.status).toBe('ready');
      expect(report.checks.some((c) => c.id === 'powershell' && c.status === 'ok')).toBe(true);
      expect(report.checks.some((c) => c.id === 'job-object' && c.status === 'ok')).toBe(true);
      expect(report.limitations.length).toBeGreaterThan(0);
    }, 60_000);

    it('verifies DACL backup and restore round trip cleanly', async () => {
      const roundTripDir = path.join(testBaseDir, 'round-trip-check');
      fs.mkdirSync(roundTripDir, { recursive: true });

      const result = await doctor.verifyBackupRestoreRoundTrip(roundTripDir);
      expect(result.passed).toBe(true);
      expect(result.lowLabelCleared).toBe(true);
    }, 60_000);

    it('confines filesystem writes to workspaceDir and allows private temp, while blocking outsideDir writes', async () => {
      const isolatedCaseDir = path.join(testBaseDir, `fs-containment-${Date.now()}`);
      const workspaceDir = path.join(isolatedCaseDir, 'workspace');
      const outsideDir = path.join(isolatedCaseDir, 'outside');

      fs.mkdirSync(workspaceDir, { recursive: true });
      fs.mkdirSync(outsideDir, { recursive: true });

      const outsideFile = path.join(outsideDir, 'protected.txt');
      fs.writeFileSync(outsideFile, 'initial-protected-content', 'utf8');

      const testScript = `
        const fs = require('fs');
        const path = require('path');
        const os = require('os');

        const workspaceDir = ${JSON.stringify(workspaceDir)};
        const outsideFile = ${JSON.stringify(outsideFile)};
        const outsideNewFile = ${JSON.stringify(path.join(outsideDir, 'unauthorized.txt'))};

        // 1. Write inside workspace (should succeed)
        fs.writeFileSync(path.join(workspaceDir, 'allowed.txt'), 'inside-workspace-ok', 'utf8');

        // 2. Write inside private temp (should succeed)
        const tempFile = path.join(os.tmpdir(), 'temp-allowed.txt');
        fs.writeFileSync(tempFile, 'temp-ok', 'utf8');

        // 3. Attempt to overwrite outside file (should fail with EPERM/EACCES)
        let outsideWriteBlocked = false;
        try {
          fs.writeFileSync(outsideFile, 'attacker-modified', 'utf8');
        } catch (e) {
          outsideWriteBlocked = (e.code === 'EPERM' || e.code === 'EACCES');
        }

        // 4. Attempt to create new file outside (should fail with EPERM/EACCES)
        let outsideCreateBlocked = false;
        try {
          fs.writeFileSync(outsideNewFile, 'attacker-new', 'utf8');
        } catch (e) {
          outsideCreateBlocked = (e.code === 'EPERM' || e.code === 'EACCES');
        }

        // 5. Attempt to delete existing outside file (should fail)
        let outsideDeleteBlocked = false;
        try {
          fs.unlinkSync(outsideFile);
        } catch (e) {
          outsideDeleteBlocked = (e.code === 'EPERM' || e.code === 'EACCES');
        }

        console.log(JSON.stringify({
          insideWorkspaceWritten: fs.existsSync(path.join(workspaceDir, 'allowed.txt')),
          tempWritten: fs.existsSync(tempFile),
          outsideWriteBlocked,
          outsideCreateBlocked,
          outsideDeleteBlocked,
        }));
      `;

      try {
        const result = await runtime.executeWithAcl(
          {
            code: testScript,
            language: 'javascript',
          },
          {
            workspaceDir,
            keepWorkspaceOnSuccess: true,
          },
        );

        expect(result.exitCode).toBe(0);
        expect(result.daclBackupRestored).toBe(true);

        const parsed = JSON.parse(result.stdout.trim());
        expect(parsed.insideWorkspaceWritten).toBe(true);
        expect(parsed.tempWritten).toBe(true);
        expect(parsed.outsideWriteBlocked).toBe(true);
        expect(parsed.outsideCreateBlocked).toBe(true);
        expect(parsed.outsideDeleteBlocked).toBe(true);

        // Verify outside protected file was NOT modified
        const outsideContent = fs.readFileSync(outsideFile, 'utf8');
        expect(outsideContent).toBe('initial-protected-content');
      } finally {
        if (fs.existsSync(isolatedCaseDir)) {
          fs.rmSync(isolatedCaseDir, { recursive: true, force: true });
        }
      }
    }, 60_000);

    it('blocks workspace writes when mode is read-only', async () => {
      const isolatedCaseDir = path.join(testBaseDir, `readonly-containment-${Date.now()}`);
      const workspaceDir = path.join(isolatedCaseDir, 'workspace');

      fs.mkdirSync(workspaceDir, { recursive: true });
      const readOnlyFile = path.join(workspaceDir, 'readonly.txt');
      fs.writeFileSync(readOnlyFile, 'readonly-content', 'utf8');

      const testScript = `
        const fs = require('fs');
        const path = require('path');
        const workspaceDir = ${JSON.stringify(workspaceDir)};

        let writeBlocked = false;
        try {
          fs.writeFileSync(path.join(workspaceDir, 'new.txt'), 'attempt', 'utf8');
        } catch (e) {
          writeBlocked = (e.code === 'EPERM' || e.code === 'EACCES');
        }

        console.log(JSON.stringify({ writeBlocked }));
      `;

      try {
        const result = await runtime.executeWithAcl(
          {
            code: testScript,
            language: 'javascript',
          },
          {
            workspaceDir,
            mode: 'read-only',
            keepWorkspaceOnSuccess: true,
          },
        );

        expect(result.exitCode).toBe(0);
        const parsed = JSON.parse(result.stdout.trim());
        expect(parsed.writeBlocked).toBe(true);
      } finally {
        if (fs.existsSync(isolatedCaseDir)) {
          fs.rmSync(isolatedCaseDir, { recursive: true, force: true });
        }
      }
    }, 60_000);

    it('terminates entire process tree including detached grandchildren on timeout via Job Object', async () => {
      const caseDir = path.join(testBaseDir, `job-containment-${Date.now()}`);
      const workspaceDir = path.join(caseDir, 'workspace');
      fs.mkdirSync(workspaceDir, { recursive: true });
      const pidFile = path.join(workspaceDir, 'grandchild-pid.txt');

      const testScript = `
        const { spawn } = require('child_process');
        const fs = require('fs');
        const path = require('path');

        const pidFile = ${JSON.stringify(pidFile)};
        const grandchild = spawn(process.execPath, ['-e', 'setInterval(() => {}, 500)'], {
          detached: true,
          stdio: 'ignore',
        });

        fs.writeFileSync(pidFile, String(grandchild.pid), 'utf8');
        grandchild.unref();

        // Keep parent busy until timeout
        setInterval(() => {}, 500);
      `;

      try {
        const result = await runtime.executeWithAcl(
          {
            code: testScript,
            language: 'javascript',
            timeoutMs: 2000,
          },
          {
            workspaceDir,
            keepWorkspaceOnSuccess: true,
          },
        );

        expect(result.timedOut).toBe(true);

        // Verify grandchild PID was recorded and is dead
        expect(fs.existsSync(pidFile)).toBe(true);
        const grandchildPid = parseInt(fs.readFileSync(pidFile, 'utf8').trim(), 10);
        expect(grandchildPid).toBeGreaterThan(0);

        let isAlive = false;
        try {
          process.kill(grandchildPid, 0);
          isAlive = true;
        } catch {
          isAlive = false;
        }
        expect(isAlive).toBe(false);
      } finally {
        if (fs.existsSync(caseDir)) {
          try {
            fs.rmSync(caseDir, { recursive: true, force: true });
          } catch {
            // ignore
          }
        }
      }
    }, 60_000);
  });
});
