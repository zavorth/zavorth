import { describe, expect, it } from 'vitest';
import {
  PostEditDiagnosticsGate,
  type FileDiagnostic,
  type IPostEditDiagnosticsPort,
} from '../../../src/domain/execution/application/PostEditDiagnosticsGate';
import { evaluateTurnVerificationStopGate } from '../../../src/domain/execution/application/TurnVerificationStopGate';
import { SubagentPrefixCacheGate } from '../../../src/domain/execution/application/SubagentPrefixCacheGate';

describe('Wave 4 Core Runtime Quality & Cache Gates', () => {
  it('PostEditDiagnosticsGate filters baseline errors inline and settles slow checks later', async () => {
    const baseline: readonly FileDiagnostic[] = [
      { filePath: 'a.ts', line: 1, severity: 'error', message: 'Pre-existing error', code: 'TS100' },
    ];
    const fastPort: IPostEditDiagnosticsPort = {
      diagnose: async () => [
        ...baseline,
        { filePath: 'a.ts', line: 12, severity: 'error', message: 'New type mismatch', code: 'TS2322' },
      ],
    };

    const gate = new PostEditDiagnosticsGate(fastPort, 100);
    const inline = await gate.checkAfterEdit('a.ts', 'const x: number = "a";', baseline);
    expect(inline.status).toBe('inline');
    expect(inline.introducedErrors).toHaveLength(1);
    expect(inline.introducedErrors[0]?.code).toBe('TS2322');

    const slowPort: IPostEditDiagnosticsPort = {
      diagnose: async () => {
        await new Promise((r) => setTimeout(r, 80));
        return [{ filePath: 'b.ts', line: 3, severity: 'error', message: 'Late error', code: 'TS2304' }];
      },
    };
    const slowGate = new PostEditDiagnosticsGate(slowPort, 15);
    const deferred = await slowGate.checkAfterEdit('b.ts', 'foo();');
    expect(deferred.status).toBe('deferred');
    const settled = await slowGate.settleDeferred();
    expect(settled).toHaveLength(1);
    expect(settled[0]?.code).toBe('TS2304');
  });

  it('TurnVerificationStopGate holds code edits without fresh passing evidence and respects maxNudges', () => {
    const docsOnly = evaluateTurnVerificationStopGate({
      mutatedFilePaths: ['README.md'],
      lastCodeMutationAtMs: 1000,
      verificationEvidence: [],
      priorNudgeCount: 0,
    });
    expect(docsOnly.allowStop).toBe(true);

    const unverifiedCode = evaluateTurnVerificationStopGate({
      mutatedFilePaths: ['src/app.ts'],
      lastCodeMutationAtMs: 2000,
      verificationEvidence: [{ command: 'vitest', passed: true, timestampMs: 1500 }],
      priorNudgeCount: 0,
    });
    expect(unverifiedCode.allowStop).toBe(false);
    expect(unverifiedCode.nudgeMessage).toContain('src/app.ts');

    const verifiedCode = evaluateTurnVerificationStopGate({
      mutatedFilePaths: ['src/app.ts'],
      lastCodeMutationAtMs: 2000,
      verificationEvidence: [{ command: 'vitest', passed: true, timestampMs: 2500 }],
      priorNudgeCount: 1,
    });
    expect(verifiedCode.allowStop).toBe(true);

    const exhausted = evaluateTurnVerificationStopGate({
      mutatedFilePaths: ['src/app.ts'],
      lastCodeMutationAtMs: 2000,
      verificationEvidence: [],
      priorNudgeCount: 2,
      maxNudges: 2,
    });
    expect(exhausted.allowStop).toBe(true);
  });

  it('SubagentPrefixCacheGate releases siblings on leader warm and prevents deadlock on timeout', async () => {
    const gate = new SubagentPrefixCacheGate(200);
    const waiter = gate.waitForPrefixReady();
    gate.signalLeaderWarm();
    expect(await waiter).toBe('leader_warm');

    const timeoutGate = new SubagentPrefixCacheGate(50);
    expect(await timeoutGate.waitForPrefixReady()).toBe('timeout');
  });
});
