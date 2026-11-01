/**
 * SovereignTelephonyDuplexPort — Sovereign protocol-agnostic telephony transport port.
 * Bridges Twilio Media Stream, SIP/Asterisk, and native WebRTC carriers into the central
 * voice duplex engine using linear PCM16 8kHz mono audio.
 */

export type TelephonyProtocol = 'sip' | 'twilio' | 'asterisk' | 'webrtc';

export interface TelephonyCallSessionHandle {
  readonly callId: string;
  readonly protocol: TelephonyProtocol;
  readonly from: string;
  readonly to: string;
  readonly duplexSessionId: string;
  ingestPcm16Chunk(pcm16Chunk: Buffer): Promise<void>;
  sendReplyPcm16(pcm16Chunk: Buffer): void;
  end(): Promise<void>;
}

export interface SovereignTelephonyDuplexPort {
  readonly protocol: TelephonyProtocol;
  openSession(input: {
    callId: string;
    protocol: TelephonyProtocol;
    from: string;
    to: string;
    onReplyPcm16: (chunk: Buffer) => void;
  }): Promise<TelephonyCallSessionHandle | null>;
}
