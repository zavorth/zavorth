/**
 * Voice dictation host — the desktop side of the dictation.
 *
 * The runtime owns the decision: the consent, the scope, the recognizer and
 * the receipt. This module owns the machine: it opens a capture session,
 * feeds it the frames the renderer captured, ends the capture when the
 * operator stops, and reports what the runtime decided.
 *
 * The runtime is **injected**. The host never imports it and never decides
 * how the dictation is composed — it drives the session it was handed. That
 * is what keeps the seam honest: a change in how the dictation is built
 * belongs to the runtime, and this file keeps working when it changes.
 */

export type VoiceDictationOutcomeStatus =
  | 'completed'
  | 'copied'
  | 'empty-transcript'
  | 'consent-denied'
  | 'provider-unavailable'
  | 'failed';

/** What the runtime decided about the dictation. */
export type VoiceDictationOutcome = {
  status: VoiceDictationOutcomeStatus;
  transcript: string | null;
  error: string | null;
  /**
   * The capabilities whose grant was missing when the dictation was refused.
   *
   * The runtime owns the list — it is the one that checked the consent — so
   * the surface never guesses which permission the operator still owes.
   */
  pendingConsentScopes: readonly string[];
};

/**
 * The phases of a dictation, as the host publishes them.
 *
 * The phases carry **codes and content**, never sentences: the copy belongs
 * to the surface that shows them, and a surface that speaks many languages
 * cannot show an English sentence the runtime happened to write.
 */
export type VoiceDictationPhaseEvent =
  | { phase: 'listening' }
  | { phase: 'waveform'; energy: number }
  | { phase: 'capture-ended' }
  | { phase: 'transcript'; text: string }
  | {
      phase: 'result';
      status: VoiceDictationOutcomeStatus;
      transcript: string | null;
      error: string | null;
      /** The capabilities whose grant was missing, when the consent refused it. */
      pendingConsentScopes: readonly string[];
    };

/** What the main process asks the renderer to do. */
export type VoiceDictationCommand = 'start' | 'stop';

/** The session the runtime composition hands back to the host. */
export type VoiceDictationSession = {
  /** One captured frame of raw PCM. */
  pushFrame: (bytes: Uint8Array) => void;
  /** The capture is over: no more frames will arrive. */
  endCapture: () => void;
  /** Runs the dictation and resolves with what the runtime decided. */
  run: () => Promise<VoiceDictationOutcome>;
};

/** Builds one session of the dictation over the runtime composition. */
export type VoiceDictationComposer = (options: {
  onPhase: (event: VoiceDictationPhaseEvent) => void;
}) => VoiceDictationSession;

export type VoiceDictationHostStatus =
  | 'idle'
  | 'listening'
  | 'transcribing'
  | 'done'
  | 'failed';

export type VoiceDictationHostOptions = {
  compose: VoiceDictationComposer;
  /** Where the phases go. */
  onEvent?: (event: VoiceDictationPhaseEvent) => void;
  log?: (message: string) => void;
};

export interface VoiceDictationHost {
  /** Opens a capture session. False when one is already open. */
  start: () => boolean;
  /** Ends the capture of the open session. */
  stop: () => void;
  /** Opens the session, or ends the one that is open. */
  toggle: () => boolean;
  /** Feeds one captured frame to the open session. */
  pushFrame: (bytes: Uint8Array) => void;
  /** Announces that the renderer will not deliver more frames. */
  endCapture: () => void;
  /** What the host is doing right now. */
  readonly status: VoiceDictationHostStatus;
  /** Whether a capture session is open. */
  readonly listening: boolean;
}

/**
 * Creates the host of the dictation.
 *
 * The host is a **state machine with one session at a time**: the shortcut
 * alternates, so there is never a second capture fighting the first one for
 * the frames.
 */
export function createVoiceDictationHost(options: VoiceDictationHostOptions): VoiceDictationHost {
  const log = options.log ?? (() => undefined);
  let status: VoiceDictationHostStatus = 'idle';
  let session: VoiceDictationSession | null = null;

  const publish = (event: VoiceDictationPhaseEvent): void => {
    try {
      options.onEvent?.(event);
    } catch (error: unknown) {
      // A surface that refuses to draw must never take the dictation down.
      log(`Voice dictation surface refused the event: ${describe(error)}`);
    }
  };

  const handlePhase = (event: VoiceDictationPhaseEvent): void => {
    if (event.phase === 'listening') {
      status = 'listening';
    }
    if (event.phase === 'capture-ended') {
      // The microphone is closed and the audio is in the hands of the
      // recognizer: the dictation is no longer listening.
      status = 'transcribing';
    }
    publish(event);
  };

  const handleOutcome = (outcome: VoiceDictationOutcome): void => {
    status = outcome.status === 'failed' || outcome.status === 'provider-unavailable'
      ? 'failed'
      : 'done';
    publish({
      phase: 'result',
      status: outcome.status,
      transcript: outcome.transcript,
      error: outcome.error,
      pendingConsentScopes: outcome.pendingConsentScopes,
    });
  };

  const start = (): boolean => {
    if (session) {
      return false;
    }

    status = 'listening';
    let created: VoiceDictationSession;
    try {
      created = options.compose({ onPhase: handlePhase });
    } catch (error: unknown) {
      status = 'failed';
      const message = describe(error);
      log(`Voice dictation could not start: ${message}`);
      publish({
        phase: 'result',
        status: 'failed',
        transcript: null,
        error: message,
        pendingConsentScopes: [],
      });
      return false;
    }

    session = created;

    void created
      .run()
      .then(handleOutcome)
      .catch((error: unknown) => {
        const message = describe(error);
        status = 'failed';
        log(`Voice dictation failed: ${message}`);
        publish({
          phase: 'result',
          status: 'failed',
          transcript: null,
          error: message,
          pendingConsentScopes: [],
        });
      })
      .finally(() => {
        session = null;
      });

    return true;
  };

  const stop = (): void => {
    if (!session) {
      return;
    }
    try {
      session.endCapture();
    } catch (error: unknown) {
      log(`Voice dictation could not end the capture: ${describe(error)}`);
    }
  };

  const toggle = (): boolean => {
    if (session) {
      stop();
      return false;
    }
    return start();
  };

  const pushFrame = (bytes: Uint8Array): void => {
    if (!session) {
      // A frame that arrives after the session closed must not leak into the
      // next dictation.
      return;
    }
    try {
      session.pushFrame(bytes);
    } catch (error: unknown) {
      log(`Voice dictation could not accept a frame: ${describe(error)}`);
    }
  };

  const endCapture = (): void => {
    stop();
  };

  return {
    start,
    stop,
    toggle,
    pushFrame,
    endCapture,
    get status(): VoiceDictationHostStatus {
      return status;
    },
    get listening(): boolean {
      return session !== null;
    },
  };
}

const describe = (error: unknown): string =>
  error instanceof Error ? error.message : String(error);
