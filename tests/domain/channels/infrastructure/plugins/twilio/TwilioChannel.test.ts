import { createHmac } from 'node:crypto';
import {
  computeTwilioSignature,
  constantTimeStringsEqual,
  validateTwilioSignature,
} from '../../../../../../src/domain/channels/infrastructure/plugins/twilio/twilioSignature.js';
import { buildConnectStreamTwiml, buildRejectTwiml } from '../../../../../../src/domain/channels/infrastructure/plugins/twilio/twilioTwiml.js';
import {
  encodeTwilioClearFrame,
  encodeTwilioMarkFrame,
  encodeTwilioMediaFrame,
  parseTwilioMediaStreamFrame,
} from '../../../../../../src/domain/channels/infrastructure/plugins/twilio/twilioMediaStreamProtocol.js';
import {
  TWILIO_MEDIA_FRAME_BYTES,
  chunkMulawFrames,
  isSilentPcm16,
  mulawDecodeBuffer,
  mulawDecodeSample,
  mulawEncodeBuffer,
  mulawEncodeSample,
} from '../../../../../../src/domain/channels/infrastructure/plugins/twilio/twilioAudio.js';
import {
  TWILIO_DEFAULT_GRACE_PERIOD_MS,
  TWILIO_MAX_GRACE_PERIOD_MS,
  readTwilioEnvironment,
} from '../../../../../../src/domain/channels/infrastructure/plugins/twilio/twilioEnvironmentConfig.js';
import {
  TwilioCallSession,
  type TwilioCallClock,
  type TwilioMediaStreamSocket,
} from '../../../../../../src/domain/channels/infrastructure/plugins/twilio/TwilioCallSession.js';
import { TwilioGateway } from '../../../../../../src/domain/channels/infrastructure/plugins/twilio/TwilioGateway.js';
import { getChannelPluginRegistry } from '../../../../../../src/domain/channels/infrastructure/gateway/ChannelPluginRegistry.js';
import { getChannelSetupGuidanceRegistry } from '../../../../../../src/domain/channels/application/setup-guidance/ChannelSetupGuidanceRegistry.js';
import { pcmInt16ToWav } from '../../../../../../src/domain/channels/voice/VoicePcmWav.js';
import { VOICE_TTS_SYNTH_VERSION } from '../../../../../../src/domain/channels/voice/VoiceTtsSynthesizeService.js';

const CONFIGURED_ENV = {
  TWILIO_ACCOUNT_SID: 'AC_test_sid',
  TWILIO_AUTH_TOKEN: 'test-auth-token',
  TWILIO_PHONE_NUMBER: '+15550001111',
} as unknown as NodeJS.ProcessEnv;

/** The documented Twilio canonical string, computed independently here. */
function documentedSignature(authToken: string, url: string, params: Record<string, string>): string {
  const canonical = Object.keys(params)
    .sort()
    .reduce((payload, key) => payload + key + params[key], url);
  return createHmac('sha1', authToken).update(canonical, 'utf8').digest('base64');
}

function createClock() {
  const timers: Array<{ delayMs: number; callback: () => void; cancelled: boolean }> = [];
  const clock: TwilioCallClock = {
    now: () => 0,
    schedule: (delayMs, callback) => {
      const timer = { delayMs, callback, cancelled: false };
      timers.push(timer);
      return {
        cancel: () => {
          timer.cancelled = true;
        },
      };
    },
  };
  return {
    clock,
    timers,
    fire(): void {
      const active = timers.filter((timer) => !timer.cancelled);
      const next = active[active.length - 1];
      next.callback();
    },
  };
}

function createSocket() {
  return { send: jest.fn(), close: jest.fn() } satisfies TwilioMediaStreamSocket;
}

describe('Twilio signature validation', () => {
  const url = 'https://agent.example.com/api/webhooks/twilio/voice';
  const params = { CallSid: 'CA123', From: '+15550002222', To: '+15550001111', CallStatus: 'ringing' };

  it('accepts the signature Twilio documents for the same canonical string', () => {
    const signature = documentedSignature('test-auth-token', url, params);
    expect(computeTwilioSignature('test-auth-token', url, params)).toBe(signature);
    expect(validateTwilioSignature({ authToken: 'test-auth-token', requestUrl: url, params, signature }))
      .toBe(true);
  });

  it('is independent of POST parameter order', () => {
    const ordered = computeTwilioSignature('token', url, { A: '1', B: '2' });
    const reversed = computeTwilioSignature('token', url, { B: '2', A: '1' });
    expect(ordered).toBe(reversed);
  });

  it('rejects a tampered parameter, a wrong token and a missing header', () => {
    const signature = documentedSignature('test-auth-token', url, params);
    expect(validateTwilioSignature({
      authToken: 'test-auth-token',
      requestUrl: url,
      params: { ...params, From: '+15559999999' },
      signature,
    })).toBe(false);
    expect(validateTwilioSignature({ authToken: 'other-token', requestUrl: url, params, signature })).toBe(false);
    expect(validateTwilioSignature({ authToken: 'test-auth-token', requestUrl: url, params, signature: null }))
      .toBe(false);
  });

  it('compares in constant time without throwing on length mismatch', () => {
    expect(constantTimeStringsEqual('abc', 'abc')).toBe(true);
    expect(constantTimeStringsEqual('abc', 'abcd')).toBe(false);
    expect(constantTimeStringsEqual('abc', 'abd')).toBe(false);
  });
});

describe('Twilio TwiML', () => {
  it('bridges an admitted caller into the duplex media stream', () => {
    const twiml = buildConnectStreamTwiml('wss://agent.example.com/channels/twilio/media');
    expect(twiml).toContain('<Connect><Stream url="wss://agent.example.com/channels/twilio/media" /></Connect>');
  });

  it('escapes XML metacharacters in the stream URL', () => {
    const twiml = buildConnectStreamTwiml('wss://host/media?a=1&b="2"');
    expect(twiml).toContain('a=1\u0026amp;b=\u0026quot;2\u0026quot;');
    expect(twiml).not.toContain('&b=');
  });

  it('refuses a call without bridging it', () => {
    expect(buildRejectTwiml()).toContain('<Reject />');
    expect(buildRejectTwiml()).not.toContain('<Connect>');
  });
});

describe('Twilio media stream protocol', () => {
  it('parses every inbound event Twilio sends', () => {
    expect(parseTwilioMediaStreamFrame(JSON.stringify({ event: 'connected', protocol: 'Call', version: '1' })))
      .toEqual(expect.objectContaining({ event: 'connected' }));
    expect(parseTwilioMediaStreamFrame(JSON.stringify({
      event: 'start',
      start: { streamSid: 'MZ1', callSid: 'CA1', tracks: ['inbound'] },
    }))).toEqual(expect.objectContaining({ event: 'start' }));
    expect(parseTwilioMediaStreamFrame(JSON.stringify({
      event: 'media',
      streamSid: 'MZ1',
      media: { payload: 'AAAA', track: 'inbound', timestamp: '10' },
    }))).toEqual(expect.objectContaining({ event: 'media' }));
    expect(parseTwilioMediaStreamFrame(JSON.stringify({ event: 'stop', stop: { callSid: 'CA1' } })))
      .toEqual(expect.objectContaining({ event: 'stop' }));
    expect(parseTwilioMediaStreamFrame(JSON.stringify({ event: 'mark', streamSid: 'MZ1', mark: { name: 'done' } })))
      .toEqual(expect.objectContaining({ event: 'mark' }));
  });

  it('refuses malformed and unknown frames instead of guessing', () => {
    expect(parseTwilioMediaStreamFrame('not json')).toBeNull();
    expect(parseTwilioMediaStreamFrame('[]')).toBeNull();
    expect(parseTwilioMediaStreamFrame(JSON.stringify({ event: 'dtmf', digit: '1' }))).toBeNull();
    expect(parseTwilioMediaStreamFrame(JSON.stringify({ event: 'media', streamSid: '', media: { payload: 'x' } })))
      .toBeNull();
  });

  it('encodes outbound media, mark and clear frames that the parser reads back', () => {
    const media = encodeTwilioMediaFrame('MZ1', 'AAAA');
    expect(parseTwilioMediaStreamFrame(media)).toEqual({
      event: 'media',
      streamSid: 'MZ1',
      media: { payload: 'AAAA' },
    });
    expect(parseTwilioMediaStreamFrame(encodeTwilioMarkFrame('MZ1', 'reply-1')))
      .toEqual({ event: 'mark', streamSid: 'MZ1', mark: { name: 'reply-1' } });
    expect(JSON.parse(encodeTwilioClearFrame('MZ1'))).toEqual({ event: 'clear', streamSid: 'MZ1' });
  });
});

describe('Twilio wire audio', () => {
  it('round-trips PCM16 through μ-law within the codec quantization', () => {
    for (const sample of [0, 1, -1, 1000, -1000, 20000, -20000]) {
      const decoded = mulawDecodeSample(mulawEncodeSample(sample));
      expect(Math.abs(decoded - sample)).toBeLessThanOrEqual(Math.max(64, Math.abs(sample) * 0.06));
    }
  });

  it('saturates instead of wrapping at the codec ceiling', () => {
    expect(mulawDecodeSample(mulawEncodeSample(32767))).toBeGreaterThan(20000);
    expect(mulawDecodeSample(mulawEncodeSample(-32768))).toBeLessThan(-20000);
  });

  it('decodes and encodes whole buffers symmetrically in shape', () => {
    const payload = Buffer.from([0xff, 0x7f, 0x00, 0x80]);
    const pcm = mulawDecodeBuffer(payload);
    expect(pcm.length).toBe(payload.length * 2);
    expect(mulawEncodeBuffer(pcm).length).toBe(payload.length);
  });

  it('detects silence and chunks frames at the 20 ms media-frame boundary', () => {
    expect(isSilentPcm16(Buffer.alloc(320))).toBe(true);
    const nonSilent = Buffer.alloc(320);
    nonSilent.writeInt16LE(1200, 0);
    expect(isSilentPcm16(nonSilent)).toBe(false);

    const frames = chunkMulawFrames(Buffer.alloc(TWILIO_MEDIA_FRAME_BYTES * 2 + 40));
    expect(frames).toHaveLength(3);
    expect(frames[0].length).toBe(TWILIO_MEDIA_FRAME_BYTES);
    expect(frames[2].length).toBe(40);
  });
});

describe('Twilio environment configuration', () => {
  it('reports unconfigured honestly when a required variable is missing', () => {
    expect(readTwilioEnvironment({ TWILIO_ACCOUNT_SID: 'AC1' } as unknown as NodeJS.ProcessEnv)).toBeNull();
    expect(readTwilioEnvironment({} as NodeJS.ProcessEnv)).toBeNull();
  });

  it('reads the three required variables and applies the default grace period', () => {
    const config = readTwilioEnvironment(CONFIGURED_ENV);
    expect(config).toEqual(expect.objectContaining({
      accountSid: 'AC_test_sid',
      authToken: 'test-auth-token',
      phoneNumber: '+15550001111',
      mediaStreamPublicHost: null,
      gracePeriodMs: TWILIO_DEFAULT_GRACE_PERIOD_MS,
    }));
  });

  it('clamps the grace period to its documented ceiling', () => {
    const config = readTwilioEnvironment({
      ...CONFIGURED_ENV,
      TWILIO_GRACE_PERIOD_MS: String(TWILIO_MAX_GRACE_PERIOD_MS * 10),
    } as unknown as NodeJS.ProcessEnv);
    expect(config?.gracePeriodMs).toBe(TWILIO_MAX_GRACE_PERIOD_MS);
  });
});

describe('TwilioCallSession — a phone call as a governed session', () => {
  function createSession() {
    const spine = { routeCallUtterance: jest.fn(async () => true) };
    const duplex = { start: jest.fn(() => ({ sessionId: 'duplex-1' })), end: jest.fn() };
    const media = { ingestAudioChunk: jest.fn(async () => undefined) };
    const wav = pcmInt16ToWav(new Int16Array(160).fill(1200), { sampleRate: 8000 });
    const tts = {
      synthesize: jest.fn(async () => ({
        version: VOICE_TTS_SYNTH_VERSION,
        ok: true as const,
        provider: 'test',
        voiceId: null,
        mimeType: 'audio/wav',
        audioBase64: wav.toString('base64'),
        chars: 5,
        latencyMs: 1,
        fileName: 'reply.wav',
      })),
    };
    const clock = createClock();
    const socket = createSocket();
    const session = new TwilioCallSession({
      callSid: 'CA1',
      from: '+15550002222',
      to: '+15550001111',
      spine,
      duplex: duplex as never,
      media: media as never,
      tts,
      clock: clock.clock,
      gracePeriodMs: 30000,
      mediaWindowSamples: 160,
      onFinalize: jest.fn(),
    });
    return { session, spine, duplex, media, tts, clock, socket };
  }

  it('starts the duplex voice session on the first stream connect', () => {
    const { session, duplex, socket } = createSession();
    expect(session.startOrAdoptStream('MZ1', socket)).toEqual({ ok: true });
    expect(duplex.start).toHaveBeenCalledWith(expect.objectContaining({ surface: 'twilio' }));
    expect(session.currentPhase).toBe('active');
    expect(session.snapshot()).toEqual(expect.objectContaining({
      connected: true,
      streamSid: 'MZ1',
      duplexSessionId: 'duplex-1',
    }));
  });

  it('routes every recognized utterance through the shared approval spine', async () => {
    const { session, spine, duplex, socket } = createSession();
    session.startOrAdoptStream('MZ1', socket);

    const startOptions = duplex.start.mock.calls[0][0] as { agentHandler: (input: { agentText: string }) => Promise<{ replyText: string }> };
    const result = await startOptions.agentHandler({ agentText: 'book a table for two' });

    expect(spine.routeCallUtterance).toHaveBeenCalledWith({
      callSid: 'CA1',
      from: '+15550002222',
      to: '+15550001111',
      text: 'book a table for two',
    });
    // The spoken reply travels through the delivery law, never double-spoken.
    expect(result).toEqual({ replyText: '' });
  });

  it('ingests inbound audio windows into the duplex engine', async () => {
    const { session, media, socket } = createSession();
    session.startOrAdoptStream('MZ1', socket);

    // 160 μ-law bytes of silence → one 8 kHz window (silence tick).
    await session.ingestInboundMedia(Buffer.alloc(160, 0xff).toString('base64'));
    expect(media.ingestAudioChunk).toHaveBeenCalledWith(expect.objectContaining({
      sessionId: 'duplex-1',
      audioBase64: '',
      endOfUtterance: false,
    }));
    expect(session.snapshot().silenceWindowsIngested).toBe(1);
  });

  it('keeps the session alive in a grace window and finalizes only when it expires', async () => {
    const { session, socket, clock } = createSession();
    session.startOrAdoptStream('MZ1', socket);

    await session.streamDropped();
    expect(session.currentPhase).toBe('grace');
    expect(session.snapshot().connected).toBe(false);
    expect(clock.timers).toHaveLength(1);
    expect(clock.timers[0].delayMs).toBe(30000);

    clock.fire();
    expect(session.currentPhase).toBe('finalized');
  });

  it('re-adopts the surviving duplex session when the stream reconnects inside the window', async () => {
    const { session, duplex, socket, clock } = createSession();
    session.startOrAdoptStream('MZ1', socket);
    await session.streamDropped();

    const reconnected = createSocket();
    expect(session.startOrAdoptStream('MZ2', reconnected)).toEqual({ ok: true });
    expect(session.currentPhase).toBe('active');
    expect(clock.timers[0].cancelled).toBe(true);
    expect(duplex.start).toHaveBeenCalledTimes(1);
    expect(session.snapshot().streamSid).toBe('MZ2');
  });

  it('speaks a reply as μ-law frames followed by a playback mark', async () => {
    const { session, socket } = createSession();
    session.startOrAdoptStream('MZ1', socket);

    const result = await session.speakReply('your table is booked');

    expect(result.ok).toBe(true);
    const sent = socket.send.mock.calls.map((call) => JSON.parse(call[0] as string));
    expect(sent.filter((frame) => frame.event === 'media')).not.toHaveLength(0);
    expect(sent.filter((frame) => frame.event === 'media').every((frame) => frame.streamSid === 'MZ1')).toBe(true);
    expect(sent[sent.length - 1]).toEqual({
      event: 'mark',
      streamSid: 'MZ1',
      mark: { name: 'twilio-reply-1' },
    });
  });

  it('refuses to speak when the call is not connected', async () => {
    const { session, socket } = createSession();
    session.startOrAdoptStream('MZ1', socket);
    await session.streamDropped();

    const result = await session.speakReply('hello');
    expect(result).toEqual({ ok: false, reason: 'call stream is not connected' });
  });
});

describe('TwilioGateway — the governed answer webhook', () => {
  it('reports unconfigured honestly instead of pretending to answer', async () => {
    const gateway = new TwilioGateway({ environment: {} } as never);
    const result = await gateway.handleVoiceWebhook({
      requestUrl: 'https://agent.example.com/api/webhooks/twilio/voice',
      signature: 'irrelevant',
      params: {},
    });
    expect(result).toEqual(expect.objectContaining({ status: 503, admitted: false, twiml: null }));
    expect(gateway.resolveConfigured()).toBe(false);
  });

  it('refuses a caller whose X-Twilio-Signature does not validate', async () => {
    const gateway = new TwilioGateway({ environment: CONFIGURED_ENV } as never);
    const result = await gateway.handleVoiceWebhook({
      requestUrl: 'https://agent.example.com/api/webhooks/twilio/voice',
      signature: 'deadbeef',
      params: { CallSid: 'CA1', From: '+15550002222' },
    });
    expect(result).toEqual(expect.objectContaining({ status: 403, admitted: false, twiml: null }));
  });

  it('requires CallSid and From even with a valid signature', async () => {
    const gateway = new TwilioGateway({ environment: CONFIGURED_ENV } as never);
    const url = 'https://agent.example.com/api/webhooks/twilio/voice';
    const params = { From: '+15550002222' };
    const result = await gateway.handleVoiceWebhook({
      requestUrl: url,
      signature: documentedSignature('test-auth-token', url, params),
      params,
    });
    expect(result).toEqual(expect.objectContaining({ status: 400, admitted: false }));
  });

  it('rejects an unadmitted caller without bridging the call', async () => {
    const gateway = new TwilioGateway({ environment: CONFIGURED_ENV } as never);
    const url = 'https://agent.example.com/api/webhooks/twilio/voice';
    const params = { CallSid: 'CA1', From: '+15550002222', To: '+15550001111' };
    const result = await gateway.handleVoiceWebhook({
      requestUrl: url,
      signature: documentedSignature('test-auth-token', url, params),
      params,
    });
    expect(result.admitted).toBe(false);
    expect(result.twiml).toBe(buildRejectTwiml());
    expect(result.reason).toContain('not admitted');
  });
});

describe('Twilio plugin registration', () => {
  it('registers the channel with a doctor and setup guidance', async () => {
    await import('../../../../../../src/domain/channels/infrastructure/plugins/twilio/registerChannelGateway.js');

    const registration = getChannelPluginRegistry().resolveChannelPlugin('twilio');
    expect(registration).not.toBeNull();
    expect(registration?.manifest.label).toBe('Twilio');

    const policy = getChannelPluginRegistry().resolveChannelRepairPolicy('twilio');
    expect(policy).not.toBeNull();
    const report = policy?.inspect();
    expect(['healthy', 'not_applicable', 'attention']).toContain(report?.status);
    expect(typeof report?.summary).toBe('string');

    expect(getChannelSetupGuidanceRegistry().has('twilio')).toBe(true);
  });
});
