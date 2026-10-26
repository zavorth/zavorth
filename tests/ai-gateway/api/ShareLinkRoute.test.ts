jest.mock(
  '@/shared/utils/logger',
  () => ({
    logger: { info: jest.fn(), warn: jest.fn(), error: jest.fn(), debug: jest.fn() },
  }),
  { virtual: true },
);

const mockGetShareLink = jest.fn();

jest.mock('../../../src/domain/workspace/sharing/ShareLinkGatewayService', () => ({
  ShareLinkGatewayService: jest.fn().mockImplementation(() => ({
    getShareLink: mockGetShareLink,
  })),
}));

import { GET } from '../../../src/ai-gateway/app/api/share/[token]/route';

function requestFor(token: string): Parameters<typeof GET>[1] {
  return { params: Promise.resolve({ token }) };
}

describe('GET /api/share/[token]', () => {
  beforeEach(() => {
    mockGetShareLink.mockReset();
  });

  it('rejects tokens that are not share capabilities without consulting the store', async () => {
    const response = await GET(new Request('https://.test/api/share/nope'), requestFor('nope'));
    expect(response.status).toBe(404);
    expect(mockGetShareLink).not.toHaveBeenCalled();
  });

  it('serves the shared payload for a valid token', async () => {
    mockGetShareLink.mockReturnValue({
      valid: true,
      share: {
        id: 'share-1',
        kind: 'transcript',
        targetId: 'session-9',
        label: 'Migration report',
        createdAt: '2026-09-01T00:00:00.000Z',
        expiresAt: null,
        payload: { lines: ['done'] },
      },
    });
    const response = await GET(new Request('https://test'), requestFor('zshare_abc'));
    expect(response.status).toBe(200);
    const body = await response.json();
    expect(body).toMatchObject({
      ok: true,
      share: { label: 'Migration report', payload: { lines: ['done'] } },
    });
  });

  it('reports revoked and expired links as gone', async () => {
    mockGetShareLink.mockReturnValue({ valid: false, reason: 'revoked' });
    expect((await GET(new Request('https://test'), requestFor('zshare_abc'))).status).toBe(410);
    mockGetShareLink.mockReturnValue({ valid: false, reason: 'not_found' });
    expect((await GET(new Request('https://test'), requestFor('zshare_abc'))).status).toBe(404);
  });
});
