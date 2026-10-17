import { HttpOpenApiDiscoverySource } from '../../../src/infrastructure/discovery/HttpOpenApiDiscoverySource.js';

function jsonResponse(status: number, body: unknown): Response {
  return new Response(JSON.stringify(body), { status });
}

function routingFetch(
  routes: Array<{ match: (url: string) => boolean; respond: () => Response | Promise<Response> }>,
): { fetch: typeof globalThis.fetch; calls: string[] } {
  const calls: string[] = [];
  const fetchImpl: typeof globalThis.fetch = async (input) => {
    const url = String(input);
    calls.push(url);
    for (const route of routes) {
      if (route.match(url)) {
        return route.respond();
      }
    }
    return jsonResponse(404, { notfound: true });
  };
  return { fetch: fetchImpl, calls };
}

const AGENT_MANIFEST = { name: 'demo-agent', version: '1.0.0' };
const OPENAPI_MANIFEST = { openapi: '3.1.0', info: { title: 'demo-agent' } };

describe('HttpOpenApiDiscoverySource (discovery P1.b.2)', () => {
  it('serves a candidate from /.well-known/agent.json when it answers', async () => {
    const { fetch, calls } = routingFetch([
      { match: (url) => url.includes('/.well-known/agent.json'), respond: () => jsonResponse(200, AGENT_MANIFEST) },
    ]);

    const source = new HttpOpenApiDiscoverySource({ targets: ['http://localhost:8080'], fetch });
    const result = await source.collect();

    expect(result.warnings).toEqual([]);
    expect(result.candidates).toHaveLength(1);
    const candidate = result.candidates[0];
    expect(candidate?.sourceKind).toBe('http-openapi');
    expect(candidate?.fingerprint).toMatch(/^[a-f0-9]{64}$/);
    expect(candidate?.evidence[0]).toContain('/.well-known/agent.json');
    expect(candidate?.evidence[0]).toContain('HTTP 200');
    expect(candidate?.rawManifest).toEqual(AGENT_MANIFEST);
    // First-hit-wins: the openapi path is never probed when the agent manifest answers.
    expect(calls).toEqual(['http://localhost:8080/.well-known/agent.json']);
  });

  it('falls back to /openapi.json when the agent manifest is absent', async () => {
    const { fetch, calls } = routingFetch([
      { match: (url) => url.includes('/openapi.json'), respond: () => jsonResponse(200, OPENAPI_MANIFEST) },
    ]);

    const source = new HttpOpenApiDiscoverySource({ targets: ['http://localhost:8080'], fetch });
    const result = await source.collect();

    expect(result.candidates).toHaveLength(1);
    expect(result.candidates[0]?.rawManifest).toEqual(OPENAPI_MANIFEST);
    expect(result.candidates[0]?.evidence[0]).toContain('/openapi.json');
    expect(calls).toEqual([
      'http://localhost:8080/.well-known/agent.json',
      'http://localhost:8080/openapi.json',
    ]);
  });

  it('warns once per target that answers nothing', async () => {
    const { fetch } = routingFetch([]);

    const source = new HttpOpenApiDiscoverySource({ targets: ['http://localhost:8080'], fetch });
    const result = await source.collect();

    expect(result.candidates).toEqual([]);
    expect(result.warnings).toHaveLength(1);
    expect(result.warnings[0]).toContain('yielded no agent or openapi manifest (HTTP 404)');
  });

  it('degrades network failures into warnings, never rejections', async () => {
    const failingFetch: typeof globalThis.fetch = async () => {
      throw new Error('connection refused');
    };

    const source = new HttpOpenApiDiscoverySource({ targets: ['http://localhost:8080'], fetch: failingFetch });
    const result = await source.collect();

    expect(result.candidates).toEqual([]);
    expect(result.warnings[0]).toContain('connection refused');
  });

  it('skips invalid and non-http targets with warnings', async () => {
    const { fetch } = routingFetch([]);

    const source = new HttpOpenApiDiscoverySource({ targets: ['not-a-url', 'ftp://host'], fetch });
    const result = await source.collect();

    expect(result.candidates).toEqual([]);
    expect(result.warnings[0]).toContain('not a valid URL');
    expect(result.warnings[1]).toContain('must be http(s)');
  });

  it('reports when no probe targets are configured', async () => {
    const source = new HttpOpenApiDiscoverySource({ targets: [] });
    const result = await source.collect();
    expect(result.candidates).toEqual([]);
    expect(result.warnings).toEqual(['no http probe targets configured']);
  });

  it('bounds each probe with the configured timeout', async () => {
    const hangingFetch: typeof globalThis.fetch = (_input, init) =>
      new Promise<Response>((_resolve, reject) => {
        init?.signal?.addEventListener('abort', () => reject(new Error('aborted')));
      });

    const source = new HttpOpenApiDiscoverySource({
      targets: ['http://localhost:8080'],
      fetch: hangingFetch,
      timeoutMs: 50,
    });
    const result = await source.collect();

    expect(result.candidates).toEqual([]);
    expect(result.warnings[0]).toContain('timed out after 50ms');
  });

  it('rejects a non-positive probe timeout at construction', () => {
    expect(() => new HttpOpenApiDiscoverySource({ targets: ['http://localhost:8080'], timeoutMs: 0 })).toThrow();
    expect(() => new HttpOpenApiDiscoverySource({ targets: ['http://localhost:8080'], timeoutMs: -5 })).toThrow();
    expect(() =>
      new HttpOpenApiDiscoverySource({ targets: ['http://localhost:8080'], timeoutMs: Number.NaN }),
    ).toThrow();
  });

  it('normalizes trailing slashes so one service keeps one identity', async () => {
    const { fetch } = routingFetch([
      { match: (url) => url.includes('/.well-known/agent.json'), respond: () => jsonResponse(200, AGENT_MANIFEST) },
    ]);

    const withoutSlash = new HttpOpenApiDiscoverySource({ targets: ['http://localhost:8080'], fetch });
    const withSlash = new HttpOpenApiDiscoverySource({ targets: ['http://localhost:8080/'], fetch });

    const [first, second] = await Promise.all([withoutSlash.collect(), withSlash.collect()]);
    expect(first.candidates).toHaveLength(1);
    expect(second.candidates).toHaveLength(1);
    expect(second.candidates[0]?.fingerprint).toBe(first.candidates[0]?.fingerprint);
  });

  it('rejects a 200 body that is not a JSON object manifest', async () => {
    const textFetch: typeof globalThis.fetch = async () => new Response('plain text', { status: 200 });

    const source = new HttpOpenApiDiscoverySource({ targets: ['http://localhost:8080'], fetch: textFetch });
    const result = await source.collect();

    expect(result.candidates).toEqual([]);
    expect(result.warnings[0]).toContain('not valid JSON');
  });
});
