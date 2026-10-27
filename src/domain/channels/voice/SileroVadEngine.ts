// Optional-capability types are ambient global scripts; triple-slash is the supported reference mechanism.
// eslint-disable-next-line @typescript-eslint/triple-slash-reference
/// <reference path="../../../types/optional-capabilities.d.ts" />
/**
 * Silero VAD engine — neural voice-activity detection over PCM frames.
 *
 * The engine loads the Silero ONNX model through onnxruntime-node when both
 * the runtime and the model file are provisioned on this machine. Nothing is
 * downloaded or forced: when either piece is missing the engine reports
 * `unavailable` honestly and callers fall back to the energy proxy VAD.
 *
 * Model input: 16 kHz mono float32 frames (512, 768, 1024 or 1536 samples).
 * Model output: speech probability for the frame (0..1).
 */

import fs from 'node:fs';
import path from 'node:path';

export const SILERO_VAD_VERSION = 'silero-vad/v1' as const;

export const SILERO_VAD_FRAME_SAMPLES = 512 as const;
export const SILERO_VAD_SAMPLE_RATE = 16000 as const;

export type SileroVadStatus =
  | 'ready'
  | 'unavailable'
  | 'error';

export type SileroVadProbe = {
  status: SileroVadStatus;
  reason: string;
  modelPath: string | null;
  runtime: 'onnxruntime-node' | null;
};

export type SileroVadFrameResult = {
  ok: boolean;
  /** Speech probability for the frame (0..1) — null when the engine is unavailable. */
  probability: number | null;
  speech: boolean;
  error: string | null;
};

export type SileroVadOptions = {
  projectRoot?: string;
  modelPath?: string;
  /** Speech threshold applied on top of the model probability. */
  speechThreshold?: number;
  now?: () => Date;
};

type OrtLike = {
  InferenceSession: new (path: string, options?: Record<string, unknown>) => OrtSessionLike;
};

type OrtSessionLike = {
  run: (feeds: Record<string, unknown>) => Promise<Record<string, { data: Float32Array | number[] }>>;
};

type LoadedSileroSession = {
  session: OrtSessionLike;
  inputNames: string[];
};

const DEFAULT_SPEECH_THRESHOLD = 0.5;

function resolveModelPath(projectRoot: string, explicit?: string): string {
  if (explicit) return path.resolve(explicit);
  const root = path.resolve(projectRoot || process.cwd());
  return path.join(root, 'models', 'vad', 'silero_vad.onnx');
}

export class SileroVadEngine {
  private readonly modelPath: string;
  private readonly speechThreshold: number;
  private session: Promise<LoadedSileroSession | null> | null = null;
  private status: SileroVadStatus = 'unavailable';
  private statusReason = 'not loaded yet';

  constructor(options: SileroVadOptions = {}) {
    const root = path.resolve(options.projectRoot || process.cwd());
    this.modelPath = resolveModelPath(root, options.modelPath);
    this.speechThreshold = Number.isFinite(options.speechThreshold)
      ? Math.max(0.01, Math.min(0.99, Number(options.speechThreshold)))
      : DEFAULT_SPEECH_THRESHOLD;
  }

  public getModelPath(): string {
    return this.modelPath;
  }

  /** Probe runtime + model availability without loading the session. */
  public probe(): SileroVadProbe {
    if (!fs.existsSync(this.modelPath)) {
      return {
        status: 'unavailable',
        reason: `Silero model not found at ${this.modelPath}. Provision models/vad/silero_vad.onnx to enable neural VAD.`,
        modelPath: this.modelPath,
        runtime: null,
      };
    }
    return {
      status: 'ready',
      reason: 'Silero model present; onnxruntime-node will load on first frame.',
      modelPath: this.modelPath,
      runtime: 'onnxruntime-node',
    };
  }

  /**
   * Classify one 512-sample 16 kHz float32 frame as speech or not.
   * Returns ok:false when the engine is unavailable — callers must fall back.
   */
  public async classifyFrame(frame: Float32Array): Promise<SileroVadFrameResult> {
    if (!frame || frame.length !== SILERO_VAD_FRAME_SAMPLES) {
      return {
        ok: false,
        probability: null,
        speech: false,
        error: `Frame must contain exactly ${SILERO_VAD_FRAME_SAMPLES} samples (got ${frame?.length ?? 0}).`,
      };
    }
    const loaded = await this.ensureSession();
    if (!loaded) {
      return {
        ok: false,
        probability: null,
        speech: false,
        error: this.statusReason,
      };
    }
    try {
      const { session, inputNames } = loaded;
      const inputName = inputNames.find((name) => /input/i.test(name)) || inputNames[0];
      const output = await session.run({
        [inputName]: new Float32Array(frame),
      });
      const firstKey = Object.keys(output)[0];
      const data = output[firstKey]?.data;
      const probability = Array.isArray(data) ? Number(data[0]) : Number(data?.[0]);
      if (!Number.isFinite(probability)) {
        return {
          ok: false,
          probability: null,
          speech: false,
          error: 'Silero output did not contain a finite probability.',
        };
      }
      const normalized = Math.max(0, Math.min(1, probability));
      return {
        ok: true,
        probability: normalized,
        speech: normalized >= this.speechThreshold,
        error: null,
      };
    } catch (error: unknown) {
      const message = error instanceof Error ? error.message : String(error);
      return {
        ok: false,
        probability: null,
        speech: false,
        error: `Silero frame classification failed: ${message}`,
      };
    }
  }

  private ensureSession(): Promise<LoadedSileroSession | null> {
    if (!this.session) {
      this.session = this.loadSession();
    }
    return this.session;
  }

  private async loadSession(): Promise<LoadedSileroSession | null> {
    if (!fs.existsSync(this.modelPath)) {
      this.status = 'unavailable';
      this.statusReason = `Silero model not found at ${this.modelPath}.`;
      return null;
    }
    let ort: OrtLike;
    try {
      const mod = await import(/* webpackIgnore: true */ 'onnxruntime-node') as unknown as OrtLike;
      ort = mod;
    } catch (error: unknown) {
      this.status = 'unavailable';
      this.statusReason = `onnxruntime-node is not available: ${error instanceof Error ? error.message : String(error)}`;
      return null;
    }
    try {
      const session = new ort.InferenceSession(this.modelPath);
      this.status = 'ready';
      this.statusReason = 'Silero session loaded.';
      return {
        session,
        inputNames: ['input'],
      };
    } catch (error: unknown) {
      this.status = 'error';
      this.statusReason = `Silero session failed to load: ${error instanceof Error ? error.message : String(error)}`;
      return null;
    }
  }
}

/**
 * Frame boundary for the caller: how many Int16 samples make one Silero frame.
 * Input resampling to 16 kHz is the caller's duty (VoiceAudioQuality helpers).
 */
export const SILERO_FRAME_INT16_SAMPLES = SILERO_VAD_FRAME_SAMPLES;

/** Split a PCM Int16 buffer into consecutive Silero-sized float32 frames. */
export function pcmToSileroFrames(samples: Int16Array, from = 0): Float32Array[] {
  const frames: Float32Array[] = [];
  for (let i = from; i + SILERO_VAD_FRAME_SAMPLES <= samples.length; i += SILERO_VAD_FRAME_SAMPLES) {
    const frame = new Float32Array(SILERO_VAD_FRAME_SAMPLES);
    for (let j = 0; j < SILERO_VAD_FRAME_SAMPLES; j += 1) {
      frame[j] = (samples[i + j] || 0) / 32768;
    }
    frames.push(frame);
  }
  return frames;
}

let defaultEngine: SileroVadEngine | null = null;

export function getSileroVadEngine(options?: SileroVadOptions): SileroVadEngine {
  if (!defaultEngine) {
    defaultEngine = new SileroVadEngine(options);
  }
  return defaultEngine;
}

export function resetSileroVadEngineForTests(): void {
  defaultEngine = null;
}
