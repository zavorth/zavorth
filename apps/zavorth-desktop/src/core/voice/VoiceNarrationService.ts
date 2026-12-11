import { atom } from 'nanostores';
import { rendererLogger } from '../logging/rendererLogger.js';

const STORAGE_KEY = 'zavorth.voice.narration.enabled';

function readInitialEnabled(): boolean {
  if (typeof window === 'undefined') return false;
  try {
    return localStorage.getItem(STORAGE_KEY) === 'true';
  } catch {
    return false;
  }
}

export const $voiceNarrationEnabled = atom<boolean>(readInitialEnabled());
export const $isSpeakingNarration = atom<boolean>(false);

export function stripMarkdownForSpeech(raw: string): string {
  return raw
    .replace(/```[\s\S]*?```/g, ' code block ')
    .replace(/`([^`]+)`/g, '$1')
    .replace(/\[([^\]]+)\]\([^)]+\)/g, '$1')
    .replace(/[#*_~>|]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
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
  } catch (error) { rendererLogger.debug('Ignore restricted storage', error); }
}

export function toggleVoiceNarration(): boolean {
  const next = !$voiceNarrationEnabled.get();
  setVoiceNarrationEnabled(next);
  return next;
}

export function stopVoiceNarration(): void {
  if (typeof window !== 'undefined' && 'speechSynthesis' in window) {
    window.speechSynthesis.cancel();
  }
  $isSpeakingNarration.set(false);
}

/** Speaks assistant output aloud using the OS/browser speech synthesis engine matching active locale. */
export function speakAssistantNarration(
  rawText: string,
  lang?: string,
  rate = 1.0,
): boolean {
  if (typeof window === 'undefined' || !('speechSynthesis' in window)) {
    return false;
  }
  const clean = stripMarkdownForSpeech(rawText);
  if (!clean) return false;

  window.speechSynthesis.cancel();
  const utterance = new SpeechSynthesisUtterance(clean.slice(0, 1200));
  utterance.lang = lang || (typeof navigator !== 'undefined' ? navigator.language : '');
  utterance.rate = Math.max(0.5, Math.min(2.0, rate));
  utterance.onstart = () => $isSpeakingNarration.set(true);
  utterance.onend = () => $isSpeakingNarration.set(false);
  utterance.onerror = () => $isSpeakingNarration.set(false);
  window.speechSynthesis.speak(utterance);
  return true;
}
