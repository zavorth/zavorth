import { VoiceDictationSilencePolicy } from '../../../../../src/domain/channels/voice/dictation/VoiceDictationSilencePolicy.js';

describe('VoiceDictationSilencePolicy', () => {
  it('keeps listening while the operator speaks', () => {
    const policy = new VoiceDictationSilencePolicy({ now: () => 0 });

    const decision = policy.observe({ speechLikely: true, energy: 0.7 });

    expect(decision.shouldStop).toBe(false);
    expect(decision.reason).toBeNull();
  });

  it('ends the dictation after a sustained silence once speech was heard', () => {
    let now = 0;
    const policy = new VoiceDictationSilencePolicy({ now: () => now, speechSilenceMs: 1200 });

    policy.observe({ speechLikely: true, energy: 0.7 });

    now = 600;
    expect(policy.observe({ speechLikely: false, energy: 0.01 }).shouldStop).toBe(false);

    now = 1200;
    const decision = policy.observe({ speechLikely: false, energy: 0.01 });
    expect(decision.shouldStop).toBe(true);
    expect(decision.reason).toBe('silence');
    expect(decision.silenceMs).toBe(1200);
  });

  it('gives the operator room to start speaking before any speech was heard', () => {
    let now = 0;
    const policy = new VoiceDictationSilencePolicy({
      now: () => now,
      initialSilenceMs: 5000,
      speechSilenceMs: 1200,
    });

    now = 3000;
    expect(policy.observe({ speechLikely: false, energy: 0.01 }).shouldStop).toBe(false);

    now = 5000;
    const decision = policy.observe({ speechLikely: false, energy: 0.01 });
    expect(decision.shouldStop).toBe(true);
    expect(decision.reason).toBe('initial-silence');
  });

  it('ends the dictation at the hard duration cap even while the operator speaks', () => {
    let now = 0;
    const policy = new VoiceDictationSilencePolicy({ now: () => now, maxDurationMs: 30_000 });

    now = 30_000;
    const decision = policy.observe({ speechLikely: true, energy: 0.9 });

    expect(decision.shouldStop).toBe(true);
    expect(decision.reason).toBe('max-duration');
  });

  it('restarts the silence window when speech comes back', () => {
    let now = 0;
    const policy = new VoiceDictationSilencePolicy({ now: () => now, speechSilenceMs: 1200 });

    policy.observe({ speechLikely: true, energy: 0.7 });
    now = 900;
    policy.observe({ speechLikely: false, energy: 0.01 });
    now = 1000;
    policy.observe({ speechLikely: true, energy: 0.7 });
    now = 1900;
    expect(policy.observe({ speechLikely: false, energy: 0.01 }).shouldStop).toBe(false);
  });

  it('reports the elapsed silence when it does not stop yet', () => {
    let now = 0;
    const policy = new VoiceDictationSilencePolicy({ now: () => now, speechSilenceMs: 1200 });

    policy.observe({ speechLikely: true, energy: 0.7 });
    now = 400;
    const decision = policy.observe({ speechLikely: false, energy: 0.01 });

    expect(decision.shouldStop).toBe(false);
    expect(decision.silenceMs).toBe(400);
  });
});
