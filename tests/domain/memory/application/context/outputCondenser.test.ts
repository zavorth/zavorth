import { ContextPlane } from '../../../../../src/domain/memory/application/context/contextPlane.js';
import { OutputCondenser } from '../../../../../src/domain/memory/application/context/outputCondenser.js';

const condenser = new OutputCondenser();
const plane = new ContextPlane();

describe('OutputCondenser', () => {
  it('collapses success to a single line', () => {
    const noisy = `${'passing test output line\n'.repeat(200)}Done in 3s.`;
    const result = condenser.condense({
      command: 'npm test',
      exitCode: 0,
      stdout: noisy,
      stderr: '',
      durationMs: 1400,
    });
    expect(result.summary).toContain('Success');
    expect(result.summary).toContain('1.4s');
    expect(result.detail).toBe('');
    expect(result.charsAfter).toBeLessThan(result.charsBefore);
  });

  it('keeps error blocks and drops dependency noise on failure', () => {
    const stdout = [
      'npm warn deprecated inflight@1.0.6: This module is not supported',
      'Compiling 42 files...',
      "(node:1234) [DEP0040] DeprecationWarning: The punycode module is deprecated",
      'src/service.ts:12:5 - error TS2322: Type string is not assignable to type number.',
      'Found 1 error.',
    ].join('\n');
    const stderr = [
      'FAIL tests/service.test.ts',
      'AssertionError: expected 1 to equal 2',
      '    at Context.<anonymous> (tests/service.test.ts:10:15)',
    ].join('\n');
    const result = condenser.condense({
      command: 'npm test',
      exitCode: 1,
      stdout,
      stderr,
      durationMs: 2300,
    });
    expect(result.summary).toContain('Failure');
    expect(result.detail).toContain('TS2322');
    expect(result.detail).toContain('AssertionError');
    expect(result.detail).not.toContain('deprecated inflight');
    expect(result.detail).not.toContain('DeprecationWarning');
  });

  it('redacts secrets even in long outputs', () => {
    const leaked = `prefix ${'filler line\n'.repeat(500)}sk-abcdefghijklmnopqrstuvwxyz0123456789 suffix`;
    const result = condenser.condense({
      command: 'npm run build',
      exitCode: 1,
      stdout: leaked,
      stderr: 'Error: build failed',
      durationMs: 500,
    });
    expect(result.summary).not.toContain('sk-abcdefghijklmnopqrstuvwxyz');
    expect(result.detail).not.toContain('sk-abcdefghijklmnopqrstuvwxyz');
  });

  it('falls back to trailing lines when no error pattern matches', () => {
    const result = condenser.condense({
      command: 'make',
      exitCode: 2,
      stdout: 'line one\nline two\n',
      stderr: '',
      durationMs: 100,
    });
    expect(result.detail).toContain('line two');
  });
});

describe('ContextPlane', () => {
  it('condenses correction attempts without mutating the stored attempt', () => {
    const attempt = {
      validationResults: [
        {
          command: 'npm test',
          status: 'failed',
          exitCode: 1,
          stdout: `${'ok line\n'.repeat(100)}AssertionError: boom`,
          stderr: '',
          durationMs: 900,
        },
      ],
    };
    const view = plane.condenseCorrectionAttempt(attempt);
    expect(view.validationResults[0].summary).toContain('Failure');
    expect(view.validationResults[0].stdout).toContain('AssertionError');
    expect(view.validationResults[0].stdout.length).toBeLessThan(attempt.validationResults[0].stdout.length);
    expect(attempt.validationResults[0].stdout).toContain('ok line');
  });

  it('leaves small message histories untouched', () => {
    const messages = [
      { role: 'user', content: 'hello' },
      { role: 'assistant', content: 'hi there' },
    ] as Array<{ role: 'user' | 'assistant'; content: string }>;
    const outcome = plane.compactMessages(messages as never);
    expect(outcome.compactedMessages).toHaveLength(2);
    expect(outcome.clearedToolOutputs).toBe(0);
  });
});
