/**
 * Room methods — the canonical v4 surface of the WS2 room feature.
 *
 * A room is an entity that routes its own messages: the client hands the room
 * and the message to the host and receives the decision back, so no surface
 * fans a room message out on its own. Delivery reuses the canonical
 * `chat.send` admission path, so authorization, queueing and usage accounting
 * stay in one place instead of growing a second send pipeline.
 *
 * Two events make the decision auditable:
 * - `room.routed` — the decision itself: policy, recipients and the reason.
 * - `room.assignment` — one per recipient, carrying that member's outcome.
 */
import { normalizeOptionalString } from "@zavorth/normalization-core/string-coerce";
import {
  ErrorCodes,
  errorShape,
  missingScopeErrorShape,
  validateRoomSendParams,
  validateRoomsCreateParams,
  validateRoomsDeleteParams,
  validateRoomsListParams,
  validateRoomsUpdateParams,
} from "../../../packages/gateway-protocol/src/index.js";
import type {
  ErrorShape,
  RoomAssignmentEventPayload,
  RoomRoutedEventPayload,
} from "../../../packages/gateway-protocol/src/index.js";
import { formatErrorMessage } from "../../infra/errors.js";
import { authorizeOperatorScopesForMethod } from "../method-scopes.js";
import { resolveGatewayRoomCatalog } from "../room-catalog-path.js";
import { RoomRoutingError, RoomRoutingService } from "../room-routing.js";
import { handleChatSend } from "./chat-send-handler.js";
import type { GatewayRequestHandlerOptions, GatewayRequestHandlers } from "./types.js";
import { defineValidatedGatewayHandler } from "./validation.js";

const ROOM_SEND_CHANNEL = "gateway:room.send";
const ASSIGNMENT_ERROR_MAX_CHARS = 512;

const routing = new RoomRoutingService();

function requireRoomWriteScope(method: string, scopes: readonly string[]): ErrorShape | undefined {
  const authorization = authorizeOperatorScopesForMethod(method, scopes);
  return authorization.allowed
    ? undefined
    : missingScopeErrorShape({
        missingScope: authorization.missingScope,
        requiredScopes: [authorization.missingScope],
      });
}

function roomFailureShape(error: unknown): ErrorShape {
  if (error instanceof RoomRoutingError) {
    return errorShape(ErrorCodes.INVALID_REQUEST, error.message);
  }
  return errorShape(ErrorCodes.UNAVAILABLE, formatErrorMessage(error));
}

async function broadcastRoomEvent(
  context: GatewayRequestHandlerOptions["context"],
  event: "room.routed" | "room.assignment",
  payload: RoomRoutedEventPayload | RoomAssignmentEventPayload,
): Promise<void> {
  try {
    const connIds = context.getClientConnIds?.() ?? new Set<string>();
    context.broadcastToConnIds(event, payload, connIds);
  } catch (error: unknown) {
    // The audit notice describes deliveries that already happened; losing it
    // must never fail them, and it must never pass silently either.
    context.logGateway.warn(`room event ${event} broadcast failed: ${formatErrorMessage(error)}`);
  }
}

export const roomHandlers: GatewayRequestHandlers = {
  "rooms.list": defineValidatedGatewayHandler(
    "rooms.list",
    validateRoomsListParams,
    async ({ respond }) => {
      respond(true, { rooms: resolveGatewayRoomCatalog().list() }, undefined);
    },
  ),

  "rooms.create": defineValidatedGatewayHandler(
    "rooms.create",
    validateRoomsCreateParams,
    async ({ params, respond, client }) => {
      const scopeError = requireRoomWriteScope("rooms.create", client?.connect.scopes ?? []);
      if (scopeError) {
        respond(false, undefined, scopeError);
        return;
      }
      try {
        respond(true, resolveGatewayRoomCatalog().create(params), undefined);
      } catch (error: unknown) {
        respond(false, undefined, roomFailureShape(error));
      }
    },
  ),

  "rooms.update": defineValidatedGatewayHandler(
    "rooms.update",
    validateRoomsUpdateParams,
    async ({ params, respond, client }) => {
      const scopeError = requireRoomWriteScope("rooms.update", client?.connect.scopes ?? []);
      if (scopeError) {
        respond(false, undefined, scopeError);
        return;
      }
      try {
        const room = resolveGatewayRoomCatalog().update(params.roomId, params);
        if (!room) {
          respond(false, undefined, errorShape(ErrorCodes.INVALID_REQUEST, `room not found: ${params.roomId}`));
          return;
        }
        respond(true, room, undefined);
      } catch (error: unknown) {
        respond(false, undefined, roomFailureShape(error));
      }
    },
  ),

  "rooms.delete": defineValidatedGatewayHandler(
    "rooms.delete",
    validateRoomsDeleteParams,
    async ({ params, respond, client }) => {
      const scopeError = requireRoomWriteScope("rooms.delete", client?.connect.scopes ?? []);
      if (scopeError) {
        respond(false, undefined, scopeError);
        return;
      }
      if (!resolveGatewayRoomCatalog().delete(params.roomId)) {
        respond(false, undefined, errorShape(ErrorCodes.INVALID_REQUEST, `room not found: ${params.roomId}`));
        return;
      }
      respond(true, { ok: true, roomId: params.roomId }, undefined);
    },
  ),

  "room.send": defineValidatedGatewayHandler(
    "room.send",
    validateRoomSendParams,
    async (options) => {
      const { params, respond, client, context, sessionMutationAuthorization } = options;
      const scopeError = requireRoomWriteScope("room.send", client?.connect.scopes ?? []);
      if (scopeError) {
        respond(false, undefined, scopeError);
        return;
      }

      const room = resolveGatewayRoomCatalog().find(params.roomId);
      if (!room) {
        respond(false, undefined, errorShape(ErrorCodes.INVALID_REQUEST, `room not found: ${params.roomId}`));
        return;
      }

      const originSessionId = normalizeOptionalString(params.sessionId) ?? null;
      const at = new Date().toISOString();

      let decision;
      try {
        decision = routing.resolve(room, params.message);
      } catch (error: unknown) {
        respond(false, undefined, roomFailureShape(error));
        return;
      }

      await broadcastRoomEvent(context, "room.routed", {
        roomId: room.id,
        policy: decision.policy,
        reason: decision.reason,
        recipients: decision.recipientSessionIds,
        originSessionId,
        at,
      });

      const assignments: Array<{ sessionId: string; ok: boolean; error?: string }> = [];
      for (const sessionKey of decision.recipientSessionIds) {
        const assignment = await deliverRoomMessage(options, {
          sessionKey,
          message: params.message,
          roomId: room.id,
          policy: decision.policy,
          reason: decision.reason,
          originSessionId,
          at,
          sessionMutationAuthorization,
        });
        assignments.push(assignment);
      }

      respond(
        true,
        {
          roomId: room.id,
          policy: decision.policy,
          reason: decision.reason,
          recipients: decision.recipientSessionIds,
          assignments,
        },
        undefined,
      );
    },
  ),
};

/** One room delivery through the canonical chat.send admission path. */
async function deliverRoomMessage(
  options: GatewayRequestHandlerOptions,
  input: {
    sessionKey: string;
    message: string;
    roomId: string;
    policy: RoomRoutedEventPayload["policy"];
    reason: string;
    originSessionId: string | null;
    at: string;
    sessionMutationAuthorization: GatewayRequestHandlerOptions["sessionMutationAuthorization"];
  },
): Promise<{ sessionId: string; ok: boolean; error?: string }> {
  let delivered = false;
  let failure: string | undefined;
  const deliveryOptions: GatewayRequestHandlerOptions = {
    ...options,
    params: {
      sessionKey: input.sessionKey,
      message: input.message,
      originatingChannel: ROOM_SEND_CHANNEL,
      deliver: true,
    },
    respond: (ok: boolean, _payload?: unknown, error?: ErrorShape) => {
      delivered = ok;
      failure = ok ? undefined : (error?.message ?? "room delivery failed");
    },
    sessionMutationAuthorization: input.sessionMutationAuthorization,
  };
  await handleChatSend(deliveryOptions);

  const boundedError = failure?.slice(0, ASSIGNMENT_ERROR_MAX_CHARS);
  const assignment: RoomAssignmentEventPayload = {
    roomId: input.roomId,
    sessionId: input.sessionKey,
    policy: input.policy,
    reason: input.reason,
    ok: delivered,
    at: input.at,
    ...(boundedError ? { error: boundedError } : {}),
  };
  await broadcastRoomEvent(options.context, "room.assignment", assignment);

  return {
    sessionId: input.sessionKey,
    ok: delivered,
    ...(boundedError ? { error: boundedError } : {}),
  };
}