import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { ContextImageCompressor } from '../../../../../../src/domain/providers/infrastructure/llm/compression/ContextImageCompressor';
import { registry } from '../../../../../../src/domain/providers/infrastructure/llm/compression/ImageTokenCostCalculator';
import { DynamicModelCatalogService } from '../../../../../../src/domain/providers/catalog/DynamicModelCatalogService';
import { writeModelCatalogCache } from '../../../../../../src/domain/providers/catalog/modelCatalogCacheEnvelope';
import type { ChatMessage } from '../../../../../../src/domain/providers/domain/ports/ILanguageModelProvider.ts';

describe('ContextImageCompressor', () => {
  let compressor: ContextImageCompressor;
  let fixtureDir: string;

  beforeEach(() => {
    compressor = new ContextImageCompressor();
    // Certified catalog models come from the on-disk catalog cache; seed a
    // fixture so CI (no ~/.cache/zavorth/models.json) sees the same catalog.
    fixtureDir = fs.mkdtempSync(path.join(os.tmpdir(), 'zavorth-compressor-catalog-'));
    const cachePath = path.join(fixtureDir, 'models.json');
    fs.writeFileSync(cachePath, writeModelCatalogCache({
      anthropic: {
        id: 'anthropic',
        name: 'Anthropic',
        models: {
          'claude-fable-5': { id: 'claude-fable-5', name: 'Claude Fable 5' },
        },
      },
    }), 'utf8');
    jest.spyOn(DynamicModelCatalogService, 'getCachePaths').mockReturnValue([cachePath]);
    DynamicModelCatalogService.invalidateCache();

    registry.registerProvider('claude-sonnet-4', {
      supportsImages: true,
      billing: { type: 'patch', patchSize: 28, longEdgeMax: 1568, tokenCap: 1568 },
      pageGeometry: { cols: 312, widthPx: 1568, heightPx: 728, linesPerPage: 90 },
    });
  });

  afterEach(() => {
    jest.restoreAllMocks();
    DynamicModelCatalogService.invalidateCache();
    fs.rmSync(fixtureDir, { recursive: true, force: true });
  });

  it('compresses large system message blocks for supported models', async () => {
    const largeContent = 'word '.repeat(500);
    const messages: ChatMessage[] = [
      { role: 'system', content: largeContent },
      { role: 'user', content: 'hello' },
    ];

    const result = await compressor.compress(messages, { modelName: 'claude-sonnet-4' });
    expect(result.totalBlocksFound).toBeGreaterThanOrEqual(1);
    expect(result.totalBlocksCompressed).toBeGreaterThanOrEqual(1);
    expect(result.totalTextTokensSaved).toBeGreaterThan(0);
    expect(result.compressedMessages.length).toBe(2);
    expect(result.modelSupported).toBe(true);
  });

  it('skips compression for unsupported models and fails closed for Gemini', async () => {
    const largeContent = 'word '.repeat(500);
    const messages: ChatMessage[] = [
      { role: 'system', content: largeContent },
    ];

    const result = await compressor.compress(messages, { modelName: 'gemini-2.5-flash' });
    expect(result.totalBlocksCompressed).toBe(0);
    expect(result.modelSupported).toBe(false);
    expect(result.bypassReason).toBe('model_not_supported_for_image_compression');
  });

  it('does not compress immune tool emulation blocks', async () => {
    const emulationBlock = '__zavorth_emulated_tools__\nAvailable tools: execute_command, read_file\n' + 'param '.repeat(200);
    const messages: ChatMessage[] = [
      { role: 'system', content: emulationBlock },
      { role: 'user', content: 'hello' },
    ];

    const result = await compressor.compress(messages, { modelName: 'claude-sonnet-4' });
    expect(result.totalBlocksCompressed).toBe(0);
    expect(result.compressedMessages[0].content).toContain('__zavorth_emulated_tools__');
    expect(result.compressedMessages[0].inlineData).toBeUndefined();
  });

  it('does not compress blocks wrapped with ZAVORTH_TOOL_SPEC_IMMUNE_MARKER', async () => {
    const immuneBlock = '<!-- zavorth:immune-tool-spec -->\n# TOOL SPECS\n' + 'tool definition content '.repeat(200) + '\n<!-- zavorth:immune-tool-spec -->';
    const messages: ChatMessage[] = [
      { role: 'system', content: immuneBlock },
      { role: 'user', content: 'hello' },
    ];

    const result = await compressor.compress(messages, { modelName: 'claude-sonnet-4' });
    expect(result.totalBlocksCompressed).toBe(0);
    expect(result.compressedMessages[0].content).toContain('<!-- zavorth:immune-tool-spec -->');
    expect(result.compressedMessages[0].inlineData).toBeUndefined();
  });

  it('does not compress small blocks', async () => {
    const messages: ChatMessage[] = [
      { role: 'system', content: 'You are a helpful assistant.' },
      { role: 'user', content: 'hello' },
    ];

    const result = await compressor.compress(messages, { modelName: 'claude-sonnet-4' });
    expect(result.totalBlocksCompressed).toBe(0);
  });

  it('does not compress user messages', async () => {
    const largeContent = 'word '.repeat(500);
    const messages: ChatMessage[] = [
      { role: 'user', content: largeContent },
    ];

    const result = await compressor.compress(messages, { modelName: 'claude-sonnet-4' });
    expect(result.totalBlocksCompressed).toBe(0);
  });

  it('preserves inlineData from existing messages', async () => {
    const messages: ChatMessage[] = [
      { role: 'user', content: 'hello', inlineData: [{ mimeType: 'image/png', data: 'abc' }] },
    ];

    const result = await compressor.compress(messages, { modelName: 'claude-sonnet-4' });
    expect(result.compressedMessages[0].inlineData).toBeDefined();
  });

  it('works with certified catalog models like Claude Fable 5', async () => {
    const largeContent = 'word '.repeat(500);
    const messages: ChatMessage[] = [
      { role: 'system', content: largeContent },
    ];

    const result = await compressor.compress(messages, { modelName: 'claude-fable-5' });
    expect(result.totalBlocksFound).toBeGreaterThanOrEqual(1);
    expect(result.modelSupported).toBe(true);
  });
});
