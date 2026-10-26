import { SileroVadEngine, pcmToSileroFrames, SILERO_VAD_FRAME_SAMPLES, resetSileroVadEngineForTests } from '../../../../src/domain/channels/voice/SileroVadEngine';
import {
  VoiceVadDecisionService,
  resetVoiceVadDecisionForTests,
} from '../../../../src/domain/channels/voice/VoiceVadDecisionService';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

function tempRoot(): string {
  return fs.mkdtempSync(path.join(os.tmpdir(), 'zavorth-silero-'));
}

function tone(samples: number, amplitude = 0.5): Int16Array {
  const out = new Int16Array(samples);
  for (let i = 0; i < samples; i += 1) {
    out[i] = Math.round(amplitude * 32767 * Math.sin((i / 16) * Math.PI * 2));
  }
  return out;
}

function silence(samples: number): Int16Array {
  return new Int16Array(samples);
}

describe('SileroVadEngine', () => {
  afterEach(() => {
    resetSileroVadEngineForTests();
  });

  it('probes unavailable honestly when the model is missing', () => {
    const engine = new SileroVadEngine({ projectRoot: tempRoot() });
    const probe = engine.probe();
    expect(probe.status).toBe('unavailable');
    expect(probe.reason).toContain('not found');
    expect(probe.modelPath).toContain('models');
  });

  it('probes ready when the model file exists', () => {
    const root = tempRoot();
    const modelDir = path.join(root, 'models', 'vad');
    fs.mkdirSync(modelDir, { recursive: true });
    fs.writeFileSync(path.join(modelDir, 'silero_vad.onnx'), 'fake');
    const engine = new SileroVadEngine({ projectRoot: root });
    const probe = engine.probe();
    expect(probe.status).toBe('ready');
    expect(probe.modelPath).toContain('silero_vad.onnx');
  });

  it('rejects frames with the wrong size', async () => {
    const engine = new SileroVadEngine({ projectRoot: tempRoot() });
    const result = await engine.classifyFrame(new Float32Array(100));
    expect(result.ok).toBe(false);
    expect(result.error).toContain('512');
  });

  it('reports unavailability honestly when the runtime is missing', async () => {
    // Model present but onnxruntime-node absent → ok:false with reason.
    const root = tempRoot();
    const modelDir = path.join(root, 'models', 'vad');
    fs.mkdirSync(modelDir, { recursive: true });
    fs.writeFileSync(path.join(modelDir, 'silero_vad.onnx'), 'fake');
    const engine = new SileroVadEngine({ projectRoot: root });

    const result = await engine.classifyFrame(new Float32Array(SILERO_VAD_FRAME_SAMPLES));
    expect(result.ok).toBe(false);
    expect(result.probability).toBeNull();
    expect(result.error).toBeTruthy();
  });

  it('splits PCM into 512-sample float32 frames', () => {
    const pcm = tone(SILERO_VAD_FRAME_SAMPLES * 3 + 17);
    const frames = pcmToSileroFrames(pcm);
    expect(frames).toHaveLength(3);
    for (const frame of frames) {
      expect(frame).toHaveLength(SILERO_VAD_FRAME_SAMPLES);
    }
    // float32 normalized to -1..1
    expect(frames[0][0]).toBeGreaterThanOrEqual(-1);
    expect(frames[0][0]).toBeLessThanOrEqual(1);
  });
});

describe('VoiceVadDecisionService', () => {
  afterEach(() => {
    resetVoiceVadDecisionForTests();
  });

  it('falls back to the energy proxy for PCM when Silero is unavailable', async () => {
    const service = new VoiceVadDecisionService({ projectRoot: tempRoot() });

    const verdict = await service.analyzePcm(tone(2048), 16000);
    expect(verdict.engine).toBe('silero-unavailable-fallback');
    expect(verdict.probability).toBeNull();
    expect(verdict.speechLikely).toBe(true);
    expect(service.getLastEngine()).toBe('silero-unavailable-fallback');
  });

  it('marks silence as not speech on the fallback path', async () => {
    const service = new VoiceVadDecisionService({ projectRoot: tempRoot() });

    const verdict = await service.analyzePcm(silence(2048), 16000);
    expect(verdict.speechLikely).toBe(false);
    // Honest fallback reason: model missing or runtime missing, never invented.
    expect(verdict.reason).toMatch(/silero_unavailable|not found|onnxruntime/);
  });

  it('uses the energy proxy for opaque media chunks', () => {
    const service = new VoiceVadDecisionService({ projectRoot: tempRoot() });

    const chunk = Buffer.alloc(4096, 200);
    const verdict = service.analyzeChunk(chunk);
    expect(verdict.engine).toBe('energy-proxy');
    expect(verdict.speechLikely).toBe(true);
    expect(verdict.probability).toBeNull();
  });

  it('classifies short chunks below the frame size as not speech', async () => {
    const service = new VoiceVadDecisionService({ projectRoot: tempRoot() });

    const verdict = await service.analyzePcm(tone(100), 16000);
    expect(verdict.speechLikely).toBe(false);
    expect(verdict.reason).toBe('below_min_samples');
  });

  it('resamples non-16k input before classification', async () => {
    const service = new VoiceVadDecisionService({ projectRoot: tempRoot() });

    // 48 kHz tone → resampled to 16 kHz → falls back honestly (no runtime).
    const verdict = await service.analyzePcm(tone(2048), 48000);
    expect(verdict.engine).toBe('silero-unavailable-fallback');
  });

  it('probe reports the energy proxy with a provisioning hint', () => {
    const service = new VoiceVadDecisionService({ projectRoot: tempRoot() });
    const probe = service.probe();
    expect(probe.engine).not.toBe('silero');
    expect(probe.reason).toContain('silero_vad.onnx');
  });
});
