import type { AddressInfo } from 'node:net';
import { describe, expect, it } from '@jest/globals';
import WebSocket, { WebSocketServer } from 'ws';
import { OpenAiMeetingRealtimeProvider } from '../../../src/adapters/providers/openai/OpenAiMeetingRealtimeProvider.js';
import type {
  MeetingRealtimeProviderEvents,
  MeetingRealtimeTranscript,
} from '../../../src/domain/meeting/MeetingRealtimeProviderContract.js';

interface Deferred<T> {
  readonly promise: Promise<T>;
  resolve(value: T): void;
}

function deferred<T>(): Deferred<T> {
  let resolve!: (value: T) => void;
  const promise = new Promise<T>((accept) => {
    resolve = accept;
  });
  return { promise, resolve };
}

async function localServer(): Promise<{ server: WebSocketServer; url: string }> {
  const server = new WebSocketServer({ host: '127.0.0.1', port: 0 });
  await new Promise<void>((resolve) => server.once('listening', resolve));
  const address = server.address() as AddressInfo;
  return { server, url: `ws://127.0.0.1:${address.port}` };
}

async function closeServer(server: WebSocketServer): Promise<void> {
  for (const client of server.clients) client.terminate();
  await new Promise<void>((resolve) => server.close(() => resolve()));
}

function eventCollector(): {
  readonly events: MeetingRealtimeProviderEvents;
  readonly audio: Buffer[];
  readonly transcripts: MeetingRealtimeTranscript[];
  readonly errors: Error[];
  readonly closes: string[];
  clears: number;
} {
  const audio: Buffer[] = [];
  const transcripts: MeetingRealtimeTranscript[] = [];
  const errors: Error[] = [];
  const closes: string[] = [];
  const result = {
    audio,
    transcripts,
    errors,
    closes,
    clears: 0,
    events: undefined as unknown as MeetingRealtimeProviderEvents,
  };
  result.events = {
    onOutputAudio: (chunk) => audio.push(chunk),
    onTranscript: (transcript) => transcripts.push(transcript),
    onClearOutput: () => {
      result.clears += 1;
    },
    onError: (error) => errors.push(error),
    onClose: (reason) => closes.push(reason),
  };
  return result;
}

describe('OpenAiMeetingRealtimeProvider', () => {
  it('streams PCM16 and maps agent turns, output audio, transcripts, and interruption', async () => {
    const { server, url } = await localServer();
    const connected = deferred<WebSocket>();
    const sessionUpdate = deferred<Record<string, unknown>>();
    const responseCreated = deferred<Record<string, unknown>>();
    const inputAppended = deferred<Record<string, unknown>>();
    let targetUrl = '';
    let authorization = '';
    server.on('connection', (socket) => {
      connected.resolve(socket);
      socket.on('message', (raw) => {
        const event = JSON.parse(raw.toString()) as Record<string, unknown>;
        if (event.type === 'session.update') {
          sessionUpdate.resolve(event);
          socket.send(JSON.stringify({ type: 'session.updated' }));
        } else if (event.type === 'response.create') {
          responseCreated.resolve(event);
        } else if (event.type === 'input_audio_buffer.append') {
          inputAppended.resolve(event);
        }
      });
    });
    const provider = new OpenAiMeetingRealtimeProvider({
      environment: {},
      webSocketFactory: (target, headers) => {
        targetUrl = target;
        authorization = headers.Authorization || '';
        return new WebSocket(url);
      },
    });
    const collector = eventCollector();
    try {
      const session = await within(provider.connect({
        mode: 'agent',
        agentId: 'main',
        config: { apiKey: 'test-key', model: 'gpt-realtime-test', voice: 'test-voice' },
        events: collector.events,
      }));
      const update = await within(sessionUpdate.promise);
      expect(targetUrl).toBe('wss://api.openai.com/v1/realtime?model=gpt-realtime-test');
      expect(authorization).toBe('Bearer test-key');
      expect(update.session).toMatchObject({
        type: 'realtime',
        model: 'gpt-realtime-test',
        output_modalities: ['audio'],
        audio: {
          input: {
            format: { type: 'audio/pcm', rate: 24_000 },
            turn_detection: { create_response: false, interrupt_response: true },
          },
          output: { format: { type: 'audio/pcm', rate: 24_000 }, voice: 'test-voice' },
        },
      });
      const socket = await within(connected.promise);
      const input = Buffer.from([1, 0, 2, 0]);
      session.sendInput(input);
      expect((await within(inputAppended.promise)).audio).toBe(input.toString('base64'));

      socket.send(JSON.stringify({
        type: 'conversation.item.input_audio_transcription.completed',
        transcript: 'Participant question',
      }));
      await within(responseCreated.promise);
      const output = Buffer.from([3, 0, 4, 0]);
      socket.send(JSON.stringify({ type: 'response.output_audio.delta', delta: output.toString('base64') }));
      socket.send(JSON.stringify({ type: 'response.output_audio_transcript.done', transcript: 'Agent answer' }));
      socket.send(JSON.stringify({ type: 'input_audio_buffer.speech_started' }));
      await within(waitFor(() => collector.audio.length === 1 && collector.transcripts.length === 2 && collector.clears === 1));
      expect(collector.audio).toEqual([output]);
      expect(collector.transcripts).toEqual([
        { role: 'participant', text: 'Participant question' },
        { role: 'assistant', text: 'Agent answer' },
      ]);
      expect(collector.errors).toEqual([]);
      await session.close();
      expect(session.isConnected()).toBe(false);
    } finally {
      await closeServer(server);
    }
  });

  it('enables automatic responses in bidi mode and rejects invalid configuration before connecting', async () => {
    const { server, url } = await localServer();
    const sessionUpdate = deferred<Record<string, unknown>>();
    server.on('connection', (socket) => {
      socket.on('message', (raw) => {
        const event = JSON.parse(raw.toString()) as Record<string, unknown>;
        if (event.type === 'session.update') {
          sessionUpdate.resolve(event);
          socket.send(JSON.stringify({ type: 'session.updated' }));
        }
      });
    });
    let factoryCalls = 0;
    const provider = new OpenAiMeetingRealtimeProvider({
      environment: {},
      webSocketFactory: () => {
        factoryCalls += 1;
        return new WebSocket(url);
      },
    });
    const collector = eventCollector();
    try {
      const session = await within(provider.connect({
        mode: 'bidi',
        agentId: 'main',
        config: { apiKey: 'test-key' },
        events: collector.events,
      }));
      const update = await within(sessionUpdate.promise);
      const audio = (update.session as Record<string, unknown>).audio as Record<string, unknown>;
      const input = audio.input as Record<string, unknown>;
      expect(input.turn_detection).toMatchObject({ create_response: true, interrupt_response: true });
      await session.close();
      await expect(provider.connect({
        mode: 'bidi',
        agentId: 'main',
        config: { apiKey: 'test-key', connectTimeoutMs: 1 },
        events: collector.events,
      })).rejects.toThrow('configuration is invalid');
      expect(factoryCalls).toBe(1);
    } finally {
      await closeServer(server);
    }
  });

  it('delegates bidi tool calls and suppresses late consultations after interruption', async () => {
    const { server, url } = await localServer();
    const received: Array<Record<string, unknown>> = [];
    const connected = deferred<WebSocket>();
    const consultations: Array<{
      readonly question: string;
      readonly signal: AbortSignal;
    }> = [];
    const secondConsult = deferred<{ text: string }>();
    server.on('connection', (socket) => {
      connected.resolve(socket);
      socket.on('message', (raw) => {
        const event = JSON.parse(raw.toString()) as Record<string, unknown>;
        received.push(event);
        if (event.type === 'session.update') socket.send(JSON.stringify({ type: 'session.updated' }));
      });
    });
    const provider = new OpenAiMeetingRealtimeProvider({
      environment: {},
      webSocketFactory: () => new WebSocket(url),
    });
    const collector = eventCollector();
    try {
      const session = await within(provider.connect({
        mode: 'bidi',
        agentId: 'main',
        config: { apiKey: 'test-key' },
        events: collector.events,
        consultAgent: async (request) => {
          consultations.push(request);
          return consultations.length === 1
            ? { text: 'Canonical delegated answer' }
            : await secondConsult.promise;
        },
      }));
      await within(waitFor(() => received.some((event) => event.type === 'session.update')));
      const configured = received.find((event) => event.type === 'session.update')?.session as Record<string, unknown>;
      expect(configured.tools).toEqual([expect.objectContaining({ name: 'zavorth_agent_consult' })]);
      const socket = await within(connected.promise);
      socket.send(JSON.stringify({
        type: 'response.function_call_arguments.done',
        call_id: 'call-1',
        name: 'zavorth_agent_consult',
        arguments: JSON.stringify({ question: 'Delegate this question' }),
      }));
      await within(waitFor(() => received.some((event) => event.type === 'conversation.item.create')));
      const output = received.find((event) => event.type === 'conversation.item.create')?.item as Record<string, unknown>;
      expect(output).toMatchObject({ call_id: 'call-1' });
      expect(JSON.parse(String(output.output))).toEqual({ text: 'Canonical delegated answer' });

      socket.send(JSON.stringify({
        type: 'response.function_call_arguments.done',
        call_id: 'call-2',
        name: 'zavorth_agent_consult',
        arguments: JSON.stringify({ question: 'Cancel this question' }),
      }));
      await within(waitFor(() => consultations.length === 2));
      socket.send(JSON.stringify({ type: 'input_audio_buffer.speech_started' }));
      await within(waitFor(() => consultations[1]?.signal.aborted === true));
      secondConsult.resolve({ text: 'Late answer' });
      await new Promise<void>((resolve) => setTimeout(resolve, 20));
      expect(received.filter((event) => event.type === 'conversation.item.create')).toHaveLength(1);
      await session.close();
    } finally {
      await closeServer(server);
    }
  });

  it('fences interrupted response audio until a new response generation', async () => {
    const { server, url } = await localServer();
    const connected = deferred<WebSocket>();
    server.on('connection', (socket) => {
      connected.resolve(socket);
      socket.on('message', (raw) => {
        const event = JSON.parse(raw.toString()) as Record<string, unknown>;
        if (event.type === 'session.update') socket.send(JSON.stringify({ type: 'session.updated' }));
      });
    });
    const provider = new OpenAiMeetingRealtimeProvider({
      environment: {},
      webSocketFactory: () => new WebSocket(url),
    });
    const collector = eventCollector();
    const audio = (value: number) => Buffer.from([value, 0]).toString('base64');
    try {
      const session = await within(provider.connect({
        mode: 'bidi',
        agentId: 'main',
        config: { apiKey: 'test-key' },
        events: collector.events,
      }));
      const socket = await within(connected.promise);
      socket.send(JSON.stringify({ type: 'response.created', response: { id: 'response-old' } }));
      socket.send(JSON.stringify({ type: 'response.output_audio.delta', response_id: 'response-old', delta: audio(1) }));
      await within(waitFor(() => collector.audio.length === 1));

      socket.send(JSON.stringify({ type: 'input_audio_buffer.speech_started' }));
      socket.send(JSON.stringify({ type: 'response.output_audio.delta', response_id: 'response-old', delta: audio(2) }));
      socket.send(JSON.stringify({ type: 'response.output_audio.delta', delta: audio(3) }));
      socket.send(JSON.stringify({ type: 'response.created', response: { id: 'response-new' } }));
      socket.send(JSON.stringify({ type: 'response.done', response: { id: 'response-old', status: 'cancelled' } }));
      socket.send(JSON.stringify({ type: 'response.output_audio.delta', response_id: 'response-new', delta: audio(4) }));
      await within(waitFor(() => collector.audio.length === 2 && collector.clears === 1));

      expect(collector.audio.map((chunk) => chunk[0])).toEqual([1, 4]);
      await session.close();
    } finally {
      await closeServer(server);
    }
  });

  it('reads credentials without exposing them in readiness state', () => {
    const fromEnvironment = new OpenAiMeetingRealtimeProvider({ environment: { OPENAI_API_KEY: 'environment-key' } });
    expect(fromEnvironment.hasCredentials({})).toBe(true);
    expect(fromEnvironment.hasCredentials({ apiKey: 'explicit-key' })).toBe(true);
    expect(new OpenAiMeetingRealtimeProvider({ environment: {} }).hasCredentials({})).toBe(false);
    expect(fromEnvironment.validateConfig({ model: '' })).toContain('configuration is invalid');
    expect(fromEnvironment.validateConfig({ model: 'gpt-realtime' })).toBeUndefined();
  });
});

async function within<T>(promise: Promise<T>): Promise<T> {
  let timeout: NodeJS.Timeout | undefined;
  try {
    return await Promise.race([
      promise,
      new Promise<T>((_, reject) => {
        timeout = setTimeout(() => reject(new Error('Timed out waiting for realtime protocol evidence.')), 3_000);
      }),
    ]);
  } finally {
    if (timeout) clearTimeout(timeout);
  }
}

async function waitFor(predicate: () => boolean): Promise<void> {
  const deadline = Date.now() + 2_000;
  while (!predicate()) {
    if (Date.now() >= deadline) throw new Error('Realtime event assertions did not become true.');
    await new Promise<void>((resolve) => setTimeout(resolve, 5));
  }
}
