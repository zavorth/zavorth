import { SttTransportFactory } from '../../../../src/domain/channels/infrastructure/adapters/speech/stt/SttTransportFactory.js';
import { HttpTranscriptionAdapter } from '../../../../src/domain/channels/infrastructure/adapters/speech/stt/transports/HttpTranscriptionAdapter.js';
import { WebsocketTranscriptionAdapter } from '../../../../src/domain/channels/infrastructure/adapters/speech/stt/transports/WebsocketTranscriptionAdapter.js';
import { SdkTranscriptionAdapter } from '../../../../src/domain/channels/infrastructure/adapters/speech/stt/transports/SdkTranscriptionAdapter.js';
import { CliTranscriptionAdapter } from '../../../../src/domain/channels/infrastructure/adapters/speech/stt/transports/CliTranscriptionAdapter.js';
import { InProcessTranscriptionAdapter } from '../../../../src/domain/channels/infrastructure/adapters/speech/stt/transports/InProcessTranscriptionAdapter.js';
import { McpTranscriptionAdapter } from '../../../../src/domain/channels/infrastructure/adapters/speech/stt/transports/McpTranscriptionAdapter.js';
import { parseSttConfig } from '../SpeechProviderConfigTestUtils.js';

describe('SttTransportFactory', () => {
  const factory = new SttTransportFactory();

  it('creates an http adapter', () => {
    const adapter = factory.create(parseSttConfig({
      providerId: 'a',
      transport: 'http',
      transcribeUrl: 'https://api.example.com/v1/transcribe',
    }));
    expect(adapter).toBeInstanceOf(HttpTranscriptionAdapter);
    expect(adapter.transport).toBe('http');
  });

  it('creates a websocket adapter', () => {
    const adapter = factory.create(parseSttConfig({
      providerId: 'b',
      transport: 'websocket',
      wsUrl: 'wss://stt.example.com',
    }));
    expect(adapter).toBeInstanceOf(WebsocketTranscriptionAdapter);
    expect(adapter.transport).toBe('websocket');
  });

  it('creates an sdk adapter', () => {
    const adapter = factory.create(parseSttConfig({
      providerId: 'c',
      transport: 'sdk',
      sdkModule: 'acme-stt',
      factoryFunction: 'createClient',
    }));
    expect(adapter).toBeInstanceOf(SdkTranscriptionAdapter);
    expect(adapter.transport).toBe('sdk');
  });

  it('creates a cli adapter', () => {
    const adapter = factory.create(parseSttConfig({
      providerId: 'd',
      transport: 'cli',
      command: 'whisper',
    }));
    expect(adapter).toBeInstanceOf(CliTranscriptionAdapter);
    expect(adapter.transport).toBe('cli');
  });

  it('creates an in-process adapter', () => {
    const adapter = factory.create(parseSttConfig({
      providerId: 'e',
      transport: 'in-process',
      engineModule: './stt.js',
      engineFunction: 'transcribe',
    }));
    expect(adapter).toBeInstanceOf(InProcessTranscriptionAdapter);
    expect(adapter.transport).toBe('in-process');
  });

  it('creates an mcp adapter', () => {
    const adapter = factory.create(parseSttConfig({
      providerId: 'f',
      transport: 'mcp',
      mcpServerId: 'npx',
      toolName: 'transcribe',
    }));
    expect(adapter).toBeInstanceOf(McpTranscriptionAdapter);
    expect(adapter.transport).toBe('mcp');
  });
});
