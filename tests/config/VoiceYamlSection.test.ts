import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { ZavorthYamlSchema } from '../../src/shared/config/zavorthYaml.js';
import { loadVoiceYaml } from '../../src/shared/config/voiceGate.js';

describe('zavorth.yml voice section', () => {
  it('parses dictation, duplex, metrics and tts fields', () => {
    const parsed = ZavorthYamlSchema.parse({
      voice: {
        whisperLanguage: 'en',
        whisperBinary: '/usr/bin/whisper',
        micCommand: 'mic-worker',
        duplexDurable: false,
        metricsPersist: false,
        sttGlobalTimeoutMs: 30000,
        allowLegacyEchoTts: true,
        ttsVoice: 'en-US-AriaNeural',
      },
    });
    expect(parsed.voice?.whisperLanguage).toBe('en');
    expect(parsed.voice?.micCommand).toBe('mic-worker');
    expect(parsed.voice?.duplexDurable).toBe(false);
    expect(parsed.voice?.sttGlobalTimeoutMs).toBe(30000);
    expect(parsed.voice?.ttsVoice).toBe('en-US-AriaNeural');
  });

  it('rejects non-positive numbers and non-boolean flags', () => {
    expect(() => ZavorthYamlSchema.parse({ voice: { sttGlobalTimeoutMs: 0 } })).toThrow();
    expect(() => ZavorthYamlSchema.parse({ voice: { duplexDurable: 'yes' } })).toThrow();
  });

  it('parses the vocabulary of the project', () => {
    const parsed = ZavorthYamlSchema.parse({
      voice: {
        vocabulary: [
          { term: 'Zavorth', kind: 'proper-noun' },
          { term: 'whisper.cpp', kind: 'technical' },
        ],
      },
    });

    expect(parsed.voice?.vocabulary).toHaveLength(2);
    expect(parsed.voice?.vocabulary?.[0]?.term).toBe('Zavorth');
    expect(parsed.voice?.vocabulary?.[1]?.kind).toBe('technical');
  });

  it('rejects a vocabulary term without a name', () => {
    expect(() => ZavorthYamlSchema.parse({ voice: { vocabulary: [{ term: '' }] } })).toThrow();
  });
});

describe('loadVoiceYaml picks', () => {
  let root: string;

  beforeEach(async () => {
    root = await fs.promises.mkdtemp(path.join(os.tmpdir(), 'zavorth-voice-yaml-'));
    await fs.promises.writeFile(
      path.join(root, 'zavorth.yml'),
      [
        'voice:',
        '  whisperModelPath: "/models/ggml-large.bin"',
        '  whisperLanguage: "en"',
        '  whisperBinary: "/usr/bin/whisper"',
        '  whisperTempDir: "/tmp/whisper"',
        '  whisperArgs: "--threads 4"',
        '  micCommand: "mic-worker"',
        '  micArgs: "--gain 2"',
        '  duplexDurable: false',
        '  duplexStorePath: "/tmp/duplex.json"',
        '  metricsPath: "/tmp/metrics.jsonl"',
        '  metricsPersist: false',
        '  sttGlobalTimeoutMs: 30000',
        '  allowLegacyEchoTts: true',
        '  ttsVoice: "en-US-AriaNeural"',
        '  ttsVoiceEn: "en-US-GuyNeural"',
        '  ttsVoiceEs: "es-ES-AlvaroNeural"',
        '  sttProvidersDir: "/tmp/stt"',
        '  ttsProvidersDir: "/tmp/tts"',
        '  audioDeliveryUrl: "http://127.0.0.1:8123/audio"',
        '  vocabulary:',
        '    - term: "Zavorth"',
        '      kind: "proper-noun"',
        '    - term: "whisper.cpp"',
        '      kind: "technical"',
        '',
      ].join('\n'),
      'utf8',
    );
  });

  afterEach(async () => {
    try {
      await fs.promises.rm(root, { recursive: true, force: true });
    } catch {
      // Ignore cleanup error
    }
  });

  it('picks every documented voice field (drift guard)', () => {
    const voice = loadVoiceYaml(root);
    expect(voice.whisperModelPath).toBe('/models/ggml-large.bin');
    expect(voice.whisperLanguage).toBe('en');
    expect(voice.whisperBinary).toBe('/usr/bin/whisper');
    expect(voice.whisperTempDir).toBe('/tmp/whisper');
    expect(voice.whisperArgs).toBe('--threads 4');
    expect(voice.micCommand).toBe('mic-worker');
    expect(voice.micArgs).toBe('--gain 2');
    expect(voice.duplexDurable).toBe(false);
    expect(voice.duplexStorePath).toBe('/tmp/duplex.json');
    expect(voice.metricsPath).toBe('/tmp/metrics.jsonl');
    expect(voice.metricsPersist).toBe(false);
    expect(voice.sttGlobalTimeoutMs).toBe(30000);
    expect(voice.allowLegacyEchoTts).toBe(true);
    expect(voice.ttsVoice).toBe('en-US-AriaNeural');
    expect(voice.ttsVoiceEn).toBe('en-US-GuyNeural');
    expect(voice.ttsVoiceEs).toBe('es-ES-AlvaroNeural');
    expect(voice.sttProvidersDir).toBe('/tmp/stt');
    expect(voice.ttsProvidersDir).toBe('/tmp/tts');
    expect(voice.audioDeliveryUrl).toBe('http://127.0.0.1:8123/audio');
  });

  it('picks the vocabulary of the project', () => {
    const voice = loadVoiceYaml(root);

    expect(voice.vocabulary).toEqual([
      { term: 'Zavorth', kind: 'proper-noun' },
      { term: 'whisper.cpp', kind: 'technical' },
    ]);
  });
});
