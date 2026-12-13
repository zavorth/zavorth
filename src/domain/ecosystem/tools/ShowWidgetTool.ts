import vm from 'node:vm';
import { z } from 'zod';
import { BaseTool } from './BaseTool.js';
import type { ToolDefinition } from '../../../domain/providers/domain/ports/ILanguageModelProvider.js';
import { logger } from '../../../logger.js';
import { motionTokenSchema, MOTION_TOKEN_POLICY } from '../../../contracts/surface/MotionContract.js';
import { applyMotionAttribute } from '../../surface/infrastructure/templates/DeclarativeTemplateFactory.js';
import {
  ChatWidgetStreamingService,
  type WidgetStreamPayload,
} from '../../surface/application/services/ChatWidgetStreamingService.js';
import type { AgentRunRuntimeEventBus } from '../../execution/infrastructure/agent/AgentRunServiceRuntimeContracts.js';
import type { IPrismTemplateRepository } from '../../surface/application/contracts/IPrismTemplateRepository.js';
import { PrismTemplateCatalog } from '../../surface/infrastructure/templates/PrismTemplateCatalog.js';
import type { IPrismStateService } from '../../surface/application/contracts/IPrismStateBridge.js';
import { PrismStateService } from '../../surface/application/services/PrismStateService.js';
import { GenerativeUIReliabilityService } from '../../surface/application/services/GenerativeUIReliabilityService.js';
import { ServiceRegistry } from '../../../bootstrap/ServiceRegistry.js';
import { ServiceTokens } from '../../../bootstrap/ServiceTokens.js';
import { TOOL_DECLARATIVE_METADATA_KEY, type ToolDeclarativeMetadata } from './ToolDeclarativeMetadata.js';

export interface AstSyntaxCheckResult {
  readonly valid: boolean;
  readonly error?: string;
  readonly details?: {
    readonly line?: number;
    readonly column?: number;
    readonly cause?: string;
    readonly snippet?: string;
  };
}

/** Raw runtime types the LLM may author directly, alongside catalog templates. */
const WIDGET_RUNTIME_TYPES: ReadonlySet<string> = new Set([
  'html5-micro',
  'react-tailwind',
  'canvas-studio',
  'webgl',
  'mod-custom',
]);

/** Declarative native client templates rendered directly by surface React runtimes. */
const NATIVE_CLIENT_TEMPLATES: ReadonlySet<string> = new Set([
  'quiz',
  'ui-tree',
  'simulator',
  'slider',
  'interactive-choice',
  'single-choice',
  'multi-choice',
  'streaming-chart',
]);

/** Well-known callable template ids advertised to the model. */
const WIDGET_KNOWN_TEMPLATE_IDS: readonly string[] = [
  'html5-micro',
  'react-tailwind',
  'canvas-studio',
  'webgl',
  'mod-custom',
  'ui-tree',
  'simulator',
  'slider',
  'quiz',
  'interactive-choice',
  'single-choice',
  'multi-choice',
  'metric-card',
  'chart-view',
  'streaming-chart',
  'data-table',
  'interactive-form',
  'timeline-view',
  'map-view',
];

export const showWidgetSchema = z
  .object({
    action: z.enum(['render', 'get_state']).optional().default('render'),
    widget_id: z.string().trim().optional(),
    widgetId: z.string().trim().optional(),
    session_id: z.string().trim().optional(),
    tenant_id: z.string().trim().optional(),
    title: z.string().trim().optional(),
    widget_code: z.string().optional().default(''),
    template: z.string().trim().optional().default('html5-micro'),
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
    motion: motionTokenSchema.optional(),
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

const SUPPORTED_CHART_TYPES = new Set(['line', 'bar', 'doughnut', 'pie', 'radar', 'area']);

function unwrapXmlItemArrays(value: unknown): unknown {
  if (Array.isArray(value)) {
    return value.map(unwrapXmlItemArrays);
  }
  if (!value || typeof value !== 'object') {
    return value;
  }
  const record = value as Record<string, unknown>;
  const keys = Object.keys(record);
  if (keys.length === 1 && keys[0] === 'item') {
    const inner = record.item;
    return Array.isArray(inner) ? inner.map(unwrapXmlItemArrays) : [unwrapXmlItemArrays(inner)];
  }
  const out: Record<string, unknown> = {};
  for (const [k, v] of Object.entries(record)) {
    out[k] = unwrapXmlItemArrays(v);
  }
  return out;
}

function coerceNumericArray(values: unknown): number[] {
  if (!Array.isArray(values)) return [];
  return values.map((v) => {
    const n = typeof v === 'number' ? v : Number(String(v ?? '').replace(/,/g, ''));
    return Number.isFinite(n) ? n : 0;
  });
}

function normalizeStructuredReportProps(raw: unknown, template: string): unknown {
  const unwrapped = unwrapXmlItemArrays(raw);
  if (!unwrapped || typeof unwrapped !== 'object' || Array.isArray(unwrapped)) {
    return unwrapped;
  }
  const record = { ...(unwrapped as Record<string, unknown>) };
  if (template === 'chart-view') {
    const rawChartType = typeof record.chartType === 'string'
      ? record.chartType.toLowerCase()
      : typeof record.type === 'string'
        ? record.type.toLowerCase()
        : 'bar';
    if (!SUPPORTED_CHART_TYPES.has(rawChartType)) {
      record.chartType = rawChartType.includes('bar') ? 'bar' : rawChartType.includes('line') ? 'line' : 'bar';
    } else {
      record.chartType = rawChartType;
    }
    if (!Array.isArray(record.datasets)) {
      if (Array.isArray(record.series)) {
        record.datasets = record.series.map((s) => {
          const item = (s && typeof s === 'object' ? s : {}) as Record<string, unknown>;
          return {
            label: typeof item.name === 'string' ? item.name : typeof item.label === 'string' ? item.label : 'Series',
            data: coerceNumericArray(item.data),
          };
        });
      } else if (Array.isArray(record.values)) {
        record.datasets = [{
          label: typeof record.title === 'string' ? record.title : 'Value',
          data: coerceNumericArray(record.values),
        }];
      }
    }
  }
  return record;
}

export type ShowWidgetInput = z.infer<typeof showWidgetSchema>;

export interface ShowWidgetToolCapabilities {
  readonly netOrigins?: readonly string[];
  readonly tools?: readonly string[];
}

export class ShowWidgetTool extends BaseTool {
  public readonly name = 'zavorth_show_widget';

  public readonly metadata = {
    [TOOL_DECLARATIVE_METADATA_KEY]: {
      category: 'surface-ui',
      requiredTrustLevel: 'read_only',
      tags: ['prism', 'widget', 'surface-ui'],
      exposure: 'always',
    } satisfies ToolDeclarativeMetadata,
  };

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
        description:
          'Self-contained HTML/CSS/SVG/JS for compact, refined, publication-grade interactive visuals, data charts, simulations, or custom explorers (~540-620px inline width, restrained 13.5-15px titles, zero duplicate data labels). Inherit host theme tokens (--text-heading, --text-body, --text-muted, --prism-surface, --prism-border, --accent, --accent-contrast) without overriding :root colors, pair background: var(--accent) with color: var(--accent-contrast), and provide explicit fallback colors on custom CSS variables (e.g. var(--fill, var(--accent))). Host provides utility classes (.zv-card, .zv-stage, .zv-grid, .zv-row, .zv-pill, .zv-btn, .zv-btn-primary, .zv-slider, .zv-callout) and auto-height resizing.',
      },
      template: {
        type: 'string',
        enum: [...WIDGET_KNOWN_TEMPLATE_IDS],
        description:
          "Widget template. Native editorial templates ('ui-tree' supporting heading/text/math/metric/sources/image/media-gallery/audio/video/tabs/slider/input/radio-group/checkbox/breakdown/button/link/file-item/divider, 'quiz' with questions/options/correctId/explanation, 'interactive-choice', 'single-choice', 'multi-choice', 'metric-card', 'chart-view', 'streaming-chart', 'data-table', 'interactive-form', 'timeline-view', 'map-view', 'simulator', 'slider') take a JSON 'report'; bespoke interactive runtime types ('html5-micro', 'react-tailwind', 'canvas-studio', 'webgl', 'mod-custom') take 'widget_code'.",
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
      motion: {
        type: 'string',
        enum: [
          'none',
          'reveal',
          'reveal-stagger',
          'grow',
          'fade-up',
          'slide-in',
          'pulse',
        ],
        description:
          'Entrance motion for the widget, from the universal vocabulary. Omit or use "none" for a static surface. Renderers on channels that cannot animate, or users who prefer reduced motion, ignore it.',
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
    private readonly reliabilityService: GenerativeUIReliabilityService = ServiceRegistry.has(ServiceTokens.GenerativeUIReliabilityService)
      ? ServiceRegistry.get(ServiceTokens.GenerativeUIReliabilityService)
      : GenerativeUIReliabilityService.getInstance(),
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

  public getReliabilityService(): GenerativeUIReliabilityService {
    return this.reliabilityService;
  }

  /**
   * Validates inline JavaScript blocks using the native V8 AST compiler (vm.Script).
   */
  public validateScriptSyntax(widgetCode: string): AstSyntaxCheckResult {
    if (!widgetCode) return { valid: true };

    const openScriptCount = (widgetCode.match(/<script\b[^>]*>/gi) || []).length;
    const closeScriptCount = (widgetCode.match(/<\/script>/gi) || []).length;
    if (openScriptCount > closeScriptCount) {
      const lines = widgetCode.split('\n');
      return {
        valid: false,
        error: `SyntaxError: Unclosed <script> tag detected in widget markup (${openScriptCount} open vs ${closeScriptCount} closed)`,
        details: {
          line: lines.length,
          cause: 'Unclosed <script> tag',
          snippet: lines[lines.length - 1]?.trim() ?? '',
        },
      };
    }

    const scriptRegex = /<script[^>]*>([\s\S]*?)<\/script>/gi;
    let match: RegExpExecArray | null;

    while ((match = scriptRegex.exec(widgetCode)) !== null) {
      const fullMatch = match[0];
      const code = match[1];
      if (!code || !code.trim()) continue;

      const matchIndex = match.index;
      const scriptTagOpenLength = fullMatch.indexOf(code);
      const codeStartIndex = matchIndex + scriptTagOpenLength;
      const linesBeforeCode = widgetCode.slice(0, codeStartIndex).split('\n').length;

      try {
        new vm.Script(code, { filename: 'widget-inline-script.js' });
      } catch (err: unknown) {
        const errorObj = typeof err === 'object' && err !== null ? (err as Record<string, unknown>) : null;
        const errorMsg = errorObj && typeof errorObj.message === 'string' ? errorObj.message : String(err);
        const stack = errorObj && typeof errorObj.stack === 'string' ? errorObj.stack : '';

        const lineMatch = /widget-inline-script\.js:(\d+)(?::(\d+))?/.exec(stack);
        const scriptLine = lineMatch && lineMatch[1] ? Number.parseInt(lineMatch[1], 10) : 1;
        let scriptColumn: number | undefined = lineMatch && lineMatch[2] ? Number.parseInt(lineMatch[2], 10) : undefined;

        if (scriptColumn === undefined && stack) {
          const stackLines = stack.split('\n');
          for (const sLine of stackLines) {
            const caretIdx = sLine.indexOf('^');
            if (caretIdx !== -1 && !sLine.includes('widget-inline-script.js')) {
              scriptColumn = caretIdx + 1;
              break;
            }
          }
        }

        const absoluteLine = linesBeforeCode + (scriptLine - 1);
        const codeLines = code.split('\n');
        const snippet = codeLines[scriptLine - 1]?.trim() ?? '';

        return {
          valid: false,
          error: `SyntaxError in widget_code on line ${absoluteLine}: ${errorMsg}`,
          details: {
            line: absoluteLine,
            column: scriptColumn,
            cause: errorMsg,
            snippet,
          },
        };
      }
    }

    return { valid: true };
  }

  /**
   * Deterministically repairs simple structural syntax omissions (e.g. unclosed tags or trailing braces)
   * without calling any LLM. Returns repaired markup only if it passes full AST validation.
   */
  public attemptDeterministicRepair(widgetCode: string, syntaxError: AstSyntaxCheckResult): string | null {
    if (!widgetCode || syntaxError.valid) return null;

    let candidate = widgetCode.trim();

    // 1. Unclosed script tag
    const openScriptCount = (candidate.match(/<script\b[^>]*>/gi) || []).length;
    const closeScriptCount = (candidate.match(/<\/script>/gi) || []).length;
    if (openScriptCount > closeScriptCount) {
      const repaired = candidate + '\n</script>'.repeat(openScriptCount - closeScriptCount);
      if (this.validateScriptSyntax(repaired).valid) {
        return repaired;
      }
    }

    // 2. Missing closing braces or parens at end of script
    const scriptBlocks = candidate.match(/<script[^>]*>([\s\S]*?)<\/script>/gi);
    if (scriptBlocks && scriptBlocks.length > 0) {
      for (const block of scriptBlocks) {
        const innerCode = block.replace(/<script[^>]*>/i, '').replace(/<\/script>/i, '');
        const openBraces = (innerCode.match(/\{/g) || []).length;
        const closeBraces = (innerCode.match(/\}/g) || []).length;
        if (openBraces > closeBraces) {
          const addedBraces = '}'.repeat(openBraces - closeBraces);
          const repairedBlock = block.replace(/<\/script>/i, `\n${addedBraces}\n</script>`);
          const testCandidate = candidate.replace(block, repairedBlock);
          if (this.validateScriptSyntax(testCandidate).valid) {
            return testCandidate;
          }
        }
      }
    }

    return null;
  }

  public async execute(args: Record<string, unknown>): Promise<string> {
    if (args.action !== 'get_state' && (!args.title || typeof args.title !== 'string' || !args.title.trim())) {
      return JSON.stringify({
        status: 'error',
        code: 'INVALID_ARGUMENT',
        message: "Missing required argument 'title'.",
        recoveryHint: "Provide a concise display title for the widget chrome.",
      });
    }

    const rawArgs = {
      ...args,
      widget_code:
        typeof args.widget_code === 'string'
          ? args.widget_code
          : typeof args.code === 'string'
            ? args.code
            : args.widget_code,
    };

    const parseResult = showWidgetSchema.safeParse(rawArgs);
    if (!parseResult.success) {
      return JSON.stringify({
        status: 'error',
        code: 'SCHEMA_VALIDATION_ERROR',
        message: parseResult.error.issues.map((issue) => issue.message).join('; '),
        details: {
          issues: parseResult.error.issues.map((issue) => ({
            path: issue.path.join('.'),
            message: issue.message,
          })),
        },
        recoveryHint: 'Review argument types and ensure valid parameters are provided.',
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

    let {
      title,
      widget_code: widgetCode,
      template,
      externalScripts,
      size,
      pin,
      report,
      capabilities,
      motion,
    } = parseResult.data;

    if (report) {
      report = normalizeStructuredReportProps(report, template) as Record<string, unknown>;
    }

    // Motion is announced as intent plus policy. Whether the surface actually
    // animates is decided centrally, at the channel boundary that knows the
    // surface: renderers and the degradation bridge honor or ignore it.
    const requestedMotion = motion ?? 'none';
    const motionPolicy = MOTION_TOKEN_POLICY[requestedMotion];
    const shouldMarkMotion = requestedMotion !== 'none';

    const widgetId = parseResult.data.widget_id || parseResult.data.widgetId || `widget_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`;
    let finalHtml = '';
    let finalCss = '';
    let finalJsFunctions = '';
    let finalJsExpressions = '';
    let finalInitialHeight = size === 'compact' || size === 'sm' ? 180 : size === 'expanded' || size === 'lg' || size === 'xl' || size === 'full' ? 520 : 320;
    const finalExternalScripts = [...externalScripts];

    const isPrismTemplate = Boolean(template && this.templateCatalog.hasTemplate(template));
    const isNativeClientTemplate = NATIVE_CLIENT_TEMPLATES.has(template);
    const isRuntimeType = WIDGET_RUNTIME_TYPES.has(template);
    if (!isPrismTemplate && !isNativeClientTemplate && !isRuntimeType) {
      const available = this.templateCatalog
        .listTemplates()
        .map((entry) => entry.id)
        .concat(Array.from(NATIVE_CLIENT_TEMPLATES))
        .concat(Array.from(WIDGET_RUNTIME_TYPES))
        .sort();
      return JSON.stringify({
        status: 'error',
        code: 'TEMPLATE_UNKNOWN',
        template,
        widgetId,
        availableTemplates: available,
        message: `Unknown widget template "${template}".`,
        recoveryHint: `Use one of the available templates (${available.join(', ')}) or omit the template to author raw widget code.`,
      });
    }

    if (isPrismTemplate && (report || !widgetCode || widgetCode.trim().startsWith('{'))) {
      let props: unknown = report;
      if (!props && widgetCode && widgetCode.trim().startsWith('{')) {
        try {
          props = JSON.parse(widgetCode);
        } catch {
          props = {};
        }
      }
      props = normalizeStructuredReportProps(props ?? {}, template);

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
        if (shouldMarkMotion) {
          finalHtml = applyMotionAttribute(finalHtml, requestedMotion);
        }
        if (expanded.externalScripts && expanded.externalScripts.length > 0) {
          finalExternalScripts.push(...expanded.externalScripts);
        }
      } catch (err: unknown) {
        const message = err instanceof Error ? err.message : String(err);
        logger.warn('[ShowWidgetTool] Template expansion failed', { template, error: message });
        this.reliabilityService.recordRender({
          widgetId,
          template,
          success: false,
          isMacroTemplate: true,
          errorType: 'template_error',
          errorMessage: message,
        });
        return JSON.stringify({
          status: 'error',
          code: 'TEMPLATE_EXPANSION_ERROR',
          error: `Template expansion failed for "${template}": ${message}`,
          message: `Template expansion failed for "${template}": ${message}`,
          hint: 'Verify that your report data matches the schema for template: ' + template,
          details: {
            template,
            widgetId,
            cause: message,
          },
          recoveryHint: 'Verify that your report data matches the schema for template: ' + template,
        });
      }
    } else {
      // 1. Pre-execution AST Syntax Check for raw code
      if (widgetCode) {
        const syntaxCheck = this.validateScriptSyntax(widgetCode);
        if (!syntaxCheck.valid) {
          const repairedCode = this.attemptDeterministicRepair(widgetCode, syntaxCheck);
          if (repairedCode) {
            logger.info('[ShowWidgetTool] Local deterministic AST repair succeeded', { widgetId });
            widgetCode = repairedCode;
          } else {
            logger.warn('[ShowWidgetTool] AST Syntax Validation Failed', { error: syntaxCheck.error, details: syntaxCheck.details });
            this.reliabilityService.recordRender({
              widgetId,
              template,
              success: false,
              isMacroTemplate: false,
              errorType: 'ast_syntax',
              errorMessage: syntaxCheck.error,
            });
            return JSON.stringify({
              status: 'error',
              code: 'AST_SYNTAX_ERROR',
              error: syntaxCheck.error,
              message: syntaxCheck.error,
              hint: 'Fix the syntax error in your JavaScript before rendering.',
              details: {
                ...syntaxCheck.details,
                template,
                widgetId,
                astFragment: syntaxCheck.details?.snippet ?? '',
              },
              recoveryHint: `Fix the syntax error on line ${syntaxCheck.details?.line ?? 'unknown'}: ${syntaxCheck.details?.cause ?? 'syntax error'}. Check that your <script> tags contain valid JavaScript.`,
              surgicalPatchGuidance:
                'Do not regenerate the entire widget. Supply a targeted patch replacing only the faulty script block or function.',
              suggestedTemplate:
                report ? (template !== 'html5-micro' ? template : 'metric-card') : undefined,
              actionRequired: 'surgical_code_patch',
            });
          }
        }
      }

      const decomposed = this.streamingService.decomposeWidgetMarkup(widgetCode);
      finalHtml = decomposed.html;
      finalCss = decomposed.css;
      finalJsFunctions = decomposed.jsFunctions;
      finalJsExpressions = decomposed.jsExpressions;
      if (shouldMarkMotion) {
        finalHtml = applyMotionAttribute(finalHtml, requestedMotion);
      }
    }

    // 2. Stream if streamingService & eventBus are configured
    const streamPayload: WidgetStreamPayload = {
      widgetId,
      progressive: false,
      motion: {
        token: requestedMotion,
        durationMs: motionPolicy.durationMs,
        easing: motionPolicy.easing,
        staggerMs: motionPolicy.staggerMs,
      },
      initialHeight: finalInitialHeight,
      placeholderMessages: ['Initializing widget environment...', 'Loading visual components...'],
      css: finalCss,
      html: finalHtml,
      jsFunctions: finalJsFunctions,
      jsExpressions: finalJsExpressions,
      ...(isNativeClientTemplate && report ? { report } : {}),
    };

    const activeBus = this.getEventBus();
    if (!activeBus) {
      this.reliabilityService.recordRender({
        widgetId,
        template,
        success: false,
        isMacroTemplate: isPrismTemplate,
        errorType: 'no_live_surface',
        errorMessage: 'No live surface is attached to this run, so nothing reached the user.',
      });

      return JSON.stringify({
        status: 'degraded',
        code: 'NO_LIVE_SURFACE',
        widgetId,
        title,
        template,
        message: 'No live surface is attached to this run, so the widget was not rendered.',
        recoveryHint:
          'Do not claim a visual was shown. Deliver the complete answer as text instead.',
      });
    }

    await this.streamingService.emitStream(activeBus, streamPayload);

    this.reliabilityService.recordRender({
      widgetId,
      template,
      success: true,
      isMacroTemplate: isPrismTemplate,
    });

    // 3. Return Output Payload to LLM & Surface Hydration
    const result = {
      status: 'success',
      widgetId,
      title,
      template,
      ...(report ? { report } : {}),
      ...(widgetCode ? { widgetCode } : {}),
      externalScripts: finalExternalScripts,
      size,
      pin,
      hasReport: Boolean(report),
      motion: requestedMotion,
      capabilities: capabilities ?? { netOrigins: [], tools: [] },
      rendered: true,
      timestamp: new Date().toISOString(),
    };

    return JSON.stringify(result);
  }
}
