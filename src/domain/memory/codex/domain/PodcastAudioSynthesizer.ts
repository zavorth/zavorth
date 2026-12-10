/**
 * Unified Podcast & Multi-Voice Audio Synthesizer
 *
 * Coordinates multi-speaker audio rendering for dynamic Codex audio scripts.
 * Integrates with Zavorth's AudioSynthesisService (Edge-TTS / configured TTS
 * providers) with real OS speech synthesis fallback, parses/resamples/mixes
 * audio segments into one coherent container, and computes PCM RMS waveforms.
 */

import { execFile } from 'node:child_process';
import crypto from 'node:crypto';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { promisify } from 'node:util';
import type {
  AudioOverviewSpec,
  PodcastTranscriptSegment,
  PodcastVoiceProfile,
} from '../../../../contracts/codex/CodexStudioContracts.js';
import type { ICasFileStore } from '../infrastructure/CasFileStore.js';
import {
  AudioSynthesisService,
  type AudioSynthesisOptions,
} from '../../../channels/application/AudioSynthesisService.js';
import type { GeneratedPodcastScriptResult } from './PodcastScriptGenerator.js';
import { logger } from '../../../../logger.js';

const execFileAsync = promisify(execFile);

export type AudioContainerMime = 'audio/wav' | 'audio/mpeg';

export class AudioSynthesisUnavailableError extends Error {
  public readonly code = 'audio_synthesis_unavailable';

  public constructor(message: string) {
    super(message);
    this.name = 'AudioSynthesisUnavailableError';
  }
}

export interface IPodcastAudioEngine {
  readonly providerId: string;
  synthesizeSpeakerLine(text: string, speaker: PodcastVoiceProfile): Promise<Buffer>;
}

export type OsSpeechSynthesizerFn = (
  text: string,
  speaker: PodcastVoiceProfile,
) => Promise<Buffer | null>;

interface ParsedWavPcm {
  readonly sampleRate: number;
  readonly samples: Int16Array;
}

/** Inspects actual container headers (RIFF/WAVE or ID3/MPEG sync frames). */
export function detectAudioContainerMime(buffer: Buffer): AudioContainerMime | null {
  if (
    buffer.length >= 12 &&
    buffer.subarray(0, 4).toString('ascii') === 'RIFF' &&
    buffer.subarray(8, 12).toString('ascii') === 'WAVE'
  ) {
    return 'audio/wav';
  }
  if (buffer.length >= 3 && buffer.subarray(0, 3).toString('ascii') === 'ID3') {
    return 'audio/mpeg';
  }
  if (buffer.length >= 2 && buffer[0] === 0xff && (buffer[1]! & 0xe0) === 0xe0) {
    return 'audio/mpeg';
  }
  return null;
}

/** Encodes mono 16-bit signed linear PCM samples into a single RIFF/WAVE container. */
export function encodeWavPcm16Mono(samples: Int16Array, sampleRate: number): Buffer {
  const dataByteLength = samples.length * 2;
  const wav = Buffer.alloc(44 + dataByteLength);
  wav.write('RIFF', 0, 4, 'ascii');
  wav.writeUInt32LE(36 + dataByteLength, 4);
  wav.write('WAVE', 8, 4, 'ascii');
  wav.write('fmt ', 12, 4, 'ascii');
  wav.writeUInt32LE(16, 16);
  wav.writeUInt16LE(1, 20); // PCM linear quantization
  wav.writeUInt16LE(1, 22); // Mono
  wav.writeUInt32LE(sampleRate, 24);
  wav.writeUInt32LE(sampleRate * 2, 28);
  wav.writeUInt16LE(2, 32);
  wav.writeUInt16LE(16, 34);
  wav.write('data', 36, 4, 'ascii');
  wav.writeUInt32LE(dataByteLength, 40);
  for (let i = 0; i < samples.length; i += 1) {
    wav.writeInt16LE(samples[i]!, 44 + i * 2);
  }
  return wav;
}

/** Parses a RIFF/WAVE buffer into mono Int16 PCM samples and sample rate. */
export function decodeWavToMonoPcm16(buffer: Buffer): ParsedWavPcm {
  if (detectAudioContainerMime(buffer) !== 'audio/wav') {
    throw new Error('Buffer is not a valid RIFF/WAVE container.');
  }

  let audioFormat = 0;
  let numChannels = 0;
  let sampleRate = 0;
  let bitsPerSample = 0;
  let fmtFound = false;
  let pcmChunk: Buffer | null = null;

  let offset = 12;
  while (offset + 8 <= buffer.length) {
    const chunkId = buffer.subarray(offset, offset + 4).toString('ascii');
    const chunkSize = buffer.readUInt32LE(offset + 4);
    const dataStart = offset + 8;
    const dataEnd = Math.min(buffer.length, dataStart + chunkSize);

    if (chunkId === 'fmt ' && dataEnd - dataStart >= 16) {
      audioFormat = buffer.readUInt16LE(dataStart);
      numChannels = buffer.readUInt16LE(dataStart + 2);
      sampleRate = buffer.readUInt32LE(dataStart + 4);
      bitsPerSample = buffer.readUInt16LE(dataStart + 14);
      fmtFound = true;
    } else if (chunkId === 'data') {
      pcmChunk = buffer.subarray(dataStart, dataEnd);
    }

    offset = dataStart + chunkSize + (chunkSize % 2);
  }

  if (!fmtFound || !pcmChunk || numChannels < 1 || sampleRate < 1) {
    throw new Error('RIFF/WAVE stream is missing valid fmt or data chunks.');
  }
  if (audioFormat !== 1 && audioFormat !== 3) {
    throw new Error(`Unsupported WAV audioFormat=${audioFormat}; only PCM (1) and IEEE float (3) are supported.`);
  }

  const bytesPerSample = Math.max(1, Math.floor(bitsPerSample / 8));
  const frameBytes = bytesPerSample * numChannels;
  const frameCount = Math.floor(pcmChunk.length / frameBytes);
  const mono = new Int16Array(frameCount);

  for (let frame = 0; frame < frameCount; frame += 1) {
    let sum = 0;
    for (let ch = 0; ch < numChannels; ch += 1) {
      const sampleOffset = frame * frameBytes + ch * bytesPerSample;
      let normalized = 0;
      if (audioFormat === 3 && bitsPerSample === 32) {
        normalized = Math.max(-1, Math.min(1, pcmChunk.readFloatLE(sampleOffset)));
      } else if (bitsPerSample === 16) {
        normalized = pcmChunk.readInt16LE(sampleOffset) / 32768;
      } else if (bitsPerSample === 8) {
        normalized = (pcmChunk.readUInt8(sampleOffset) - 128) / 128;
      } else if (bitsPerSample === 24) {
        const b0 = pcmChunk[sampleOffset]!;
        const b1 = pcmChunk[sampleOffset + 1]!;
        const b2 = pcmChunk[sampleOffset + 2]!;
        let val = b0 | (b1 << 8) | (b2 << 16);
        if (val & 0x800000) val |= ~0xffffff;
        normalized = val / 8388608;
      } else if (bitsPerSample === 32) {
        normalized = pcmChunk.readInt32LE(sampleOffset) / 2147483648;
      } else {
        throw new Error(`Unsupported WAV bitsPerSample=${bitsPerSample}.`);
      }
      sum += normalized;
    }
    const avg = Math.max(-1, Math.min(1, sum / numChannels));
    mono[frame] = Math.round(avg * 32767);
  }

  return { sampleRate, samples: mono };
}

function resampleMonoPcm16(samples: Int16Array, fromRate: number, toRate: number): Int16Array {
  if (fromRate === toRate || samples.length === 0) {
    return samples;
  }
  const targetLength = Math.max(1, Math.round((samples.length * toRate) / fromRate));
  const out = new Int16Array(targetLength);
  const ratio = (samples.length - 1) / Math.max(1, targetLength - 1);
  for (let i = 0; i < targetLength; i += 1) {
    const pos = i * ratio;
    const idx = Math.floor(pos);
    const frac = pos - idx;
    const s0 = samples[idx] ?? 0;
    const s1 = samples[Math.min(samples.length - 1, idx + 1)] ?? s0;
    out[i] = Math.round(s0 + (s1 - s0) * frac);
  }
  return out;
}

function stripMp3MetadataTags(buffer: Buffer): Buffer {
  let start = 0;
  let end = buffer.length;
  // Strip ID3v2 header if present so segments merge cleanly as raw MPEG frames.
  if (end >= 10 && buffer.subarray(0, 3).toString('ascii') === 'ID3') {
    const tagSize =
      ((buffer[6]! & 0x7f) << 21) |
      ((buffer[7]! & 0x7f) << 14) |
      ((buffer[8]! & 0x7f) << 7) |
      (buffer[9]! & 0x7f);
    start = Math.min(end, 10 + tagSize);
  }
  // Strip trailing ID3v1 tag if present.
  if (end - start >= 128 && buffer.subarray(end - 128, end - 125).toString('ascii') === 'TAG') {
    end -= 128;
  }
  return buffer.subarray(start, end);
}

async function defaultOsSpeechSynthesize(
  text: string,
  speaker: PodcastVoiceProfile,
): Promise<Buffer | null> {
  if (process.env.ZAVORTH_DISABLE_OS_TTS === '1') {
    return null;
  }
  const cleanText = text.replace(/\s+/g, ' ').trim();
  if (!cleanText) {
    return null;
  }

  const tmpWav = path.join(
    os.tmpdir(),
    `zavorth-os-tts-${process.pid}-${Date.now()}-${crypto.randomBytes(4).toString('hex')}.wav`,
  );

  try {
    if (process.platform === 'win32') {
      const rate = Math.max(-5, Math.min(5, Math.round(((speaker.speedRate ?? 1) - 1) * 5)));
      const langHint = speaker.voiceId.toLowerCase().startsWith('pt') ? 'pt' : 'en';
      const roleGenderHint = speaker.role === 'expert' || speaker.name === 'Lucas' ? 'Male' : 'Female';
      const textB64 = Buffer.from(cleanText, 'utf8').toString('base64');
      const psScript = [
        'Add-Type -AssemblyName System.Speech',
        '$s = New-Object System.Speech.Synthesis.SpeechSynthesizer',
        `$outPath = ${JSON.stringify(tmpWav)}`,
        `$lang = ${JSON.stringify(langHint)}`,
        `$gender = ${JSON.stringify(roleGenderHint)}`,
        `$voices = $s.GetInstalledVoices() | Where-Object { $_.Enabled }`,
        `$chosen = $voices | Where-Object { $_.VoiceInfo.Culture.TwoLetterISOLanguageName -eq $lang -and $_.VoiceInfo.Gender.ToString() -eq $gender } | Select-Object -First 1`,
        `if (-not $chosen) { $chosen = $voices | Where-Object { $_.VoiceInfo.Culture.TwoLetterISOLanguageName -eq $lang } | Select-Object -First 1 }`,
        `if (-not $chosen) { $chosen = $voices | Select-Object -First 1 }`,
        'if (-not $chosen) { throw "No enabled SAPI voices installed." }',
        '$s.SelectVoice($chosen.VoiceInfo.Name)',
        `$s.Rate = ${rate}`,
        '$s.SetOutputToWaveFile($outPath)',
        `$text = [System.Text.Encoding]::UTF8.GetString([System.Convert]::FromBase64String(${JSON.stringify(textB64)}))`,
        '$s.Speak($text)',
        '$s.Dispose()',
      ].join('\n');
      const encoded = Buffer.from(psScript, 'utf16le').toString('base64');
      await execFileAsync(
        'powershell.exe',
        ['-NoProfile', '-NonInteractive', '-EncodedCommand', encoded],
        { timeout: 25_000 },
      );
      if (fs.existsSync(tmpWav)) {
        const bytes = fs.readFileSync(tmpWav);
        if (detectAudioContainerMime(bytes) === 'audio/wav' && bytes.length > 44) {
          return bytes;
        }
      }
      return null;
    }

    if (process.platform === 'darwin') {
      await execFileAsync(
        'say',
        ['-o', tmpWav, '--data-format=LEI16@22050', cleanText],
        { timeout: 25_000 },
      );
      if (fs.existsSync(tmpWav)) {
        const bytes = fs.readFileSync(tmpWav);
        if (detectAudioContainerMime(bytes) === 'audio/wav' && bytes.length > 44) {
          return bytes;
        }
      }
      return null;
    }

    for (const cmd of ['espeak-ng', 'espeak'] as const) {
      try {
        await execFileAsync(cmd, ['-w', tmpWav, cleanText], { timeout: 25_000 });
        if (fs.existsSync(tmpWav)) {
          const bytes = fs.readFileSync(tmpWav);
          if (detectAudioContainerMime(bytes) === 'audio/wav' && bytes.length > 44) {
            return bytes;
          }
        }
      } catch (error) { logger.debug('Try next POSIX TTS binary.', error); }
    }
    return null;
  } catch {
    return null;
  } finally {
    try {
      if (fs.existsSync(tmpWav)) {
        fs.rmSync(tmpWav, { force: true });
      }
    } catch (error) { logger.debug('Best-effort temp WAV cleanup.', error); }
  }
}

export class ZavorthDefaultPodcastAudioEngine implements IPodcastAudioEngine {
  public readonly providerId = 'zavorth_audio_synthesis_service';
  private readonly audioService: AudioSynthesisService;
  private readonly osSpeechSynthesizer: OsSpeechSynthesizerFn | null;

  public constructor(
    audioService?: AudioSynthesisService,
    osSpeechSynthesizer: OsSpeechSynthesizerFn | null = defaultOsSpeechSynthesize,
  ) {
    this.audioService = audioService || new AudioSynthesisService();
    this.osSpeechSynthesizer = osSpeechSynthesizer;
  }

  public async synthesizeSpeakerLine(text: string, speaker: PodcastVoiceProfile): Promise<Buffer> {
    const options: AudioSynthesisOptions = {
      voiceId: speaker.voiceId,
      pitch: speaker.pitchShift,
      speed: speaker.speedRate,
    };

    let primaryError: string | null = null;
    try {
      const outputPath = await this.audioService.synthesize(text, options);
      if (outputPath && fs.existsSync(outputPath)) {
        const bytes = fs.readFileSync(outputPath);
        if (detectAudioContainerMime(bytes)) {
          return bytes;
        }
      }
    } catch (error: unknown) {
      primaryError = error instanceof Error ? error.message : String(error);
    }

    if (this.osSpeechSynthesizer) {
      const osAudio = await this.osSpeechSynthesizer(text, speaker);
      if (osAudio && detectAudioContainerMime(osAudio)) {
        return osAudio;
      }
    }

    throw new AudioSynthesisUnavailableError(
      primaryError
        ? `No usable TTS provider or OS speech synthesizer succeeded (${primaryError}).`
        : 'No usable TTS provider or OS speech synthesizer is available on this host.',
    );
  }
}

export class PodcastAudioSynthesizer {
  private readonly casStore: ICasFileStore;
  private readonly audioEngine: IPodcastAudioEngine;

  public constructor(casStore: ICasFileStore, audioEngine?: IPodcastAudioEngine) {
    this.casStore = casStore;
    this.audioEngine = audioEngine || new ZavorthDefaultPodcastAudioEngine();
  }

  public async renderPodcast(
    codexId: string,
    script: GeneratedPodcastScriptResult,
  ): Promise<AudioOverviewSpec> {
    const speakerMap = new Map<string, PodcastVoiceProfile>();
    for (const spk of script.cast) {
      speakerMap.set(spk.speakerId, spk);
    }

    const rawSegments: Buffer[] = [];
    for (const segment of script.segments) {
      const speaker = speakerMap.get(segment.speakerId) || script.cast[0]!;
      const audioBuffer = await this.audioEngine.synthesizeSpeakerLine(segment.text, speaker);
      const detected = detectAudioContainerMime(audioBuffer);
      if (!detected) {
        throw new AudioSynthesisUnavailableError(
          'Synthesized audio segment does not carry a recognized RIFF/WAVE or MPEG/ID3 container.',
        );
      }
      rawSegments.push(audioBuffer);
    }

    if (rawSegments.length === 0) {
      throw new AudioSynthesisUnavailableError('Podcast script produced zero audio segments.');
    }

    const firstMime = detectAudioContainerMime(rawSegments[0]!)!;
    const allMatch = rawSegments.every((buf) => detectAudioContainerMime(buf) === firstMime);
    if (!allMatch) {
      throw new AudioSynthesisUnavailableError(
        'Audio segments returned incompatible container formats that cannot be mixed without transcoding.',
      );
    }

    const updatedSegments: PodcastTranscriptSegment[] = [];
    let mergedAudio: Buffer;
    let waveformData: readonly number[];
    let totalDurationMs = 0;

    if (firstMime === 'audio/wav') {
      const decodedSegments = rawSegments.map((buf) => decodeWavToMonoPcm16(buf));
      const targetSampleRate = decodedSegments[0]!.sampleRate;
      const pauseSamples = Math.round(targetSampleRate * 0.2);
      const resampledSegments = decodedSegments.map((seg) =>
        resampleMonoPcm16(seg.samples, seg.sampleRate, targetSampleRate),
      );

      let totalSamples = 0;
      for (let i = 0; i < resampledSegments.length; i += 1) {
        totalSamples += resampledSegments[i]!.length;
        if (i + 1 < resampledSegments.length) {
          totalSamples += pauseSamples;
        }
      }

      const mixedSamples = new Int16Array(totalSamples);
      let cursor = 0;
      for (let i = 0; i < resampledSegments.length; i += 1) {
        const segSamples = resampledSegments[i]!;
        const segDurationMs = Math.round((segSamples.length / targetSampleRate) * 1000);
        mixedSamples.set(segSamples, cursor);
        cursor += segSamples.length;

        const origSeg = script.segments[i]!;
        updatedSegments.push({
          ...origSeg,
          startTimestampMs: totalDurationMs,
          endTimestampMs: totalDurationMs + segDurationMs,
        });
        totalDurationMs += segDurationMs;

        if (i + 1 < resampledSegments.length) {
          cursor += pauseSamples;
          totalDurationMs += 200;
        }
      }

      mergedAudio = encodeWavPcm16Mono(mixedSamples, targetSampleRate);
      waveformData = this.computePcm16Waveform(mixedSamples);
    } else {
      const strippedFrames = rawSegments.map((buf) => stripMp3MetadataTags(buf));
      mergedAudio = Buffer.concat(strippedFrames);
      for (const segment of script.segments) {
        const segDurationMs = Math.max(500, segment.endTimestampMs - segment.startTimestampMs);
        updatedSegments.push({
          ...segment,
          startTimestampMs: totalDurationMs,
          endTimestampMs: totalDurationMs + segDurationMs,
        });
        totalDurationMs += segDurationMs;
      }
      waveformData = this.computeByteWaveform(mergedAudio);
    }

    const casResult = await this.casStore.storeBuffer(mergedAudio);
    const artifactId = `art_audio_${Date.now()}_${crypto.randomBytes(4).toString('hex')}`;

    return {
      artifactId,
      codexId,
      title: script.title,
      cast: script.cast,
      totalDurationSeconds: Math.max(1, Math.round(totalDurationMs / 1000)),
      segments: updatedSegments,
      audioStoragePath: casResult.relativePath,
      audioMimeType: firstMime,
      waveformData,
      createdAt: new Date().toISOString(),
    };
  }

  private computePcm16Waveform(samples: Int16Array, samplePoints: number = 100): readonly number[] {
    const points: number[] = [];
    const windowSize = Math.max(1, Math.floor(samples.length / samplePoints));

    for (let i = 0; i < samplePoints; i += 1) {
      const start = i * windowSize;
      const end = Math.min(samples.length, start + windowSize);
      if (start >= end) {
        points.push(0.05);
        continue;
      }
      let sumSquares = 0;
      for (let j = start; j < end; j += 1) {
        const norm = samples[j]! / 32768;
        sumSquares += norm * norm;
      }
      const rms = Math.sqrt(sumSquares / (end - start));
      points.push(Number(Math.min(1.0, Math.max(0.05, rms * 2.2)).toFixed(3)));
    }

    return points;
  }

  private computeByteWaveform(audioBuffer: Buffer, samplePoints: number = 100): readonly number[] {
    const points: number[] = [];
    const step = Math.max(1, Math.floor(audioBuffer.length / samplePoints));

    for (let i = 0; i < samplePoints; i += 1) {
      const offset = i * step;
      if (offset < audioBuffer.length) {
        const val = Math.abs(audioBuffer.readInt8(offset)) / 128;
        points.push(Number(Math.min(1.0, Math.max(0.05, val)).toFixed(3)));
      } else {
        points.push(0.05);
      }
    }

    return points;
  }
}
