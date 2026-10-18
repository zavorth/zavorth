import {
  ISOLATION_OUTPUT_CAP_CHARS,
  isIsolatedExecutionReceipt,
  parseIsolatedExecutionReceipt,
} from '../../../../src/domain/execution/isolation/IsolatedExecutionReceipt.js';

const VALID: Record<string, unknown> = {
  exitCode: 0,
  durationMs: 42,
  cpuTimeMs: null,
  memoryPeakBytes: null,
  stdoutCapped: 'done',
  stderrCapped: '',
  sha256Artifacts: [],
  terminatedBySignal: null,
};

describe('IsolatedExecutionReceipt (P1.d contract schema)', () => {
  it('accepts a valid deterministic receipt', () => {
    const receipt = parseIsolatedExecutionReceipt(VALID);
    expect(receipt).not.toBeNull();
    expect(receipt?.exitCode).toBe(0);
    expect(receipt?.terminatedBySignal).toBeNull();
    expect(ISOLATION_OUTPUT_CAP_CHARS).toBe(24_000);
  });

  it('accepts receipts with signals and artifact digests', () => {
    const receipt = parseIsolatedExecutionReceipt({
      ...VALID,
      exitCode: null,
      terminatedBySignal: 'SIGKILL',
      sha256Artifacts: ['a'.repeat(64)],
    });
    expect(receipt?.terminatedBySignal).toBe('SIGKILL');
    expect(receipt?.sha256Artifacts).toEqual(['a'.repeat(64)]);
  });

  it('rejects unknown keys (strict schema)', () => {
    expect(parseIsolatedExecutionReceipt({ ...VALID, surprise: 1 })).toBeNull();
  });

  it('rejects prototype pollution attempts fail-closed', () => {
    const hostile: unknown = JSON.parse(
      `{"exitCode":0,"durationMs":1,"cpuTimeMs":null,"memoryPeakBytes":null,"stdoutCapped":"","stderrCapped":"","sha256Artifacts":[],"terminatedBySignal":null,"__proto__":{"polluted":true}}`,
    );
    expect(parseIsolatedExecutionReceipt(hostile)).toBeNull();
  });

  it('rejects fabricated/malformed receipts', () => {
    expect(parseIsolatedExecutionReceipt({ ...VALID, exitCode: 1.5 })).toBeNull();
    expect(parseIsolatedExecutionReceipt({ ...VALID, durationMs: -1 })).toBeNull();
    expect(parseIsolatedExecutionReceipt({ ...VALID, sha256Artifacts: undefined })).toBeNull();
    expect(parseIsolatedExecutionReceipt({ ...VALID, terminatedBySignal: '' })).toBeNull();
    expect(parseIsolatedExecutionReceipt('text')).toBeNull();
    expect(parseIsolatedExecutionReceipt(null)).toBeNull();
  });

  it('type guard matches schema validation', () => {
    expect(isIsolatedExecutionReceipt(VALID)).toBe(true);
    expect(isIsolatedExecutionReceipt({ ...VALID, exitCode: 'zero' })).toBe(false);
  });
});
