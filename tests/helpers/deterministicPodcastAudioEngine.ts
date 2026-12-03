import {
  encodeWavPcm16Mono,
  type IPodcastAudioEngine,
} from '../../src/domain/memory/codex/domain/PodcastAudioSynthesizer.js';

/**
 * Deterministic podcast renderer for suites that assert real audio bytes.
 *
 * It emits a valid mono 16-bit RIFF/WAVE tone per speaker line, so the test
 * exercises container detection and mixing without a TTS provider or an OS
 * speech synthesizer (neither exists on a fresh CI host).
 */
export function createDeterministicPodcastAudioEngine(): IPodcastAudioEngine {
  return {
    providerId: 'deterministic-wav',
    async synthesizeSpeakerLine(_text, speaker) {
      const sampleRate = speaker.speakerId === 'spk-specialist' ? 22_050 : 16_000;
      const frameCount = Math.round(sampleRate * 0.25);
      const samples = new Int16Array(frameCount);
      for (let index = 0; index < frameCount; index += 1) {
        samples[index] = Math.round(
          Math.sin((2 * Math.PI * 293.66 * index) / sampleRate) * 12_000,
        );
      }
      return encodeWavPcm16Mono(samples, sampleRate);
    },
  };
}
