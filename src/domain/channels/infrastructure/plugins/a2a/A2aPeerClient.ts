/**
 * A2aPeerClient — the outbound half of the protocol: Zavorth handing tasks
 * to configured peer agents.
 *
 * Sends are authenticated JSON-RPC message/send calls to the peer's URL.
 * Streaming replies are consumed as SSE frames and surfaced as an async
 * iterator, so the caller (the channel send path) treats a peer exactly like
 * any other channel backend: submit, observe, done.
 *
 * The client is transport-injectable for tests — the protocol never touches
 * the network directly.
 */

import {
  a2aRpcResult,
  extractA2aMessageText,
  type A2aMessage,
  type A2aTask,
} from './A2aProtocol.js';

export interface A2aPeerHttp {
  postJson(url: string, body: unknown, headers: Record<string, string>): Promise<{ status: number; json: () => Promise<unknown> }>;
}

export interface A2aPeerSendOptions {
  timeoutMs?: number;
}

export interface A2aPeerSendResult {
  /** The peer's task id when the peer answered with a Task (async). */
  taskId: string | null;
  /** The peer's synchronous reply text, when it answered with a Message. */
  replyText: string | null;
  raw: unknown;
}

/** Default HTTP implementation over the global fetch. */
class FetchA2aPeerHttp implements A2aPeerHttp {
  public async postJson(url: string, body: unknown, headers: Record<string, string>) {
    const response = await fetch(url, {
      method: 'POST',
      headers: { 'content-type': 'application/json', ...headers },
      body: JSON.stringify(body),
    });
    return {
      status: response.status,
      json: async () => {
        const text = await response.text();
        return text ? JSON.parse(text) : {};
      },
    };
  }
}

export class A2aPeerClient {
  private readonly http: A2aPeerHttp;

  constructor(http?: A2aPeerHttp) {
    this.http = http ?? new FetchA2aPeerHttp();
  }

  /**
   * Submits a task to a peer. Returns the peer's task id (async flow) or the
   * immediate reply text (sync flow). Throws on transport or protocol
   * failure — the channel send path decides how to surface that.
   */
  public async sendTask(
    peer: { url: string; token: string | null; name: string },
    text: string,
    options: A2aPeerSendOptions = {},
  ): Promise<A2aPeerSendResult> {
    if (!peer.token) {
      throw new Error(`A2A peer "${peer.name}" has no outbound token configured.`);
    }
    const rpcId = `zavorth-${Date.now()}-${Math.floor(Math.random() * 1_000_000)}`;
    const response = await this.http.postJson(
      peer.url,
      {
        jsonrpc: '2.0',
        id: rpcId,
        method: 'message/send',
        params: {
          message: {
            role: 'user',
            messageId: rpcId,
            parts: [{ kind: 'text', text }],
            metadata: { callerName: 'zavorth' },
          },
        },
      },
      { authorization: `Bearer ${peer.token}` },
    );

    if (response.status === 401 || response.status === 403) {
      throw new Error(`A2A peer "${peer.name}" rejected the outbound token.`);
    }
    if (response.status >= 500) {
      throw new Error(`A2A peer "${peer.name}" is unavailable (HTTP ${response.status}).`);
    }

    const payload = await response.json();
    const parsed = payload as { result?: unknown; error?: { message?: string } };
    if (parsed.error) {
      throw new Error(`A2A peer "${peer.name}" refused the task: ${String(parsed.error.message ?? 'unknown error')}`);
    }

    const result = parsed.result as Partial<A2aTask> & Partial<A2aMessage> | undefined;
    if (result && (result as Partial<A2aTask>).id && (result as Partial<A2aTask>).status) {
      return { taskId: String((result as Partial<A2aTask>).id), replyText: null, raw: parsed.result };
    }
    if (result && Array.isArray((result as Partial<A2aMessage>).parts)) {
      const message = result as unknown as A2aMessage;
      return { taskId: null, replyText: extractA2aMessageText(message) || null, raw: parsed.result };
    }
    throw new Error(`A2A peer "${peer.name}" answered with an unusable result shape.`);
  }

  /**
   * Consumes a peer's SSE stream for a task until a terminal event arrives.
   * Yields every parsed frame as a task snapshot; ends on done/error.
   */
  public async *streamTask(
    peer: { url: string; token: string | null; name: string },
    taskId: string,
  ): AsyncGenerator<A2aTask, void, void> {
    if (!peer.token) {
      throw new Error(`A2A peer "${peer.name}" has no outbound token configured.`);
    }
    const response = await fetch(peer.url, {
      method: 'POST',
      headers: {
        'content-type': 'application/json',
        accept: 'text/event-stream',
        authorization: `Bearer ${peer.token}`,
      },
      body: JSON.stringify({
        jsonrpc: '2.0',
        id: `zavorth-stream-${taskId}`,
        method: 'message/stream',
        params: { id: taskId },
      }),
    });
    if (!response.body) {
      throw new Error(`A2A peer "${peer.name}" opened no stream for task ${taskId}.`);
    }

    const reader = (response.body as ReadableStream<Uint8Array>).getReader();
    const decoder = new TextDecoder();
    let buffer = '';
    try {
      for (;;) {
        const { done, value } = await reader.read();
        if (done) {
          break;
        }
        buffer += decoder.decode(value, { stream: true });
        let boundary = buffer.indexOf('\n\n');
        while (boundary >= 0) {
          const frame = buffer.slice(0, boundary);
          buffer = buffer.slice(boundary + 2);
          const task = this.parseSseFrame(frame);
          if (task) {
            yield task;
            if (task.status.state === 'completed' || task.status.state === 'failed' || task.status.state === 'canceled') {
              return;
            }
          }
          boundary = buffer.indexOf('\n\n');
        }
      }
    } finally {
      reader.releaseLock();
    }
  }

  private parseSseFrame(frame: string): A2aTask | null {
    const lines = frame.split('\n');
    let eventName = '';
    let dataText = '';
    for (const line of lines) {
      if (line.startsWith('event:')) {
        eventName = line.slice('event:'.length).trim();
      } else if (line.startsWith('data:')) {
        dataText += line.slice('data:'.length).trim();
      }
    }
    if (!dataText) {
      return null;
    }
    try {
      const payload = JSON.parse(dataText) as { result?: A2aTask; error?: unknown };
      if (payload.result && payload.result.id && payload.result.status) {
        return payload.result;
      }
      if (payload.error) {
        return null;
      }
      return null;
    } catch {
      return null;
    }
  }
}

export { a2aRpcResult };
