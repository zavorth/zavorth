/**
 * Type-only control-RPC surface for `@zavorth/gateway-protocol/control-rpc`.
 * Preserves the thin barrel contract with zero runtime side effects.
 */
export type {
  SessionPermissionMode,
  SessionRunStatus,
} from "./schema/sessions-row.js";
export type {
  ErrorShape,
  EventFrame,
  GatewayFrame,
  HelloOk,
  RequestFrame,
  ResponseFrame,
} from "./schema/frames.js";
