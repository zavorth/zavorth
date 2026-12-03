import { NextRequest } from 'next/server';
import { OnboardingRevisionConflictError } from '../../../src/domain/onboarding/domain/errors/OnboardingErrors.js';

const mockGetUnifiedSnapshot = jest.fn();
const mockExecuteUnifiedAction = jest.fn();
const mockRequireManagementAuth = jest.fn();
const mockBuildModelPickerProduct = jest.fn();
const mockLoggerWarn = jest.fn();

jest.mock('@/lib/api/requireManagementAuth', () => ({
  requireManagementAuth: mockRequireManagementAuth,
}));

jest.mock('@/shared/utils/logger', () => ({
  logger: { warn: mockLoggerWarn, debug: jest.fn() },
}));

jest.mock('../../../src/domain/providers/catalog/ProviderMeshOnboardingProductService.js', () => ({
  ProviderMeshOnboardingProductService: jest.fn().mockImplementation(() => ({
    buildProduct: mockBuildModelPickerProduct,
  })),
}));

jest.mock('../../../src/domain/onboarding/application/services/OnboardingApplicationService.js', () => ({
  OnboardingApplicationService: jest.fn().mockImplementation(() => ({
    getUnifiedSnapshot: mockGetUnifiedSnapshot,
    executeUnifiedAction: mockExecuteUnifiedAction,
    executeUnifiedActionAsync: mockExecuteUnifiedAction,
  })),
}));

import { GET, POST } from '../../../src/ai-gateway/app/api/onboarding/unified/route.js';
import { GET as getModelPicker } from '../../../src/ai-gateway/app/api/onboarding/model-picker/route.js';

describe('Unified onboarding HTTP contract', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    mockRequireManagementAuth.mockResolvedValue(null);
    mockGetUnifiedSnapshot.mockReturnValue({ contractVersion: 'zavorth-onboarding-journey/1', revision: 0 });
  });

  it('requires management authentication before reading state', async () => {
    mockRequireManagementAuth.mockResolvedValue(Response.json({ error: 'Authentication required' }, { status: 401 }));

    const response = await GET(new NextRequest('http://localhost/api/onboarding/unified'));

    expect(response.status).toBe(401);
    expect(mockGetUnifiedSnapshot).not.toHaveBeenCalled();
  });

  it('reads the requested subject and workspace scope', async () => {
    const response = await GET(new NextRequest(
      'http://localhost/api/onboarding/unified?subjectId=subject-1&workspaceId=workspace-1',
    ));

    expect(response.status).toBe(200);
    expect(mockGetUnifiedSnapshot).toHaveBeenCalledWith({
      subjectId: 'subject-1',
      workspaceId: 'workspace-1',
    });
    expect((await response.json()).success).toBe(true);
  });

  it('validates actions and rejects credential-shaped fields', async () => {
    const response = await POST(jsonRequest({
      action: 'save_draft',
      actionId: 'draft-1',
      expectedRevision: 0,
      draft: {
        step: 'provider',
        providerId: 'openai',
        apiKey: 'must-never-be-accepted',
      },
    }));

    expect(response.status).toBe(400);
    expect(mockExecuteUnifiedAction).not.toHaveBeenCalled();
  });

  it('rejects credential material inside otherwise valid string fields', async () => {
    const response = await POST(jsonRequest({
      action: 'save_draft',
      actionId: 'draft-secret-1',
      expectedRevision: 0,
      draft: {
        step: 'provider',
        providerId: 'openai',
        modelId: 'sk-proj-abcdefghijklmnopqrstuvwxyz123456',
      },
    }));

    expect(response.status).toBe(400);
    expect(mockExecuteUnifiedAction).not.toHaveBeenCalled();
    const body = await response.json();
    expect(body.error).toEqual({
      code: 'INVALID_ONBOARDING_ACTION',
      message: 'Invalid onboarding action payload.',
    });
    expect(JSON.stringify(body)).not.toContain('sk-proj-abcdefghijklmnopqrstuvwxyz123456');
  });

  it('returns the current projection and replay marker from the application service', async () => {
    mockExecuteUnifiedAction.mockReturnValue({
      snapshot: { contractVersion: 'zavorth-onboarding-journey/1', revision: 4 },
      receipt: { actionId: 'start-1', resultingRevision: 1 },
      replayed: true,
    });

    const response = await POST(jsonRequest({
      action: 'start',
      actionId: 'start-1',
      expectedRevision: 0,
      surface: 'web',
      locale: 'pt-BR',
    }));

    expect(response.status).toBe(200);
    expect(mockExecuteUnifiedAction).toHaveBeenCalledWith(expect.objectContaining({
      action: 'start',
      locale: 'pt',
      subjectId: 'local-user',
      workspaceId: 'default',
    }));
    expect(await response.json()).toEqual(expect.objectContaining({ success: true, replayed: true }));
  });

  it('maps optimistic concurrency conflicts to 409', async () => {
    mockExecuteUnifiedAction.mockImplementation(() => {
      throw new OnboardingRevisionConflictError(2, 1);
    });

    const response = await POST(jsonRequest({
      action: 'reset',
      actionId: 'reset-1',
      expectedRevision: 1,
    }));

    expect(response.status).toBe(409);
    expect((await response.json()).error.code).toBe('ONBOARDING_REVISION_CONFLICT');
  });

  it('suppresses sensitive internal error details from responses and logs', async () => {
    const sensitiveValue = 'sk-proj-internal-error-must-not-leak-123456';
    mockGetUnifiedSnapshot.mockImplementation(() => {
      throw new Error(`Provider failed with ${sensitiveValue}`);
    });

    const response = await GET(new NextRequest('http://localhost/api/onboarding/unified'));
    const body = await response.json();

    expect(response.status).toBe(500);
    expect(body.error).toEqual({
      code: 'ONBOARDING_INTERNAL_ERROR',
      message: 'Unified onboarding operation failed.',
    });
    expect(JSON.stringify(body)).not.toContain(sensitiveValue);
    expect(JSON.stringify(mockLoggerWarn.mock.calls)).not.toContain(sensitiveValue);
  });

  it('returns a stable public model-picker failure without logging raw errors', async () => {
    const sensitiveValue = 'Bearer model-picker-secret-must-not-leak-123456';
    mockBuildModelPickerProduct.mockImplementation(() => {
      throw new Error(`Model catalog failed with ${sensitiveValue}`);
    });

    const response = await getModelPicker(
      new NextRequest('http://localhost/api/onboarding/model-picker'),
    );
    const body = await response.json();

    expect(response.status).toBe(500);
    expect(body.error).toEqual({
      type: 'model_picker_failed',
      message: 'Model picker failed',
    });
    expect(JSON.stringify(body)).not.toContain(sensitiveValue);
    expect(JSON.stringify(mockLoggerWarn.mock.calls)).not.toContain(sensitiveValue);
  });
});

function jsonRequest(body: unknown): NextRequest {
  return new NextRequest('http://localhost/api/onboarding/unified', {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify(body),
  });
}
