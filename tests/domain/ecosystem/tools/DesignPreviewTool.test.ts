import { DesignPreviewTool } from '../../../../src/domain/ecosystem/tools/DesignPreviewTool.js';
import type { ChannelStudioBridgeService, StudioPreviewDispatchResult } from '../../../../src/domain/surface/design/ChannelStudioBridgeService.js';

type AnyAsPartial = {
  <T>(input: unknown): T;
};
const asPartial = ((input: unknown) => input) as AnyAsPartial;

describe('DesignPreviewTool (zavorth_design_preview)', () => {
  it('exposes correct metadata and parameter schema', () => {
    const tool = new DesignPreviewTool({
      bridgeService: asPartial<ChannelStudioBridgeService>({}),
    });

    expect(tool.name).toBe('zavorth_design_preview');
    expect(tool.description).toContain('interactive design prototypes');
    expect(tool.parameters.properties.session_id).toBeDefined();
    expect(tool.parameters.properties.channel).toBeDefined();
    expect(tool.parameters.properties.device).toBeDefined();
    expect(tool.parameters.required).toContain('session_id');
  });

  it('rejects execution if session_id is missing or blank', async () => {
    const tool = new DesignPreviewTool({
      bridgeService: asPartial<ChannelStudioBridgeService>({}),
    });

    await expect(tool.execute({})).rejects.toThrow('Field "session_id" is required to dispatch design preview.');
    await expect(tool.execute({ session_id: '   ' })).rejects.toThrow('Field "session_id" is required to dispatch design preview.');
  });

  it('executes preview dispatch and formats result with surface profile and native actions', async () => {
    const mockDispatchResult: StudioPreviewDispatchResult = {
      sessionId: 'session-preview-tool',
      attemptId: 'att-1',
      shareLink: {
        token: 'zvsh_preview_123',
        sessionId: 'session-preview-tool',
        attemptId: 'att-1',
        permission: 'view',
        shareableUrl: 'http://127.0.0.1:4040/session/session-preview-tool/share/zvsh_preview_123',
        createdBy: 'agent-tool-call',
        createdAt: new Date().toISOString(),
        expiresAt: new Date(Date.now() + 1800000).toISOString(),
        revoked: false,
        accessCount: 0,
      },
      surfaceProfile: {
        surfaceId: 'telegram-default',
        label: 'Telegram Bot',
        channel: 'telegram',
        clientType: 'mobile',
        renderTarget: 'telegram',
        affordances: {
          inline_buttons: true,
          attachment: true,
          audio_stream: false,
          modal_dialog: false,
          color_terminal: false,
          rich_text: true,
        },
      },
      surfaceResponse: {
        id: 'resp-1',
        intent: 'status',
        blocks: [],
        actions: [],
      },
      renderedResponse: {
        format: 'telegram',
        nativePayload: {},
        actions: [
          {
            row: 0,
            actions: [
              { id: '1', label: 'Open Interactive Studio' },
              { id: '2', label: 'Next Variant' },
            ],
          },
        ],
      },
      screenshot: {
        sessionId: 'session-preview-tool',
        attemptId: 'att-1',
        viewport: { width: 393, height: 852, name: 'iphone-17-pro' },
        base64Data: 'abc',
        mimeType: 'image/png',
        artifactRef: {
          artifactId: 'art-1',
          storageUri: 'file:///tmp/snap.png',
          sha256: 'abc',
          mimeType: 'image/png',
          byteLength: 100,
          capturedAt: new Date().toISOString(),
        },
        policyDecision: {
          allowed: true,
          riskLevel: 'low',
          reasons: [],
          timestamp: new Date().toISOString(),
        },
        observations: [],
        promptInjectionDetected: false,
        capturedAt: new Date().toISOString(),
      },
      screenshotDegraded: false,
      formattedSummary: '### Zavorth Studio — Prototype\n- **Interactive URL**: [http://127.0.0.1:4040/session/session-preview-tool/share/zvsh_preview_123](http://127.0.0.1:4040/session/session-preview-tool/share/zvsh_preview_123)',
    };

    const dispatchMock = jest.fn().mockResolvedValue(mockDispatchResult);
    const bridgeServiceMock = asPartial<ChannelStudioBridgeService>({
      dispatchStudioPreview: dispatchMock,
    });

    const tool = new DesignPreviewTool({ bridgeService: bridgeServiceMock });

    const result = await tool.execute({
      session_id: 'session-preview-tool',
      channel: 'telegram',
      device: 'iphone-17-pro',
      ttl_minutes: 45,
    });

    expect(dispatchMock).toHaveBeenCalledWith(
      expect.objectContaining({
        sessionId: 'session-preview-tool',
        channel: 'telegram',
        device: 'iphone-17-pro',
        ttlMinutes: 45,
        requestedBy: 'agent-tool-call',
      }),
    );

    expect(result).toContain('Zavorth Studio — Prototype');
    expect(result).toContain('zvsh_preview_123');
    expect(result).toContain('Surface Profile**: `Telegram Bot`');
    expect(result).toContain('Screenshot Attached**: Yes');
    expect(result).toContain('Open Interactive Studio, Next Variant');
  });

  it('includes projected CLI/plain text block when rendered format is plain or cli', async () => {
    const mockDispatchResult: StudioPreviewDispatchResult = {
      sessionId: 'session-preview-cli',
      attemptId: 'att-1',
      shareLink: {
        token: 'zvsh_cli_123',
        sessionId: 'session-preview-cli',
        attemptId: 'att-1',
        permission: 'view',
        shareableUrl: 'http://127.0.0.1:4040/session/session-preview-cli/share/zvsh_cli_123',
        createdBy: 'agent-tool-call',
        createdAt: new Date().toISOString(),
        expiresAt: new Date(Date.now() + 1800000).toISOString(),
        revoked: false,
        accessCount: 0,
      },
      surfaceProfile: {
        surfaceId: 'plain-fallback',
        label: 'Plain / Text Surface',
        channel: 'plain',
        clientType: 'cli',
        renderTarget: 'plain',
        affordances: {
          inline_buttons: false,
          attachment: false,
          audio_stream: false,
          modal_dialog: false,
          color_terminal: false,
          rich_text: false,
        },
      },
      surfaceResponse: {
        id: 'resp-2',
        intent: 'status',
        blocks: [],
        actions: [],
      },
      renderedResponse: {
        format: 'plain',
        text: 'Prototype:\n[1] Open Interactive Studio\n[2] Next Variant',
        actions: [],
      },
      screenshot: null,
      screenshotDegraded: false,
      formattedSummary: '### Zavorth Studio — CLI Prototype',
    };

    const dispatchMock = jest.fn().mockResolvedValue(mockDispatchResult);
    const bridgeServiceMock = asPartial<ChannelStudioBridgeService>({
      dispatchStudioPreview: dispatchMock,
    });

    const tool = new DesignPreviewTool({ bridgeService: bridgeServiceMock });

    const result = await tool.execute({
      session_id: 'session-preview-cli',
      channel: 'plain',
    });

    expect(result).toContain('Surface Profile**: `Plain / Text Surface`');
    expect(result).toContain('Screenshot Attached**: No (channel does not support attachments)');
    expect(result).toContain('```text');
    expect(result).toContain('[1] Open Interactive Studio');
    expect(result).toContain('[2] Next Variant');
  });
});
