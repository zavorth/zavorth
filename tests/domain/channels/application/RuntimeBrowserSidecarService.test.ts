import { RuntimeBrowserSidecarService } from '../../../../src/domain/channels/application/RuntimeBrowserSidecarService.js';

type AnyAsPartial = {
  /** Wraps a structural mock that satisfies a subset of a service contract. */
  <T>(input: unknown): T;
};
const asPartial = ((input: unknown) => input) as AnyAsPartial;


describe('RuntimeBrowserSidecarService', () => {
  it('requires an explicit remote sidecar URL', async () => {
    const service = new RuntimeBrowserSidecarService({
      baseUrl: '',
      fetchImpl: asPartial(jest.fn()),
      receiptService: null,
    });

    expect(service.isConfigured()).toBe(false);
    await expect(service.execute({
      action: 'evaluate_js',
      args: { script: 'document.title' },
    })).rejects.toThrow('ZAVORTH_BROWSER_SIDECAR_URL');
  });

  it('calls the remote browser sidecar with bearer auth', async () => {
    const fetchImpl = jest.fn().mockResolvedValue({
      ok: true,
      text: async () => JSON.stringify({
        ok: true,
        result: {
          value: 'isolated title',
        },
      }),
    });
    const receiptService = {
      createAuditId: jest.fn(() => 'audit-browser'),
      hashSensitiveValue: jest.fn(() => 'args-hash'),
      record: jest.fn(),
    };
    const service = new RuntimeBrowserSidecarService({
      baseUrl: 'http://127.0.0.1:35791/',
      token: 'sidecar-token',
      fetchImpl,
      receiptService,
    });

    const result = await service.execute({
      action: 'evaluate_js',
      args: { script: "document.querySelector('#app')?.textContent" },
      timeoutMs: 1000,
    });

    expect(result.ok).toBe(true);
    expect(result.isolated).toBe(true);
    expect(result.payload).toEqual(expect.objectContaining({ ok: true }));
    expect(fetchImpl).toHaveBeenCalledWith(
      'http://127.0.0.1:35791/mcp/browser',
      expect.objectContaining({
        method: 'POST',
        headers: expect.objectContaining({
          Authorization: 'Bearer sidecar-token',
        }),
      }),
    );
    expect(receiptService.record).toHaveBeenCalledWith(expect.objectContaining({
      sidecarId: 'browser-sidecar',
      kind: 'browser',
      action: 'evaluate_js',
      status: 'succeeded',
      auditId: 'audit-browser',
    }));
  });

  it('surfaces sidecar HTTP failures without local fallback', async () => {
    const fetchImpl = jest.fn().mockResolvedValue({
      ok: false,
      status: 403,
      text: async () => JSON.stringify({ error: 'blocked' }),
    });
    const service = new RuntimeBrowserSidecarService({
      baseUrl: 'http://127.0.0.1:35791',
      fetchImpl,
      receiptService: null,
    });

    await expect(service.execute({
      action: 'browser_navigate',
      args: { url: 'https://example.com' },
    })).rejects.toThrow('blocked');
  });

  it('declares external ownership and survives teardown', () => {
    const service = new RuntimeBrowserSidecarService({
      baseUrl: 'http://127.0.0.1:35791',
      fetchImpl: asPartial(jest.fn()),
      receiptService: null,
    });

    expect(service.ownership).toBe('external');
    expect(service.describeOwnership()).toEqual({
      ownership: 'external',
      endpoint: 'http://127.0.0.1:35791',
      isolated: true,
      survivesTeardown: true,
    });
  });

  it.each([
    ['http://169.254.169.254', 'cloud metadata endpoint'],
    ['http://metadata.google.internal', 'cloud metadata endpoint'],
    ['http://user:pass@127.0.0.1:35791', 'must not embed credentials'],
    ['http://sidecar.example.com', 'must use https'],
    ['ftp://127.0.0.1:35791', 'must use http or https'],
  ])('blocks unsafe sidecar endpoint %s', async (baseUrl, message) => {
    const fetchImpl = jest.fn();
    const service = new RuntimeBrowserSidecarService({
      baseUrl,
      fetchImpl,
      receiptService: null,
    });

    await expect(service.execute({
      action: 'browser_navigate',
      args: { url: 'https://example.com' },
    })).rejects.toThrow(message);
    expect(fetchImpl).not.toHaveBeenCalled();
  });

  it('accepts a remote sidecar only over https', () => {
    const service = new RuntimeBrowserSidecarService({
      baseUrl: 'https://sidecar.example.com/',
      fetchImpl: asPartial(jest.fn()),
      receiptService: null,
    });

    expect(service.describeOwnership()).toEqual({
      ownership: 'external',
      endpoint: 'https://sidecar.example.com',
      isolated: true,
      survivesTeardown: true,
    });
  });
});
