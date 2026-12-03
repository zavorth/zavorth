import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import {
  registry,
  estimateTextTokens,
  estimateImageTokens,
  shouldCompressToImage,
} from '../../../../../../src/domain/providers/infrastructure/llm/compression/ImageTokenCostCalculator';
import { DynamicModelCatalogService } from '../../../../../../src/domain/providers/catalog/DynamicModelCatalogService';
import { writeModelCatalogCache } from '../../../../../../src/domain/providers/catalog/modelCatalogCacheEnvelope';

describe('ImageTokenCostCalculator', () => {
  let fixtureDir: string;

  beforeEach(() => {
    // The catalog is the single source of truth and a fresh CI host has no
    // ~/.cache/zavorth/models.json. Ship a fixture cache so the certification
    // merge is exercised instead of depending on the developer machine.
    fixtureDir = fs.mkdtempSync(path.join(os.tmpdir(), 'zavorth-compression-catalog-'));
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

    registry.registerProvider('custom-certified-claude', {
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

  it('detects catalog models with certified image compression (claude-fable-5)', () => {
    expect(registry.isImageSupported('claude-fable-5')).toBe(true);
  });

  it('fails closed for models that do not certify visual compression', () => {
    expect(registry.isImageSupported('claude-3-7-sonnet-20250219')).toBe(false);
    expect(registry.isImageSupported('claude-3-5-sonnet-20241022')).toBe(false);
    expect(registry.isImageSupported('gemini-2.5-flash')).toBe(false);
    expect(registry.isImageSupported('gemini-2.5-pro')).toBe(false);
    expect(registry.isImageSupported('gpt-4o')).toBe(false);
    expect(registry.isImageSupported('unknown-model-v1')).toBe(false);
  });

  it('allows registering custom providers dynamically with exact match', () => {
    expect(registry.isImageSupported('custom-certified-claude')).toBe(true);
  });

  it('refuses compression for uncertified models', () => {
    const decision = shouldCompressToImage('x'.repeat(50000), 'gemini-2.5-flash');
    expect(decision.compress).toBe(false);
    expect(decision.modelSupported).toBe(false);
  });

  it('allows compression for certified models when mathematical savings exist', () => {
    const decision = shouldCompressToImage('x'.repeat(50000), 'claude-fable-5');
    expect(decision.compress).toBe(true);
    expect(decision.modelSupported).toBe(true);
    expect(decision.savingsRatio).toBeGreaterThan(0.5);
  });

  it('estimates text tokens correctly', () => {
    expect(estimateTextTokens('')).toBe(0);
    expect(estimateTextTokens('a')).toBe(1);
    expect(estimateTextTokens('abcd')).toBe(1);
    expect(estimateTextTokens('abcde')).toBe(2);
  });

  it('computes image tokens using registered capabilities with and without providerId', () => {
    const tokens = estimateImageTokens(1568, 728, 'claude-fable-5');
    expect(tokens).toBeGreaterThan(0);

    const tokensWithProvider = estimateImageTokens(1568, 728, 'claude-fable-5', 'anthropic');
    expect(tokensWithProvider).toBe(tokens);
  });

  it('evaluates shouldCompressToImage with providerId scope', () => {
    const decision = shouldCompressToImage('x'.repeat(50000), 'claude-fable-5', 0.5, 'anthropic');
    expect(decision.compress).toBe(true);
    expect(decision.modelSupported).toBe(true);
  });
});
