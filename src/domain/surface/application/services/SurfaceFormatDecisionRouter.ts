/**
 * SurfaceFormatDecisionRouter.ts
 *
 * Dynamic Affordance & Degradation Advisor for Zavorth.
 *
 * Evaluates surface/channel affordances via ZavorthChannelCapabilityAwarenessService,
 * ChannelCapabilityEvidenceStore, and SurfaceProfileRegistry.
 * Evaluates user intent semantically (plain text, markdown, interactive card, table, etc.).
 * Provides format recommendations and graceful degradation fallbacks, integrating
 * cleanly with WidgetRenderTranscript for degraded presentation tracking.
 *
 * Adheres strictly to AGENTS.md, arquiteto (ADR-008), and clean-code:
 * - English-First codebase (100%).
 * - Zero `any`, strict types, boundary validation.
 * - Resilient error handling without silent catches.
 * - Dynamic, agnostic, scalable, agentic design (Inversion of Control).
 */

import {
  type ChannelCapabilitySupport,
  type SensoryModality,
} from '../../../../contracts/channel/ChannelCapabilityContract.js';
import {
  type SurfaceAffordanceId,
  type SurfaceProfile,
} from '../../../../contracts/surface/SurfaceAffordanceContract.js';
import {
  isAffordanceEnabled,
  resolveSurfaceProfileForChannel,
} from '../surface-affordance/SurfaceProfileRegistry.js';
import { surfaceProfileToLegacySupport } from '../surface-affordance/channelCapabilityBridge.js';
import {
  isRichAppSurface,
} from '../surface-affordance/SurfaceCapabilityPredicates.js';
import { ZavorthChannelCapabilityAwarenessService } from '../../../channels/application/capabilities/ZavorthChannelCapabilityAwarenessService.js';
import { ChannelCapabilityEvidenceStore } from '../../../channels/application/capabilities/ChannelCapabilityEvidenceStore.js';
import { WidgetRenderTranscript } from './WidgetRenderTranscript.js';
import { CHANNEL_IDS } from '../../../channels/catalog/ChannelIdentifiers.js';

/**
 * Standard surface format recommendations supported across Zavorth channels.
 */
export type SurfaceFormatRecommendation =
  | 'text'
  | 'data-table'
  | 'metric-card'
  | 'timeline-view'
  | 'html5-micro'
  | 'interactive-form';

/**
 * High-level requested format modes expressed by user prompts or agent plans.
 */
export type RequestedFormatIntent =
  | 'text'
  | 'raw_data'
  | 'markdown'
  | 'data_table'
  | 'metric_card'
  | 'timeline_view'
  | 'canvas_visual'
  | 'interactive_form'
  | 'auto';

/**
 * Input structure for user intent evaluation.
 */
export interface UserFormatIntentInput {
  readonly prompt?: string;
  readonly requestedMode?: RequestedFormatIntent;
  readonly preferredFormat?: SurfaceFormatRecommendation;
  readonly metadata?: Record<string, unknown>;
}

/**
 * Semantic intent analysis output.
 */
export interface UserFormatIntentEvaluation {
  readonly requestedMode: RequestedFormatIntent;
  readonly explicitFormatOverride?: SurfaceFormatRecommendation;
  readonly userRequestedTextOnly: boolean;
  readonly userRequestedVisualization: boolean;
  readonly confidence: number;
  readonly matchedSignals: readonly string[];
  readonly explanation: string;
}

/**
 * Normalized channel affordance summary produced for decision routing.
 */
export interface ChannelAffordanceSummary {
  readonly channel: string;
  readonly chatId?: string | null;
  readonly supportsRichCanvas: boolean;
  readonly supportsInteractiveCards: boolean;
  readonly supportsSafeMarkdown: boolean;
  readonly supportsTables: boolean;
  readonly supportsButtons: boolean;
  readonly supportsMenus: boolean;
  readonly maxTextLength: number;
  readonly activeDegradationHints: readonly string[];
  readonly rawProfilePreset: string;
}

/**
 * Pluggable port for querying channel and surface affordances.
 */
export interface ISurfaceAffordanceProvider {
  getAffordanceSummary(channel: string, chatId?: string | null): ChannelAffordanceSummary;
  supportsModality(channel: string, modality: SensoryModality): boolean;
  supportsAffordance(channel: string, affordance: SurfaceAffordanceId, chatId?: string | null): boolean;
}

/**
 * Pluggable port for semantic intent classification.
 */
export interface IUserIntentSemanticClassifier {
  classifyIntent(input: string | UserFormatIntentInput): UserFormatIntentEvaluation;
}

/**
 * Content characteristics provided by the caller or agent generation pipeline.
 */
export interface ContentPresentationHint {
  readonly type?: 'free_text' | 'structured_data' | 'metrics' | 'events' | 'form' | 'interactive_app';
  readonly hasTabularData?: boolean;
  readonly hasMetrics?: boolean;
  readonly hasChronology?: boolean;
  readonly hasFormFields?: boolean;
  readonly hasInteractiveScript?: boolean;
  readonly estimatedItemCount?: number;
}

/**
 * Options passed to recommendFormat.
 */
export interface RecommendFormatOptions {
  readonly channel: string;
  readonly chatId?: string | null;
  readonly contentHint?: ContentPresentationHint;
  readonly userIntent?: string | UserFormatIntentInput;
}

/**
 * Result returned by recommendFormat.
 */
export interface FormatRecommendationResult {
  readonly recommendedFormat: SurfaceFormatRecommendation;
  readonly targetChannel: string;
  readonly originalRequestedFormat?: SurfaceFormatRecommendation;
  readonly isDegraded: boolean;
  readonly degradationReason?: string;
  readonly userIntentOverrideApplied: boolean;
  readonly channelAffordances: ChannelAffordanceSummary;
  readonly decisionRationale: string;
}

/**
 * Structured metric item for degradation rendering.
 */
export interface MetricItemSpec {
  readonly label: string;
  readonly value: string | number;
  readonly change?: string;
  readonly status?: 'optimal' | 'nominal' | 'warning' | 'critical' | string;
}

/**
 * Structured timeline event item for degradation rendering.
 */
export interface TimelineEventItemSpec {
  readonly timestamp?: string;
  readonly title: string;
  readonly description?: string;
}

/**
 * Structured form field item for degradation rendering.
 */
export interface FormFieldItemSpec {
  readonly name: string;
  readonly label: string;
  readonly type?: string;
  readonly options?: readonly string[];
}

/**
 * Universal widget payload specification for runtime rendering or degradation.
 */
export interface WidgetPayloadSpec {
  readonly title: string;
  readonly summary?: string;
  readonly data?: unknown;
  readonly columns?: readonly string[];
  readonly rows?: readonly (readonly unknown[])[];
  readonly metrics?: readonly MetricItemSpec[];
  readonly events?: readonly TimelineEventItemSpec[];
  readonly formFields?: readonly FormFieldItemSpec[];
  readonly rawHtmlOrCode?: string;
}

/**
 * Input for degradeIfUnsupported.
 */
export interface DegradeIfUnsupportedInput {
  readonly channel: string;
  readonly format: SurfaceFormatRecommendation;
  readonly payload: WidgetPayloadSpec;
  readonly runId?: string;
  readonly chatId?: string | null;
}

/**
 * Output returned by degradeIfUnsupported.
 */
export interface DegradedPresentationResult {
  readonly originalFormat: SurfaceFormatRecommendation;
  readonly resultingFormat: SurfaceFormatRecommendation;
  readonly isDegraded: boolean;
  readonly channel: string;
  readonly renderedText: string;
  readonly explanation: string;
  readonly recordedInTranscript: boolean;
}

/**
 * Primary interface for the SurfaceFormatDecisionRouter.
 */
export interface ISurfaceFormatDecisionRouter {
  recommendFormat(options: RecommendFormatOptions): FormatRecommendationResult;
  degradeIfUnsupported(input: DegradeIfUnsupportedInput): DegradedPresentationResult;
  getAffordances(channel: string, chatId?: string | null): ChannelAffordanceSummary;
  isFormatSupported(channel: string, format: SurfaceFormatRecommendation, chatId?: string | null): boolean;
  getTranscript(): WidgetRenderTranscript;
}

/**
 * Default implementation of ISurfaceAffordanceProvider.
 * Combines ZavorthChannelCapabilityAwarenessService, ChannelCapabilityEvidenceStore,
 * and SurfaceProfileRegistry into an evidence-aware provider.
 */
export class DefaultSurfaceAffordanceProvider implements ISurfaceAffordanceProvider {
  public constructor(
    private readonly awarenessService: ZavorthChannelCapabilityAwarenessService = new ZavorthChannelCapabilityAwarenessService(),
    private readonly evidenceStore: ChannelCapabilityEvidenceStore = ChannelCapabilityEvidenceStore.getInstance(),
    private readonly profileResolver: (channel: string) => SurfaceProfile = resolveSurfaceProfileForChannel,
  ) {}

  public supportsModality(channel: string, modality: SensoryModality): boolean {
    const normalized = this.normalizeChannelId(channel);
    if (normalized === 'desktop' && modality === 'rich_canvas') {
      return true;
    }
    return this.awarenessService.channelSupportsModality(normalized, modality);
  }

  public supportsAffordance(
    channel: string,
    affordance: SurfaceAffordanceId,
    chatId?: string | null,
  ): boolean {
    const normalized = this.normalizeChannelId(channel);
    const resolved = this.evidenceStore.resolveAffordance(normalized, affordance, chatId);
    return resolved.available;
  }

  public getAffordanceSummary(channel: string, chatId?: string | null): ChannelAffordanceSummary {
    const normalized = this.normalizeChannelId(channel);
    const profile = this.profileResolver(normalized);
    const legacy: ChannelCapabilitySupport = surfaceProfileToLegacySupport(profile);

    const isRich = isRichAppSurface(profile);
    const supportsRichCanvas =
      isRich || this.supportsModality(normalized, 'rich_canvas');

    let supportsButtons = legacy.buttons;
    let supportsMenus = legacy.menus;
    let supportsSafeMarkdown = legacy.safeMarkdown;
    let supportsTables = legacy.tables;

    // Overlay chat-scoped runtime evidence from ChannelCapabilityEvidenceStore
    if (chatId) {
      const buttonAffordance = this.evidenceStore.resolveAffordance(normalized, 'inline_buttons', chatId);
      if (!buttonAffordance.available && buttonAffordance.source !== 'declared') {
        supportsButtons = false;
      }

      const menuAffordance = this.evidenceStore.resolveAffordance(normalized, 'select_menu', chatId);
      if (!menuAffordance.available && menuAffordance.source !== 'declared') {
        supportsMenus = false;
      }

      const markdownAffordance = this.evidenceStore.resolveAffordance(normalized, 'safe_markdown', chatId);
      if (!markdownAffordance.available && markdownAffordance.source !== 'declared') {
        supportsSafeMarkdown = false;
      }
    }

    // Special channel capability rules (e.g. CLI dense table, Instagram table limitations)
    if (normalized === 'instagram') {
      supportsTables = false;
    }

    const supportsInteractiveCards =
      supportsRichCanvas ||
      this.supportsModality(normalized, 'interactive_cards') ||
      isAffordanceEnabled(profile, 'rich_embed_card') ||
      (supportsButtons && profile.preset === 'chat-interactive');

    const activeDegradationHints = this.evidenceStore.getNextTurnHints(normalized, chatId);

    return {
      channel: normalized,
      chatId: chatId ?? null,
      supportsRichCanvas,
      supportsInteractiveCards,
      supportsSafeMarkdown,
      supportsTables,
      supportsButtons,
      supportsMenus,
      maxTextLength: profile.limits?.maxTextLength ?? 4000,
      activeDegradationHints,
      rawProfilePreset: profile.preset,
    };
  }

  private normalizeChannelId(channel: string): string {
    const raw = String(channel || '').trim().toLowerCase();
    if (!raw) return 'plain';
    if (raw === 'terminal') return 'cli';
    if (raw === 'tg') return CHANNEL_IDS.telegram;
    return raw;
  }
}

/**
 * Intelligent multilingual semantic classifier for user format intent.
 * Evaluates requested mode without rigid regexes or procedural handcuffs.
 */
export class DefaultSemanticIntentClassifier implements IUserIntentSemanticClassifier {
  private static readonly TEXT_ONLY_CONCEPTS: readonly string[] = [
    'plain text',
    'only text',
    'raw text',
    'just text',
    'pure text',
    'text only',
    'no cards',
    'no card',
    'no visual',
    'no widgets',
    'no widget',
    'no tables',
    'no markdown',
    'unformatted',
    'texto puro',
    'apenas texto',
    'somente texto',
    'so texto',
    'sem cards',
    'sem card',
    'sem visual',
    'sem widget',
    'sem tabela',
    'sem formatacao',
    'solo texto',
    'puro texto',
    'sin tarjetas',
    'sin visual',
  ];

  private static readonly TABLE_CONCEPTS: readonly string[] = [
    'in a table',
    'as a table',
    'tabular',
    'data table',
    'grid view',
    'rows and columns',
    'comparison table',
    'spreadsheet',
    'em tabela',
    'como tabela',
    'tabela comparativa',
    'linhas e colunas',
    'formato tabular',
    'quadro comparativo',
    'en tabla',
    'como tabla',
    'tabla de datos',
  ];

  private static readonly METRIC_CONCEPTS: readonly string[] = [
    'metric card',
    'kpi card',
    'stat card',
    'metrics card',
    'kpis',
    'summary card',
    'metric summary',
    'status card',
    'card de metrica',
    'cards de metrica',
    'cartao de metricas',
    'resumo de metricas',
    'kpi',
    'indicadores de desempenho',
    'tarjeta de metricas',
  ];

  private static readonly TIMELINE_CONCEPTS: readonly string[] = [
    'timeline',
    'chronological',
    'event sequence',
    'milestones',
    'history timeline',
    'step by step progression',
    'linha do tempo',
    'cronologia',
    'marcos temporais',
    'sequencia de eventos',
    'historico cronologico',
    'linea de tiempo',
    'cronograma',
  ];

  private static readonly CANVAS_VISUAL_CONCEPTS: readonly string[] = [
    'visualize',
    'visualization',
    'rich canvas',
    'interactive chart',
    'micro app',
    'html5',
    'visual dashboard',
    'interactive graphic',
    'visualizar',
    'visualizacao',
    'grafico interativo',
    'painel interativo',
    'micro aplicacao',
    'grafico interactivo',
    'visualizacion',
  ];

  private static readonly INTERACTIVE_FORM_CONCEPTS: readonly string[] = [
    'interactive form',
    'fillable form',
    'input dialog',
    'form inputs',
    'configuration form',
    'formulario interativo',
    'formulario de entrada',
    'campos para preencher',
    'formulario interactivo',
  ];

  public classifyIntent(input: string | UserFormatIntentInput): UserFormatIntentEvaluation {
    if (typeof input === 'string') {
      return this.analyzePromptText(input);
    }

    if (input.preferredFormat) {
      return this.mapExplicitFormat(input.preferredFormat, input.prompt);
    }

    if (input.requestedMode && input.requestedMode !== 'auto') {
      return this.mapExplicitMode(input.requestedMode, input.prompt);
    }

    if (input.prompt) {
      return this.analyzePromptText(input.prompt);
    }

    return {
      requestedMode: 'auto',
      userRequestedTextOnly: false,
      userRequestedVisualization: false,
      confidence: 0.5,
      matchedSignals: [],
      explanation: 'No explicit user intent specified; defaulting to automatic format selection.',
    };
  }

  private mapExplicitFormat(
    format: SurfaceFormatRecommendation,
    prompt?: string,
  ): UserFormatIntentEvaluation {
    const isText = format === 'text';
    const isVisual = format === 'html5-micro' || format === 'metric-card' || format === 'timeline-view';

    let requestedMode: RequestedFormatIntent;
    switch (format) {
      case 'text':
        requestedMode = 'text';
        break;
      case 'data-table':
        requestedMode = 'data_table';
        break;
      case 'metric-card':
        requestedMode = 'metric_card';
        break;
      case 'timeline-view':
        requestedMode = 'timeline_view';
        break;
      case 'html5-micro':
        requestedMode = 'canvas_visual';
        break;
      default:
        requestedMode = 'auto';
    }

    return {
      requestedMode,
      explicitFormatOverride: format,
      userRequestedTextOnly: isText,
      userRequestedVisualization: isVisual,
      confidence: 1.0,
      matchedSignals: [`explicit_preferred_format:${format}`],
      explanation: `Explicit preferred format '${format}' configured by caller${prompt ? ` with prompt context` : ''}.`,
    };
  }

  private mapExplicitMode(
    mode: RequestedFormatIntent,
    prompt?: string,
  ): UserFormatIntentEvaluation {
    const isText = mode === 'text' || mode === 'raw_data' || mode === 'markdown';
    const isVisual = mode === 'canvas_visual' || mode === 'metric_card' || mode === 'timeline_view';

    let explicitFormatOverride: SurfaceFormatRecommendation | undefined;
    if (mode === 'text' || mode === 'raw_data' || mode === 'markdown') {
      explicitFormatOverride = 'text';
    } else if (mode === 'data_table') {
      explicitFormatOverride = 'data-table';
    } else if (mode === 'metric_card') {
      explicitFormatOverride = 'metric-card';
    } else if (mode === 'timeline_view') {
      explicitFormatOverride = 'timeline-view';
    } else if (mode === 'canvas_visual') {
      explicitFormatOverride = 'html5-micro';
    } else if (mode === 'interactive_form') {
      explicitFormatOverride = 'interactive-form';
    }

    return {
      requestedMode: mode,
      explicitFormatOverride,
      userRequestedTextOnly: isText,
      userRequestedVisualization: isVisual,
      confidence: 1.0,
      matchedSignals: [`explicit_requested_mode:${mode}`],
      explanation: `Explicit requested mode '${mode}' configured by caller${prompt ? ` with prompt context` : ''}.`,
    };
  }

  private analyzePromptText(rawPrompt: string): UserFormatIntentEvaluation {
    const normalized = this.normalizeSemanticString(rawPrompt);
    if (!normalized) {
      return {
        requestedMode: 'auto',
        userRequestedTextOnly: false,
        userRequestedVisualization: false,
        confidence: 0.5,
        matchedSignals: [],
        explanation: 'Empty user prompt provided; format is open.',
      };
    }

    const matchedSignals: string[] = [];

    // 1. Text-only intent check (highest negative override)
    const matchedTextOnly = this.findMatchingConcepts(normalized, DefaultSemanticIntentClassifier.TEXT_ONLY_CONCEPTS);
    if (matchedTextOnly.length > 0) {
      matchedSignals.push(...matchedTextOnly.map((c) => `text_only:${c}`));
      return {
        requestedMode: 'text',
        explicitFormatOverride: 'text',
        userRequestedTextOnly: true,
        userRequestedVisualization: false,
        confidence: 0.95,
        matchedSignals,
        explanation: `User explicitly requested plain textual output without rich components (matched: ${matchedTextOnly.join(', ')}).`,
      };
    }

    // 2. Tabular intent check
    const matchedTables = this.findMatchingConcepts(normalized, DefaultSemanticIntentClassifier.TABLE_CONCEPTS);
    if (matchedTables.length > 0) {
      matchedSignals.push(...matchedTables.map((c) => `data_table:${c}`));
      return {
        requestedMode: 'data_table',
        explicitFormatOverride: 'data-table',
        userRequestedTextOnly: false,
        userRequestedVisualization: false,
        confidence: 0.92,
        matchedSignals,
        explanation: `User requested tabular comparison or grid layout (matched: ${matchedTables.join(', ')}).`,
      };
    }

    // 3. Metric card intent check
    const matchedMetrics = this.findMatchingConcepts(normalized, DefaultSemanticIntentClassifier.METRIC_CONCEPTS);
    if (matchedMetrics.length > 0) {
      matchedSignals.push(...matchedMetrics.map((c) => `metric_card:${c}`));
      return {
        requestedMode: 'metric_card',
        explicitFormatOverride: 'metric-card',
        userRequestedTextOnly: false,
        userRequestedVisualization: true,
        confidence: 0.90,
        matchedSignals,
        explanation: `User requested metric KPI summary or stat card (matched: ${matchedMetrics.join(', ')}).`,
      };
    }

    // 4. Timeline view intent check
    const matchedTimelines = this.findMatchingConcepts(normalized, DefaultSemanticIntentClassifier.TIMELINE_CONCEPTS);
    if (matchedTimelines.length > 0) {
      matchedSignals.push(...matchedTimelines.map((c) => `timeline_view:${c}`));
      return {
        requestedMode: 'timeline_view',
        explicitFormatOverride: 'timeline-view',
        userRequestedTextOnly: false,
        userRequestedVisualization: true,
        confidence: 0.90,
        matchedSignals,
        explanation: `User requested chronological timeline or milestone sequence (matched: ${matchedTimelines.join(', ')}).`,
      };
    }

    // 5. Interactive form intent check
    const matchedForms = this.findMatchingConcepts(normalized, DefaultSemanticIntentClassifier.INTERACTIVE_FORM_CONCEPTS);
    if (matchedForms.length > 0) {
      matchedSignals.push(...matchedForms.map((c) => `interactive_form:${c}`));
      return {
        requestedMode: 'interactive_form',
        explicitFormatOverride: 'interactive-form',
        userRequestedTextOnly: false,
        userRequestedVisualization: false,
        confidence: 0.88,
        matchedSignals,
        explanation: `User requested actionable input dialog or configuration form (matched: ${matchedForms.join(', ')}).`,
      };
    }

    // 6. Rich canvas visual intent check
    const matchedCanvas = this.findMatchingConcepts(normalized, DefaultSemanticIntentClassifier.CANVAS_VISUAL_CONCEPTS);
    if (matchedCanvas.length > 0) {
      matchedSignals.push(...matchedCanvas.map((c) => `canvas_visual:${c}`));
      return {
        requestedMode: 'canvas_visual',
        explicitFormatOverride: 'html5-micro',
        userRequestedTextOnly: false,
        userRequestedVisualization: true,
        confidence: 0.88,
        matchedSignals,
        explanation: `User requested visual chart or interactive micro-app (matched: ${matchedCanvas.join(', ')}).`,
      };
    }

    return {
      requestedMode: 'auto',
      userRequestedTextOnly: false,
      userRequestedVisualization: false,
      confidence: 0.6,
      matchedSignals: [],
      explanation: 'Prompt contains no constraining format keywords; adapting automatically to channel affordances.',
    };
  }

  private findMatchingConcepts(normalizedText: string, concepts: readonly string[]): string[] {
    const matches: string[] = [];
    for (const concept of concepts) {
      const normalizedConcept = this.normalizeSemanticString(concept);
      if (normalizedText.includes(normalizedConcept)) {
        matches.push(concept);
      }
    }
    return matches;
  }

  private normalizeSemanticString(text: string): string {
    return text
      .toLowerCase()
      .normalize('NFD')
      .replace(/[\u0300-\u036f]/g, '')
      .replace(/[^a-z0-9\s]/g, ' ')
      .replace(/\s+/g, ' ')
      .trim();
  }
}

/**
 * SurfaceFormatDecisionRouter
 *
 * Implements the core Affordance & Degradation Advisor for Zavorth.
 */
export class SurfaceFormatDecisionRouter implements ISurfaceFormatDecisionRouter {
  public constructor(
    private readonly affordanceProvider: ISurfaceAffordanceProvider = new DefaultSurfaceAffordanceProvider(),
    private readonly intentClassifier: IUserIntentSemanticClassifier = new DefaultSemanticIntentClassifier(),
    private readonly transcript: WidgetRenderTranscript = new WidgetRenderTranscript(),
  ) {}

  public getTranscript(): WidgetRenderTranscript {
    return this.transcript;
  }

  public getAffordances(channel: string, chatId?: string | null): ChannelAffordanceSummary {
    return this.affordanceProvider.getAffordanceSummary(channel, chatId);
  }

  public isFormatSupported(
    channel: string,
    format: SurfaceFormatRecommendation,
    chatId?: string | null,
  ): boolean {
    const summary = this.getAffordances(channel, chatId);
    return this.evaluateFormatSupport(format, summary);
  }

  /**
   * Recommends the optimal presentation format based on channel affordances,
   * user semantic intent, and content presentation hints.
   */
  public recommendFormat(options: RecommendFormatOptions): FormatRecommendationResult {
    const channel = options.channel || 'plain';
    const chatId = options.chatId ?? null;
    const affordances = this.getAffordances(channel, chatId);
    const intentEvaluation = this.intentClassifier.classifyIntent(options.userIntent || '');

    // 1. User Intent Override: If user explicitly requested text-only
    if (intentEvaluation.userRequestedTextOnly) {
      return {
        recommendedFormat: 'text',
        targetChannel: affordances.channel,
        originalRequestedFormat: 'text',
        isDegraded: false,
        userIntentOverrideApplied: true,
        channelAffordances: affordances,
        decisionRationale: `User intent explicitly requested text output, overriding surface visual capabilities (${intentEvaluation.explanation}).`,
      };
    }

    // 2. Identify candidate target format from intent or content hint
    const candidateFormat = this.determineCandidateFormat(intentEvaluation, options.contentHint);

    // 3. Evaluate candidate against channel affordances
    if (this.evaluateFormatSupport(candidateFormat, affordances)) {
      return {
        recommendedFormat: candidateFormat,
        targetChannel: affordances.channel,
        originalRequestedFormat: candidateFormat,
        isDegraded: false,
        userIntentOverrideApplied: Boolean(intentEvaluation.explicitFormatOverride),
        channelAffordances: affordances,
        decisionRationale: `Candidate format '${candidateFormat}' is natively supported on channel '${affordances.channel}' (preset: ${affordances.rawProfilePreset}).`,
      };
    }

    // 4. Candidate format is unsupported on this surface: Apply graceful degradation recommendation
    const degradation = this.resolveDegradedFormat(candidateFormat, affordances, options.contentHint);

    return {
      recommendedFormat: degradation.recommendedFormat,
      targetChannel: affordances.channel,
      originalRequestedFormat: candidateFormat,
      isDegraded: true,
      degradationReason: degradation.reason,
      userIntentOverrideApplied: Boolean(intentEvaluation.explicitFormatOverride),
      channelAffordances: affordances,
      decisionRationale: degradation.rationale,
    };
  }

  /**
   * Gracefully degrades an already generated or requested visual widget if
   * the target channel cannot render it natively. Integrates with WidgetRenderTranscript.
   */
  public degradeIfUnsupported(input: DegradeIfUnsupportedInput): DegradedPresentationResult {
    const channel = input.channel || 'plain';
    const chatId = input.chatId ?? null;
    const affordances = this.getAffordances(channel, chatId);

    // If native format is supported on the target channel, no degradation is needed
    if (this.evaluateFormatSupport(input.format, affordances)) {
      return {
        originalFormat: input.format,
        resultingFormat: input.format,
        isDegraded: false,
        channel: affordances.channel,
        renderedText: '',
        explanation: `Format '${input.format}' is natively supported by channel '${affordances.channel}'.`,
        recordedInTranscript: false,
      };
    }

    // Format is unsupported: Degrade into optimal textual / structured representation
    const degradedFormat = this.resolveDegradedFormat(input.format, affordances).recommendedFormat;
    const renderedText = this.renderDegradedText(input.payload, degradedFormat, affordances);

    let recordedInTranscript = false;
    if (input.runId && renderedText.trim().length > 0) {
      this.transcript.add(input.runId, renderedText);
      recordedInTranscript = true;
    }

    return {
      originalFormat: input.format,
      resultingFormat: degradedFormat,
      isDegraded: true,
      channel: affordances.channel,
      renderedText,
      explanation: `Degraded from '${input.format}' to '${degradedFormat}' because channel '${affordances.channel}' lacks required affordances.`,
      recordedInTranscript,
    };
  }

  private determineCandidateFormat(
    intent: UserFormatIntentEvaluation,
    hint?: ContentPresentationHint,
  ): SurfaceFormatRecommendation {
    if (intent.explicitFormatOverride) {
      return intent.explicitFormatOverride;
    }

    if (!hint) {
      return 'text';
    }

    if (hint.hasInteractiveScript || hint.type === 'interactive_app') {
      return 'html5-micro';
    }
    if (hint.hasFormFields || hint.type === 'form') {
      return 'interactive-form';
    }
    if (hint.hasMetrics || hint.type === 'metrics') {
      return 'metric-card';
    }
    if (hint.hasChronology || hint.type === 'events') {
      return 'timeline-view';
    }
    if (hint.hasTabularData || hint.type === 'structured_data') {
      return 'data-table';
    }

    return 'text';
  }

  private evaluateFormatSupport(
    format: SurfaceFormatRecommendation,
    affordances: ChannelAffordanceSummary,
  ): boolean {
    switch (format) {
      case 'text':
        return true;
      case 'data-table':
        return affordances.supportsTables;
      case 'metric-card':
        return affordances.supportsInteractiveCards || affordances.supportsSafeMarkdown;
      case 'timeline-view':
        return affordances.supportsRichCanvas || affordances.supportsInteractiveCards;
      case 'html5-micro':
        return affordances.supportsRichCanvas;
      case 'interactive-form':
        return affordances.supportsRichCanvas || affordances.supportsButtons;
      default:
        return false;
    }
  }

  private resolveDegradedFormat(
    unsupportedFormat: SurfaceFormatRecommendation,
    affordances: ChannelAffordanceSummary,
    hint?: ContentPresentationHint,
  ): { recommendedFormat: SurfaceFormatRecommendation; reason: string; rationale: string } {
    if (unsupportedFormat === 'html5-micro') {
      if ((hint?.hasTabularData || hint?.type === 'structured_data') && affordances.supportsTables) {
        return {
          recommendedFormat: 'data-table',
          reason: `Surface '${affordances.channel}' lacks 'rich_canvas' capability; falling back to tabular representation.`,
          rationale: `Degraded 'html5-micro' to 'data-table' to preserve data fidelity on '${affordances.channel}'.`,
        };
      }
      if ((hint?.hasMetrics || hint?.type === 'metrics') && affordances.supportsInteractiveCards) {
        return {
          recommendedFormat: 'metric-card',
          reason: `Surface '${affordances.channel}' lacks 'rich_canvas' capability; falling back to metric card.`,
          rationale: `Degraded 'html5-micro' to 'metric-card' on '${affordances.channel}'.`,
        };
      }
      return {
        recommendedFormat: affordances.supportsTables ? 'data-table' : 'text',
        reason: `Surface '${affordances.channel}' lacks 'rich_canvas' affordance.`,
        rationale: `Gracefully degraded visual canvas to ${affordances.supportsTables ? "'data-table'" : "'text'"} for channel '${affordances.channel}'.`,
      };
    }

    if (unsupportedFormat === 'interactive-form') {
      return {
        recommendedFormat: 'text',
        reason: `Surface '${affordances.channel}' lacks interactive form or button support.`,
        rationale: `Degraded form inputs to structured sequential text prompts for channel '${affordances.channel}'.`,
      };
    }

    if (unsupportedFormat === 'timeline-view') {
      return {
        recommendedFormat: 'text',
        reason: `Surface '${affordances.channel}' lacks rich timeline rendering affordance.`,
        rationale: `Degraded timeline visualization to chronological structured text list on '${affordances.channel}'.`,
      };
    }

    if (unsupportedFormat === 'metric-card') {
      return {
        recommendedFormat: 'text',
        reason: `Surface '${affordances.channel}' lacks rich embed card affordance.`,
        rationale: `Degraded metric card to concise key-value text lines for '${affordances.channel}'.`,
      };
    }

    if (unsupportedFormat === 'data-table') {
      return {
        recommendedFormat: 'text',
        reason: `Surface '${affordances.channel}' lacks table rendering capability.`,
        rationale: `Degraded data table to formatted bullet points for '${affordances.channel}'.`,
      };
    }

    return {
      recommendedFormat: 'text',
      reason: `Unsupported format '${unsupportedFormat}' on '${affordances.channel}'.`,
      rationale: `Degraded to standard text fallback.`,
    };
  }

  private renderDegradedText(
    payload: WidgetPayloadSpec,
    targetFormat: SurfaceFormatRecommendation,
    affordances: ChannelAffordanceSummary,
  ): string {
    const title = payload.title || 'Summary';
    const lines: string[] = [];

    // 1. Metric representation
    if (payload.metrics && payload.metrics.length > 0) {
      lines.push(`[METRICS] ${title}`);
      if (payload.summary) {
        lines.push(payload.summary);
      }
      for (const m of payload.metrics) {
        const delta = m.change ? ` (${m.change})` : '';
        const status = m.status ? ` [${m.status}]` : '';
        lines.push(`- ${m.label}: ${m.value}${delta}${status}`);
      }
      return lines.join('\n');
    }

    // 2. Tabular representation
    if (payload.columns && payload.columns.length > 0 && payload.rows) {
      if (targetFormat === 'data-table' && affordances.supportsTables) {
        // Render markdown table
        const sanitizeCell = (val: unknown): string =>
          String(val ?? '').replace(/\|/g, '\\|').replace(/\r?\n/g, ' ');
        const header = `| ${payload.columns.map(sanitizeCell).join(' | ')} |`;
        const separator = `| ${payload.columns.map(() => '---').join(' | ')} |`;
        const bodyRows = payload.rows.map((row) => `| ${row.map(sanitizeCell).join(' | ')} |`);
        return [header, separator, ...bodyRows].join('\n');
      }

      // If tables are not supported (e.g. narrow text fallback): render as list
      lines.push(`[TABLE] ${title}`);
      for (let i = 0; i < payload.rows.length; i++) {
        const row = payload.rows[i];
        const rowDesc = payload.columns
          .map((col, idx) => `${col}: ${String(row[idx] ?? '')}`)
          .join(', ');
        lines.push(`${i + 1}. ${rowDesc}`);
      }
      return lines.join('\n');
    }

    // 3. Chronological timeline representation
    if (payload.events && payload.events.length > 0) {
      lines.push(`[TIMELINE] ${title}`);
      if (payload.summary) {
        lines.push(payload.summary);
      }
      for (const evt of payload.events) {
        const timePart = evt.timestamp ? `[${evt.timestamp}] ` : '';
        const descPart = evt.description ? ` - ${evt.description}` : '';
        lines.push(`- ${timePart}${evt.title}${descPart}`);
      }
      return lines.join('\n');
    }

    // 4. Form fields representation
    if (payload.formFields && payload.formFields.length > 0) {
      lines.push(`[FORM] ${title}`);
      if (payload.summary) {
        lines.push(payload.summary);
      }
      lines.push('Fields required:');
      for (let i = 0; i < payload.formFields.length; i++) {
        const field = payload.formFields[i];
        const typeInfo = field.type ? ` (${field.type})` : '';
        const optionsInfo = field.options && field.options.length > 0 ? ` [options: ${field.options.join(', ')}]` : '';
        lines.push(`${i + 1}. ${field.label || field.name}${typeInfo}${optionsInfo}`);
      }
      lines.push('To proceed, reply with the values above.');
      return lines.join('\n');
    }

    // 5. Raw HTML / script cleanup
    if (payload.rawHtmlOrCode) {
      const sanitized = payload.rawHtmlOrCode
        .replace(/<style[^>]*>[\s\S]*?<\/style>/gi, '')
        .replace(/<script[^>]*>[\s\S]*?<\/script>/gi, '')
        .replace(/<[^>]+>/g, ' ')
        .replace(/\s+/g, ' ')
        .trim();

      if (sanitized.length > 0) {
        return `[CONTENT] ${title}\n${sanitized.slice(0, 500)}`;
      }
    }

    // 6. Generic summary fallback
    if (payload.summary) {
      return `[CONTENT] ${title}: ${payload.summary}`;
    }

    return `[VIEW] ${title}`;
  }
}
