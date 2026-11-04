import { BaseTool } from './BaseTool.js';
import type { ToolDefinition } from '../../../domain/providers/domain/ports/ILanguageModelProvider.js';
import {
  WebCaptureService,
} from '../../surface/design/WebCaptureService.js';

export class WebCaptureTool extends BaseTool {
  public readonly name = 'zavorth_web_capture';

  public readonly description =
    'Safely inspects and captures external web page styling, taking an optional layout screenshot and extracting concise design tokens (colors, typography, spacing, border radii) strictly under 300 tokens with full anti-SSRF protection and resource blocking.';

  public readonly parameters: ToolDefinition['parameters'] = {
    type: 'object',
    properties: {
      url: {
        type: 'string',
        description:
          'Target public web URL to inspect (e.g., "https://stripe.com" or "https://linear.app"). Must be HTTP or HTTPS. Localhost, loopback, private CIDR ranges, and cloud metadata are strictly blocked.',
      },
      capture_screenshot: {
        type: 'boolean',
        description: 'Whether to take a PNG screenshot of the rendered page (default: true).',
      },
      width: {
        type: 'number',
        description: 'Viewport width in pixels (default: 1280).',
      },
      height: {
        type: 'number',
        description: 'Viewport height in pixels (default: 800).',
      },
      timeout_ms: {
        type: 'number',
        description: 'Navigation timeout in milliseconds (default: 15000, max: 30000).',
      },
    },
    required: ['url'],
  };

  private readonly webCaptureService: WebCaptureService;

  public constructor(options?: { webCaptureService?: WebCaptureService }) {
    super();
    this.webCaptureService = options?.webCaptureService || new WebCaptureService();
  }

  public async execute(args: Record<string, unknown>): Promise<string> {
    const rawUrl = typeof args.url === 'string' ? args.url.trim() : '';
    if (!rawUrl) {
      throw new Error('Field "url" is required for zavorth_web_capture.');
    }

    const captureScreenshot = args.capture_screenshot !== false;
    const width = typeof args.width === 'number' && args.width > 0 ? args.width : 1280;
    const height = typeof args.height === 'number' && args.height > 0 ? args.height : 800;
    const timeoutMs =
      typeof args.timeout_ms === 'number' && args.timeout_ms > 0
        ? Math.min(args.timeout_ms, 30000)
        : 15000;

    const result = await this.webCaptureService.capture({
      url: rawUrl,
      captureScreenshot,
      viewport: { width, height },
      timeoutMs,
    });

    return result.extractedSummary;
  }
}
