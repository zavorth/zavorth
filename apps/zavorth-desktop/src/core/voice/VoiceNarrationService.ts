import { atom } from 'nanostores';
import { rendererLogger } from '../logging/rendererLogger.js';
import { resolveGatewayHttpOrigin } from '../gateway/gatewayHttpClient.js';

const STORAGE_KEY = 'zavorth.voice.narration.enabled';
const ENGINE_STORAGE_KEY = 'zavorth.voice.tts.engine';
const LANGUAGE_STORAGE_KEY = 'zavorth.voice.tts.language';
/** Composer fan-menu key, kept for compatibility with stored preferences. */
const AUTO_SPEAK_STORAGE_KEY = 'zavorth.composer.autoSpeak.v1';

export type TtsEngineMode = 'auto' | 'gateway' | 'system';

function readInitialEnabled(): boolean {
  if (typeof window === 'undefined') return false;
  try {
    return localStorage.getItem(STORAGE_KEY) === 'true';
  } catch {
    return false;
  }
}

function readInitialEngine(): TtsEngineMode {
  if (typeof window === 'undefined') return 'auto';
  try {
    const raw = localStorage.getItem(ENGINE_STORAGE_KEY);
    if (raw === 'gateway' || raw === 'system' || raw === 'auto') return raw;
  } catch (error) { rendererLogger.debug('ignore', error); }
  return 'auto';
}

function readInitialLanguageOverride(): string {
  if (typeof window === 'undefined') return 'auto';
  try {
    return localStorage.getItem(LANGUAGE_STORAGE_KEY) || 'auto';
  } catch (error) { rendererLogger.debug('ignore', error); return 'auto'; }
}

export const $voiceNarrationEnabled = atom<boolean>(readInitialEnabled());
export const $isSpeakingNarration = atom<boolean>(false);
export const $ttsEngineMode = atom<TtsEngineMode>(readInitialEngine());
export const $voiceLanguageOverride = atom<string>(readInitialLanguageOverride());

export function setVoiceLanguageOverride(language: string): void {
  const normalized = String(language || '').trim() || 'auto';
  $voiceLanguageOverride.set(normalized);
  try {
    if (typeof localStorage !== 'undefined') {
      localStorage.setItem(LANGUAGE_STORAGE_KEY, normalized);
    }
  } catch (error) {
    rendererLogger.debug('Ignore restricted storage', error);
  }
}

/** Explicit per-call language wins, then the settings override, then the machine language. */
export function resolveVoiceLanguage(explicit?: string): string {
  const explicitTrimmed = String(explicit || '').trim();
  if (explicitTrimmed) return explicitTrimmed;
  const override = $voiceLanguageOverride.get().trim();
  if (override && override !== 'auto') return override;
  return typeof navigator !== 'undefined' ? navigator.language : '';
}

let activeAudioElement: HTMLAudioElement | null = null;
let activeAudioObjectUrl: string | null = null;
let activeAbortController: AbortController | null = null;
let activeUtteranceGeneration = 0;

export function stripMarkdownForSpeech(raw: string): string {
  return raw
    .replace(/```[\s\S]*?```/g, ' ')
    .replace(/`([^`]+)`/g, '$1')
    .replace(/\[([^\]]+)\]\([^)]+\)/g, '$1')
    .replace(/[#*_~>|]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

function splitSpeechChunks(text: string, maxChunkChars = 420): string[] {
  if (text.length <= maxChunkChars) return [text];
  const sentences = text.split(/(?<=[.!?])\s+/);
  const chunks: string[] = [];
  let buffer = '';
  for (const sentence of sentences) {
    if (!sentence) continue;
    if (buffer.length + sentence.length + 1 <= maxChunkChars) {
      buffer = buffer ? `${buffer} ${sentence}` : sentence;
    } else {
      if (buffer) chunks.push(buffer);
      if (sentence.length > maxChunkChars) {
        for (let i = 0; i < sentence.length; i += maxChunkChars) {
          chunks.push(sentence.slice(i, i + maxChunkChars));
        }
        buffer = '';
      } else {
        buffer = sentence;
      }
    }
  }
  if (buffer) chunks.push(buffer);
  return chunks;
}

export function setVoiceNarrationEnabled(enabled: boolean): void {
  $voiceNarrationEnabled.set(enabled);
  if (!enabled) {
    stopVoiceNarration();
  }
  try {
    if (typeof localStorage !== 'undefined') {
      localStorage.setItem(STORAGE_KEY, String(enabled));
    }
  } catch (error) {
    rendererLogger.debug('Ignore restricted storage', error);
  }
}

export function setTtsEngineMode(mode: TtsEngineMode): void {
  $ttsEngineMode.set(mode);
  try {
    if (typeof localStorage !== 'undefined') {
      localStorage.setItem(ENGINE_STORAGE_KEY, mode);
    }
  } catch (error) {
    rendererLogger.debug('Ignore restricted storage', error);
  }
}

export function toggleVoiceNarration(): boolean {
  const next = !$voiceNarrationEnabled.get();
  setVoiceNarrationEnabled(next);
  return next;
}

function readInitialAutoSpeak(): boolean {
  if (typeof window === 'undefined') return false;
  try {
    return localStorage.getItem(AUTO_SPEAK_STORAGE_KEY) === '1';
  } catch {
    return false;
  }
}

export const $voiceAutoSpeak = atom<boolean>(readInitialAutoSpeak());

export function setVoiceAutoSpeak(enabled: boolean): void {
  $voiceAutoSpeak.set(enabled);
  if (!enabled) {
    stopVoiceNarration();
  }
  try {
    if (typeof localStorage !== 'undefined') {
      localStorage.setItem(AUTO_SPEAK_STORAGE_KEY, enabled ? '1' : '0');
    }
  } catch (error) {
    rendererLogger.debug('Ignore restricted storage', error);
  }
}

/**
 * Whether a finished assistant reply should be spoken automatically:
 * either the global narration toggle or the composer auto-speak preference.
 */
export function shouldAutoNarrate(input: { narrationEnabled: boolean; autoSpeak: boolean }): boolean {
  return input.narrationEnabled || input.autoSpeak;
}

export function stopVoiceNarration(): void {
  activeUtteranceGeneration += 1;
  if (activeAbortController) {
    activeAbortController.abort();
    activeAbortController = null;
  }
  if (activeAudioElement) {
    activeAudioElement.pause();
    activeAudioElement.src = '';
    activeAudioElement = null;
  }
  if (activeAudioObjectUrl) {
    URL.revokeObjectURL(activeAudioObjectUrl);
    activeAudioObjectUrl = null;
  }
  if (typeof window !== 'undefined' && 'speechSynthesis' in window) {
    window.speechSynthesis.cancel();
  }
  $isSpeakingNarration.set(false);
}

function speakViaSystemSpeech(
  cleanText: string,
  generation: number,
  lang?: string,
  rate = 1.0,
): boolean {
  if (typeof window === 'undefined' || !('speechSynthesis' in window)) {
    return false;
  }
  window.speechSynthesis.cancel();
  const chunks = splitSpeechChunks(cleanText, 420);
  if (chunks.length === 0) return false;

  const resolvedLang = resolveVoiceLanguage(lang);
  const clampedRate = Math.max(0.5, Math.min(2.0, rate));

  const speakChunkAt = (index: number): void => {
    if (generation !== activeUtteranceGeneration) return;
    const chunk = chunks[index];
    if (!chunk) {
      $isSpeakingNarration.set(false);
      return;
    }
    const utterance = new SpeechSynthesisUtterance(chunk);
    utterance.lang = resolvedLang;
    utterance.rate = clampedRate;
    utterance.onstart = () => {
      if (generation === activeUtteranceGeneration) {
        $isSpeakingNarration.set(true);
      }
    };
    utterance.onend = () => {
      if (generation !== activeUtteranceGeneration) return;
      if (index + 1 < chunks.length) {
        speakChunkAt(index + 1);
      } else {
        $isSpeakingNarration.set(false);
      }
    };
    utterance.onerror = () => {
      if (generation === activeUtteranceGeneration) {
        $isSpeakingNarration.set(false);
      }
    };
    window.speechSynthesis.speak(utterance);
  };

  $isSpeakingNarration.set(true);
  speakChunkAt(0);
  return true;
}

async function trySpeakViaGatewayTts(
  cleanText: string,
  generation: number,
  lang?: string,
): Promise<boolean> {
  if (typeof window === 'undefined' || typeof fetch === 'undefined') {
    return false;
  }
  const baseUrl = resolveGatewayHttpOrigin();
  if (!baseUrl) return false;

  const controller = new AbortController();
  activeAbortController = controller;
  try {
    const res = await fetch(`${baseUrl}/api/experience/voice/tts`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        text: cleanText,
        language: resolveVoiceLanguage(lang) || undefined,
      }),
      signal: controller.signal,
    });
    if (!res.ok || generation !== activeUtteranceGeneration) {
      return false;
    }
    const contentType = res.headers.get('content-type') || '';
    if (!contentType.startsWith('audio/')) {
      return false;
    }
    const blob = await res.blob();
    if (blob.size === 0 || generation !== activeUtteranceGeneration) {
      return false;
    }
    const objectUrl = URL.createObjectURL(blob);
    activeAudioObjectUrl = objectUrl;
    const audio = new Audio(objectUrl);
    activeAudioElement = audio;
    audio.onplay = () => {
      if (generation === activeUtteranceGeneration) {
        $isSpeakingNarration.set(true);
      }
    };
    audio.onended = () => {
      if (generation === activeUtteranceGeneration) {
        stopVoiceNarration();
      }
    };
    audio.onerror = () => {
      if (generation === activeUtteranceGeneration) {
        stopVoiceNarration();
      }
    };
    await audio.play();
    return true;
  } catch (error) {
    rendererLogger.debug('Gateway TTS unavailable; falling back to local OS speech synthesis', error);
    return false;
  } finally {
    if (activeAbortController === controller) {
      activeAbortController = null;
    }
  }
}

/**
 * Speaks assistant output aloud using the configured provider-agnostic TTS pipeline:
 * 1) Gateway TTS provider endpoint (when configured in auto/gateway mode),
 * 2) Graceful degradation to local OS speech synthesis (sentence-chunked, no truncation).
 */
export function speakAssistantNarration(
  rawText: string,
  lang?: string,
  rate = 1.0,
): boolean {
  const clean = stripMarkdownForSpeech(rawText);
  if (!clean) return false;

  stopVoiceNarration();
  const generation = activeUtteranceGeneration;
  const mode = $ttsEngineMode.get();

  if (mode === 'system') {
    return speakViaSystemSpeech(clean, generation, lang, rate);
  }

  $isSpeakingNarration.set(true);
  void trySpeakViaGatewayTts(clean, generation, lang).then((played) => {
    if (played || generation !== activeUtteranceGeneration) return;
    if (mode === 'auto') {
      const ok = speakViaSystemSpeech(clean, generation, lang, rate);
      if (!ok && generation === activeUtteranceGeneration) {
        $isSpeakingNarration.set(false);
      }
    } else if (generation === activeUtteranceGeneration) {
      $isSpeakingNarration.set(false);
    }
  });
  return true;
}
