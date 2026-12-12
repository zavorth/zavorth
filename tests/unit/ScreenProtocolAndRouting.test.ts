import { describe, expect, it, vi } from 'vitest';
import {
  createDefaultScreenServiceRegistry,
  screenFrameMessageSchema,
  screenInputMessageSchema,
  type IScreenService,
  type ScreenViewerConnection,
} from '../../src/domain/ecosystem/tool-runtime/tools/browser/ScreenService.js';
import { BrowserScreenWebSocketService } from '../../src/domain/ecosystem/tool-runtime/tools/browser/BrowserScreenWebSocketService.js';
import { DesktopScreenService } from '../../src/domain/ecosystem/tool-runtime/tools/browser/DesktopScreenService.js';
import { isScreenSocketMessage } from '../../apps/zavorth-desktop/src/core/screen/botScreenTypes.js';

function createStubScreenService(sessionTag: string): IScreenService & {
  dispatchedInputs: unknown[];
} {
  const dispatchedInputs: unknown[] = [];
  return {
    dispatchedInputs,
    status: () => ({
      available: true,
      holder: null,
      epoch: 0,
      reason: sessionTag,
      streaming: false,
    }),
    mintTicket: (viewerId, sessionId) => ({
      ticket: `screen:${viewerId}:1:abc`,
      viewerId,
      sessionId,
      expiresAt: Date.now() + 30_000,
    }),
    redeemTicket: () => null,
    attachViewer: async () => {},
    detachViewer: () => {},
    acquireHumanControl: () => ({ acquired: true, holder: 'human', epoch: 1 }),
    releaseHumanControl: () => ({ released: true, holder: null, epoch: 2 }),
    thumbnail: async () => ({ jpegBase64: null, suppressed: false }),
    dispatchInput: async (_viewerId, message) => {
      dispatchedInputs.push(message);
      return true;
    },
    handleLeaseTransition: () => {},
  };
}

describe('Onda F2: Bot Screen Protocol, Registry Routing & DesktopScreenService', () => {
  it('accepts numeric frame timestamps on both backend and desktop wire validators', () => {
    const wireFrame = {
      type: 'frame' as const,
      sessionId: 'default_tenant',
      jpegBase64: 'AAAA',
      width: 1280,
      height: 720,
      ts: 1733800000000,
    };

    expect(screenFrameMessageSchema.safeParse(wireFrame).success).toBe(true);
    expect(isScreenSocketMessage(wireFrame)).toBe(true);
  });

  it('validates input.key with code and optional modifiers', () => {
    const keyMsg = {
      type: 'input.key' as const,
      sessionId: 'thea',
      action: 'down' as const,
      key: 'Enter',
      code: 'Enter',
      modifiers: 2,
    };

    expect(screenInputMessageSchema.safeParse(keyMsg).success).toBe(true);
  });

  it('routes default_tenant to BrowserScreenService and thea to DesktopScreenService in registry', () => {
    const browserStub = createStubScreenService('browser');
    const desktopStub = createStubScreenService('desktop');
    const registry = createDefaultScreenServiceRegistry(browserStub, desktopStub);

    expect(registry.get('default_tenant')).toBe(browserStub);
    expect(registry.get('thea')).toBe(desktopStub);
    expect(registry.listRegistered?.()).toEqual([browserStub, desktopStub]);

    const wsService = new BrowserScreenWebSocketService(registry);
    expect(wsService).toBeDefined();
  });

  it('broadcasts lease transitions to attached viewers in DesktopScreenService', { timeout: 15000 }, async () => {
    const desktop = new DesktopScreenService({ agentId: 'thea' });
    const sent: unknown[] = [];
    const viewer: ScreenViewerConnection = {
      viewerId: 'viewer-1',
      sessionId: 'thea',
      send: (msg) => sent.push(msg),
    };

    await desktop.attachViewer(viewer);
    sent.length = 0;

    desktop.handleLeaseTransition({
      holder: 'human',
      epoch: 3,
      reason: 'operator takeover',
    });

    expect(sent).toEqual([
      {
        type: 'lease',
        sessionId: 'thea',
        holder: 'human',
        epoch: 3,
        reason: 'operator takeover',
      },
    ]);
  });
});
