import {
  classifyFailureByStatus,
  parseRetryAfterMs,
  redactProviderSecrets,
  throwProviderHttpError,
  withProviderErrorDetails,
} from '../../../src/domain/providers/infrastructure/protocols/ProviderFailure';
import { OpenAICompatibleAdapter } from '../../../src/domain/providers/infrastructure/adapters/OpenAICompatibleAdapter.js';
import { AnthropicAdapter } from '../../../src/domain/providers/infrastructure/adapters/AnthropicAdapter.js';
import { GeminiAdapter } from '../../../src/domain/providers/infrastructure/adapters/GeminiAdapter';
import { OllamaAdapter } from '../../../src/domain/providers/infrastructure/adapters/OllamaAdapter';

describe('redactProviderSecrets', () => {
  it('masks exact candidate occurrences', () => {
    expect(redactProviderSecrets('failed with key my-super-secret-key in body', ['my-super-secret-key'])).toBe(
      'failed with key my-*** in body',
    );
  });

  it('fully masks short secrets', () => {
    expect(redactProviderSecrets('token abcd rejected', ['abcd'])).toBe('token *** rejected');
  });

  it('leaves messages without secrets untouched', () => {
    expect(redactProviderSecrets('plain error text', ['some-key-value'])).toBe('plain error text');
  });

  it('masks sk- style keys as a safety net', () => {
    const result = redactProviderSecrets('401 Unauthorized: sk-abcdefghijklmnop', []);
    expect(result).not.toContain('sk-abcdefghijklmnop');
    expect(result).toContain('***');
  });

  it('masks every occurrence of a repeated secret', () => {
    const result = redactProviderSecrets('a=secret-value-123 b=secret-value-123', ['secret-value-123']);
    expect(result).not.toContain('secret-value-123');
  });
});

describe('parseRetryAfterMs', () => {
  it('parses numeric seconds', () => {
    expect(parseRetryAfterMs('2')).toBe(2000);
  });

  it('parses HTTP dates and clamps negatives', () => {
    const now = Date.now();
    expect(parseRetryAfterMs(new Date(now + 5000).toUTCString(), now)).toBeGreaterThan(3000);
    expect(parseRetryAfterMs(new Date(now - 5000).toUTCString(), now)).toBe(0);
  });

  it('returns undefined for absent or invalid values', () => {
    expect(parseRetryAfterMs(null)).toBeUndefined();
    expect(parseRetryAfterMs('')).toBeUndefined();
    expect(parseRetryAfterMs('not-a-header')).toBeUndefined();
  });
});

describe('withProviderErrorDetails', () => {
  it('attaches structured details and derives category fallback', () => {
    const error = withProviderErrorDetails(new Error('boom'), { statusCode: 429, retryAfterMs: 1000 }) as Error & {
      statusCode: number;
      category: string;
      retryable: boolean;
      retryAfterMs: number;
    };
    expect(error.statusCode).toBe(429);
    expect(error.category).toBe('rate_limit');
    expect(error.retryable).toBe(true);
    expect(error.retryAfterMs).toBe(1000);
  });

  it('keeps adapter-provided category over the status fallback', () => {
    const error = withProviderErrorDetails(new Error('RESOURCE_EXHAUSTED: quota reached'), {
      statusCode: 429,
      category: 'quota',
      retryable: false,
    }) as Error & { category: string; retryable: boolean };
    expect(error.category).toBe('quota');
    expect(error.retryable).toBe(false);
  });

  it('defaults to a non-retryable-looking unknown when nothing is known', () => {
    const error = withProviderErrorDetails(new Error('something odd'), {}) as Error & {
      category: string;
      retryable: boolean;
    };
    expect(error.category).toBe('unknown');
    expect(error.retryable).toBe(true);
  });
});

describe('throwProviderHttpError', () => {
  it('throws enriched errors with parsed Retry-After', () => {
    try {
      throwProviderHttpError(429, 'limited', '5');
      throw new Error('unreachable');
    } catch (error) {
      const enriched = error as Error & { statusCode: number; retryAfterMs: number; category: string };
      expect(enriched.statusCode).toBe(429);
      expect(enriched.retryAfterMs).toBe(5000);
      expect(enriched.category).toBe('rate_limit');
    }
  });
});

describe('classifyFailureByStatus', () => {
  it.each([
    [429, undefined, 'rate_limit', true],
    [401, undefined, 'auth', false],
    [403, 'forbidden', 'auth', false],
    [404, undefined, 'model_not_found', false],
    [400, undefined, 'invalid_request', false],
    [408, undefined, 'timeout', true],
    [503, undefined, 'overloaded', true],
    [undefined, 'ECONNREFUSED', 'network', true],
    [429, 'insufficient_quota exceeded', 'quota', false],
    [200, 'content_filter triggered', 'content_policy', false],
    [418, 'teapot', 'unknown', false],
  ])('status=%s body=%s → %s (retryable=%s)', (status, message, category, retryable) => {
    expect(classifyFailureByStatus(status as number | undefined, message as string | undefined)).toEqual({
      category,
      retryable,
    });
  });
});

describe('adapters classifyError', () => {
  const buildError = (statusCode: number | undefined, message: string = '', retryAfterMs?: number): Error => {
    const error = new Error(message) as Error & { statusCode?: number; retryAfterMs?: number };
    if (statusCode !== undefined) {
      error.statusCode = statusCode;
    }
    if (retryAfterMs !== undefined) {
      error.retryAfterMs = retryAfterMs;
    }
    return error;
  };

  describe('OpenAICompatibleAdapter', () => {
    const adapter = new OpenAICompatibleAdapter();
    it.each([
      [429, '', 'rate_limit', true],
      [401, 'invalid api key', 'auth', false],
      [404, '', 'model_not_found', false],
      [400, 'invalid request', 'invalid_request', false],
      [500, '', 'overloaded', true],
      [429, 'insufficient_quota for plan', 'quota', false],
    ])('status=%i → %s', (status, message, category, retryable) => {
      const details = adapter.classifyError(buildError(status, message));
      expect(details).toMatchObject({ category, retryable });
    });

    it('returns null for non-Error values', () => {
      expect(adapter.classifyError('plain string')).toBeNull();
    });
  });

  describe('AnthropicAdapter', () => {
    const adapter = new AnthropicAdapter();
    it('maps anthropic error types from the body', () => {
      expect(adapter.classifyError(buildError(529, '{"error":{"type":"overloaded_error"}}'))).toMatchObject({
        category: 'overloaded',
        retryable: true,
      });
      expect(adapter.classifyError(buildError(429, '{"type":"rate_limit_error"}'))).toMatchObject({
        category: 'rate_limit',
        retryable: true,
      });
      expect(adapter.classifyError(buildError(401, '{"type":"authentication_error"}'))).toMatchObject({
        category: 'auth',
        retryable: false,
      });
    });
  });

  describe('GeminiAdapter', () => {
    const adapter = new GeminiAdapter();
    it('maps google statuses from the body', () => {
      expect(adapter.classifyError(buildError(403, '{"error":{"status":"PERMISSION_DENIED"}}'))).toMatchObject({
        category: 'auth',
        retryable: false,
      });
      expect(adapter.classifyError(buildError(504, '{"status":"DEADLINE_EXCEEDED"}'))).toMatchObject({
        category: 'timeout',
        retryable: true,
      });
    });

    it('splits RESOURCE_EXHAUSTED into rate_limit vs quota by message', () => {
      const rate = adapter.classifyError(buildError(429, '{"status":"RESOURCE_EXHAUSTED"} rate limit hit'));
      const quota = adapter.classifyError(buildError(429, '{"status":"RESOURCE_EXHAUSTED"} quota exceeded'));
      expect(rate).toMatchObject({ category: 'rate_limit', retryable: true });
      expect(quota).toMatchObject({ category: 'quota', retryable: false });
    });
  });

  describe('OllamaAdapter', () => {
    const adapter = new OllamaAdapter();
    it('detects missing models as terminal', () => {
      expect(adapter.classifyError(buildError(404, 'model llama not found'))).toMatchObject({
        category: 'model_not_found',
        retryable: false,
      });
    });

    it('returns null for unrelated errors', () => {
      expect(adapter.classifyError(new Error('completely unrelated'))).toBeNull();
    });
  });
});
