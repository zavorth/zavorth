import {
  VectorEmbeddingService,
  VECTOR_DIMENSIONS,
  type EmbeddingBackendAdapter,
} from '../../src/domain/memory/infrastructure/embeddings/VectorEmbeddingService.js';

describe('VectorEmbeddingService', () => {
  it('returns empty array when batch input is empty', async () => {
    const service = new VectorEmbeddingService();
    const result = await service.generateBatch([]);
    expect(result).toEqual([]);
  });

  it('normalizes vector dimensions to 768', async () => {
    const mockAdapter: EmbeddingBackendAdapter = {
      generate: async () => [0.1, 0.2, 0.3],
    };
    const service = new VectorEmbeddingService({ adapter: mockAdapter });
    const vector = await service.generate('test');

    expect(vector).toHaveLength(VECTOR_DIMENSIONS);
    expect(vector[0]).toBe(0.1);
    expect(vector[1]).toBe(0.2);
    expect(vector[2]).toBe(0.3);
    expect(vector[3]).toBe(0);
    expect(vector[767]).toBe(0);
  });

  it('chunks batch of 200 items into slices of 32', async () => {
    const chunkSizes: number[] = [];
    const mockAdapter: EmbeddingBackendAdapter = {
      generate: async () => [0.5],
      generateBatch: async (chunk: string[]) => {
        chunkSizes.push(chunk.length);
        return chunk.map(() => [0.1, 0.2]);
      },
    };

    const service = new VectorEmbeddingService({
      adapter: mockAdapter,
      chunkSize: 32,
    });

    const items = Array.from({ length: 200 }, (_, i) => `text item #${i}`);
    const results = await service.generateBatch(items);

    expect(results).toHaveLength(200);
    // 200 / 32 = 6 chunks of 32 + 1 chunk of 8 = 7 chunks
    expect(chunkSizes).toEqual([32, 32, 32, 32, 32, 32, 8]);
    for (const vector of results) {
      expect(vector).toHaveLength(VECTOR_DIMENSIONS);
      expect(vector[0]).toBe(0.1);
    }
  });

  it('retries with exponential backoff on transient HTTP 429 rate limits', async () => {
    let attempts = 0;
    const mockAdapter: EmbeddingBackendAdapter = {
      generate: async () => {
        attempts++;
        if (attempts < 3) {
          const err = new Error('Resource has been exhausted (e.g. check quota) - 429');
          (err as unknown as Record<string, unknown>).code = 429;
          throw err;
        }
        return [0.9];
      },
    };

    const service = new VectorEmbeddingService({
      adapter: mockAdapter,
      maxRetries: 3,
      baseDelayMs: 10,
      maxDelayMs: 50,
    });

    const vector = await service.generate('retry test');
    expect(attempts).toBe(3);
    expect(vector[0]).toBe(0.9);
  });

  it('fails permanently when retries exceed maxRetries', async () => {
    let attempts = 0;
    const mockAdapter: EmbeddingBackendAdapter = {
      generate: async () => {
        attempts++;
        const err = new Error('Rate limit exceeded - 429');
        (err as unknown as Record<string, unknown>).code = 429;
        throw err;
      },
    };

    const service = new VectorEmbeddingService({
      adapter: mockAdapter,
      maxRetries: 2,
      baseDelayMs: 10,
      maxDelayMs: 50,
    });

    await expect(service.generate('will fail')).rejects.toThrow('Rate limit exceeded');
    expect(attempts).toBe(3); // Initial attempt + 2 retries = 3
  });
});
