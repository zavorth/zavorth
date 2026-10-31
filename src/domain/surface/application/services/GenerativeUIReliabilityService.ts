import { logger } from '../../../../logger.js';

export type GenerativeUIErrorType =
  | 'ast_syntax'
  | 'csp_violation'
  | 'timeout'
  | 'version_conflict'
  | 'rate_limit'
  | 'template_error'
  | 'render_error'
  | 'no_live_surface'
  | 'unknown';

export interface GenerativeUIRenderRecord {
  readonly widgetId: string;
  readonly template: string;
  readonly success: boolean;
  readonly isMacroTemplate: boolean;
  readonly errorType?: GenerativeUIErrorType;
  readonly errorMessage?: string;
  readonly durationMs?: number;
  readonly timestamp: number;
}

export interface GenerativeUIHealthSummary {
  readonly totalRenders: number;
  readonly successfulRenders: number;
  readonly failedRenders: number;
  readonly healthScorePercentage: number;
  readonly macroTemplateRenders: number;
  readonly rawCodeRenders: number;
  readonly rendersByTemplate: Readonly<Record<string, number>>;
  readonly failuresByType: Readonly<Record<GenerativeUIErrorType, number>>;
  readonly recentWindowSize: number;
  readonly status: 'healthy' | 'degraded' | 'unhealthy';
}

export interface RecordRenderInput {
  readonly widgetId: string;
  readonly template: string;
  readonly success: boolean;
  readonly isMacroTemplate?: boolean;
  readonly errorType?: GenerativeUIErrorType;
  readonly errorMessage?: string;
  readonly durationMs?: number;
  readonly timestamp?: number;
}

const MACRO_TEMPLATES = new Set<string>([
  'metric-card',
  'chart-view',
  'data-table',
  'interactive-form',
  'timeline-view',
  'map-view',
]);

const DEFAULT_WINDOW_SIZE = 100;
const MAX_HISTORY_CAPACITY = 200;

export class GenerativeUIReliabilityService {
  private static instance: GenerativeUIReliabilityService | null = null;

  private readonly recentRecords: GenerativeUIRenderRecord[] = [];
  private totalRendersCount = 0;
  private successfulRendersCount = 0;
  private failedRendersCount = 0;
  private macroTemplateRendersCount = 0;
  private rawCodeRendersCount = 0;
  private readonly templateCounts: Map<string, number> = new Map();
  private readonly failureTypeCounts: Map<GenerativeUIErrorType, number> = new Map();

  public static getInstance(): GenerativeUIReliabilityService {
    if (!GenerativeUIReliabilityService.instance) {
      GenerativeUIReliabilityService.instance = new GenerativeUIReliabilityService();
    }
    return GenerativeUIReliabilityService.instance;
  }

  public static resetInstance(): void {
    GenerativeUIReliabilityService.instance = null;
  }

  public recordRender(input: RecordRenderInput): void {
    const isMacro = input.isMacroTemplate ?? MACRO_TEMPLATES.has(input.template);
    const timestamp = input.timestamp ?? Date.now();

    const record: GenerativeUIRenderRecord = {
      widgetId: input.widgetId,
      template: input.template,
      success: input.success,
      isMacroTemplate: isMacro,
      errorType: input.errorType,
      errorMessage: input.errorMessage,
      durationMs: input.durationMs,
      timestamp,
    };

    this.totalRendersCount += 1;
    if (input.success) {
      this.successfulRendersCount += 1;
    } else {
      this.failedRendersCount += 1;
      const errType = input.errorType ?? 'unknown';
      this.failureTypeCounts.set(errType, (this.failureTypeCounts.get(errType) ?? 0) + 1);
    }

    if (isMacro) {
      this.macroTemplateRendersCount += 1;
    } else {
      this.rawCodeRendersCount += 1;
    }

    this.templateCounts.set(input.template, (this.templateCounts.get(input.template) ?? 0) + 1);

    this.recentRecords.push(record);
    if (this.recentRecords.length > MAX_HISTORY_CAPACITY) {
      this.recentRecords.shift();
    }

    if (!input.success) {
      logger.warn('[GenerativeUIReliability] Render failure recorded', {
        widgetId: input.widgetId,
        template: input.template,
        errorType: input.errorType,
        errorMessage: input.errorMessage,
      });
    }
  }

  public recordCspViolation(details: {
    readonly widgetId: string;
    readonly directive?: string;
    readonly blockedUri?: string;
    readonly message?: string;
  }): void {
    const errorMsg =
      details.message ??
      `CSP violation for directive '${details.directive ?? 'unknown'}' (blocked: ${details.blockedUri ?? 'unknown'})`;
    this.recordRender({
      widgetId: details.widgetId,
      template: 'custom',
      success: false,
      errorType: 'csp_violation',
      errorMessage: errorMsg,
    });
  }

  public recordTimeout(details: {
    readonly widgetId: string;
    readonly template?: string;
    readonly durationMs?: number;
    readonly message?: string;
  }): void {
    const errorMsg = details.message ?? `Widget execution timed out after ${details.durationMs ?? 0}ms`;
    this.recordRender({
      widgetId: details.widgetId,
      template: details.template ?? 'custom',
      success: false,
      errorType: 'timeout',
      errorMessage: errorMsg,
      durationMs: details.durationMs,
    });
  }

  public recordAstSyntaxError(details: {
    readonly widgetId: string;
    readonly template?: string;
    readonly line?: number;
    readonly cause?: string;
    readonly message?: string;
  }): void {
    const errorMsg =
      details.message ??
      `AST syntax error on line ${details.line ?? 'unknown'}: ${details.cause ?? 'invalid syntax'}`;
    this.recordRender({
      widgetId: details.widgetId,
      template: details.template ?? 'custom',
      success: false,
      errorType: 'ast_syntax',
      errorMessage: errorMsg,
    });
  }

  public recordError(
    errorType: GenerativeUIErrorType,
    details?: { widgetId?: string; template?: string; message?: string },
  ): void {
    this.recordRender({
      widgetId: details?.widgetId ?? 'unknown',
      template: details?.template ?? 'unknown',
      success: false,
      errorType,
      errorMessage: details?.message,
    });
  }

  public getHealthSummary(windowSize: number = DEFAULT_WINDOW_SIZE): GenerativeUIHealthSummary {
    const effectiveWindowSize = Math.max(1, Math.min(windowSize, this.recentRecords.length));
    const windowSlice = this.recentRecords.slice(-effectiveWindowSize);

    let windowSuccessCount = 0;
    for (const record of windowSlice) {
      if (record.success) {
        windowSuccessCount += 1;
      }
    }

    const healthScorePercentage =
      windowSlice.length === 0
        ? 100
        : Math.round((windowSuccessCount / windowSlice.length) * 1000) / 10;

    let status: 'healthy' | 'degraded' | 'unhealthy' = 'healthy';
    if (healthScorePercentage < 70) {
      status = 'unhealthy';
    } else if (healthScorePercentage < 90) {
      status = 'degraded';
    }

    const rendersByTemplate: Record<string, number> = {};
    for (const [template, count] of this.templateCounts.entries()) {
      rendersByTemplate[template] = count;
    }

    const failuresByType: Record<GenerativeUIErrorType, number> = {
      ast_syntax: this.failureTypeCounts.get('ast_syntax') ?? 0,
      csp_violation: this.failureTypeCounts.get('csp_violation') ?? 0,
      timeout: this.failureTypeCounts.get('timeout') ?? 0,
      version_conflict: this.failureTypeCounts.get('version_conflict') ?? 0,
      rate_limit: this.failureTypeCounts.get('rate_limit') ?? 0,
      template_error: this.failureTypeCounts.get('template_error') ?? 0,
      render_error: this.failureTypeCounts.get('render_error') ?? 0,
      no_live_surface: this.failureTypeCounts.get('no_live_surface') ?? 0,
      unknown: this.failureTypeCounts.get('unknown') ?? 0,
    };

    return {
      totalRenders: this.totalRendersCount,
      successfulRenders: this.successfulRendersCount,
      failedRenders: this.failedRendersCount,
      healthScorePercentage,
      macroTemplateRenders: this.macroTemplateRendersCount,
      rawCodeRenders: this.rawCodeRendersCount,
      rendersByTemplate,
      failuresByType,
      recentWindowSize: windowSlice.length,
      status,
    };
  }

  public getRecentRecords(limit: number = DEFAULT_WINDOW_SIZE): readonly GenerativeUIRenderRecord[] {
    return this.recentRecords.slice(-limit);
  }

  public reset(): void {
    this.recentRecords.length = 0;
    this.totalRendersCount = 0;
    this.successfulRendersCount = 0;
    this.failedRendersCount = 0;
    this.macroTemplateRendersCount = 0;
    this.rawCodeRendersCount = 0;
    this.templateCounts.clear();
    this.failureTypeCounts.clear();
  }
}
