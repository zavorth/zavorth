/**
 * Voice dictation host — the desktop side of the dictation.
 *
 * The runtime owns the decision: the consent, the scope, the recognizer
 * and the receipt. This module owns the machine: it opens one capture
 * session at a time, feeds it the frames the renderer captured, ends the
 * capture when the operator stops, and reports what the runtime decided.
 *
 * The runtime is injected (`compose`); the host never imports it and never
 * decides how the dictation is built.
 */

export type VoiceDictationOutcomeStatus =
  | 'completed'
  | 'copied'
  | 'empty-transcript'
  | 'consent-denied'
  | 'provider-unavailable'
  | 'failed';

/** What the runtime decided about the dictation. */
export interface VoiceDictationOutcome {
  readonly status: VoiceDictationOutcomeStatus;
  readonly transcript: string | null;
  readonly error: string | null;
  /** Capabilities whose grant was missing when the dictation was refused. */
  readonly pendingConsentScopes: readonly string[];
}

/**
 * The phases of a dictation, as the host publishes them. They carry codes
 * and content, never sentences: the copy belongs to the surface that
 * shows them.
 */
export type VoiceDictationPhaseEvent =
  | { readonly phase: 'listening' }
  | { readonly phase: 'waveform'; readonly energy: number }
  | { readonly phase: 'capture-ended' }
  | { readonly phase: 'transcript'; readonly text: string }
  | {
      readonly phase: 'result';
      readonly status: VoiceDictationOutcomeStatus;
      readonly transcript: string | null;
      readonly error: string | null;
      readonly pendingConsentScopes: readonly string[];
    };

/** What the main process asks the renderer to do. */
export type VoiceDictationCommand = 'start' | 'stop';

/** The session the runtime composition hands back to the host. */
export interface VoiceDictationSession {
  /** One captured frame of raw PCM. */
  pushFrame: (bytes: Uint8Array) => void;
  /** The capture is over: no more frames will arrive. */
  endCapture: () => void;
  /** Runs the dictation and resolves with what the runtime decided. */
  run: () => Promise<VoiceDictationOutcome>;
}

/** Builds one session of the dictation over the runtime composition. */
export type VoiceDictationComposer = (options: {
  onPhase: (event: VoiceDictationPhaseEvent) => void;
}) => VoiceDictationSession;

export type VoiceDictationHostStatus = 'idle' | 'listening' | 'transcribing' | 'done' | 'failed';

export interface VoiceDictationHostOptions {
  readonly compose: VoiceDictationComposer;
  /** Where the phases go. */
  readonly onEvent?: (event: VoiceDictationPhaseEvent) => void;
  readonly log?: (message: string) => void;
}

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
 * Creates the host of the dictation: a state machine with one session at
 * a time — there is never a second capture fighting the first one for the
 * frames.
 */
export function createVoiceDictationHost(options: VoiceDictationHostOptions): VoiceDictationHost {
  const log = options.log ?? (() => undefined);
  let status: VoiceDictationHostStatus = 'idle';
  let session: VoiceDictationSession | null = null;

  const publish = (event: VoiceDictationPhaseEvent): void => {
    try {
      options.onEvent?.(event);
    } catch (error: unknown) {
      log(`Voice dictation surface refused the event: ${describe(error)}`);
    }
  };

  const handlePhase = (event: VoiceDictationPhaseEvent): void => {
    if (event.phase === 'listening') {
      status = 'listening';
    }
    if (event.phase === 'capture-ended') {
      status = 'transcribing';
    }
    publish(event);
  };

  const handleOutcome = (outcome: VoiceDictationOutcome): void => {
    status =
      outcome.status === 'failed' || outcome.status === 'provider-unavailable' ? 'failed' : 'done';
    publish({
      phase: 'result',
      status: outcome.status,
      transcript: outcome.transcript,
      error: outcome.error,
      pendingConsentScopes: outcome.pendingConsentScopes,
    });
  };

  const failResult = (message: string): void => {
    status = 'failed';
    publish({
      phase: 'result',
      status: 'failed',
      transcript: null,
      error: message,
      pendingConsentScopes: [],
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
      const message = describe(error);
      log(`Voice dictation could not start: ${message}`);
      failResult(message);
      return false;
    }

    session = created;

    void created
      .run()
      .then(handleOutcome)
      .catch((error: unknown) => {
        const message = describe(error);
        log(`Voice dictation failed: ${message}`);
        failResult(message);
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
      return;
    }
    try {
      session.pushFrame(bytes);
    } catch (error: unknown) {
      log(`Voice dictation could not accept a frame: ${describe(error)}`);
    }
  };

  return {
    start,
    stop,
    toggle,
    pushFrame,
    endCapture: stop,
    get status(): VoiceDictationHostStatus {
      return status;
    },
    get listening(): boolean {
      return session !== null;
    },
  };
}

const describe = (error: unknown): string => (error instanceof Error ? error.message : String(error));
