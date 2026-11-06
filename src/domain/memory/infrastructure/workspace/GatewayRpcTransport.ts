/**
 * Gateway RPC transport — how the memory plane asks the project authority.
 *
 * The gateway that owns the projects is a separate service with its own
 * lifecycle. The memory plane never guesses what that service knows: it asks,
 * through this transport, and takes the answer. A gateway that cannot answer
 * leaves the caller with a scope that cannot leak.
 *
 * The transport is a seam. The host decides how the gateway is reached; the
 * memory plane only knows the contract and never the wire.
 */

/** A call to the gateway, answered with the result of the call. */
export interface GatewayRpcTransport {
  request(method: string, params: Record<string, unknown>): Promise<unknown>;
}
