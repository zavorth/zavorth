import {
  isGatewayProtocolResponseError,
  resolveSafeTimeoutDelayMs,
  type GatewayProtocolRequestOptions,
} from "@zavorth/gateway-client/browser";
import { isRecord } from "@zavorth/normalization-core/record-coerce";
import { sleepWithAbort } from "@zavorth/retry";

export const SOVEREIGN_TALK_CATALOG_DEFAULT_TIMEOUT_MS = 10_000;
export const SOVEREIGN_TALK_CATALOG_MIN_RETRY_DELAY_MS = 250;

export async function requestTalkCatalog<TResult>(
  executeRpcRequest: (requestOptions: GatewayProtocolRequestOptions) => Promise<TResult>,
  connectionAbortSignal: AbortSignal,
  customRequestOptions?: GatewayProtocolRequestOptions,
): Promise<TResult> {
  const boundedTimeoutMs = Math.min(
    resolveSafeTimeoutDelayMs(
      customRequestOptions?.timeoutMs ?? SOVEREIGN_TALK_CATALOG_DEFAULT_TIMEOUT_MS,
      { minMs: 0 },
    ),
    SOVEREIGN_TALK_CATALOG_DEFAULT_TIMEOUT_MS,
  );

  const requestDeadlineTimestamp = performance.now() + boundedTimeoutMs;
  const effectiveAbortSignal = customRequestOptions?.signal
    ? AbortSignal.any([customRequestOptions.signal, connectionAbortSignal])
    : connectionAbortSignal;

  let activeRequestOptions: GatewayProtocolRequestOptions = {
    ...customRequestOptions,
    signal: effectiveAbortSignal,
    timeoutMs: boundedTimeoutMs,
  };

  for (;;) {
    try {
      return await executeRpcRequest(activeRequestOptions);
    } catch (requestFailure) {
      if (
        !isGatewayProtocolResponseError(requestFailure) ||
        requestFailure.gatewayCode !== "UNAVAILABLE" ||
        !requestFailure.retryable ||
        !isRecord(requestFailure.details) ||
        requestFailure.details.reason !== "talk-catalog-warming"
      ) {
        throw requestFailure;
      }

      const backoffDelayMs = resolveSafeTimeoutDelayMs(
        requestFailure.retryAfterMs ?? SOVEREIGN_TALK_CATALOG_MIN_RETRY_DELAY_MS,
        { minMs: SOVEREIGN_TALK_CATALOG_MIN_RETRY_DELAY_MS },
      );

      if (requestDeadlineTimestamp - performance.now() <= backoffDelayMs) {
        throw requestFailure;
      }

      await sleepWithAbort(backoffDelayMs, effectiveAbortSignal);

      const remainingBudgetMs = requestDeadlineTimestamp - performance.now();
      if (remainingBudgetMs <= 0) {
        throw requestFailure;
      }

      activeRequestOptions = {
        ...customRequestOptions,
        signal: effectiveAbortSignal,
        timeoutMs: remainingBudgetMs,
      };
    }
  }
}
