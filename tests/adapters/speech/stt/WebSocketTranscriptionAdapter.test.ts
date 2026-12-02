import { beforeEach, describe, expect, it } from '@jest/globals';
import { WebsocketTranscriptionAdapter } from '../../../../src/domain/channels/infrastructure/adapters/speech/stt/transports/WebsocketTranscriptionAdapter.js';
import { parseSttConfig } from '../SpeechProviderConfigTestUtils.js';

type SocketEvent = {
  data: unknown;
  code?: number;
  reason?: string;
  message?: string;
};
type SocketListener = (event: SocketEvent) => void;

class FakeWebSocket {
  static instances: FakeWebSocket[] = [];
  readonly sent: string[] = [];
  readonly listeners = new Map<string, SocketListener[]>();
  closed = false;

  constructor(readonly url: string, readonly protocols?: string[] | string) {
    FakeWebSocket.instances.push(this);
  }

  addEventListener(type: 'message', listener: (_event: { data: unknown }) => void): void;
  addEventListener(type: 'close', listener: (_event: { code?: number; reason?: string }) => void): void;
  addEventListener(type: 'error', listener: (_event: { message?: string }) => void): void;
  addEventListener(type: string, listener: SocketListener): void {
    const listeners = this.listeners.get(type) || [];
    listeners.push(listener);
    this.listeners.set(type, listeners);
  }

  send(data: string): void {
    this.sent.push(data);
  }

  close(): void {
    if (this.closed) return;
    this.closed = true;
    this.emit('close', { data: undefined });
  }

  emit(type: string, event: SocketEvent): void {
    for (const listener of this.listeners.get(type) || []) listener(event);
  }
}

describe('WebsocketTranscriptionAdapter', () => {
  beforeEach(() => {
    FakeWebSocket.instances = [];
  });

  it('uses the effective model in the URL, request frame, and provider evidence', async () => {
    const config = parseSttConfig({
      providerId: 'socket-stt',
      transport: 'websocket',
      wsUrl: 'wss://example.com/transcribe/{model}',
      modelId: 'default-model',
    });
    const adapter = new WebsocketTranscriptionAdapter(config, { WebSocket: FakeWebSocket });
    const pending = adapter.transcribe({
      audio: Buffer.from([1, 0]),
      contentType: 'audio/wav',
      modelId: 'meeting-model',
    });
    const socket = FakeWebSocket.instances[0];

    expect(socket?.url).toBe('wss://example.com/transcribe/meeting-model');
    expect(JSON.parse(socket?.sent[0] || '{}')).toMatchObject({
      model: 'meeting-model',
      contentType: 'audio/wav',
      type: 'transcribe',
    });
    socket?.emit('message', { data: JSON.stringify({ text: 'socket transcript', final: true }) });
    const output = await pending;
    expect(output.text).toBe('socket transcript');
    expect(output.providerEvidence.modelId).toBe('meeting-model');
  });

  it('closes the socket on cancellation and ignores subsequent messages', async () => {
    const config = parseSttConfig({
      providerId: 'socket-stt',
      transport: 'websocket',
      wsUrl: 'wss://example.com/transcribe',
      timeoutMs: 60_000,
    });
    const adapter = new WebsocketTranscriptionAdapter(config, { WebSocket: FakeWebSocket });
    const controller = new AbortController();
    const pending = adapter.transcribe({
      audio: Buffer.from([1, 0]),
      contentType: 'audio/wav',
      signal: controller.signal,
    });
    const socket = FakeWebSocket.instances[0];

    controller.abort(new Error('Socket STT interrupted.'));
    await expect(pending).rejects.toThrow('Socket STT interrupted.');
    expect(socket?.closed).toBe(true);
    expect(() => socket?.emit('message', {
      data: JSON.stringify({ text: 'late', final: true }),
    })).not.toThrow();
  });

  it('does not open a socket for an already aborted request', async () => {
    const config = parseSttConfig({
      providerId: 'socket-stt',
      transport: 'websocket',
      wsUrl: 'wss://example.com/transcribe',
    });
    const adapter = new WebsocketTranscriptionAdapter(config, { WebSocket: FakeWebSocket });
    const controller = new AbortController();
    controller.abort(new Error('Already stopped.'));

    await expect(adapter.transcribe({
      audio: Buffer.from([1, 0]),
      contentType: 'audio/wav',
      signal: controller.signal,
    })).rejects.toThrow('Already stopped.');
    expect(FakeWebSocket.instances).toEqual([]);
  });
});
