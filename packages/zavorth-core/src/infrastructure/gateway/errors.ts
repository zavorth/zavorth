import type { GatewayError, GatewayErrorCode } from './types';

/**
 * The error a gateway client rejects with when a call fails.
 *
 * The machine-readable code survives the rejection, so a host can branch on
 * it instead of parsing the message.
 */
export class GatewayRequestError extends Error {
  readonly code: GatewayErrorCode;
  readonly details: Readonly<Record<string, string | number | boolean>> | undefined;

  /**
   * Builds a rejection from a gateway failure.
   *
   * @param error - The failure returned by the transport.
   */
  constructor(error: GatewayError) {
    super(error.message);
    this.name = 'GatewayRequestError';
    this.code = error.code;
    this.details = error.details;
  }
}

/**
 * Tells whether a value is a gateway rejection.
 *
 * @param value - The value to test.
 * @returns `true` when the value is a {@link GatewayRequestError}.
 */
export function isGatewayRequestError(value: unknown): value is GatewayRequestError {
  return value instanceof GatewayRequestError;
}
