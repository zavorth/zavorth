import { Type, type Static } from "typebox";
import { closedObject } from "./closed-object.js";
import { NonEmptyString, SessionLabelString } from "./primitives.js";
import { stringLiteralUnion } from "./string-literal-union.js";

/** How a room decides which member sessions must answer a message. */
export type RoomRoutingPolicy = Static<typeof RoomRoutingPolicySchema>;

export const RoomRoutingPolicySchema = stringLiteralUnion(["everyone", "lead", "auto"]);

const RoomIdSchema = Type.String({ minLength: 1, maxLength: 128 });
const RoomSessionKeySchema = Type.String({ minLength: 1, maxLength: 512 });
const RoomTimestampSchema = Type.String({ minLength: 1, maxLength: 64 });
const RoomSessionIdsSchema = Type.Array(RoomSessionKeySchema, { maxItems: 512 });
const RoomRecipientsSchema = Type.Array(RoomSessionKeySchema, {
  maxItems: 512,
  minItems: 1,
});
const RoomMessageSchema = Type.String({ minLength: 1, maxLength: 16_384 });

/** A room name carries the same nonblank rule as the canonical session groups. */
const NonBlankSessionLabelString = Type.String({ ...SessionLabelString, pattern: "\\S" });

/** A durable multi-session room owned by the Gateway. */
export type RoomSummary = Static<typeof RoomSummarySchema>;

export const RoomSummarySchema = closedObject({
  id: RoomIdSchema,
  name: SessionLabelString,
  routing: RoomRoutingPolicySchema,
  sessionIds: RoomSessionIdsSchema,
  leaderSessionId: Type.Union([RoomSessionKeySchema, Type.Null()]),
  createdAt: RoomTimestampSchema,
  updatedAt: RoomTimestampSchema,
});

/** Lists every room the caller is authorized to observe. */
export const RoomsListParamsSchema = closedObject({});

export const RoomsListResultSchema = closedObject({
  rooms: Type.Array(RoomSummarySchema),
});

/** Creates a room; members and leader are optional and validated by the host. */
export const RoomsCreateParamsSchema = closedObject({
  name: NonBlankSessionLabelString,
  sessionIds: Type.Optional(RoomSessionIdsSchema),
  leaderSessionId: Type.Optional(Type.Union([RoomSessionKeySchema, Type.Null()])),
  routing: Type.Optional(RoomRoutingPolicySchema),
});

export type RoomsCreateParams = Static<typeof RoomsCreateParamsSchema>;

export const RoomsCreateResultSchema = RoomSummarySchema;

/** Updates one room. Absent fields keep their current value. */
export const RoomsUpdateParamsSchema = closedObject({
  roomId: RoomIdSchema,
  name: Type.Optional(NonBlankSessionLabelString),
  sessionIds: Type.Optional(RoomSessionIdsSchema),
  leaderSessionId: Type.Optional(Type.Union([RoomSessionKeySchema, Type.Null()])),
  routing: Type.Optional(RoomRoutingPolicySchema),
});

export type RoomsUpdateParams = Static<typeof RoomsUpdateParamsSchema>;

export const RoomsUpdateResultSchema = RoomSummarySchema;

export const RoomsDeleteParamsSchema = closedObject({
  roomId: RoomIdSchema,
});

export const RoomsDeleteResultSchema = closedObject({
  ok: Type.Literal(true),
  roomId: RoomIdSchema,
});

/** Sends one message into a room; the host owns the routing decision. */
export const RoomSendParamsSchema = closedObject({
  roomId: RoomIdSchema,
  message: RoomMessageSchema,
  sessionId: Type.Optional(RoomSessionKeySchema),
  idempotencyKey: Type.Optional(NonEmptyString),
});

export type RoomSendParams = Static<typeof RoomSendParamsSchema>;

/** The delivery of one room message to one member session. */
export const RoomAssignmentSchema = closedObject({
  sessionId: RoomSessionKeySchema,
  ok: Type.Boolean(),
  error: Type.Optional(Type.String({ minLength: 1, maxLength: 512 })),
});

export const RoomSendResultSchema = closedObject({
  roomId: RoomIdSchema,
  policy: RoomRoutingPolicySchema,
  reason: NonEmptyString,
  recipients: RoomRecipientsSchema,
  assignments: Type.Array(RoomAssignmentSchema),
});

/** The routing decision the host made for one room message. */
export type RoomRoutedEventPayload = Static<typeof RoomRoutedEventPayloadSchema>;

export const RoomRoutedEventPayloadSchema = closedObject({
  roomId: RoomIdSchema,
  policy: RoomRoutingPolicySchema,
  reason: NonEmptyString,
  recipients: RoomRecipientsSchema,
  originSessionId: Type.Union([RoomSessionKeySchema, Type.Null()]),
  at: RoomTimestampSchema,
});

/** The delivery outcome of one room message for one member session. */
export type RoomAssignmentEventPayload = Static<typeof RoomAssignmentEventPayloadSchema>;

export const RoomAssignmentEventPayloadSchema = closedObject({
  roomId: RoomIdSchema,
  sessionId: RoomSessionKeySchema,
  policy: RoomRoutingPolicySchema,
  reason: NonEmptyString,
  ok: Type.Boolean(),
  error: Type.Optional(Type.String({ minLength: 1, maxLength: 512 })),
  at: RoomTimestampSchema,
});
