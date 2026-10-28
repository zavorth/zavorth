/**
 * TwilioVoiceDuplexPort — the seam where the Twilio transport meets the
 * shared duplex voice engine.
 *
 * A channel plugin has zero privilege: it cannot import the orchestrator,
 * so it cannot build the duplex agent handler itself. The port keeps the
 * law honest in both directions:
 *   - the transport feeds caller PCM16 8 kHz mono into the engine and gets
 *     reply audio back through `onReplyPcm16`;
 *   - whoever owns the composition root (the same layer that wires the
 *     desktop duplex route) supplies the implementation. The package
 *     ships one — TwilioEngineVoicePort — built entirely from the shared
 *     engine's public services.
 */

/** The live duplex voice session bound to one telephone call. */
export interface TwilioVoiceDuplexHandle {
  /** The engine-side duplex session id (survives stream drops in grace). */
  readonly duplexSessionId: string;
  /** Feed one chunk of caller audio (PCM16 little-endian, 8 kHz mono). */
  ingestPcm16Chunk(pcm16Le: Buffer): Promise<void>;
  /** End the engine session — called once, after the grace window expires. */
  end(): Promise<void>;
}

/** The port the Twilio gateway consults to bind a call to the voice engine. */
export interface TwilioVoiceDuplexPort {
  /**
   * Open (or rebind) the duplex voice session for a call. Returns null when
   * the engine cannot take the call — the transport then reports
   * `voiceWired: false` honestly and never fabricates audio.
   */
  openSession(input: {
    callSid: string;
    from: string;
    to: string;
    /** Reply audio sink (PCM16 little-endian, 8 kHz mono) from the engine. */
    onReplyPcm16: (pcm16Le: Buffer) => void;
  }): Promise<TwilioVoiceDuplexHandle | null>;
}
