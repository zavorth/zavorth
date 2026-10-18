import {
  createActivityEvidence,
  evaluatePhysicalActivity,
  recordCpuSample,
  recordOutputChunk,
} from '../../../../src/domain/execution/budget/PhysicalActivityProbe.js';

const T0 = 1_780_000_000_000;

describe('PhysicalActivityProbe (P7.b.1 black-box progress evidence)', () => {
  it('reads a never-observed process as inactive with an honest reason', () => {
    const verdict = evaluatePhysicalActivity(createActivityEvidence(), { now: T0 });
    expect(verdict.active).toBe(false);
    expect(verdict.reason).toContain('no observable output so far');
  });

  it('reads a process with recent output chunks as physically active', () => {
    let evidence = createActivityEvidence();
    evidence = recordOutputChunk(evidence, 128, T0);
    evidence = recordOutputChunk(evidence, 256, T0 + 2_000);

    const verdict = evaluatePhysicalActivity(evidence, { now: T0 + 3_000 });
    expect(verdict.active).toBe(true);
    expect(verdict.reason).toContain('384 byte(s)');
    expect(verdict.reason).toContain('1s ago');
  });

  it('identifies the zombie: silent beyond the threshold that already consumed budget', () => {
    let evidence = createActivityEvidence();
    evidence = recordOutputChunk(evidence, 512, T0);

    const verdict = evaluatePhysicalActivity(evidence, { now: T0 + 45_000, silenceThresholdMs: 10_000 });
    expect(verdict.active).toBe(false);
    expect(verdict.reason).toContain('silent for');
    expect(verdict.reason).toContain('zombie or stuck');
  });

  it('uses the LATEST chunk timestamp even when chunks arrive out of order', () => {
    let evidence = createActivityEvidence();
    evidence = recordOutputChunk(evidence, 10, T0 + 8_000);
    evidence = recordOutputChunk(evidence, 10, T0 + 1_000);

    const verdict = evaluatePhysicalActivity(evidence, { now: T0 + 9_000, silenceThresholdMs: 5_000 });
    expect(verdict.active).toBe(true);
    expect(verdict.reason).toContain('1s ago');
  });

  it('counts accumulated cpu-time advance between samples as physical activity', () => {
    let evidence = createActivityEvidence();
    evidence = recordCpuSample(evidence, 400);
    evidence = recordCpuSample(evidence, 900);

    const verdict = evaluatePhysicalActivity(evidence, { now: T0 + 60_000 });
    expect(verdict.active).toBe(true);
    expect(verdict.reason).toContain('cpu time advanced from 400ms to 900ms');
  });

  it('never invents progress from a first cpu sample without a baseline', () => {
    let evidence = createActivityEvidence();
    evidence = recordCpuSample(evidence, 3_200);

    const verdict = evaluatePhysicalActivity(evidence, { now: T0 + 1_000 });
    expect(verdict.active).toBe(false);
    expect(verdict.reason).toContain('no cpu advance was proven');
  });

  it('reads a stalled cpu (equal samples) as inactive', () => {
    let evidence = createActivityEvidence();
    evidence = recordCpuSample(evidence, 700);
    evidence = recordCpuSample(evidence, 700);

    const verdict = evaluatePhysicalActivity(evidence, { now: T0 + 30_000 });
    expect(verdict.active).toBe(false);
  });

  it('treats output exactly at the silence threshold as still active', () => {
    let evidence = createActivityEvidence();
    evidence = recordOutputChunk(evidence, 64, T0);

    const verdict = evaluatePhysicalActivity(evidence, { now: T0 + 10_000, silenceThresholdMs: 10_000 });
    expect(verdict.active).toBe(true);
  });

  it('ignores malformed chunk sizes and cpu samples defensively', () => {
    let evidence = createActivityEvidence();
    evidence = recordOutputChunk(evidence, -5, T0);
    evidence = recordOutputChunk(evidence, Number.NaN, T0);
    expect(evidence.outputBytes).toBe(0);

    const cpu = recordCpuSample(evidence, -1);
    expect(cpu.lastCpuTimeMs).toBeNull();
  });
});
