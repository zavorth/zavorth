import * as Checks from "../compiled/protocol.generated/validators-rooms.js";
import { createProtocolValidator } from "../protocol-validator.js";
import * as S from "../schema-modules.js";

export const validateRoomsListParams = createProtocolValidator(
  S.RoomsListParamsSchema,
  Checks.isRoomsListParams,
);

export const validateRoomsListResult = createProtocolValidator(
  S.RoomsListResultSchema,
  Checks.isRoomsListResult,
);

export const validateRoomsCreateParams = createProtocolValidator(
  S.RoomsCreateParamsSchema,
  Checks.isRoomsCreateParams,
);

export const validateRoomsCreateResult = createProtocolValidator(
  S.RoomsCreateResultSchema,
  Checks.isRoomsCreateResult,
);

export const validateRoomsUpdateParams = createProtocolValidator(
  S.RoomsUpdateParamsSchema,
  Checks.isRoomsUpdateParams,
);

export const validateRoomsUpdateResult = createProtocolValidator(
  S.RoomsUpdateResultSchema,
  Checks.isRoomsUpdateResult,
);

export const validateRoomsDeleteParams = createProtocolValidator(
  S.RoomsDeleteParamsSchema,
  Checks.isRoomsDeleteParams,
);

export const validateRoomsDeleteResult = createProtocolValidator(
  S.RoomsDeleteResultSchema,
  Checks.isRoomsDeleteResult,
);

export const validateRoomSendParams = createProtocolValidator(
  S.RoomSendParamsSchema,
  Checks.isRoomSendParams,
);

export const validateRoomSendResult = createProtocolValidator(
  S.RoomSendResultSchema,
  Checks.isRoomSendResult,
);

export const validateRoomRoutedEventPayload = createProtocolValidator(
  S.RoomRoutedEventPayloadSchema,
  Checks.isRoomRoutedEventPayload,
);

export const validateRoomAssignmentEventPayload = createProtocolValidator(
  S.RoomAssignmentEventPayloadSchema,
  Checks.isRoomAssignmentEventPayload,
);
