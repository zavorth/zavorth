/**
 * Twilio Media Streams wire protocol — JSON text frames in both directions,
 * validated with zod at the boundary (the a2a discipline: structured
 * parsing, no regex on wire data).
 *
 * INBOUND (Twilio → this server): connected, start, media, stop, mark.
 * OUTBOUND (this server → Twilio): media frames (base64 μ-law), mark
 * (playback acked at a named point), clear (flush the playback buffer).
 */

import { z } from 'zod';

const connectedFrameSchema = z.object({
  event: z.literal('connected'),
  protocol: z.string().optional(),
  version: z.string().optional(),
});

const startFrameSchema = z.object({
  event: z.literal('start'),
  streamSid: z.string().optional(),
  start: z
    .object({
      streamSid: z.string().min(1),
      callSid: z.string().min(1),
      accountSid: z.string().optional(),
      tracks: z.array(z.string()).optional(),
    })
    .passthrough(),
});

const mediaFrameSchema = z.object({
  event: z.literal('media'),
  streamSid: z.string().min(1),
  media: z
    .object({
      /** Base64 G.711 μ-law 8 kHz payload. */
      payload: z.string().min(1),
      /** Track selector; Twilio's default for <Connect><Stream> is inbound. */
      track: z.string().optional(),
      timestamp: z.string().optional(),
    })
    .passthrough(),
});

const stopFrameSchema = z.object({
  event: z.literal('stop'),
  stop: z
    .object({
      callSid: z.string().optional(),
      streamSid: z.string().optional(),
      accountSid: z.string().optional(),
    })
    .optional(),
});

const markFrameSchema = z.object({
  event: z.literal('mark'),
  streamSid: z.string().optional(),
  mark: z
    .object({
      name: z.string().optional(),
    })
    .optional(),
});

const mediaFrameUnionSchema = z.discriminatedUnion('event', [
  connectedFrameSchema,
  startFrameSchema,
  mediaFrameSchema,
  stopFrameSchema,
  markFrameSchema,
]);

export type TwilioMediaStreamFrame = z.infer<typeof mediaFrameUnionSchema>;

/**
 * Parse one inbound text frame. Returns null for anything that is not a
 * recognizable Twilio media stream event — the caller ignores it honestly
 * instead of guessing at a malformed payload.
 */
export function parseTwilioMediaStreamFrame(raw: string): TwilioMediaStreamFrame | null {
  let parsed: unknown;
  try {
    parsed = JSON.parse(raw);
  } catch {
    return null;
  }
  if (parsed === null || typeof parsed !== 'object') {
    return null;
  }
  const result = mediaFrameUnionSchema.safeParse(parsed);
  return result.success ? result.data : null;
}

/** Encode an outbound media frame (base64 μ-law payload) for one stream. */
export function encodeTwilioMediaFrame(streamSid: string, payloadBase64: string): string {
  return JSON.stringify({ event: 'media', streamSid, media: { payload: payloadBase64 } });
}

/** Encode an outbound mark frame — Twilio acks it once playback reaches it. */
export function encodeTwilioMarkFrame(streamSid: string, name: string): string {
  return JSON.stringify({ event: 'mark', streamSid, mark: { name } });
}

/** Encode an outbound clear frame — flush Twilio's playback buffer now. */
export function encodeTwilioClearFrame(streamSid: string): string {
  return JSON.stringify({ event: 'clear', streamSid });
}
