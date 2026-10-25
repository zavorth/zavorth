import { BaseTool } from './BaseTool.js';
import type { ToolDefinition } from '../../../domain/providers/domain/ports/ILanguageModelProvider.ts';
import {
  SurfaceWidgetStore,
} from '../../surface/widgets/SurfaceWidgetStore.js';
import type { SurfaceBlock } from '../../surface/application/surface-response/SurfaceResponseContract.js';
import { logger } from '../../../logger.js';

export class DashboardPinTool extends BaseTool {
  public readonly name = 'dashboard_pin';

  public readonly description =
    'Pins, updates, or unpins interactive living widgets (tables, charts, progress bars, forms, embed URLs) on the user dashboard across Web Control, Desktop, CLI, and mobile Mini Apps.';

  public readonly parameters: ToolDefinition['parameters'] = {
    type: 'object',
    properties: {
      action: {
        type: 'string',
        description: "Action to perform: 'pin', 'unpin', 'update', 'list'.",
      },
      sessionId: {
        type: 'string',
        description: 'Session ID owning the pinned widgets.',
      },
      widgetId: {
        type: 'string',
        description: 'Unique widget ID (required for update and unpin, optional for pin).',
      },
      block: {
        type: 'object',
        description: 'SurfaceBlock JSON to pin or update (table, chart, progress, form, embed-url, text, list).',
      },
      position: {
        type: 'number',
        description: 'Display order position index for the pinned widget.',
      },
      surfaceTarget: {
        type: 'string',
        description: "Target surface: 'all', 'web', 'desktop', 'cli', 'channel'. Defaults to 'all'.",
      },
    },
    required: ['action'],
  };

  private readonly widgetStore: SurfaceWidgetStore;

  constructor(store?: SurfaceWidgetStore) {
    super();
    this.widgetStore = store || new SurfaceWidgetStore();
  }

  public async execute(args: Record<string, unknown>): Promise<string> {
    const action = String(args.action || '').trim().toLowerCase();
    const sessionId = String(args.sessionId || 'default-session').trim();

    try {
      switch (action) {
        case 'pin': {
          if (!args.block || typeof args.block !== 'object') {
            return JSON.stringify({ error: 'A valid block object is required to pin a widget.' });
          }

          const block = args.block as SurfaceBlock;
          const widgetId = typeof args.widgetId === 'string' ? args.widgetId : undefined;
          const position = typeof args.position === 'number' ? args.position : 0;
          const surfaceTarget = typeof args.surfaceTarget === 'string' ? args.surfaceTarget : 'all';

          const receipt = await this.widgetStore.pinWidget({
            sessionId,
            widgetId,
            block,
            position,
            surfaceTarget,
          });

          return JSON.stringify({
            success: true,
            action: 'pinned',
            receipt,
          });
        }

        case 'update': {
          const widgetId = String(args.widgetId || '').trim();
          if (!widgetId) {
            return JSON.stringify({ error: 'widgetId is required for update.' });
          }
          if (!args.block || typeof args.block !== 'object') {
            return JSON.stringify({ error: 'A valid block object is required to update a widget.' });
          }

          const block = args.block as SurfaceBlock;
          const receipt = await this.widgetStore.updateWidget(widgetId, block);

          if (!receipt) {
            return JSON.stringify({ error: `Widget not found: ${widgetId}` });
          }

          return JSON.stringify({
            success: true,
            action: 'updated',
            receipt,
          });
        }

        case 'unpin': {
          const widgetId = String(args.widgetId || '').trim();
          if (!widgetId) {
            return JSON.stringify({ error: 'widgetId is required for unpin.' });
          }

          const receipt = await this.widgetStore.unpinWidget(widgetId);
          if (!receipt) {
            return JSON.stringify({ error: `Widget not found: ${widgetId}` });
          }

          return JSON.stringify({
            success: true,
            action: 'unpinned',
            receipt,
          });
        }

        case 'list': {
          const surfaceTarget = typeof args.surfaceTarget === 'string' ? args.surfaceTarget : undefined;
          const widgets = await this.widgetStore.listPinnedWidgets(sessionId, surfaceTarget);

          return JSON.stringify({
            success: true,
            sessionId,
            count: widgets.length,
            widgets,
          });
        }

        default:
          return JSON.stringify({
            error: `Unknown action: '${action}'. Supported: 'pin', 'update', 'unpin', 'list'.`,
          });
      }
    } catch (error: unknown) {
      logger.error('[DashboardPinTool] Execution error:', error);
      return JSON.stringify({
        error: error instanceof Error ? error.message : 'Internal error in DashboardPinTool',
      });
    }
  }
}
