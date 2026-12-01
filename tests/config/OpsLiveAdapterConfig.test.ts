import path from 'node:path';
import { buildChannelConfig } from '../../src/shared/config/sections/channelConfig.js';

const OPS_ENV_KEYS = [
  'EMAIL_FROM',
  'SMTP_FROM',
  'ZAVORTH_SMTP_FROM',
  'EMAIL_IMAP_HOST',
  'IMAP_HOST',
  'EMAIL_IMAP_PORT',
  'IMAP_PORT',
  'EMAIL_IMAP_SECURE',
  'IMAP_SECURE',
  'EMAIL_IMAP_USER',
  'IMAP_USER',
  'EMAIL_IMAP_PASS',
  'IMAP_PASS',
  'EMAIL_SMTP_HOST',
  'SMTP_HOST',
  'EMAIL_SMTP_PORT',
  'SMTP_PORT',
  'EMAIL_SMTP_SECURE',
  'SMTP_SECURE',
  'EMAIL_SMTP_USER',
  'SMTP_USER',
  'EMAIL_SMTP_PASS',
  'SMTP_PASS',
  'STT_ENDPOINT_URL',
  'STT_PROVIDER',
  'STT_API_KEY',
  'STT_MODEL',
  'TTS_ENDPOINT_URL',
  'TTS_PROVIDER',
  'TTS_API_KEY',
  'TTS_MODEL',
  'TTS_VOICE_ID',
  'TTS_VOICE',
] as const;

describe('Ops live adapter configuration', () => {
  const originalEnv = new Map<string, string | undefined>();

  beforeEach(() => {
    for (const key of OPS_ENV_KEYS) {
      originalEnv.set(key, process.env[key]);
      delete process.env[key];
    }
  });

  afterEach(() => {
    for (const key of OPS_ENV_KEYS) {
      const value = originalEnv.get(key);
      if (value === undefined) delete process.env[key];
      else process.env[key] = value;
    }
    originalEnv.clear();
  });

  it('declares safe defaults and optional HTTP adapter settings', () => {
    const config = buildChannelConfig(path.resolve('C:/example/zavorth'));

    expect(config).toMatchObject({
      emailFrom: '',
      emailImapHost: '',
      emailImapPort: 993,
      emailImapSecure: true,
      emailImapUser: '',
      emailImapPass: '',
      emailSmtpSecure: false,
      sttEndpointUrl: '',
      sttProvider: '',
      sttApiKey: '',
      sttModel: '',
      ttsEndpointUrl: '',
      ttsProvider: '',
      ttsApiKey: '',
      ttsModel: '',
      ttsVoiceId: '',
    });
  });

  it('resolves canonical mail and HTTP speech settings, including credentials', () => {
    Object.assign(process.env, {
      EMAIL_FROM: 'operator@example.com',
      EMAIL_IMAP_HOST: 'imap.example.com',
      EMAIL_IMAP_PORT: '1993',
      EMAIL_IMAP_SECURE: 'false',
      EMAIL_IMAP_USER: 'reader@example.com',
      EMAIL_IMAP_PASS: 'imap-secret',
      EMAIL_SMTP_HOST: 'smtp.example.com',
      EMAIL_SMTP_PORT: '2465',
      EMAIL_SMTP_SECURE: 'true',
      EMAIL_SMTP_USER: 'sender@example.com',
      EMAIL_SMTP_PASS: 'smtp-secret',
      STT_ENDPOINT_URL: 'https://speech.example.com/transcribe',
      STT_PROVIDER: 'example-stt',
      STT_API_KEY: 'stt-secret',
      STT_MODEL: 'stt-model',
      TTS_ENDPOINT_URL: 'https://speech.example.com/synthesize',
      TTS_PROVIDER: 'example-tts',
      TTS_API_KEY: 'tts-secret',
      TTS_MODEL: 'tts-model',
      TTS_VOICE_ID: 'voice-id',
    });

    expect(buildChannelConfig(path.resolve('C:/example/zavorth'))).toMatchObject({
      emailFrom: 'operator@example.com',
      emailImapHost: 'imap.example.com',
      emailImapPort: 1993,
      emailImapSecure: false,
      emailImapUser: 'reader@example.com',
      emailImapPass: 'imap-secret',
      emailSmtpHost: 'smtp.example.com',
      emailSmtpPort: 2465,
      emailSmtpSecure: true,
      emailSmtpUser: 'sender@example.com',
      emailSmtpPass: 'smtp-secret',
      sttEndpointUrl: 'https://speech.example.com/transcribe',
      sttProvider: 'example-stt',
      sttApiKey: 'stt-secret',
      sttModel: 'stt-model',
      ttsEndpointUrl: 'https://speech.example.com/synthesize',
      ttsProvider: 'example-tts',
      ttsApiKey: 'tts-secret',
      ttsModel: 'tts-model',
      ttsVoiceId: 'voice-id',
    });
  });

  it('preserves established mail aliases and the shared TTS voice setting', () => {
    Object.assign(process.env, {
      IMAP_HOST: 'legacy-imap.example.com',
      IMAP_PORT: '2993',
      IMAP_SECURE: 'true',
      IMAP_USER: 'legacy-reader@example.com',
      IMAP_PASS: 'legacy-imap-secret',
      SMTP_HOST: 'legacy-smtp.example.com',
      SMTP_PORT: '2587',
      SMTP_SECURE: 'true',
      SMTP_USER: 'legacy-sender@example.com',
      SMTP_PASS: 'legacy-smtp-secret',
      ZAVORTH_SMTP_FROM: 'legacy-from@example.com',
      TTS_VOICE: 'shared-voice-id',
    });

    expect(buildChannelConfig(path.resolve('C:/example/zavorth'))).toMatchObject({
      emailFrom: 'legacy-from@example.com',
      emailImapHost: 'legacy-imap.example.com',
      emailImapPort: 2993,
      emailImapSecure: true,
      emailImapUser: 'legacy-reader@example.com',
      emailImapPass: 'legacy-imap-secret',
      emailSmtpHost: 'legacy-smtp.example.com',
      emailSmtpPort: 2587,
      emailSmtpSecure: true,
      emailSmtpUser: 'legacy-sender@example.com',
      emailSmtpPass: 'legacy-smtp-secret',
      ttsVoiceId: 'shared-voice-id',
    });
  });
});
