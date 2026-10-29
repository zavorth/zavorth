jest.mock('../../src/ai-gateway/shared/utils/logger', () => ({
  logger: { warn: jest.fn(), info: jest.fn(), error: jest.fn() },
}), { virtual: true });

import {
  askControlEngineExperience,
  ControlEngineUnavailableError,
} from '../../src/ai-gateway/lib/controlEngineClient';

function jsonResponse(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'content-type': 'application/json' },
  });
}

describe('control engine experience client', () => {
  const originalControlPort = process.env.ZAVORTH_CONTROL_PORT;

  afterEach(() => {
    if (originalControlPort === undefined) {
      delete process.env.ZAVORTH_CONTROL_PORT;
    } else {
      process.env.ZAVORTH_CONTROL_PORT = originalControlPort;
    }
    jest.restoreAllMocks();
  });

  it('posts the experience command to the configured control engine port', async () => {
    process.env.ZAVORTH_CONTROL_PORT = '20999';
    const fetchMock = jest.fn().mockResolvedValue(jsonResponse({ verdict: 'ok' }));

    const result = await askControlEngineExperience(
      { text: 'mostra o status do deploy', responseProfile: 'dev', sessionId: 's-1' },
      fetchMock as unknown as typeof fetch,
    );

    expect(result.ok).toBe(true);
    expect(result.chat).toMatchObject({ verdict: 'ok' });
    const [url, init] = fetchMock.mock.calls[0] as unknown as [string, RequestInit];
    expect(url).toBe('http://127.0.0.1:20999/api/experience/ask');
    expect(init.method).toBe('POST');
    expect(JSON.parse(String(init.body))).toMatchObject({
      text: 'mostra o status do deploy',
      responseProfile: 'dev',
      sessionId: 's-1',
    });
  });

  it('surfaces the engine status for rejected commands', async () => {
    process.env.ZAVORTH_CONTROL_PORT = '20998';
    const fetchMock = jest.fn().mockResolvedValue(jsonResponse({ ok: false, error: 'bad' }, 400));

    const result = await askControlEngineExperience({ text: '' }, fetchMock as unknown as typeof fetch);

    expect(result.ok).toBe(false);
    expect(result.status).toBe(400);
    expect(result.chat).toMatchObject({ ok: false });
  });

  it('raises a typed error when the control engine is unreachable', async () => {
    process.env.ZAVORTH_CONTROL_PORT = '20997';
    const fetchMock = jest.fn().mockRejectedValue(new Error('ECONNREFUSED'));

    await expect(
      askControlEngineExperience({ text: 'oi' }, fetchMock as unknown as typeof fetch),
    ).rejects.toBeInstanceOf(ControlEngineUnavailableError);
  });
});