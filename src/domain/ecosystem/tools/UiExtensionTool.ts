import { BaseTool } from './BaseTool.js';
import type { ToolDefinition } from '../../../domain/providers/domain/ports/ILanguageModelProvider.ts';
import { UiExtensionRegistry } from '../../../domain/surface/ui-extensions/UiExtensionRegistry.js';
import type {
  UiExtensionDescriptor,
  UiExtensionSlot,
} from '../../../contracts/ui/UiExtensionContract.js';

export class UiExtensionTool extends BaseTool {
  public readonly name = 'ui_extension';
  public readonly description =
    'Registers, unregisters, lists, and inspects dynamic UI extension components across Desktop and Web Dashboard slots (desktop.sidebar, desktop.card, desktop.modal, dashboard.tab, dashboard.widget).';

  public readonly parameters: ToolDefinition['parameters'] = {
    type: 'object',
    properties: {
      action: {
        type: 'string',
        enum: ['register', 'unregister', 'list', 'get', 'inspect'],
        description: 'Action to perform on UI extensions: "register", "unregister", "list", "get", or "inspect".',
      },
      id: {
        type: 'string',
        description: 'Unique extension identifier (e.g. "desktop.ai-performance-card", "dashboard.mods-tab").',
      },
      slot: {
        type: 'string',
        description:
          'Target UI slot location for the extension component. Supports standard slots ("desktop.sidebar", "desktop.card", "desktop.modal", "dashboard.tab", "dashboard.widget") or any custom surface slot format (e.g. "desktop.footer", "mobile.card", "canvas.overlay").',
      },
      title: {
        type: 'string',
        description: 'Human-readable title for the extension component.',
      },
      description: {
        type: 'string',
        description: 'Optional description of the extension functionality and purpose.',
      },
      componentCode: {
        type: 'string',
        description: 'Optional TSX/React component code for dynamic rendering.',
      },
      metadata: {
        type: 'object',
        description: 'Optional arbitrary metadata associated with the extension.',
      },
      enabled: {
        type: 'boolean',
        description: 'Whether the extension is enabled. Defaults to true.',
      },
    },
    required: ['action'],
  };

  private readonly registry: UiExtensionRegistry;

  constructor(registry?: UiExtensionRegistry) {
    super();
    this.registry = registry || UiExtensionRegistry.getInstance();
  }

  public async execute(args: Record<string, unknown>): Promise<string> {
    const action = String(args.action || '').trim().toLowerCase();

    switch (action) {
      case 'register': {
        const id = typeof args.id === 'string' && args.id.trim().length > 0
          ? args.id.trim()
          : `ui-ext-${Date.now()}`;
        const slot = (typeof args.slot === 'string' ? args.slot.trim() : 'desktop.card') as UiExtensionSlot;
        const title = typeof args.title === 'string' && args.title.trim().length > 0
          ? args.title.trim()
          : 'Dynamic Extension';
        const incomingMetadata = typeof args.metadata === 'object' && args.metadata !== null
          ? (args.metadata as Record<string, unknown>)
          : {};
        const description =
          typeof args.description === 'string' && args.description.trim().length > 0
            ? args.description.trim()
            : typeof incomingMetadata.description === 'string'
            ? incomingMetadata.description
            : undefined;
        const componentCode =
          typeof args.componentCode === 'string' && args.componentCode.trim().length > 0
            ? args.componentCode
            : typeof incomingMetadata.componentCode === 'string'
            ? incomingMetadata.componentCode
            : undefined;
        const enabled = args.enabled !== false;

        const descriptor: UiExtensionDescriptor = {
          id,
          slot,
          title,
          enabled,
          componentCode,
          description,
          metadata: {
            ...incomingMetadata,
            ...(description ? { description } : {}),
            ...(componentCode ? { componentCode } : {}),
          },
        };

        this.registry.register(descriptor);
        return JSON.stringify({
          status: 'success',
          action: 'register',
          extension: descriptor,
          message: `Successfully registered UI extension "${id}" in slot "${slot}".`,
        });
      }

      case 'unregister': {
        const id = typeof args.id === 'string' ? args.id.trim() : '';
        if (!id) {
          return JSON.stringify({
            status: 'error',
            message: 'Parameter "id" is required for unregister action.',
          });
        }
        const removed = this.registry.unregister(id);
        return JSON.stringify({
          status: 'success',
          action: 'unregister',
          id,
          removed,
          message: removed
            ? `Successfully unregistered UI extension "${id}".`
            : `Extension "${id}" was not registered.`,
        });
      }

      case 'inspect':
      case 'get': {
        const id = typeof args.id === 'string' ? args.id.trim() : '';
        if (!id) {
          return JSON.stringify({
            status: 'error',
            message: 'Parameter "id" is required for inspect / get action.',
          });
        }
        const ext = this.registry.get(id);
        if (!ext) {
          return JSON.stringify({
            status: 'not_found',
            id,
            message: `UI extension "${id}" not found.`,
          });
        }
        return JSON.stringify({
          status: 'success',
          action: 'get',
          extension: ext,
        });
      }

      case 'list': {
        const slot = typeof args.slot === 'string' && args.slot.trim().length > 0
          ? (args.slot.trim() as UiExtensionSlot)
          : undefined;

        if (slot) {
          const extensions = this.registry.getExtensionsForSlot(slot);
          return JSON.stringify({
            status: 'success',
            action: 'list',
            slot,
            count: extensions.length,
            extensions,
          });
        }

        const all = this.registry.listAll();
        return JSON.stringify({
          status: 'success',
          action: 'list',
          count: all.length,
          extensions: all,
        });
      }

      default:
        return JSON.stringify({
          status: 'error',
          message: `Unknown action "${action}". Valid actions are: register, unregister, list, get.`,
        });
    }
  }
}
