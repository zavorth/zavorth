/**
 * Full-duplex barge-in detector.
 *
 * The detector watches microphone energy while the assistant is generating or
 * speaking and fires once when sustained speech rides over it. It is a pure
 * state machine: the caller supplies level samples and a clock, so the same
 * logic is used by the live rAF loop and by the test suite.
 *
 * Calibration only samples quiet audio (no TTS playing) and holds that floor
 * through playback. During playback the trigger is clamped up to a floor
 * above speaker bleed and capped so real speech stays reachable.
 */

export interface BargeInDetectorOptions {
  /** Lowest trigger in the quiet phase, normalized RMS 0..1. */
  readonly minTrigger?: number;
  readonly floorMultiplier?: number;
  /** Lowest trigger while TTS is audible. */
  readonly playbackMinTrigger?: number;
  /** Hard ceiling: speech must always be able to cross it. */
  readonly ceilingTrigger?: number;
  /** Quiet time after playback onset before a trigger is considered. */
  readonly graceMs?: number;
  /** Window in which a majority of samples must stay above the trigger. */
  readonly sustainedMs?: number;
  readonly majority?: number;
  readonly quietSampleCap?: number;
}

export interface BargeInReading {
  readonly speech: boolean;
  readonly level: number;
  readonly floor: number;
  readonly trigger: number;
  readonly playing: boolean;
}

export interface BargeInDetector {
  push(level: number, playing: boolean, nowMs: number): BargeInReading;
  reset(): void;
}

const DEFAULTS = {
  minTrigger: 0.075,
  floorMultiplier: 3.5,
  playbackMinTrigger: 0.14,
  ceilingTrigger: 0.37,
  graceMs: 500,
  sustainedMs: 300,
  majority: 0.8,
  quietSampleCap: 200,
};

interface Sample {
  readonly at: number;
  readonly above: boolean;
}

export function createBargeInDetector(options: BargeInDetectorOptions = {}): BargeInDetector {
  const config = { ...DEFAULTS, ...options };
  const quietLevels: number[] = [];
  let samples: Sample[] = [];
  let playbackStartedAt: number | null = null;
  let fired = false;

  const reset = (): void => {
    samples = [];
    playbackStartedAt = null;
    fired = false;
  };

  const floor = (): number => {
    if (quietLevels.length === 0) return 0;
    const total = quietLevels.reduce((sum, value) => sum + value, 0);
    return total / quietLevels.length;
  };

  return {
    reset,
    push(level, playing, nowMs) {
      const normalized = Number.isFinite(level) ? Math.min(1, Math.max(0, level)) : 0;

      if (!playing) {
        reset();
        quietLevels.push(normalized);
        while (quietLevels.length > config.quietSampleCap) quietLevels.shift();
        return {
          speech: false,
          level: normalized,
          floor: floor(),
          trigger: Math.max(config.minTrigger, floor() * config.floorMultiplier),
          playing: false,
        };
      }

      if (playbackStartedAt === null) playbackStartedAt = nowMs;
      const inGrace = nowMs - playbackStartedAt < config.graceMs;
      const trigger = Math.min(
        config.ceilingTrigger,
        Math.max(config.playbackMinTrigger, floor() * config.floorMultiplier),
      );

      samples.push({ at: nowMs, above: normalized >= trigger });
      samples = samples.filter((sample) => nowMs - sample.at <= config.sustainedMs);

      const windowSpan = samples.length > 0 ? nowMs - samples[0]!.at : 0;
      const above = samples.filter((sample) => sample.above).length;
      const sustained =
        !inGrace &&
        !fired &&
        samples.length > 0 &&
        windowSpan >= config.sustainedMs * 0.8 &&
        above / samples.length >= config.majority;

      if (sustained) fired = true;

      return {
        speech: sustained,
        level: normalized,
        floor: floor(),
        trigger,
        playing: true,
      };
    },
  };
}
