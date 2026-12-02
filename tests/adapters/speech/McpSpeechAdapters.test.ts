import { afterEach, describe, expect, it } from '@jest/globals';
import { Client } from '@modelcontextprotocol/sdk/client/index.js';
import { sttProviderConfigSchema } from '../../../src/domain/channels/infrastructure/adapters/speech/stt/SttProviderConfigSchema.js';
import { ttsProviderConfigSchema } from '../../../src/domain/channels/infrastructure/adapters/speech/tts/TtsProviderConfigSchema.js';
import { McpTranscriptionAdapter } from '../../../src/domain/channels/infrastructure/adapters/speech/stt/transports/McpTranscriptionAdapter.js';
import { McpSynthesisAdapter } from '../../../src/domain/channels/infrastructure/adapters/speech/tts/transports/McpSynthesisAdapter.js';

describe('MCP speech transport contracts', () => {
  afterEach(() => {
    jest.restoreAllMocks();
  });

  it('passes the STT model and abort signal through the MCP request options', async () => {
    jest.spyOn(Client.prototype, 'connect').mockResolvedValue(undefined);
    const callTool = jest.spyOn(Client.prototype, 'callTool').mockResolvedValue({
      content: [{ type: 'text', text: 'mcp transcript' }],
    } as Awaited<ReturnType<Client['callTool']>>);
    const config = sttProviderConfigSchema.parse({
      providerId: 'mcp-stt',
      transport: 'mcp',
      mcpServerId: 'stt-server',
      toolName: 'transcribe',
      modelId: 'default-model',
    });
    const adapter = new McpTranscriptionAdapter(config);
    const controller = new AbortController();

    const output = await adapter.transcribe({
      audio: Buffer.from([1, 0]),
      contentType: 'audio/wav',
      modelId: 'meeting-model',
      signal: controller.signal,
    });

    expect(output.text).toBe('mcp transcript');
    expect(output.providerEvidence.modelId).toBe('meeting-model');
    expect(callTool.mock.calls[0]?.[0].arguments).toMatchObject({
      model: 'meeting-model',
      contentType: 'audio/wav',
    });
    expect(callTool.mock.calls[0]?.[1]).toBeUndefined();
    expect(callTool.mock.calls[0]?.[2]?.signal).toBe(controller.signal);
  });

  it('passes the TTS model and abort signal and reports the requested WAV content type', async () => {
    jest.spyOn(Client.prototype, 'connect').mockResolvedValue(undefined);
    const pcm = Buffer.from([1, 0, 2, 0]);
    const callTool = jest.spyOn(Client.prototype, 'callTool').mockResolvedValue({
      content: [{ type: 'text', text: pcm.toString('base64') }],
    } as Awaited<ReturnType<Client['callTool']>>);
    const config = ttsProviderConfigSchema.parse({
      providerId: 'mcp-tts',
      transport: 'mcp',
      mcpServerId: 'tts-server',
      toolName: 'synthesize',
      modelId: 'default-model',
    });
    const adapter = new McpSynthesisAdapter(config);
    const controller = new AbortController();

    const output = await adapter.synthesize({
      text: 'hello',
      outputFormat: 'wav',
      modelId: 'meeting-model',
      signal: controller.signal,
    });

    expect(output.audio).toEqual(pcm);
    expect(output.contentType).toBe('audio/wav');
    expect(output.providerEvidence.modelId).toBe('meeting-model');
    expect(callTool.mock.calls[0]?.[0].arguments).toMatchObject({
      model: 'meeting-model',
      format: 'wav',
    });
    expect(callTool.mock.calls[0]?.[2]?.signal).toBe(controller.signal);
  });

  it('does not connect an MCP client for an already aborted request', async () => {
    const connect = jest.spyOn(Client.prototype, 'connect').mockResolvedValue(undefined);
    const config = sttProviderConfigSchema.parse({
      providerId: 'mcp-stt',
      transport: 'mcp',
      mcpServerId: 'stt-server',
      toolName: 'transcribe',
    });
    const adapter = new McpTranscriptionAdapter(config);
    const controller = new AbortController();
    controller.abort(new Error('Already stopped.'));

    await expect(adapter.transcribe({
      audio: Buffer.from([1, 0]),
      contentType: 'audio/wav',
      signal: controller.signal,
    })).rejects.toThrow('Already stopped.');
    expect(connect).not.toHaveBeenCalled();
  });
});
