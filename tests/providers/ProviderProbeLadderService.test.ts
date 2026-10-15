import { describe, it, expect } from '@jest/globals';
import { ProviderProbeLadderService } from '../../src/domain/providers/infrastructure/interview/ProviderProbeLadderService.js';

describe('ProviderProbeLadderService', () => {
  const ladder = new ProviderProbeLadderService();

  it('returns unreachable when baseUrl is empty', async () => {
    const res = await ladder.probe({
      providerId: 'empty-test',
      baseUrl: '',
    });
    expect(res.observation).toBe('unreachable');
  });

  it('returns unreachable when network fails with ECONNREFUSED', async () => {
    const mockFetch = async () => {
      const err = new Error('connect ECONNREFUSED 127.0.0.1:9999');
      (err as { code?: string }).code = 'ECONNREFUSED';
      throw err;
    };

    const res = await ladder.probe({
      providerId: 'conn-refused',
      baseUrl: 'http://127.0.0.1:9999',
      fetchImpl: mockFetch as unknown as typeof fetch,
      egressGuard: async () => {},
    });
    expect(res.observation).toBe('unreachable');
  });

  it('returns tlsFailure when TLS verification fails', async () => {
    const mockFetch = async () => {
      const err = new Error('self-signed certificate in certificate chain');
      (err as { code?: string }).code = 'DEPTH_ZERO_SELF_SIGNED_CERT';
      throw err;
    };

    const res = await ladder.probe({
      providerId: 'tls-fail',
      baseUrl: 'https://127.0.0.1:9999',
      fetchImpl: mockFetch as unknown as typeof fetch,
      egressGuard: async () => {},
    });
    expect(res.observation).toBe('tlsFailure');
  });

  it('returns authRejected on HTTP 401', async () => {
    const mockFetch = async () => {
      return new Response(JSON.stringify({ error: 'Unauthorized' }), {
        status: 401,
        statusText: 'Unauthorized',
        headers: { 'Content-Type': 'application/json' },
      });
    };

    const res = await ladder.probe({
      providerId: 'auth-fail',
      baseUrl: 'http://localhost:8000',
      fetchImpl: mockFetch as unknown as typeof fetch,
      egressGuard: async () => {},
    });
    expect(res.observation).toBe('authRejected');
    expect(res.statusCode).toBe(401);
  });

  it('returns forbidden on HTTP 403', async () => {
    const mockFetch = async () => {
      return new Response(JSON.stringify({ error: 'Forbidden' }), {
        status: 403,
        statusText: 'Forbidden',
        headers: { 'Content-Type': 'application/json' },
      });
    };

    const res = await ladder.probe({
      providerId: 'forbidden-test',
      baseUrl: 'http://localhost:8000',
      fetchImpl: mockFetch as unknown as typeof fetch,
      egressGuard: async () => {},
    });
    expect(res.observation).toBe('forbidden');
    expect(res.statusCode).toBe(403);
  });

  it('returns nonJson when server responds with HTML or non-JSON body', async () => {
    const mockFetch = async () => {
      return new Response('<html><body>Welcome to Web Server</body></html>', {
        status: 200,
        headers: { 'Content-Type': 'text/html' },
      });
    };

    const res = await ladder.probe({
      providerId: 'html-test',
      baseUrl: 'http://localhost:8000',
      fetchImpl: mockFetch as unknown as typeof fetch,
      egressGuard: async () => {},
    });
    expect(res.observation).toBe('nonJson');
  });

  it('returns noModelListing when models endpoint returns 404 or empty list and no default model was given', async () => {
    const mockFetch = async (url: string | URL | Request) => {
      return new Response(JSON.stringify({ data: [] }), {
        status: 200,
        headers: { 'Content-Type': 'application/json' },
      });
    };

    const res = await ladder.probe({
      providerId: 'no-models',
      baseUrl: 'http://localhost:8000',
      fetchImpl: mockFetch as unknown as typeof fetch,
      egressGuard: async () => {},
    });
    expect(res.observation).toBe('noModelListing');
  });

  it('returns unexpectedEnvelope when chat response does not adhere to OpenAI choices', async () => {
    const mockFetch = async (url: string | URL | Request) => {
      const urlStr = String(url);
      if (urlStr.includes('/models')) {
        return new Response(JSON.stringify({ data: [{ id: 'model-a' }] }), {
          status: 200,
          headers: { 'Content-Type': 'application/json' },
        });
      }
      // Chat endpoint returns custom shape
      return new Response(JSON.stringify({ response: 'Hello custom format' }), {
        status: 200,
        headers: { 'Content-Type': 'application/json' },
      });
    };

    const res = await ladder.probe({
      providerId: 'envelope-fail',
      baseUrl: 'http://localhost:8000',
      defaultModel: 'model-a',
      fetchImpl: mockFetch as unknown as typeof fetch,
      egressGuard: async () => {},
    });
    expect(res.observation).toBe('unexpectedEnvelope');
    expect(res.envelopeDetails).toEqual({ response: 'Hello custom format' });
  });

  it('returns okCompatible when both models and chat completions conform to standard OpenAI', async () => {
    const mockFetch = async (url: string | URL | Request) => {
      const urlStr = String(url);
      if (urlStr.includes('/models')) {
        return new Response(JSON.stringify({ data: [{ id: 'llama3:8b' }] }), {
          status: 200,
          headers: { 'Content-Type': 'application/json' },
        });
      }
      return new Response(
        JSON.stringify({
          id: 'chatcmpl-123',
          choices: [{ message: { role: 'assistant', content: 'pong' } }],
        }),
        {
          status: 200,
          headers: { 'Content-Type': 'application/json' },
        },
      );
    };

    const res = await ladder.probe({
      providerId: 'compatible-api',
      baseUrl: 'http://localhost:8000',
      fetchImpl: mockFetch as unknown as typeof fetch,
      egressGuard: async () => {},
    });
    expect(res.observation).toBe('okCompatible');
    expect(res.discoveredModels).toContain('llama3:8b');
  });
});
