import { describe, it, expect, beforeEach, jest } from '@jest/globals';
import {
  PrismMorphicSurfaceBridge,
  type MorphicWidgetInput,
} from '../../../../../src/domain/surface/application/services/PrismMorphicSurfaceBridge.js';
import type { IPrismStateService } from '../../../../../src/domain/surface/application/contracts/IPrismStateBridge.js';

describe('PrismMorphicSurfaceBridge - Frente 5: Universal Morphic Surface & Cross-Channel Affordance', () => {
  let bridge: PrismMorphicSurfaceBridge;
  let mockStateService: IPrismStateService;
  let handledMessages: unknown[];

  const testWidget: MorphicWidgetInput = {
    widgetId: 'server-metrics-1',
    title: 'Cluster Status',
    template: 'metric-card',
    report: {
      nodes: 5,
      activeJobs: 14,
      health: '99.8%',
    },
    actions: [
      { id: 'act-refresh', label: 'Refresh', action: 'refresh_cluster' },
      { id: 'act-scale', label: 'Scale Up', action: 'scale_cluster', payload: { delta: 1 } },
    ],
    rawHtml: '<div class="cluster-card">Cluster Status</div>',
  };

  beforeEach(() => {
    handledMessages = [];
    mockStateService = {
      handlePostMessage: jest.fn(async (msg: unknown) => {
        handledMessages.push(msg);
        return { success: true, code: 'ACTION_ACCEPTED' };
      }),
      getState: jest.fn(async () => null),
      setState: jest.fn(async () => ({} as any)),
      patchState: jest.fn(async () => ({} as any)),
      deleteState: jest.fn(async () => true),
      deleteSessionStates: jest.fn(async () => 0),
      pruneExpiredStates: jest.fn(async () => 0),
      listStates: jest.fn(async () => []),
      subscribeToWidget: jest.fn(() => () => {}),
      getListenerCount: jest.fn(() => 0),
    };

    bridge = new PrismMorphicSurfaceBridge(mockStateService);
  });

  it('projects rich iframe on Desktop / Studio channel', () => {
    const projection = bridge.projectWidgetToSurface(testWidget, 'desktop');

    expect(projection.targetChannel).toBe('desktop');
    expect(projection.representationKind).toBe('rich_iframe');
    expect(projection.htmlMarkup).toContain('Cluster Status');
    expect(projection.contentText).toContain('Cluster Status');
  });

  it('projects inline keyboard buttons and markdown on Telegram channel', () => {
    const projection = bridge.projectWidgetToSurface(testWidget, 'telegram');

    expect(projection.targetChannel).toBe('telegram');
    expect(projection.representationKind).toBe('inline_keyboards');
    expect(projection.contentText).toContain('*Cluster Status*');
    expect(projection.contentText).toContain('• *nodes*');
    expect(projection.telegramInlineKeyboard).toBeDefined();

    // Check keyboard rows
    const keyboard = projection.telegramInlineKeyboard!;
    expect(keyboard.length).toBeGreaterThanOrEqual(1);
    expect(keyboard[0][0].text).toBe('Refresh');
    expect(keyboard[0][0].callback_data).toContain('refresh_cluster');
  });

  it('projects numbered interactive menu on WhatsApp channel', () => {
    const projection = bridge.projectWidgetToSurface(testWidget, 'whatsapp');

    expect(projection.targetChannel).toBe('whatsapp');
    expect(projection.representationKind).toBe('numbered_menu');
    expect(projection.contentText).toContain('*Cluster Status*');
    expect(projection.contentText).toContain('[1] Refresh');
    expect(projection.contentText).toContain('[2] Scale Up');
    expect(projection.interactiveMenuOptions).toBeDefined();
    expect(projection.interactiveMenuOptions![0].number).toBe(1);
    expect(projection.interactiveMenuOptions![0].actionId).toBe('refresh_cluster');
  });

  it('projects unicode table and ASCII frame on CLI / Terminal channel', () => {
    const projection = bridge.projectWidgetToSurface(testWidget, 'terminal');

    expect(projection.targetChannel).toBe('terminal');
    expect(projection.representationKind).toBe('unicode_table');
    expect(projection.terminalAnsiBlock).toBeDefined();
    expect(projection.terminalAnsiBlock).toContain('┌');
    expect(projection.terminalAnsiBlock).toContain('Cluster Status');
    expect(projection.terminalAnsiBlock).toContain('nodes: 5');
    expect(projection.terminalAnsiBlock).toContain('[Refresh]');
  });

  it('dispatches remote actions from Telegram/WhatsApp into PrismStateService with userActivation = true', async () => {
    const dispatched = await bridge.dispatchRemoteAction(
      'server-metrics-1',
      'session-remote-1',
      'scale_cluster',
      { delta: 1 },
    );

    expect(dispatched).toBe(true);
    expect(handledMessages).toHaveLength(1);
    const msg = handledMessages[0] as any;
    expect(msg.type).toBe('action');
    expect(msg.action).toBe('scale_cluster');
    expect(msg.userActivation).toBe(true);
  });
});
