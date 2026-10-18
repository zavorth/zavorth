import vm from 'node:vm';
import { z } from 'zod';
import { BaseTool } from './BaseTool.js';
import type { ToolDefinition } from '../../../providers/ILlmProvider.js';
import { logger } from '../../../logger.js';
import {
  ChatWidgetStreamingService,
  type WidgetStreamPayload,
} from '../../surface/application/services/ChatWidgetStreamingService.js';
import type { AgentRunRuntimeEventBus } from '../../execution/infrastructure/agent/AgentRunServiceRuntimeContracts.js';
import type { IPrismTemplateRepository } from '../../surface/application/contracts/IPrismTemplateRepository.js';
import { PrismTemplateCatalog } from '../../surface/infrastructure/templates/PrismTemplateCatalog.js';
import type { IPrismStateService } from '../../surface/application/contracts/IPrismStateBridge.js';
import { PrismStateService } from '../../surface/application/services/PrismStateService.js';
import { ServiceRegistry } from '../../../bootstrap/ServiceRegistry.js';
import { ServiceTokens } from '../../../bootstrap/ServiceTokens.js';

export const showWidgetTemplateEnum = z.enum([
  'html5-micro',
  'react-tailwind',
  'canvas-studio',
  'webgl',
  'mod-custom',
  'metric-card',
  'chart-view',
  'data-table',
  'interactive-form',
  'timeline-view',
  'map-view',
]);

export const showWidgetSchema = z
  .object({
    action: z.enum(['render', 'get_state']).optional().default('render'),
    widget_id: z.string().trim().optional(),
    widgetId: z.string().trim().optional(),
    session_id: z.string().trim().optional(),
    tenant_id: z.string().trim().optional(),
    title: z.string().trim().optional(),
    widget_code: z.string().optional().default(''),
    template: showWidgetTemplateEnum.optional().default('html5-micro'),
    externalScripts: z
      .array(
        z
          .string()
          .trim()
          .url('Invalid URL format for externalScript.')
          .refine((url) => url.startsWith('https://'), {
            message: 'External script URLs must strictly use HTTPS protocol.',
          }),
      )
      .optional()
      .default([]),
    size: z
      .enum(['inline', 'compact', 'expanded', 'sm', 'md', 'lg', 'xl', 'full'])
      .optional()
      .default('inline'),
    pin: z.boolean().optional().default(false),
    report: z.record(z.string(), z.unknown()).optional(),
    capabilities: z
      .object({
        netOrigins: z.array(z.string()).optional(),
        tools: z.array(z.string()).optional(),
      })
      .optional(),
  })
  .refine(
    (data) => {
      if (data.action === 'get_state') {
        return Boolean(data.widget_id || data.widgetId);
      }
      return Boolean(data.title && data.title.trim().length > 0);
    },
    {
      message: "Missing required argument 'title' for action 'render', or 'widget_id' for action 'get_state'.",
    },
  );

export type ShowWidgetInput = z.infer<typeof showWidgetSchema>;

export interface ShowWidgetToolCapabilities {
  readonly netOrigins?: readonly string[];
  readonly tools?: readonly string[];
}

export class ShowWidgetTool extends BaseTool {
  public readonly name = 'zavorth_show_widget';

  public readonly description =
    'Renders an interactive, sandboxed visual widget inline in the chat or pinned to the dashboard. ' +
    'Supports arbitrary HTML/CSS/JS, WebGL, React-Tailwind, Canvas 2D/3D or structured data reports with bidirectional RPC feedback. ' +
    'Syntax is validated via AST inspection ahead of execution.';

  public readonly parameters: ToolDefinition['parameters'] = {
    type: 'object',
    properties: {
      action: {
        type: 'string',
        enum: ['render', 'get_state'],
        description: "Operation kind: 'render' (default) to render visual widget, or 'get_state' to inspect persisted state of a widget across turns.",
      },
      widget_id: {
        type: 'string',
        description: "Target widget identifier (required for 'get_state', optional for 'render').",
      },
      session_id: {
        type: 'string',
        description: "Session identifier partition for widget state lookup (defaults to current session).",
      },
      title: {
        type: 'string',
        description: 'Concise display title for the widget chrome.',
      },
      widget_code: {
        type: 'string',
        description: 'Self-contained executable markup with optional style and script tags.',
      },
      template: {
        type: 'string',
        enum: showWidgetTemplateEnum.options,
        description:
          "Widget template runtime type. Use macro-templates ('metric-card', 'chart-view', 'data-table', 'interactive-form', 'timeline-view', 'map-view') with 'report' to save 90%+ tokens, or custom runtime types ('html5-micro').",
      },
      externalScripts: {
        type: 'array',
        items: { type: 'string', description: 'Strict HTTPS CDN script URL.' },
        description: 'Optional external HTTPS CDN script URLs to inject (e.g. Leaflet, Chart.js, Three.js). Must strictly start with https://.',
      },
      size: {
        type: 'string',
        enum: ['inline', 'compact', 'expanded', 'sm', 'md', 'lg', 'xl', 'full'],
        description: "Display layout size dimension ('inline' by default).",
      },
      pin: {
        type: 'boolean',
        description: 'Pin widget to the session dashboard in addition to inline chat.',
      },
      report: {
        type: 'object',
        description: 'Structured JSON data report (metrics, tables, cards, key-value summaries) for native rendering fallback.',
      },
      capabilities: {
        type: 'object',
        description: 'Declared capability grants for the widget, e.g. netOrigins (array of strings) or tools (array of strings).',
        properties: {
          netOrigins: {
            type: 'array',
            items: { type: 'string', description: 'Allowed network origin URL (must be HTTPS).' },
            description: 'Network origins that widget may connect to.',
          },
          tools: {
            type: 'array',
            items: { type: 'string', description: 'Bridge capability name.' },
            description: 'Bridge capabilities granted to the widget.',
          },
        },
      },
    },
    required: ['title'],
  };

  public constructor(
    private readonly streamingService: ChatWidgetStreamingService = ServiceRegistry.has(ServiceTokens.ChatWidgetStreamingService)
      ? ServiceRegistry.get(ServiceTokens.ChatWidgetStreamingService)
      : new ChatWidgetStreamingService(),
    private eventBus: AgentRunRuntimeEventBus | null = null,
    private readonly templateCatalog: IPrismTemplateRepository = ServiceRegistry.has(ServiceTokens.PrismTemplateCatalog)
      ? ServiceRegistry.get(ServiceTokens.PrismTemplateCatalog)
      : PrismTemplateCatalog.getInstance(),
    private readonly stateService: IPrismStateService = ServiceRegistry.has(ServiceTokens.PrismStateService)
      ? ServiceRegistry.get(ServiceTokens.PrismStateService)
      : PrismStateService.getInstance(),
  ) {
    super();
  }

  public setEventBus(eventBus: AgentRunRuntimeEventBus | null): void {
    this.eventBus = eventBus;
  }

  public getEventBus(): AgentRunRuntimeEventBus | null {
    if (this.eventBus) return this.eventBus;
    if (ServiceRegistry.has(ServiceTokens.AgentRunRuntimeEventBus)) {
      return ServiceRegistry.get(ServiceTokens.AgentRunRuntimeEventBus);
    }
    return null;
  }

  public getTemplateCatalog(): IPrismTemplateRepository {
    return this.templateCatalog;
  }

  /**
   * Validates inline JavaScript blocks using the native V8 AST compiler (vm.Script).
   */
  public validateScriptSyntax(widgetCode: string): { valid: boolean; error?: string } {
    if (!widgetCode) return { valid: true };

    const scriptRegex = /<script[^>]*>([\s\S]*?)<\/script>/gi;
    let match: RegExpExecArray | null;

    while ((match = scriptRegex.exec(widgetCode)) !== null) {
      const code = match[1].trim();
      if (!code) continue;

      try {
        new vm.Script(code, { filename: 'widget-inline-script.js' });
      } catch (err: unknown) {
        const error = err instanceof Error ? err.message : String(err);
        return {
          valid: false,
          error: `SyntaxError in widget_code: ${error}`,
        };
      }
    }

    return { valid: true };
  }

  public async execute(args: Record<string, unknown>): Promise<string> {
    if (args.action !== 'get_state' && (!args.title || typeof args.title !== 'string' || !args.title.trim())) {
      return JSON.stringify({
        status: 'error',
        message: "Missing required argument 'title'.",
      });
    }

    const parseResult = showWidgetSchema.safeParse(args);
    if (!parseResult.success) {
      return JSON.stringify({
        status: 'error',
        message: parseResult.error.issues.map((issue) => issue.message).join('; '),
      });
    }

    if (parseResult.data.action === 'get_state') {
      const targetWidgetId = (parseResult.data.widget_id || parseResult.data.widgetId)!;
      const sessionId = parseResult.data.session_id || 'default';
      const tenantId = parseResult.data.tenant_id || 'default';
      const stateRecord = await this.stateService.getState(targetWidgetId, sessionId, tenantId);

      if (!stateRecord) {
        return JSON.stringify({
          status: 'not_found',
          action: 'get_state',
          widgetId: targetWidgetId,
          sessionId,
          message: `No active state found for widget '${targetWidgetId}'.`,
        });
      }

      return JSON.stringify({
        status: 'success',
        action: 'get_state',
        widgetId: targetWidgetId,
        sessionId: stateRecord.sessionId,
        tenantId: stateRecord.tenantId,
        state: stateRecord.state,
        version: stateRecord.version,
        updatedAt: stateRecord.updatedAt,
        expiresAt: stateRecord.expiresAt,
      });
    }

    const {
      title,
      widget_code: widgetCode,
      template,
      externalScripts,
      size,
      pin,
      report,
      capabilities,
    } = parseResult.data;

    const widgetId = parseResult.data.widget_id || parseResult.data.widgetId || `widget_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`;
    let finalHtml = '';
    let finalCss = '';
    let finalJsFunctions = '';
    let finalJsExpressions = '';
    let finalInitialHeight = size === 'compact' || size === 'sm' ? 180 : size === 'expanded' || size === 'lg' || size === 'xl' || size === 'full' ? 520 : 320;
    const finalExternalScripts = [...externalScripts];

    const isPrismTemplate = Boolean(template && this.templateCatalog.hasTemplate(template));

    if (isPrismTemplate && (report || !widgetCode || widgetCode.trim().startsWith('{'))) {
      let props: unknown = report;
      if (!props && widgetCode && widgetCode.trim().startsWith('{')) {
        try {
          props = JSON.parse(widgetCode);
        } catch {
          props = {};
        }
      }
      props = props ?? {};

      try {
        const expanded = this.templateCatalog.expand(template, {
          title,
          size,
          props,
        });
        finalHtml = expanded.html;
        finalCss = expanded.css;
        finalJsFunctions = expanded.jsFunctions;
        finalJsExpressions = Array.from(expanded.jsExpressions).join('\n');
        finalInitialHeight = expanded.initialHeight;
        if (expanded.externalScripts && expanded.externalScripts.length > 0) {
          finalExternalScripts.push(...expanded.externalScripts);
        }
      } catch (err: unknown) {
        const message = err instanceof Error ? err.message : String(err);
        logger.warn('[ShowWidgetTool] Template expansion failed', { template, error: message });
        return JSON.stringify({
          status: 'error',
          error: `Template expansion failed for "${template}": ${message}`,
          hint: 'Verify that your report data matches the schema for template: ' + template,
        });
      }
    } else {
      // 1. Pre-execution AST Syntax Check for raw code
      if (widgetCode) {
        const syntaxCheck = this.validateScriptSyntax(widgetCode);
        if (!syntaxCheck.valid) {
          logger.warn('[ShowWidgetTool] AST Syntax Validation Failed', { error: syntaxCheck.error });
          return JSON.stringify({
            status: 'error',
            error: syntaxCheck.error,
            hint: 'Fix the syntax error in your JavaScript before rendering.',
          });
        }
      }

      const decomposed = this.streamingService.decomposeWidgetMarkup(widgetCode);
      finalHtml = decomposed.html;
      finalCss = decomposed.css;
      finalJsFunctions = decomposed.jsFunctions;
      finalJsExpressions = decomposed.jsExpressions;
    }

    // 2. Stream if streamingService & eventBus are configured
    const streamPayload: WidgetStreamPayload = {
      widgetId,
      initialHeight: finalInitialHeight,
      placeholderMessages: ['Initializing widget environment...', 'Loading visual components...'],
      css: finalCss,
      html: finalHtml,
      jsFunctions: finalJsFunctions,
      jsExpressions: finalJsExpressions,
    };

    const activeBus = this.getEventBus();
    if (activeBus) {
      await this.streamingService.emitStream(activeBus, streamPayload);
    }

    // 3. Return Output Payload to LLM
    const result = {
      status: 'success',
      widgetId,
      title,
      template,
      externalScripts: finalExternalScripts,
      size,
      pin,
      hasReport: Boolean(report),
      capabilities: capabilities ?? { netOrigins: [], tools: [] },
      rendered: true,
      timestamp: new Date().toISOString(),
    };

    return JSON.stringify(result);
  }
}
