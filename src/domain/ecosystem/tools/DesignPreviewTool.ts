import { BaseTool } from './BaseTool.js';
import type { ToolDefinition } from '../../../domain/providers/domain/ports/ILanguageModelProvider.ts';
import {
  ChannelStudioBridgeService,
  type StudioPreviewDispatchRequest,
} from '../../surface/design/ChannelStudioBridgeService.js';

export class DesignPreviewTool extends BaseTool {
  public readonly name = 'zavorth_design_preview';

  public readonly description =
    'Dispatches interactive design prototypes, rendered 2026 hardware chassis screenshots (iPhone 17 Pro, Galaxy S26 Ultra, Xiaomi 15 Pro, desktop), and secure ephemeral share links to any messaging channel or surface using dynamic affordance projection.';

  public readonly parameters: ToolDefinition['parameters'] = {
    type: 'object',
    properties: {
      session_id: {
        type: 'string',
        description: 'Target canvas session ID to preview.',
      },
      attempt_id: {
        type: 'string',
        description: 'Optional attempt ID (defaults to active attempt).',
      },
      variant_id: {
        type: 'string',
        description: 'Optional target variant ID.',
      },
      channel: {
        type: 'string',
        description: 'Destination surface or channel identifier (e.g. "telegram", "discord", "whatsapp", "cli", "web", "plain"). Dynamic affordance policy will determine button and attachment rendering automatically.',
      },
      device: {
        type: 'string',
        enum: ['iphone-17-pro', 'galaxy-s26-ultra', 'xiaomi-15-pro', 'desktop'],
        description: 'Device viewport and hardware frame for screenshot render: "iphone-17-pro", "galaxy-s26-ultra", "xiaomi-15-pro", or "desktop" (default: "iphone-17-pro").',
      },
      ttl_minutes: {
        type: 'number',
        description: 'Expiration TTL in minutes for the generated ephemeral share link (default: 30 minutes).',
      },
    },
    required: ['session_id'],
  };

  private readonly bridgeService: ChannelStudioBridgeService;

  public constructor(options?: { bridgeService?: ChannelStudioBridgeService }) {
    super();
    this.bridgeService = options?.bridgeService || new ChannelStudioBridgeService();
  }

  public async execute(args: Record<string, unknown>): Promise<string> {
    const sessionId = typeof args.session_id === 'string' ? args.session_id.trim() : '';
    if (!sessionId) {
      throw new Error('Field "session_id" is required to dispatch design preview.');
    }

    const attemptId = typeof args.attempt_id === 'string' ? args.attempt_id.trim() : undefined;
    const variantId = typeof args.variant_id === 'string' ? args.variant_id.trim() : undefined;
    const channel = typeof args.channel === 'string' ? args.channel.trim() : 'plain';
    const device = (typeof args.device === 'string' ? args.device.trim() : 'iphone-17-pro') as StudioPreviewDispatchRequest['device'];
    const ttlMinutes = typeof args.ttl_minutes === 'number' && args.ttl_minutes > 0 ? args.ttl_minutes : 30;

    const result = await this.bridgeService.dispatchStudioPreview({
      sessionId,
      attemptId,
      variantId,
      channel,
      device,
      ttlMinutes,
      requestedBy: 'agent-tool-call',
    });

    const lines: string[] = [
      result.formattedSummary,
      `- **Surface Profile**: \`${result.surfaceProfile.label}\` (Target: \`${result.surfaceProfile.renderTarget}\`)`,
      `- **Screenshot Attached**: ${result.screenshot ? 'Yes (base64 image block included in SurfaceResponse)' : result.screenshotDegraded ? 'No (Fail-Soft timeout fallback applied)' : 'No (channel does not support attachments)'}`,
      `- **Projected Native Actions**: ${result.renderedResponse.actions.length > 0 ? result.renderedResponse.actions.map((r) => r.actions.map((a) => a.label).join(', ')).join(' | ') : 'None'}`,
    ];

    if (result.renderedResponse.format === 'plain' || result.renderedResponse.format === 'cli') {
      lines.push('', '```text', result.renderedResponse.text, '```');
    }

    return lines.join('\n');
  }
}
