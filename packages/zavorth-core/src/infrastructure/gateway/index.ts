/**
 * The gateway port.
 *
 * Two interfaces and the envelopes between them. No socket, no fetch, no
 * Node built-in: a transport is implemented elsewhere and plugged in here.
 */

export {
  createGatewayFailure,
  createGatewayRequest,
  createGatewaySuccess,
} from './types';
export type {
  GatewayClient,
  GatewayError,
  GatewayErrorCode,
  GatewayOutcome,
  GatewayRequestEnvelope,
  GatewayResponseEnvelope,
  GatewayTransport,
} from './types';

export { GatewayRequestError, isGatewayRequestError } from './errors';
