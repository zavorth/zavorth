import vm from 'node:vm';
import { BaseTool } from './BaseTool.js';
import type { ToolDefinition } from '../../../providers/ILlmProvider.js';
import { logger } from '../../../logger.js';
import {
  ChatWidgetStreamingService,
  type WidgetStreamPayload,
} from '../../surface/application/services/ChatWidgetStreamingService.js';
import type { AgentRunRuntimeEventBus } from '../../execution/infrastructure/agent/AgentRunServiceRuntimeContracts.js';

export interface ShowWidgetToolCapabilities {
  readonly netOrigins?: readonly string[];
  readonly tools?: readonly string[];
}

export interface ShowWidgetToolArguments {
  readonly title: string;
  readonly widget_code?: string;
  readonly size?: 'inline' | 'compact' | 'expanded' | 'sm' | 'md' | 'lg' | 'xl' | 'full';
  readonly pin?: boolean;
  readonly report?: Record<string, unknown>;
  readonly capabilities?: ShowWidgetToolCapabilities;
}

export class ShowWidgetTool extends BaseTool {
  public readonly name = 'zavorth_show_widget';

  public readonly description =
    'Renders an interactive, sandboxed visual widget inline in the chat or pinned to the dashboard. ' +
    'Supports arbitrary HTML/CSS/JS or structured data reports with bidirectional event feedback. ' +
    'Syntax is validated via AST inspection ahead of execution.';

  public readonly parameters: ToolDefinition['parameters'] = {
    type: 'object',
    properties: {
      title: {
        type: 'string',
        description: 'Concise display title for the widget chrome.',
      },
      widget_code: {
        type: 'string',
        description: 'Self-contained executable markup with optional style and script tags.',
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
        description: 'Structured JSON data report (metrics, tables, cards) for native rendering.',
      },
      capabilities: {
        type: 'object',
        description: 'Declared capability grants for the widget, e.g. netOrigins (array of strings) or tools (array of strings).',
      },
    },
    required: ['title'],
  };

  public constructor(
    private readonly streamingService: ChatWidgetStreamingService = ChatWidgetStreamingService.getInstance(),
    private readonly eventBus: AgentRunRuntimeEventBus | null = null,
  ) {
    super();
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
    const title = typeof args.title === 'string' ? args.title.trim() : '';
    if (!title) {
      return JSON.stringify({
        status: 'error',
        message: "Missing required argument 'title'.",
      });
    }

    const widgetCode = typeof args.widget_code === 'string' ? args.widget_code : '';
    const size = typeof args.size === 'string' ? args.size : 'inline';
    const pin = Boolean(args.pin);
    const report = typeof args.report === 'object' && args.report !== null ? (args.report as Record<string, unknown>) : null;
    const capabilities =
      typeof args.capabilities === 'object' && args.capabilities !== null
        ? (args.capabilities as ShowWidgetToolCapabilities)
        : { netOrigins: [], tools: [] };

    // 1. Pre-execution AST Syntax Check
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

    // 2. Generate Unique Widget ID
    const widgetId = `widget_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`;

    // 3. Decompose & Stream if streamingService & eventBus are configured
    const decomposed = this.streamingService.decomposeWidgetMarkup(widgetCode);
    const streamPayload: WidgetStreamPayload = {
      widgetId,
      initialHeight: size === 'compact' ? 180 : size === 'expanded' ? 520 : 320,
      placeholderMessages: ['Initializing widget environment...', 'Loading visual components...'],
      css: decomposed.css,
      html: decomposed.html,
      jsFunctions: decomposed.jsFunctions,
      jsExpressions: decomposed.jsExpressions,
    };

    if (this.eventBus) {
      await this.streamingService.emitStream(this.eventBus, streamPayload);
    }

    // 4. Return Output Payload to LLM
    const result = {
      status: 'success',
      widgetId,
      title,
      size,
      pin,
      hasReport: Boolean(report),
      capabilities,
      rendered: true,
      timestamp: new Date().toISOString(),
    };

    return JSON.stringify(result);
  }
}
