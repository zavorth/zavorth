import {
  getVoiceDuplexEventListenerCount,
  publishToSession,
  resetVoiceDuplexEventBusForTests,
} from '../../../../../../src/domain/channels/voice/VoiceDuplexEventBus.js';
import {
  VOICE_DUPLEX_CONTRACT_VERSION,
  type VoiceDuplexAgentHandler,
  type VoiceDuplexSessionSnapshot,
  type VoiceRealtimeDuplexSessionService,
} from '../../../../../../src/domain/channels/voice/VoiceRealtimeDuplexSession.js';
import type { VoiceMediaStreamDuplexService } from '../../../../../../src/domain/channels/voice/VoiceMediaStreamDuplex.js';
import { pcmInt16ToWav } from '../../../../../../src/domain/channels/voice/VoicePcmWav.js';
import { createTwilioEngineVoicePort } from '../../../../../../src/domain/channels/infrastructure/plugins/twilio/TwilioEngineVoicePort.js';
import {
  TwilioMediaStreamService,
} from '../../../../../../src/domain/channels/infrastructure/plugins/twilio/TwilioMediaStreamService.js';
import type {
  TwilioVoiceDuplexHandle,
  TwilioVoiceDuplexPort,
} from '../../../../../../src/domain/channels/infrastructure/plugins/twilio/TwilioVoiceDuplexPort.js';
import {
  extractPcm16Mono8kFromWav,
  mulawDecodeBuffer,
} from '../../../../../../src/domain/channels/infrastructure/plugins/twilio/twilioAudio.js';

/**
 * The engine-port composition: the mode where the composition root injects a
 * duplex agent handler and the shipped port binds the call to the shared
 * voice engine (the desktop duplex singletons), instead of the governed
 * approval-spine path. Both modes must transport real audio.
 */

function buildSnapshot(overrides: Partial<VoiceDuplexSessionSnapshot> = {}): VoiceDuplexSessionSnapshot {
  return {
    version: VOICE_DUPLEX_CONTRACT_VERSION,
    sessionId: 'duplex-1',
    phase: 'speaking',
    surface: 'twilio',
    createdAt: '2026-10-28T12:00:00.000Z',
    updatedAt: '2026-10-28T12:00:00.000Z',
    turnCount: 1,
    lastTranscript: 'hello',
    lastAgentText: 'hi',
    lastError: null,
    ttsEnabled: true,
    bargeInSupported: true,
    lastTtsAudio: null,
    experienceSessionId: null,
    workspace: null,
    ...overrides,
  };
}

function pcm16Buffer(sampleCount: number, value: number): Buffer {
  const samples = new Int16Array(sampleCount).fill(value);
  return Buffer.from(samples.buffer, samples.byteOffset, samples.byteLength);
}

function startFrame(streamSid: string, callSid: string): string {
  return JSON.stringify({
    event: 'start',
    start: { streamSid, callSid, tracks: ['inbound'] },
  });
}

function mediaFrame(streamSid: string, mulaw: Buffer): string {
  return JSON.stringify({
    event: 'media',
    streamSid,
    media: { payload: mulaw.toString('base64') },
  });
}

beforeEach(() => {
  resetVoiceDuplexEventBusForTests();
});

afterEach(() => {
  resetVoiceDuplexEventBusForTests();
});

describe('TwilioEngineVoicePort — the shipped bridge to the duplex engine', () => {
  function createPort() {
    const agentHandler: VoiceDuplexAgentHandler = jest.fn(async () => ({ replyText: 'engine reply' }));
    const duplex = {
      start: jest.fn(() => buildSnapshot()),
      end: jest.fn(),
    };
    const media = {
      ingestAudioChunk: jest.fn(async () => ({ ok: true })),
    };
    const port = createTwilioEngineVoicePort({
      duplex: duplex as unknown as VoiceRealtimeDuplexSessionService,
      media: media as unknown as VoiceMediaStreamDuplexService,
      agentHandler,
    });
    return { port, duplex, media, agentHandler };
  }

  it('opens a real engine session owned by the caller and keeps the supplied agent handler', async () => {
    const { port, duplex, agentHandler } = createPort();
    const handle = await port.openSession({
      callSid: 'CA1',
      from: '+15550002222',
      to: '+15550001111',
      onReplyPcm16: jest.fn(),
    });

    expect(handle?.duplexSessionId).toBe('duplex-1');
    expect(duplex.start).toHaveBeenCalledWith(expect.objectContaining({
      surface: 'twilio',
      ownerUserId: '+15550002222',
      agentHandler,
    }));
    expect(getVoiceDuplexEventListenerCount('duplex-1')).toBe(1);
  });

  it('feeds caller PCM16 to the engine as an 8 kHz WAV and returns engine TTS audio as PCM16', async () => {
    const { port, media } = createPort();
    const onReplyPcm16 = jest.fn();
    const handle = await port.openSession({
      callSid: 'CA1',
      from: '+15550002222',
      to: '+15550001111',
      onReplyPcm16,
    });
    if (!handle) {
      throw new Error('the engine port must open a handle');
    }

    const callerPcm = pcm16Buffer(160, 1200);
    await handle.ingestPcm16Chunk(callerPcm);

    expect(media.ingestAudioChunk).toHaveBeenCalledWith(expect.objectContaining({
      sessionId: 'duplex-1',
      mimeType: 'audio/wav',
      fileName: 'twilio-call.wav',
    }));
    const ingestInput = media.ingestAudioChunk.mock.calls[0][0] as { audioBase64: string };
    const decodedCaller = extractPcm16Mono8kFromWav(Buffer.from(ingestInput.audioBase64, 'base64'));
    expect(decodedCaller).not.toBeNull();
    expect(Array.from(decodedCaller as Int16Array)).toEqual(Array.from(new Int16Array(callerPcm.buffer, callerPcm.byteOffset, 160)));

    const replyPcm = pcm16Buffer(160, 900);
    const replyWav = pcmInt16ToWav(new Int16Array(replyPcm.buffer, replyPcm.byteOffset, 160), { sampleRate: 8000 });
    publishToSession(buildSnapshot({
      lastTtsAudio: {
        mimeType: 'audio/wav',
        audioBase64: replyWav.toString('base64'),
      },
    }));

    expect(onReplyPcm16).toHaveBeenCalledTimes(1);
    const delivered = onReplyPcm16.mock.calls[0][0] as Buffer;
    expect(Array.from(new Int16Array(delivered.buffer, delivered.byteOffset, delivered.byteLength / 2)))
      .toEqual(Array.from(new Int16Array(replyPcm.buffer, replyPcm.byteOffset, 160)));
  });

  it('refuses engine TTS that is not linear PCM16 WAV instead of guessing a format', async () => {
    const { port } = createPort();
    const onReplyPcm16 = jest.fn();
    await port.openSession({
      callSid: 'CA1',
      from: '+15550002222',
      to: '+15550001111',
      onReplyPcm16,
    });

    publishToSession(buildSnapshot({
      lastTtsAudio: { mimeType: 'audio/mpeg', audioBase64: Buffer.from('mp3').toString('base64') },
    }));
    expect(onReplyPcm16).not.toHaveBeenCalled();
  });

  it('unsubscribes from the engine bus and ends the duplex session on hang-up', async () => {
    const { port, duplex } = createPort();
    const onReplyPcm16 = jest.fn();
    const handle = await port.openSession({
      callSid: 'CA1',
      from: '+15550002222',
      to: '+15550001111',
      onReplyPcm16,
    });
    if (!handle) {
      throw new Error('the engine port must open a handle');
    }

    await handle.end();

    expect(duplex.end).toHaveBeenCalledWith('duplex-1');
    expect(getVoiceDuplexEventListenerCount('duplex-1')).toBe(0);
    publishToSession(buildSnapshot({
      lastTtsAudio: { mimeType: 'audio/wav', audioBase64: Buffer.alloc(0).toString('base64') },
    }));
    expect(onReplyPcm16).not.toHaveBeenCalled();
  });
});

describe('TwilioMediaStreamService — the engine-port transport path', () => {
  function createService() {
    const sent: string[] = [];
    const ingested: Buffer[] = [];
    const end = jest.fn(async () => undefined);
    const handle: TwilioVoiceDuplexHandle = {
      duplexSessionId: 'duplex-1',
      ingestPcm16Chunk: jest.fn(async (pcm16Le: Buffer) => {
        ingested.push(Buffer.from(pcm16Le));
      }),
      end,
    };
    let opened: Parameters<TwilioVoiceDuplexPort['openSession']>[0] | null = null;
    const port: TwilioVoiceDuplexPort = {
      openSession: jest.fn(async (input) => {
        opened = input;
        return handle;
      }),
    };
    const service = new TwilioMediaStreamService({
      voicePort: port,
      gracePeriodMs: 60_000,
      now: () => 0,
    });
    return { service, port, handle, end, sent, ingested, getOpened: () => opened };
  }

  it('binds the start frame to the caller recorded by the answer webhook', async () => {
    const { service, port, sent } = createService();
    service.recordCallContext('CA1', { from: '+15550002222', to: '+15550001111' });
    const connection = service.openConnection((text) => sent.push(text));

    await connection.handleText(startFrame('MZ1', 'CA1'));

    expect(port.openSession).toHaveBeenCalledWith(expect.objectContaining({
      callSid: 'CA1',
      from: '+15550002222',
      to: '+15550001111',
    }));
    expect(service.sessions.get('CA1')?.snapshot).toEqual(expect.objectContaining({
      voiceWired: true,
      duplexSessionId: 'duplex-1',
      phase: 'streaming',
    }));
  });

  it('ingests 500 ms PCM16 windows, delivers reply audio as 20 ms μ-law frames, and ends on finalize', async () => {
    const { service, handle, sent, ingested, getOpened } = createService();
    service.recordCallContext('CA1', { from: '+15550002222', to: '+15550001111' });
    const connection = service.openConnection((text) => sent.push(text));
    await connection.handleText(startFrame('MZ1', 'CA1'));

    const inboundMulaw = Buffer.alloc(8000, 0xff);
    await connection.handleText(mediaFrame('MZ1', inboundMulaw));

    expect(handle.ingestPcm16Chunk).toHaveBeenCalledTimes(2);
    expect(Buffer.concat(ingested).equals(mulawDecodeBuffer(inboundMulaw))).toBe(true);

    const opened = getOpened();
    if (!opened) {
      throw new Error('the stream must open the voice port');
    }
    opened.onReplyPcm16(pcm16Buffer(320, 1200));

    const frames = sent.map((frame) => JSON.parse(frame) as { event: string; streamSid: string });
    expect(frames).toHaveLength(2);
    expect(frames.every((frame) => frame.event === 'media' && frame.streamSid === 'MZ1')).toBe(true);

    await connection.handleText(JSON.stringify({ event: 'stop', stop: { callSid: 'CA1' } }));
    expect(service.sessions.get('CA1')?.phase).toBe('grace');

    await service.finalizeAll();
    expect(handle.end).toHaveBeenCalledTimes(1);
    expect(handle.ingestPcm16Chunk).toHaveBeenCalledTimes(2);
    expect(service.sessions.size).toBe(0);  });

  it('stays honest without a voice port: accounting only, no fabricated turns or audio', async () => {
    const sent: string[] = [];
    const service = new TwilioMediaStreamService({ gracePeriodMs: 60_000, now: () => 0 });
    const connection = service.openConnection((text) => sent.push(text));

    await connection.handleText(startFrame('MZ1', 'CA1'));
    expect(service.sessions.get('CA1')?.snapshot.voiceWired).toBe(false);

    await connection.handleText(mediaFrame('MZ1', Buffer.alloc(160, 0xff)));
    expect(sent).toHaveLength(0);
    expect(connection.ignoredFrameCount).toBe(0);
  });
});
