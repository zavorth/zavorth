import { DesignShareTool } from '../../../../src/domain/ecosystem/tools/DesignShareTool.js';
import type { CanvasShareLinkService } from '../../../../src/domain/surface/design/CanvasShareLinkService.js';

type AnyAsPartial = {
  <T>(input: unknown): T;
};
const asPartial = ((input: unknown) => input) as AnyAsPartial;

describe('DesignShareTool (zavorth_design_share)', () => {
  it('exposes correct metadata and parameter schema', () => {
    const tool = new DesignShareTool({
      service: asPartial<CanvasShareLinkService>({}),
    });

    expect(tool.name).toBe('zavorth_design_share');
    expect(tool.description).toContain('shareable preview links');
    expect(tool.parameters.properties.action).toBeDefined();
    expect(tool.parameters.required).toContain('action');
  });

  it('executes "create" action and formats shareable URL markdown', async () => {
    const createShareLinkMock = jest.fn().mockResolvedValue({
      token: 'zvsh_1234567890abcdef',
      sessionId: 'session-share-tool',
      attemptId: 'att_1',
      permission: 'view',
      shareableUrl: 'http://127.0.0.1:4040/session/session-share-tool/share/zvsh_1234567890abcdef',
      createdBy: 'user',
      createdAt: new Date().toISOString(),
      expiresAt: new Date(Date.now() + 1800000).toISOString(),
      revoked: false,
      accessCount: 0,
    });

    const tool = new DesignShareTool({
      service: asPartial<CanvasShareLinkService>({ createShareLink: createShareLinkMock }),
    });

    const response = await tool.execute({
      action: 'create',
      session_id: 'session-share-tool',
      permission: 'view',
    });

    expect(createShareLinkMock).toHaveBeenCalledWith(expect.objectContaining({
      sessionId: 'session-share-tool',
      permission: 'view',
    }));

    expect(response).toContain('Shareable Prototype Link Created');
    expect(response).toContain('http://127.0.0.1:4040/session/session-share-tool/share/zvsh_1234567890abcdef');
    expect(response).toContain('Permission Tier**: `view`');
  });

  it('executes "get", "revoke", and "list" actions', async () => {
    const getShareLinkMock = jest.fn().mockReturnValue({
      token: 'zvsh_test',
      sessionId: 'session-1',
      shareableUrl: 'http://127.0.0.1:4040/share/zvsh_test',
      permission: 'comment',
      accessCount: 4,
      expiresAt: '2026-10-03T12:00:00.000Z',
      revoked: false,
    });
    const revokeShareLinkMock = jest.fn().mockReturnValue(true);
    const listShareLinksMock = jest.fn().mockReturnValue([
      {
        token: 'zvsh_test_12345',
        permission: 'view',
        revoked: false,
        accessCount: 2,
        expiresAt: '2026-10-03T12:00:00.000Z',
      },
    ]);

    const tool = new DesignShareTool({
      service: asPartial<CanvasShareLinkService>({
        getShareLink: getShareLinkMock,
        revokeShareLink: revokeShareLinkMock,
        listShareLinks: listShareLinksMock,
      }),
    });

    const getRes = await tool.execute({ action: 'get', token: 'zvsh_test' });
    expect(getRes).toContain('Share Link Details');
    expect(getRes).toContain('zvsh_test');

    const revokeRes = await tool.execute({ action: 'revoke', token: 'zvsh_test' });
    expect(revokeRes).toContain('Share Link Revoked');

    const listRes = await tool.execute({ action: 'list' });
    expect(listRes).toContain('Active Share Links (1)');
    expect(listRes).toContain('zvsh_test_12...');
  });
});
