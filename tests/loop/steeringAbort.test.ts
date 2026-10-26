import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import {
  ZavorthSpeculativeAutonomyService,
  type ZavorthSpeculativeCommandRunner,
  type ZavorthSpeculativeValidationResult,
} from '../../src/domain/execution/autonomy/ZavorthSpeculativeAutonomyService.js';

function makeTempRoot(prefix: string): string {
  return fs.mkdtempSync(path.join(os.tmpdir(), prefix));
}

describe('Speculative steering abort', () => {
  it('cancels in-flight validation and settles as blocked within milliseconds', async () => {
    const workspaceRoot = makeTempRoot('zavorth-steer-ws-');
    const runRoot = makeTempRoot('zavorth-steer-runs-');
    try {
      fs.writeFileSync(path.join(workspaceRoot, 'existing.txt'), 'base\n', 'utf8');
      let released = false;
      const commandRunner: ZavorthSpeculativeCommandRunner = (input) => new Promise<ZavorthSpeculativeValidationResult>((resolve) => {
        if (input.signal?.aborted) {
          resolve({
            command: input.command,
            status: 'failed',
            exitCode: null,
            stdout: '',
            stderr: 'aborted before start',
            durationMs: 0,
            aborted: true,
          });
          return;
        }
        input.signal?.addEventListener('abort', () => {
          released = true;
          resolve({
            command: input.command,
            status: 'failed',
            exitCode: null,
            stdout: '',
            stderr: 'aborted in flight',
            durationMs: 0,
            aborted: true,
          });
        }, { once: true });
      });
      const service = new ZavorthSpeculativeAutonomyService({
        runRoot,
        commandRunner,
        dockerRuntime: null,
        cancellationRegistry: null,
        validationTimeoutMs: 60000,
        maxCorrectionRounds: 0,
      });
      const prepared = service.prepare({
        workspaceRoot,
        task: 'steering abort rehearsal',
        runId: 'steer-abort-run',
        writes: [{ path: 'note.txt', content: 'hello\n' }],
        validationMode: 'provided',
        validationCommands: ['node --version'],
        createMutationPlan: false,
      });
      await new Promise((resolve) => setTimeout(resolve, 300));
      expect(service.cancelRun('steer-abort-run', 'operator-steer-test')).toBe(true);
      const startedAt = Date.now();
      const result = await prepared;
      expect(Date.now() - startedAt).toBeLessThan(15000);
      expect(released).toBe(true);
      expect(result.status).toBe('blocked');
      expect(result.finalAttempt?.blockedReasons.join(' ')).toContain('aborted');
      expect(service.cancelRun('steer-abort-run')).toBe(false);
    } finally {
      fs.rmSync(workspaceRoot, { recursive: true, force: true });
      fs.rmSync(runRoot, { recursive: true, force: true });
    }
  }, 60000);
});
