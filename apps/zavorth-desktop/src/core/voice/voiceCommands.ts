/**
 * Spoken command vocabulary.
 *
 * Two decisions live here and nowhere else: when a whole utterance is a stop
 * command (end the voice conversation instead of sending it as a turn), and
 * whether a transcript opens with the wake phrase. Both are conservative on
 * purpose — a substantive request that merely contains the word "stop" or
 * "zavorth" must never be swallowed.
 */

export const VOICE_WAKE_PREF_KEY = 'zavorth.composer.wakeWord.v1';

export const DEFAULT_WAKE_PHRASES: readonly string[] = [
  'hey zavorth',
  'oi zavorth',
  'olá zavorth',
  'ola zavorth',
  'ok zavorth',
];

const STOP_PHRASES: readonly string[] = [
  'stop',
  'stop please',
  'please stop',
  'stop listening',
  'stop it',
  'that is all',
  "that's all",
  'never mind',
  'nevermind',
  'end conversation',
  'end the conversation',
  'goodbye',
  'good bye',
  'bye',
  'cancel',
  'pare',
  'para',
  'chega',
  'silencio',
  'silêncio',
  'tchau',
  'encerrar',
  'encerra',
  'cancela',
  'pode parar',
];

const ADDRESS_PREFIXES: readonly string[] = [
  'hey zavorth',
  'oi zavorth',
  'olá zavorth',
  'ola zavorth',
  'zavorth',
  'ok',
  'okay',
  'hey',
];

function normalize(text: string): string {
  return text
    .toLowerCase()
    .replace(/[.,!?;:…]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

function stripAddress(text: string): string {
  for (const prefix of ADDRESS_PREFIXES) {
    if (text === prefix) continue;
    if (text.startsWith(`${prefix} `)) {
      return text.slice(prefix.length + 1).trim();
    }
  }
  return text;
}

export function isVoiceStopCommand(transcript: string): boolean {
  if (!transcript.trim()) return false;
  const normalized = normalize(transcript);
  if (!normalized) return false;
  return STOP_PHRASES.includes(normalized) || STOP_PHRASES.includes(stripAddress(normalized));
}

/**
 * Typed counterpart: only a bare stop command while the voice conversation is
 * live is intercepted. Attachments mean a real payload and always pass.
 */
export function shouldInterceptTypedVoiceStop(input: {
  readonly text: string;
  readonly voiceActive: boolean;
  readonly hasAttachments: boolean;
}): boolean {
  if (!input.voiceActive || input.hasAttachments) return false;
  return isVoiceStopCommand(input.text);
}

export interface WakeWordMatch {
  readonly matched: boolean;
  readonly command: string;
  readonly phrase: string | null;
}

/**
 * Match a wake phrase only at the start of the utterance. The remainder is
 * the actual command, so "hey zavorth open the logs" is one spoken turn.
 */
export function matchWakeWord(
  transcript: string,
  phrases: readonly string[] = DEFAULT_WAKE_PHRASES,
): WakeWordMatch {
  const normalized = normalize(transcript);
  if (!normalized) return { matched: false, command: '', phrase: null };

  for (const phrase of phrases) {
    const normalizedPhrase = normalize(phrase);
    if (!normalizedPhrase) continue;
    if (normalized === normalizedPhrase) {
      return { matched: true, command: '', phrase: normalizedPhrase };
    }
    if (normalized.startsWith(`${normalizedPhrase} `)) {
      return {
        matched: true,
        command: transcript.trim().slice(phrase.length).replace(/^[\s,.:;!?-]+/, '').trim(),
        phrase: normalizedPhrase,
      };
    }
  }

  return { matched: false, command: transcript.trim(), phrase: null };
}

export function isWakeWordEnabled(): boolean {
  if (typeof localStorage === 'undefined') return false;
  try {
    return localStorage.getItem(VOICE_WAKE_PREF_KEY) === '1';
  } catch {
    return false;
  }
}

export function setWakeWordEnabled(enabled: boolean): void {
  if (typeof localStorage === 'undefined') return;
  try {
    localStorage.setItem(VOICE_WAKE_PREF_KEY, enabled ? '1' : '0');
  } catch {
    // Locked storage keeps the feature off rather than breaking the menu.
    return;
  }
}
