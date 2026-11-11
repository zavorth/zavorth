import type { DomainError, DomainResult } from '../../contracts';

/**
 * The machine-readable codes a gateway failure can carry.
 *
 * The vocabulary is closed so that a host can branch on a code without
 * guessing at the spelling of a message.
 */
export type GatewayErrorCode =
  | 'not_connected'
  | 'connect_failed'
  | 'closed'
  | 'timeout'
  | 'invalid_request'
  | 'invalid_response'
  | 'method_not_found'
  | 'handler_failed'
  | 'cancelled'
  | 'unknown_error';

/** A gateway failure, with a machine-readable code and a readable message. */
export interface GatewayError extends DomainError {
  readonly code: GatewayErrorCode;
  readonly details?: Readonly<Record<string, string | number | boolean>> | undefined;
}

/** The outcome of a gateway call: either a value, or a typed failure. */
export type GatewayOutcome<R> = DomainResult<R, GatewayError>;

/** A request that travels over the gateway. */
export interface GatewayRequestEnvelope<P = unknown> {
  readonly id: string;
  readonly method: string;
  readonly params: P;
}

/** The answer that comes back over the gateway. */
export interface GatewayResponseEnvelope<R = unknown> {
  readonly id: string;
  readonly outcome: GatewayOutcome<R>;
}

/**
 * The transport port of the gateway.
 *
 * A transport owns the wire — a socket, a pipe, a test double — and knows
 * nothing about Zavorth. The port is deliberately only an interface: the
 * implementation lives wherever the host needs it.
 */
export interface GatewayTransport {
  /** Opens the transport. */
  connect(): Promise<void>;
  /** Sends a request and resolves with the typed answer. */
  request<P = unknown, R = unknown>(
    method: string,
    params: P,
  ): Promise<GatewayResponseEnvelope<R>>;
  /** Registers a listener and returns the function that removes it. */
  subscribe(event: string, handler: (payload: unknown) => void): () => void;
  /** Closes the transport. */
  close(): Promise<void>;
}

/**
 * The client port of the gateway.
 *
 * A client speaks to the host in method names and payloads, and hides the
 * envelope and the error handling of the transport behind them.
 */
export interface GatewayClient {
  /** Calls a method and resolves with its value. */
  call<T>(method: string, params: unknown): Promise<T>;
  /** Registers a listener and returns the function that removes it. */
  on(event: string, handler: (payload: unknown) => void): () => void;
  /** Releases the client and every listener it owns. */
  dispose(): void;
}

/**
 * Builds the envelope of a gateway request.
 *
 * @param id - The identifier that ties the answer to the request.
 * @param method - The method being called.
 * @param params - The parameters of the call.
 * @returns The request envelope.
 */
export function createGatewayRequest<P>(
  id: string,
  method: string,
  params: P,
): GatewayRequestEnvelope<P> {
  return { id, method, params };
}

/**
 * Builds the envelope of a successful gateway answer.
 *
 * @param id - The identifier of the answer.
 * @param value - The value the call produced.
 * @returns The response envelope.
 */
export function createGatewaySuccess<R>(id: string, value: R): GatewayResponseEnvelope<R> {
  return { id, outcome: { ok: true, value } };
}

/**
 * Builds the envelope of a failed gateway answer.
 *
 * @param id - The identifier of the answer.
 * @param error - The typed failure.
 * @returns The response envelope.
 */
export function createGatewayFailure<R>(id: string, error: GatewayError): GatewayResponseEnvelope<R> {
  return { id, outcome: { ok: false, error } };
}
