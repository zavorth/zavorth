export interface TimeoutRequestInit extends RequestInit {
  timeoutMs?: number;
}

export interface CancellableResponse {
  response: Response;
  done: () => void;
}

export async function fetchWithTimeout(
  fetchImpl: (url: string, init?: RequestInit) => Promise<Response>,
  url: string,
  init: TimeoutRequestInit = {},
): Promise<CancellableResponse> {
  // 300s: slow reasoning models (e.g. glm-5.3-flash via NVIDIA) measured 133s+
  // per completion; the previous 120s default aborted healthy in-flight calls.
  const timeoutMs = init.timeoutMs ?? 300_000;
  const { timeoutMs: _timeout, signal: externalSignal, ...requestInit } = init;
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  const done = (): void => {
    clearTimeout(timer);
  };
  if (externalSignal) {
    if (externalSignal.aborted) {
      controller.abort();
    } else {
      externalSignal.addEventListener('abort', () => controller.abort(), { once: true });
    }
  }
  try {
    const response = await fetchImpl(url, { ...requestInit, signal: controller.signal });
    return { response, done };
  } catch (error) {
    done();
    throw error;
  }
}

export interface JsonPayloadOptions {
  linePrefix?: string;
  onInvalidLine?: (line: string) => void;
}

export async function* readJsonPayloads(
  body: ReadableStream<Uint8Array>,
  options: JsonPayloadOptions = {},
): AsyncGenerator<unknown> {
  const reader = body.getReader();
  const decoder = new TextDecoder('utf-8', { fatal: false });
  let buffer = '';
  for (;;) {
    const { done, value } = await reader.read();
    if (done) {
      break;
    }
    buffer += decoder.decode(value, { stream: true });
    let boundary = buffer.indexOf('\n');
    while (boundary >= 0) {
      const line = buffer.slice(0, boundary).trim();
      buffer = buffer.slice(boundary + 1);
      boundary = buffer.indexOf('\n');
      const payload =
        options.linePrefix !== undefined
          ? line.startsWith(options.linePrefix)
            ? line.slice(options.linePrefix.length).trim()
            : null
          : line || null;
      if (!payload || payload === '[DONE]') {
        continue;
      }
      try {
        yield JSON.parse(payload) as unknown;
      } catch {
        options.onInvalidLine?.(line);
      }
    }
  }
}
