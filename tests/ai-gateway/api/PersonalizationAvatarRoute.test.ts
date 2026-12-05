import { NextRequest } from 'next/server';

const mockRequireManagementAuth = jest.fn();
const mockGetStatus = jest.fn();
const mockGetAvatar = jest.fn();
const mockSetAvatar = jest.fn();

jest.mock('@/lib/api/requireManagementAuth', () => ({
  requireManagementAuth: mockRequireManagementAuth,
}));

jest.mock('@/shared/utils/logger', () => ({
  logger: { warn: jest.fn(), debug: jest.fn() },
}));

jest.mock('../../../src/application/services/FirstRunPersonalizationService.js', () => ({
  FirstRunPersonalizationService: jest.fn().mockImplementation(() => ({
    getStatus: mockGetStatus,
    getAvatar: mockGetAvatar,
    setAvatar: mockSetAvatar,
    applyAnswers: jest.fn(),
  })),
}));

import { AssistantAvatarValidationError } from '../../../src/domain/avatar/AssistantAvatarValue.js';
import { FirstRunPersonalizationService } from '../../../src/application/services/FirstRunPersonalizationService.js';
import { GET, PATCH } from '../../../src/ai-gateway/app/api/onboarding/personalization/route.js';

describe('onboarding personalization avatar HTTP contract', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    mockRequireManagementAuth.mockResolvedValue(null);
    mockGetStatus.mockReturnValue({ pending: false, reasons: [] });
    mockGetAvatar.mockReturnValue('emoji:🦊');
  });

  it('requires management authentication before reading the avatar', async () => {
    mockRequireManagementAuth.mockResolvedValue(Response.json({ error: 'Authentication required' }, { status: 401 }));

    const response = await GET(new NextRequest('http://localhost/api/onboarding/personalization'));

    expect(response.status).toBe(401);
    expect(mockGetAvatar).not.toHaveBeenCalled();
  });

  it('includes the current avatar in the status response', async () => {
    const response = await GET(new NextRequest('http://localhost/api/onboarding/personalization'));

    expect(response.status).toBe(200);
    expect(await response.json()).toEqual(expect.objectContaining({ avatar: 'emoji:🦊' }));
  });

  it('resolves the canonical project root instead of the gateway cwd', async () => {
    await GET(new NextRequest('http://localhost/api/onboarding/personalization'));

    // No override: the service falls back to config.projectRoot, which walks
    // up to the repository root even when the gateway runs from src/ai-gateway.
    expect(jest.mocked(FirstRunPersonalizationService).mock.calls[0]).toEqual([]);
  });

  it('requires management authentication before applying an avatar', async () => {
    mockRequireManagementAuth.mockResolvedValue(Response.json({ error: 'Authentication required' }, { status: 401 }));

    const response = await PATCH(jsonRequest({ avatar: 'preset:aurora' }));

    expect(response.status).toBe(401);
    expect(mockSetAvatar).not.toHaveBeenCalled();
  });

  it('applies a valid avatar and returns the previous and current value', async () => {
    mockSetAvatar.mockReturnValue({ previous: 'emoji:🦊', current: 'preset:aurora' });

    const response = await PATCH(jsonRequest({ avatar: 'preset:aurora' }));

    expect(response.status).toBe(200);
    expect(mockSetAvatar).toHaveBeenCalledWith('preset:aurora');
    expect(await response.json()).toEqual({ previous: 'emoji:🦊', current: 'preset:aurora' });
  });

  it('clears the avatar when the payload carries null', async () => {
    mockSetAvatar.mockReturnValue({ previous: 'emoji:🦊', current: null });

    const response = await PATCH(jsonRequest({ avatar: null }));

    expect(response.status).toBe(200);
    expect(mockSetAvatar).toHaveBeenCalledWith(null);
    expect(await response.json()).toEqual({ previous: 'emoji:🦊', current: null });
  });

  it('rejects an invalid avatar with 400 and never writes', async () => {
    mockSetAvatar.mockImplementation(() => {
      throw new AssistantAvatarValidationError('Unsupported avatar selection.');
    });

    const response = await PATCH(jsonRequest({ avatar: 'https://example.com/avatar.png' }));

    expect(response.status).toBe(400);
    expect(await response.json()).toEqual(expect.objectContaining({
      error: 'Unsupported avatar selection.',
    }));
  });

  it('rejects a payload without an avatar field with 400', async () => {
    const response = await PATCH(jsonRequest({ agentName: 'Zavorth' }));

    expect(response.status).toBe(400);
    expect(mockSetAvatar).not.toHaveBeenCalled();
  });

  it('rejects a non-string avatar with 400', async () => {
    const response = await PATCH(jsonRequest({ avatar: 42 }));

    expect(response.status).toBe(400);
    expect(mockSetAvatar).not.toHaveBeenCalled();
  });
});

function jsonRequest(body: unknown): NextRequest {
  return new NextRequest('http://localhost/api/onboarding/personalization', {
    method: 'PATCH',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify(body),
  });
}
