/**
 * Voice dictation controller — the one session of the renderer.
 *
 * The controller binds the session to the bridge of this host and to the
 * capture of the browser. It is the only place that knows both, so the
 * session itself stays provable without a bridge and the presentation stays
 * free of side effects.
 *
 * There is one session per window: the shortcut alternates, so a second
 * capture would only fight the first one for the frames.
 */

import { desktopBridge } from '../bridge/DesktopBridge';
import { createVoiceCapture } from './VoiceCapture';
import { createVoiceDictationSession } from './VoiceDictationSession';
import type { VoiceDictationSession } from './VoiceDictationSession';

let session: VoiceDictationSession | null = null;

/**
 * Opens the session of the dictation.
 *
 * It is idempotent: a surface that mounts twice does not open two
 * microphones. A host without a microphone simply has no session, and the
 * island never appears.
 */
export function startVoiceDictation(): void {
  if (session) {
    return;
  }

  const voice = desktopBridge.voice;
  if (!voice) {
    return;
  }

  session = createVoiceDictationSession({
    voice,
    createCapture: (onFrame) => createVoiceCapture({ onFrame }),
    log: (message) => {
      console.warn(`[voice] ${message}`);
    },
  });
  session.start();
}

/** Closes the session and releases the microphone. */
export function stopVoiceDictation(): void {
  session?.stop();
  session = null;
}

/**
 * Opens the capture, or ends the one that is open.
 *
 * The decision belongs to the main process: the renderer asks, the machine
 * answers.
 */
export function toggleVoiceDictation(): void {
  void desktopBridge.voice?.toggle();
}

/**
 * Ends the capture of the open dictation.
 *
 * The main process owns the session, so the renderer asks it to close the
 * microphone and waits for the command that says the capture is over.
 */
export function endVoiceCapture(): void {
  void desktopBridge.voice?.stop();
}

/** Whether this host can dictate at all. */
export function canDictate(): boolean {
  return desktopBridge.voice !== null;
}

/**
 * Grants one capability the dictation asked for.
 *
 * @param scope - The capability the operator allows.
 * @returns Whether the capability was granted.
 */
export async function grantVoiceConsent(scope: string): Promise<boolean> {
  if (!session) {
    return false;
  }
  return session.grantConsent(scope);
}
