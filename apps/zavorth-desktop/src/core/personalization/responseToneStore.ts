import { atom } from 'nanostores';
import { rendererLogger } from '../logging/rendererLogger.js';

export type ResponseTonePreset = 'balanced' | 'direct' | 'didactic' | 'analytical' | 'creative';

const STORAGE_KEY = 'zavorth:personalization:response-tone';
const VALID_TONES = new Set<ResponseTonePreset>([
  'balanced',
  'direct',
  'didactic',
  'analytical',
  'creative',
]);

function readInitialTone(): ResponseTonePreset {
  if (typeof window === 'undefined' || !window.localStorage) return 'balanced';
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY) as ResponseTonePreset | null;
    if (raw && VALID_TONES.has(raw)) return raw;
  } catch {
    return 'balanced';
  }
  return 'balanced';
}

export const $responseTonePreset = atom<ResponseTonePreset>(readInitialTone());

export function setResponseTonePreset(next: ResponseTonePreset): void {
  $responseTonePreset.set(next);
  if (typeof window !== 'undefined' && window.localStorage) {
    try {
      window.localStorage.setItem(STORAGE_KEY, next);
    } catch (error) {
      rendererLogger.debug('Ignore storage quota errors', error);
    }
  }
}

/**
 * Returns an optional, provider-agnostic style directive for non-default tones.
 * Returns empty string for `balanced` so default turns incur zero extra tokens.
 */
export function buildResponseToneDirective(preset: ResponseTonePreset): string {
  switch (preset) {
    case 'direct':
      return '[Style: concise, direct, minimal filler]\n\n';
    case 'didactic':
      return '[Style: clear, step-by-step, easy to understand with concrete examples]\n\n';
    case 'analytical':
      return '[Style: structured, critical analysis, highlight tradeoffs and evidence]\n\n';
    case 'creative':
      return '[Style: imaginative, expressive, explore original angles]\n\n';
    default:
      return '';
  }
}
