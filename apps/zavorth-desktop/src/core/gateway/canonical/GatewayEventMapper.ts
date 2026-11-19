/**
 * Canonical Gateway event vocabulary → the desktop store vocabulary.
 *
 * The canonical v4 endpoint emits its own event names and payloads
 * (`chat` with `deltaText`/`message`, `session.message`, `session.tool`,
 * `room.routed`, `room.assignment`, …). The desktop stores consume the
 * vocabulary this module produces. The mapping is explicit: an event with no
 * desktop equivalent returns `null` and is dropped, rather than being guessed
 * into a shape nobody consumes.
 *
 * Only fields that exist on the canonical wire are read; nothing here invents
 * text, prices, readiness or session state.
 */

/** The desktop store event names this mapper can produce from a canonical frame. */
export type DesktopEventName =
  | "message.delta"
  | "message.complete"
  | "room.routed"
  | "room.assignment"
  | "gateway.ready";

export type DesktopEvent = {
  readonly name: DesktopEventName;
  readonly payload: Readonly<Record<string, unknown>>;
};

type CanonicalEnvelope = {
  readonly event?: unknown;
  readonly payload?: unknown;
};

const asRecord = (value: unknown): Record<string, unknown> | null =>
  typeof value === "object" && value !== null && !Array.isArray(value)
    ? (value as Record<string, unknown>)
    : null;

const readString = (value: unknown): string | null =>
  typeof value === "string" && value.trim().length > 0 ? value : null;

/** Reads the assistant text out of a canonical chat message record. */
export function readCanonicalMessageText(message: unknown): string {
  const record = asRecord(message);
  if (!record) {
    return "";
  }
  const content = record.content;
  if (typeof content === "string") {
    return content;
  }
  if (Array.isArray(content)) {
    return content
      .map((block) => {
        const blockRecord = asRecord(block);
        return blockRecord && blockRecord.type === "text" && typeof blockRecord.text === "string"
          ? blockRecord.text
          : "";
      })
      .join("");
  }
  return "";
}

function mapChatEvent(payload: unknown): DesktopEvent | null {
  const event = asRecord(payload);
  if (!event) {
    return null;
  }
  const sessionId = readString(event.sessionKey);
  const state = readString(event.state);
  if (!sessionId || !state) {
    return null;
  }

  if (state === "delta") {
    const text = readString(event.deltaText);
    if (text === null) {
      return null;
    }
    return { name: "message.delta", payload: { sessionId, text } };
  }

  if (state === "final") {
    const text = readCanonicalMessageText(event.message);
    return {
      name: "message.complete",
      payload: { sessionId, rowId: sessionId, text, outcome: "success" },
    };
  }

  if (state === "aborted") {
    return { name: "message.complete", payload: { sessionId, rowId: sessionId, text: "", outcome: "stopped" } };
  }

  if (state === "error") {
    const errorMessage = readString(event.errorMessage) ?? "the run failed";
    return { name: "message.complete", payload: { sessionId, rowId: sessionId, text: "", outcome: "error", error: errorMessage } };
  }

  return null;
}

function mapRoomRouted(payload: unknown): DesktopEvent | null {
  const event = asRecord(payload);
  const roomId = event ? readString(event.roomId) : null;
  const policy = event ? readString(event.policy) : null;
  const reason = event ? readString(event.reason) : null;
  const recipients = event && Array.isArray(event.recipients) ? event.recipients : null;
  if (!roomId || !policy || !reason || !recipients) {
    return null;
  }
  return { name: "room.routed", payload: { roomId, policy, reason, recipients } };
}

function mapRoomAssignment(payload: unknown): DesktopEvent | null {
  const event = asRecord(payload);
  const roomId = event ? readString(event.roomId) : null;
  const sessionId = event ? readString(event.sessionId) : null;
  const policy = event ? readString(event.policy) : null;
  const reason = event ? readString(event.reason) : null;
  const ok = event ? event.ok : undefined;
  if (!roomId || !sessionId || !policy || !reason || typeof ok !== "boolean") {
    return null;
  }
  return {
    name: "room.assignment",
    payload: { roomId, sessionId, policy, reason, ok, ...(event && typeof event.error === "string" ? { error: event.error } : {}) },
  };
}

const MAPPERS: Record<string, (payload: unknown) => DesktopEvent | null> = {
  chat: mapChatEvent,
  "room.routed": mapRoomRouted,
  "room.assignment": mapRoomAssignment,
};

/**
 * Translates one canonical frame into the desktop vocabulary, or `null` when
 * the canonical event has no desktop equivalent (the caller drops it).
 */
export function mapCanonicalEvent(frame: unknown): DesktopEvent | null {
  const envelope = asRecord(frame) as CanonicalEnvelope | null;
  if (!envelope) {
    return null;
  }
  const name = readString(envelope.event);
  const mapper = name === null ? undefined : MAPPERS[name];
  return mapper ? mapper(envelope.payload) : null;
}

/**
 * The canonical handshake answer (`hello-ok`) is not a frame: it is the
 * readiness signal, so the transport builds this desktop event from it rather
 * than the mapper inventing a frame. Only the facts the Gateway actually
 * reports are carried.
 */
export function buildGatewayReadyEvent(hello: unknown): DesktopEvent | null {
  const record = asRecord(hello);
  const type = record ? readString(record.type) : null;
  const protocol = record?.protocol;
  if (type !== "hello-ok" || typeof protocol !== "number") {
    return null;
  }
  const server = asRecord(record?.server);
  const features = asRecord(record?.features);
  const methods = Array.isArray(features?.methods) ? features.methods : [];
  const events = Array.isArray(features?.events) ? features.events : [];
  return {
    name: "gateway.ready",
    payload: {
      protocol,
      server: {
        version: readString(server?.version) ?? "unknown",
        ...(readString(server?.commit) ? { commit: readString(server?.commit) } : {}),
        connId: readString(server?.connId) ?? "unknown",
      },
      features: {
        methods: methods.map(String),
        events: events.map(String),
      },
    },
  };
}