/**
 * VAD decision service — neural Silero when provisioned, energy proxy otherwise.
 *
 * Callers keep one interface (analyzePcm / analyzeChunk). The service resolves
 * the best available engine per call and reports which one decided, so metrics
 * and doctor output stay honest about what is actually running on this machine.
 */

import {
  estimateChunkEnergy,
  VOICE_VAD_VERSION,
  type VoiceEnergySample,
} from './VoiceVad.js';
import {
  getSileroVadEngine,
  pcmToSileroFrames,
  SileroVadEngine,
  SILERO_FRAME_INT16_SAMPLES,
  SILERO_VAD_SAMPLE_RATE,
  type SileroVadFrameResult,
} from './SileroVadEngine.js';
import { improvedSpeechRms } from './VoiceAudioQuality.js';
import { resamplePcmInt16 } from './VoiceAudioQuality.js';

export const VOICE_VAD_DECISION_VERSION = 'voice-vad-decision/v1' as const;

export type VoiceVadEngineKind = 'silero' | 'energy-proxy' | 'silero-unavailable-fallback';

export type VoiceVadPcmSample = VoiceEnergySample & {
  engine: VoiceVadEngineKind;
  /** Mean Silero speech probability across frames (when silero decided). */
  probability: number | null;
};

export type VoiceVadDecisionOptions = {
  projectRoot?: string;
  /** Energy-proxy RMS threshold used when Silero is unavailable. */
  rmsThreshold?: number;
  /** Energy-proxy chunk thresholds (mirror VoiceVad defaults). */
  minBytes?: number;
  energyThreshold?: number;
};

const DEFAULT_RMS_THRESHOLD = 0.01;

export class VoiceVadDecisionService {
  private readonly silero: SileroVadEngine;
  private readonly rmsThreshold: number;
  private readonly proxyOptions: { minBytes?: number; energyThreshold?: number };
  private lastEngine: VoiceVadEngineKind = 'energy-proxy';

  constructor(options: VoiceVadDecisionOptions = {}) {
    this.silero = options.projectRoot
      ? new SileroVadEngine({ projectRoot: options.projectRoot })
      : getSileroVadEngine();
    this.rmsThreshold = Number.isFinite(options.rmsThreshold)
      ? Math.max(0.0005, Number(options.rmsThreshold))
      : DEFAULT_RMS_THRESHOLD;
    this.proxyOptions = {
      minBytes: options.minBytes,
      energyThreshold: options.energyThreshold,
    };
  }

  /** Which engine decided the last sample — for doctor and metrics. */
  public getLastEngine(): VoiceVadEngineKind {
    return this.lastEngine;
  }

  /** Honest probe for doctor surfaces: is neural VAD provisioned here? */
  public probe(): { engine: VoiceVadEngineKind; reason: string; modelPath: string | null } {
    const probe = this.silero.probe();
    if (probe.status === 'ready') {
      return { engine: 'silero', reason: probe.reason, modelPath: probe.modelPath };
    }
    return {
      engine: 'energy-proxy',
      reason: `${probe.reason} Falling back to the energy proxy VAD.`,
      modelPath: probe.modelPath,
    };
  }

  /**
   * Classify a PCM chunk (Int16, any common sample rate — resampled to 16 kHz).
   * Silero decides frame by frame; the mean probability becomes the energy
   * field so downstream thresholds keep working unchanged.
   */
  public async analyzePcm(samples: Int16Array, sampleRate: number): Promise<VoiceVadPcmSample> {
    const resampled = resamplePcmInt16(samples, sampleRate, SILERO_VAD_SAMPLE_RATE);
    const frames = pcmToSileroFrames(resampled);
    if (frames.length === 0) {
      const rms = improvedSpeechRms(resampled);
      const speechLikely = rms >= this.rmsThreshold && resampled.length >= SILERO_FRAME_INT16_SAMPLES / 2;
      this.lastEngine = 'energy-proxy';
      return {
        version: VOICE_VAD_VERSION,
        bytes: samples.length * 2,
        energy: Number(Math.min(1, rms * 8).toFixed(4)),
        speechLikely,
        reason: speechLikely ? 'rms_short_chunk' : 'below_min_samples',
        engine: 'energy-proxy',
        probability: null,
      };
    }

    const results: SileroVadFrameResult[] = [];
    for (const frame of frames) {
      results.push(await this.silero.classifyFrame(frame));
    }
    const usable = results.filter((result) => result.ok);
    if (usable.length === 0) {
      // Silero unavailable (model/runtime missing) → honest energy fallback.
      const rms = improvedSpeechRms(resampled);
      const speechLikely = rms >= this.rmsThreshold;
      this.lastEngine = 'silero-unavailable-fallback';
      return {
        version: VOICE_VAD_VERSION,
        bytes: samples.length * 2,
        energy: Number(Math.min(1, rms * 8).toFixed(4)),
        speechLikely,
        reason: results[0]?.error || 'silero_unavailable',
        engine: 'silero-unavailable-fallback',
        probability: null,
      };
    }

    const meanProbability = usable.reduce((sum, result) => sum + (result.probability || 0), 0) / usable.length;
    const speechFrames = usable.filter((result) => result.speech).length;
    const speechLikely = speechFrames > 0;
    this.lastEngine = 'silero';
    return {
      version: VOICE_VAD_VERSION,
      bytes: samples.length * 2,
      energy: Number(meanProbability.toFixed(4)),
      speechLikely,
      reason: speechLikely
        ? `silero_speech (${speechFrames}/${usable.length} frames)`
        : 'silero_silence',
      engine: 'silero',
      probability: Number(meanProbability.toFixed(4)),
    };
  }

  /**
   * Classify an opaque media chunk (WebM/Opus bytes). Decoding to PCM requires
   * ffmpeg, so the neural path only applies when the caller can hand us PCM.
   * Opaque chunks stay on the energy proxy — same behavior as before.
   */
  public analyzeChunk(audio: Buffer): VoiceVadPcmSample {
    const proxy = estimateChunkEnergy(audio, this.proxyOptions);
    this.lastEngine = 'energy-proxy';
    return {
      ...proxy,
      engine: 'energy-proxy',
      probability: null,
    };
  }
}

let defaultDecision: VoiceVadDecisionService | null = null;

export function getVoiceVadDecisionService(options?: VoiceVadDecisionOptions): VoiceVadDecisionService {
  if (!defaultDecision) {
    defaultDecision = new VoiceVadDecisionService(options);
  }
  return defaultDecision;
}

export function resetVoiceVadDecisionForTests(): void {
  defaultDecision = null;
}
