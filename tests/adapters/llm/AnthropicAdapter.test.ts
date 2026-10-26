import { describe, it, expect, jest, beforeEach } from '@jest/globals';
import { AnthropicAdapter } from '../../../src/adapters/llm/providers/AnthropicAdapter.js';
import { safeFetch } from '../../../src/domain/security/SafeFetchService.js';

jest.mock('../../../src/domain/security/SafeFetchService.js', () => ({
  safeFetch: jest.fn(),
}));

const mockSafeFetch = safeFetch as unknown as jest.Mock;

function jsonResponse(payload: unknown, ok = true): Response {
  return {
    ok,
    json: async () => payload,
    text: async () => JSON.stringify(payload),
  } as Response;
}

describe('AnthropicAdapter', () => {
  beforeEach(() => {
    mockSafeFetch.mockReset();
  });

  it('should instantiate with Claude defaults', () => {
    const adapter = new AnthropicAdapter({ apiKey: 'test-key' });
    expect(adapter.id).toBe('anthropic');
    expect(adapter.name).toContain('Anthropic');
  });

  it('should report invalid config without an api key', async () => {
    const adapter = new AnthropicAdapter({ apiKey: '' });
    await expect(adapter.validateConfig()).resolves.toMatchObject({ valid: false });
  });

  it('should map the models payload to metadata', async () => {
    mockSafeFetch.mockResolvedValue(jsonResponse({
      data: [
        { id: 'claude-opus-4-1', display_name: 'Claude Opus 4.1' },
        { id: 'claude-sonnet-4-0' },
      ],
    }));
    const adapter = new AnthropicAdapter({ apiKey: 'test-key' });
    const models = await adapter.listModels();
    expect(models).toHaveLength(2);
    expect(models[0]).toMatchObject({ id: 'claude-opus-4-1', provider: 'Anthropic', displayName: 'Claude Opus 4.1', supportsTools: true });
    expect(models[1]?.displayName).toBe('claude-sonnet-4-0');
    expect(mockSafeFetch).toHaveBeenCalledTimes(1);
  });

  it('should return an empty list when the catalog request fails', async () => {
    mockSafeFetch.mockResolvedValue(jsonResponse({ error: 'nope' }, false));
    const adapter = new AnthropicAdapter({ apiKey: 'test-key' });
    await expect(adapter.listModels()).resolves.toEqual([]);
  });

  it('should return an empty list when the request throws', async () => {
    mockSafeFetch.mockRejectedValue(new Error('network down'));
    const adapter = new AnthropicAdapter({ apiKey: 'test-key' });
    await expect(adapter.listModels()).resolves.toEqual([]);
  });
});
