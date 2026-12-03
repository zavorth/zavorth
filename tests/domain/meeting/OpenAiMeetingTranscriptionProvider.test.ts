import type { AddressInfo } from 'node:net';
import { expect, it } from '@jest/globals';
import WebSocket, { WebSocketServer } from 'ws';
import { OpenAiMeetingTranscriptionProvider } from '../../../src/adapters/providers/openai/OpenAiMeetingTranscriptionProvider.js';

it('streams PCM16 through a continuous transcription session', async () => {
  const server = new WebSocketServer({ host: '127.0.0.1', port: 0 });
  await new Promise<void>((resolve) => server.once('listening', resolve));
  const address = server.address() as AddressInfo;
  const transcripts: string[] = [];
  let speechStarts = 0;
  let appendedAudio = '';
  let sessionUpdate: Record<string, unknown> | undefined;
  let peer: WebSocket | undefined;
  server.on('connection', (socket) => {
    peer = socket;
    socket.on('message', (raw) => {
      const event = JSON.parse(raw.toString()) as Record<string, unknown>;
      if (event.type === 'session.update') {
        sessionUpdate = event;
        socket.send(JSON.stringify({ type: 'transcription_session.updated' }));
      }
      if (event.type === 'input_audio_buffer.append') appendedAudio = String(event.audio);
    });
  });
  const provider = new OpenAiMeetingTranscriptionProvider({
    environment: {},
    webSocketFactory: () => new WebSocket(`ws://127.0.0.1:${address.port}`),
  });

  try {
    const session = await provider.connect({
      config: { apiKey: 'test-key', transcriptionModel: 'test-transcriber', language: 'en' },
      events: {
        onTranscript: (text) => transcripts.push(text),
        onSpeechStart: () => {
          speechStarts += 1;
        },
        onError: (error) => {
          throw error;
        },
        onClose: (reason) => {
          throw new Error(reason);
        },
      },
    });
    const input = Buffer.from([1, 0, 2, 0]);
    session.sendInput(input);
    peer?.send(JSON.stringify({
      type: 'conversation.item.input_audio_transcription.completed',
      transcript: 'Participant turn',
    }));
    peer?.send(JSON.stringify({ type: 'input_audio_buffer.speech_started' }));
    await waitFor(() => appendedAudio === input.toString('base64') && transcripts.length === 1 && speechStarts === 1);

    expect(sessionUpdate?.session).toMatchObject({
      type: 'transcription',
      audio: {
        input: {
          format: { type: 'audio/pcm', rate: 24_000 },
          transcription: { model: 'test-transcriber', language: 'en' },
          turn_detection: { type: 'server_vad', silence_duration_ms: 800 },
        },
      },
    });
    expect(transcripts).toEqual(['Participant turn']);
    await session.close();
    expect(session.isConnected()).toBe(false);
  } finally {
    for (const client of server.clients) client.terminate();
    await new Promise<void>((resolve) => server.close(() => resolve()));
  }
});

async function waitFor(predicate: () => boolean): Promise<void> {
  const deadline = Date.now() + 2_000;
  while (!predicate()) {
    if (Date.now() >= deadline) throw new Error('Transcription protocol evidence did not arrive.');
    await new Promise<void>((resolve) => setTimeout(resolve, 5));
  }
}
