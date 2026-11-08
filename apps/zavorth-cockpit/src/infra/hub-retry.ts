// Defines the bounded retry contract shared by ZavorthHub runtime and release reads.
// Release harnesses run before workspace dist exists; keep classification source-owned.
import { isTransientNetworkError } from "../../packages/ai/src/utils/retryable-network-errors.js";
import { parseRetryAfterHeaderSeconds } from "./retry-after.js";
import { retryAsync } from "./retry.js";

const ZAVORTHHUB_RETRY_DELAYS_MS = [1_000, 3_000, 10_000, 30_000] as const;
const ZAVORTHHUB_MAX_RETRY_AFTER_MS = 60_000;

type ZavorthHubResponseHandle = {
  response: Response;
};

class RetryableZavorthHubResponse<T extends ZavorthHubResponseHandle> extends Error {
  constructor(readonly result: T) {
    super(`ZavorthHub request returned retryable status ${result.response.status}`);
  }
}

function isRetryableZavorthHubStatus(status: number, retryRateLimit: boolean): boolean {
  return (retryRateLimit && status === 429) || [500, 502, 503, 504].includes(status);
}

function parseRetryAfterMs(headers: Headers): number | undefined {
  const retryAfterSeconds = parseRetryAfterHeaderSeconds(headers.get("retry-after"));
  if (retryAfterSeconds === undefined) {
    return undefined;
  }
  const delayMs = retryAfterSeconds * 1_000;
  return delayMs;
}

/**
 * Retries idempotent ZavorthHub reads on transient HTTP and transport failures.
 * Callers retain the final response so their existing body limits and errors apply.
 */
export async function retryZavorthHubRead<T extends ZavorthHubResponseHandle>(
  request: () => Promise<T>,
  options: {
    disposeRetry: (result: T) => Promise<void>;
    retryRateLimit?: boolean;
    sleep?: (ms: number) => Promise<void>;
  },
): Promise<T> {
  try {
    return await retryAsync(
      async () => {
        const result = await request();
        if (isRetryableZavorthHubStatus(result.response.status, options.retryRateLimit === true)) {
          throw new RetryableZavorthHubResponse(result);
        }
        return result;
      },
      {
        attempts: ZAVORTHHUB_RETRY_DELAYS_MS.length + 1,
        minDelayMs: 0,
        maxDelayMs: ZAVORTHHUB_MAX_RETRY_AFTER_MS,
        delayMs: ({ attempt }) => ZAVORTHHUB_RETRY_DELAYS_MS[attempt - 1] ?? 0,
        retryAfterMs: (error) =>
          error instanceof RetryableZavorthHubResponse
            ? parseRetryAfterMs(error.result.response.headers)
            : undefined,
        shouldRetry: (error) =>
          error instanceof RetryableZavorthHubResponse
            ? // A server delay outside our budget stops recovery; never send an
              // earlier request merely to fit the bounded retry schedule.
              (parseRetryAfterMs(error.result.response.headers) ?? 0) <= ZAVORTHHUB_MAX_RETRY_AFTER_MS
            : // Undici wraps permanent TLS and transient socket failures alike;
              // classify the cause, not the generic outer "fetch failed" message.
              isTransientNetworkError(error instanceof Error && error.cause ? error.cause : error),
        onRetry: async ({ err }) => {
          if (err instanceof RetryableZavorthHubResponse) {
            await options.disposeRetry(err.result);
          }
        },
        sleep: options.sleep,
      },
    );
  } catch (error) {
    // Callers own final HTTP error handling and therefore need the response.
    if (error instanceof RetryableZavorthHubResponse) {
      return error.result;
    }
    throw error;
  }
}
