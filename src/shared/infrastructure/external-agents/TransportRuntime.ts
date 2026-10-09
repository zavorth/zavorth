/**
 * Small runtime helpers shared by transport probes.
 */

export function isWindows(): boolean {
  return process.platform === 'win32';
}

/** Runs `fn` and rejects with a typed timeout error when it exceeds `timeoutMs`. */
export async function withProbeTimeout<T>(fn: (signal: AbortSignal) => Promise<T>, timeoutMs: number, label: string): Promise<T> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    return await fn(controller.signal);
  } catch (error: unknown) {
    if (controller.signal.aborted) {
      throw new Error(`${label} timed out after ${timeoutMs}ms`);
    }
    throw error;
  } finally {
    clearTimeout(timer);
  }
}

/** Reads the response body with a hard cap to avoid unbounded memory use. */
export async function readBodyCapped(response: {
  arrayBuffer: () => Promise<ArrayBuffer>;
}, maxBytes: number): Promise<string> {
  const buffer = await response.arrayBuffer();
  const capped = buffer.byteLength > maxBytes ? buffer.slice(0, maxBytes) : buffer;
  return new TextDecoder('utf8', { fatal: false }).decode(capped);
}
