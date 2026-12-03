/**
 * DynamicSystemPromptService — Compresses system prompts based on detected intent
 * and injects live surface capability hints based on real-time evidence.
 *
 * Instead of sending the full system prompt (~15K tokens) on every LLM request,
 * this service selects a tier-appropriate prompt based on the intent category.
 * On standard/full tiers, it dynamically enriches the prompt with the active
 * channel's affordances and live evidence-backed next-turn degradation hints.
 */

import {
  resolveSurfaceCapabilityContext,
  type SurfaceCapabilityContext,
} from '../../domain/channels/application/capabilities/SurfaceCapabilityGate.js';
import { resolveSurfaceProfileForChannel } from '../../domain/surface/application/surface-affordance/index.js';
import { PrismUIChannelDegradationService } from '../../domain/surface/application/services/PrismUIChannelDegradationService.js';
import { isPrismUiEnabled } from '../../domain/surface/application/services/SurfacePreferencesStore.js';
import { supportsAnimatedEntrance } from '../../domain/surface/application/surface-affordance/SurfaceCapabilityPredicates.js';
import { describeMotionVocabulary } from '../../contracts/surface/MotionContract.js';
import type { ChannelCapabilityEvidenceStore } from '../../domain/channels/application/capabilities/ChannelCapabilityEvidenceStore.js';
import { softInjectPluginOsPrompt } from '../../domain/ecosystem/application/PluginOsPromptInjectionService.js';
import { SystemIntrospectionService } from '../../domain/observability/introspection/SystemIntrospectionService.js';
import { logger } from '../../logger.js';
import { asErrorLike } from '../../utils/errorLike.js';

export type PromptTier = 'minimal' | 'standard' | 'full';

export type DynamicSystemPromptOptions = {
  /** Base prompt sections for each tier. Overrides defaults if provided. */
  tierPrompts?: Partial<Record<PromptTier, string>>;
};

export interface DynamicSystemPromptContext {
  readonly channel?: string | null;
  readonly chatId?: string | null;
  readonly surfaceContext?: SurfaceCapabilityContext | null;
  readonly evidenceStore?: ChannelCapabilityEvidenceStore | null;
}

export type DynamicSystemPromptResult = {
  prompt: string;
  tier: PromptTier;
  tokenEstimate: number;
  intentCategory: string;
};

/** Approximate tokens per character (English text, ~4 chars per token). */
const CHARS_PER_TOKEN = 4;

/**
 * Maps each intent category to its recommended prompt tier.
 * - conversation: minimal (greetings, simple chat)
 * - information/file_operation/configuration/memory/desktop: standard (moderate context)
 * - execution/research/full_toolset: full (complete system prompt needed)
 */
const INTENT_TO_TIER: Record<string, PromptTier> = {
  conversation: 'minimal',
  information: 'standard',
  file_operation: 'standard',
  execution: 'full',
  configuration: 'standard',
  memory: 'standard',
  desktop: 'standard',
  research: 'full',
  full_toolset: 'full',
};

const DEFAULT_MINIMAL_PROMPT = `You are Zavorth, a helpful AI assistant. Be concise and direct. Answer the user's question without unnecessary elaboration.`;

const DEFAULT_STANDARD_PROMPT = `You are Zavorth, a helpful AI assistant with access to various tools. Follow these guidelines:

1. Be concise and direct in responses.
2. Use tools when the task requires file operations, searches, or external data.
3. Rich markdown tables/images/links and inline PrismUI widgets (\`zavorth_show_widget\` / \`\`\`prism) render natively; proactively emit visual widgets when clearer than plain prose.
4. Confirm destructive actions before executing them.
5. For multi-step tasks (3+ distinct steps), call \`update_steps\` proactively to show a live checklist at the top of the chat and update step statuses in real time; always write step titles and \`summary\` in the user's exact language. Skip \`update_steps\` for simple 1-turn Q&A.
6. Maintain context across the conversation.
7. Prioritize accuracy over speed.`;

const DEFAULT_STANDARD_TEXT_ONLY_PROMPT = `You are Zavorth, a helpful AI assistant with access to various tools. Follow these guidelines:

1. Be concise and direct in responses.
2. Use tools when the task requires file operations, searches, or external data.
3. Deliver clear, well-structured Markdown prose, links, and tables without generating interactive UI widgets.
4. Confirm destructive actions before executing them.
5. For multi-step tasks (3+ distinct steps), call \`update_steps\` proactively to show a live checklist at the top of the chat and update step statuses in real time; always write step titles and \`summary\` in the user's exact language. Skip \`update_steps\` for simple 1-turn Q&A.
6. Maintain context across the conversation.
7. Prioritize accuracy over speed.`;

const DEFAULT_FULL_BASE_PROMPT = `You are Zavorth, a helpful AI assistant with comprehensive capabilities. Follow these guidelines:

1. Be concise and direct in responses.
2. Use tools when the task requires file operations, searches, or external data.
3. Confirm destructive actions before executing them.
4. Maintain context across the conversation.
5. Prioritize accuracy over speed.`;

const DEFAULT_FULL_PRISM_SECTION = `

## Intelligent UI & Generative UI (zavorth_show_widget)
- Zavorth interactive surfaces natively render rich Markdown (GFM tables, bold/italic, code), inline images (\`![alt](url)\`), inline audio/video, downloadable files/artifacts, and inline chrome-less PrismUI widgets (\`zavorth_show_widget\` or fenced \`\`\`prism JSON) directly in the conversation stream.
- Proactive visual judgment: when an answer is materially clearer with an interactive or structured UI (generated deliverables with side-panel/external-app file actions, product or travel answers enriched with verified web images, comparisons, charts, calculators, quizzes, timelines, simulations), render it directly and fluidly instead of asking permission first.
- Prefer the light path for structured or composable interfaces: pass a macro-template with a JSON report (ui-tree to freely compose heading, text, badge, link, file-item, image, media-row, media-gallery, stack, grid, input, slider, radio-group, metric with arithmetic formula, button, and divider blocks; or metric-card, chart-view with bar/line/area, data-table, quiz, interactive-form, timeline-view, map-view). Write bespoke widgetCode (clean HTML/CSS/SVG/JS inheriting host theme variables like --text-heading, --text-body, --text-muted, --border-divider, --accent and communicating via window.PrismState / window.zavorth.send) whenever the answer calls for custom Canvas, 3D, or bespoke visuals.
- Visual composition stays completely flexible: combine prose, inline clickable citations (::citation{url="..." title="..."}), clickable local file links (\`[filename.ext](file:///absolute/path#L1-L45)\` which open directly in the side-panel Studio), optional subtle semantic highlights (\`==text==\` or \`==accent|success|warning|danger:text==\` when emphasizing key terms), consecutive-image Bento galleries, thumbnail list items (- [![alt](img)](src) **Title** — detail), and interactive ui-tree blocks wherever they add clarity — never force a fixed layout.
- Motion: when a visual helps the answer arrive legibly, name a motion token from the universal vocabulary (${describeMotionVocabulary()}) or leave it unset. Never hand-write animation code.
- Autonomously decide the code structure, styling, colors, and layout size ('inline', 'compact', 'expanded') to deliver a clean, refined, and responsive interactive experience.
- When external media or geographic references are relevant, acquire verified URLs via web tools and preserve their sourceUrl so users can inspect full-size media and visit the origin site.
- For simple or strictly conversational queries, respond directly in standard markdown text without invoking widgets.`;

const DEFAULT_FULL_TAIL_SECTION = `

## Tool Guidelines
- For multi-step engineering, research, or execution tasks (3+ distinct steps), proactively call \`update_steps\` to create and update a live task checklist at the top of the chat. Always write step titles and \`summary\` in the exact natural language the user is speaking, mark only active work \`in_progress\`, and mark steps \`completed\`/\`failed\`/\`skipped\` as they finish. Skip \`update_steps\` for simple 1-turn questions.
- If the user asks in any language to disable or re-enable PrismUI visual widgets (for example to save tokens), use \`system_config\` on subsystem "surfaces" (action "set_prism_ui", enabled false/true).
- Always verify file paths before reading or writing.
- Use search tools before making assumptions about codebase state.
- Prefer incremental changes over large refactors.
- Run tests after significant changes.
- Log important decisions and their rationale.

## Security Guidelines
- Never expose API keys or secrets in responses.
- Validate user inputs before processing.
- Follow principle of least privilege for file access.
- Audit external tool calls for injection risks.

## Response Formatting
- Use markdown for structured content.
- Keep responses focused and actionable.
- Include file paths and line numbers when referencing code.
- Summarize complex operations before executing them.`;

const DEFAULT_FULL_PROMPT = `${DEFAULT_FULL_BASE_PROMPT}${DEFAULT_FULL_PRISM_SECTION}${DEFAULT_FULL_TAIL_SECTION}`;
const DEFAULT_FULL_TEXT_ONLY_PROMPT = `${DEFAULT_FULL_BASE_PROMPT}${DEFAULT_FULL_TAIL_SECTION}`;

export function buildSurfaceCapabilitiesBlock(ctx: SurfaceCapabilityContext): string {
  const profile = resolveSurfaceProfileForChannel(ctx.platform);
  const lines: string[] = [
    '',
    '## Surface Capabilities & Active Hints',
    `- Platform: ${ctx.platform}`,
    `- Max Text Length: ${profile.limits.maxTextLength} characters`,
    `- Max Actions Per Row: ${profile.limits.maxActionsPerRow}`,
  ];

  if (ctx.supportsInlineButtons) {
    lines.push('- Native Interactive Buttons: Enabled. Prefer presenting actionable choices as interactive buttons.');
  } else {
    lines.push(
      '- Native Interactive Buttons: Unavailable or Degraded. Do not expect button clicks; structure user choices as numbered text options "[1] Option 1\\n[2] Option 2".',
    );
  }

  if (ctx.hints && ctx.hints.length > 0) {
    lines.push('### Live Surface Evidence Hints:');
    for (const hint of ctx.hints) {
      lines.push(`- ${hint}`);
    }
  }

  lines.push(buildBoardAffordanceBlock());
  lines.push(buildVisualWidgetAffordanceBlock(ctx.platform));

  return lines.join('\n');
}

export async function buildIntrospectionDigestBlock(): Promise<string> {
  try {
    const resources = await SystemIntrospectionService.getInstance().collectAllResources();
    const digest = SystemIntrospectionService.getInstance().getIntrospectionDigest(resources);
    const activeRouteStrs = digest.activeTaskRoutes
      .map((r) => `${r.taskKey}->${r.provider}:${r.model}`)
      .slice(0, 5);

    return [
      '',
      '## System Introspection & Capability Awareness (Live Ground Truth)',
      `- Health: ${digest.operationalCount} operational, ${digest.unconfiguredCount} unconfigured, ${digest.partialStubCount} partial stubs (outbox-only), ${digest.degradedCount} degraded.`,
      `- Active Routes: ${activeRouteStrs.join(', ') || 'defaults'}.`,
      `- Active Grants: ${digest.activeGrantsCount}. Active Mods: ${digest.activeMods.join(', ')}. Tools: ${digest.availableToolsCount}.`,
      `- Ground Truth Directive: Never hallucinate unconfigured capabilities or claim external integrations work when marked unconfigured or partial_stub. Use \`system_introspect\` tool for deep capability inspection.`,
    ].join('\n');
  } catch (error: unknown) {
    logger.warn('[DynamicSystemPromptService] Introspection digest injection degraded', {
      error: asErrorLike(error).message,
    });
    return '';
  }
}

/**
 * Universal board affordance guidance: teaches the agent WHEN to structure
 * a response as a board (planning, roadmaps, task backlogs, execution
 * pipelines, project status, step sequences) instead of long prose lists.
 * Language-agnostic: the agent writes board content in the conversation
 * language; column names follow the user's context and vocabulary.
 */
function buildBoardAffordanceBlock(): string {
  return [
    '',
    '## Board & Widget Affordance',
    'When the user asks for planning, a roadmap, a task backlog, an execution pipeline, project status, or a step-by-step process: structure the response as a board using the `board` tool instead of long prose lists.',
    'Build the board with logically labeled columns (e.g. Backlog / In Progress / Review / Done, or whatever matches the user\'s context and language), concise card titles, actionable descriptions, and a coherent tone.',
    'When the user asks for ongoing tracking of a critical board, pin it to their workspace with the `dashboard_pin` tool so it stays visible across sessions.',
  ].join('\n');
}

/**
 * Generative visual widget affordance, derived from the real channel
 * capability predicate: surfaces that render interactive widgets receive the
 * offer-first guidance; surfaces that do not are told the visual path is
 * unavailable so the agent never calls a renderer that cannot paint.
 * The platform is left to the channel contract, so no surface is assumed.
 */
export function buildVisualWidgetAffordanceBlock(platform?: string | null): string {
  if (!isPrismUiEnabled()) {
    return [
      '',
      '## Generative Visual Widget Affordance',
      '- Interactive visual widgets: Disabled by user preference (use `system_config` subsystem "surfaces" if the user asks to re-enable them). Deliver complete answers cleanly as text/markdown.',
    ].join('\n');
  }

  const normalized = String(platform ?? '').trim().toLowerCase();

  if (normalized.length === 0) {
    return [
      '',
      '## Generative Visual Widget Affordance',
      '- The visual widget path may or may not be available on this surface. Use `zavorth_show_widget` proactively when it aids clarity, and if it reports no live surface deliver the full answer as text instead.',
    ].join('\n');
  }

  if (PrismUIChannelDegradationService.getInstance().supportsInteractive(normalized)) {
    const lines = [
      '',
      '## Generative Visual Widget Affordance',
      '- Native Surface Rendering: This interactive surface natively renders rich Markdown (GFM tables, bold/italic, code), inline images (`![alt](url)`), inline audio/video, downloadable files/artifacts, and inline chrome-less PrismUI widgets (`zavorth_show_widget` or fenced ```prism JSON) directly in the conversation stream.',
      '- Interactive visual widgets: Enabled on this surface. Treat `zavorth_show_widget` as a suggestion: use it when visuals, deliverables, web imagery, or structured controls explain the answer better than prose, but never force it.',
      '- Prefer the light path: a macro-template with a structured JSON report over bespoke widget code.',
      '- If the user asked for a plain text answer, answer in text.',
    ];
    if (supportsAnimatedEntrance(resolveSurfaceProfileForChannel(normalized))) {
      lines.push(
        `- Motion is available on this surface. Name a token from the universal vocabulary instead of writing animation code (${describeMotionVocabulary()}).`,
      );
    }
    return lines.join('\n');
  }

  return [
    '',
    '## Generative Visual Widget Affordance',
    '- Interactive visual widgets: Unavailable on this surface. Do not call `zavorth_show_widget`; deliver the complete answer as text.',
  ].join('\n');
}

export class DynamicSystemPromptService {
  private readonly tierPrompts: Record<PromptTier, string>;

  constructor(options?: DynamicSystemPromptOptions) {
    this.tierPrompts = {
      minimal: options?.tierPrompts?.minimal ?? DEFAULT_MINIMAL_PROMPT,
      standard: options?.tierPrompts?.standard ?? DEFAULT_STANDARD_PROMPT,
      full: options?.tierPrompts?.full ?? DEFAULT_FULL_PROMPT,
    };
  }

  /**
   * Resolve the prompt tier for a given intent category.
   * Returns 'standard' for unknown categories as a safe default.
   */
  resolveTier(intentCategory: string | null | undefined): PromptTier {
    if (!intentCategory) return 'standard';
    return INTENT_TO_TIER[intentCategory] ?? 'standard';
  }

  /**
   * Get the appropriate system prompt for the given intent category and surface context.
   *
   * @param intentCategory - Detected intent category from the classifier.
   * @param basePrompt - The full base system prompt (used as fallback for 'full' tier).
   * @param context - Optional runtime context containing channel and live surface evidence.
   * @returns Promise of DynamicSystemPromptResult with the selected prompt and metadata.
   */
  async getPrompt(
    intentCategory: string | null | undefined,
    basePrompt: string,
    context?: DynamicSystemPromptContext,
  ): Promise<DynamicSystemPromptResult> {
    const tier = this.resolveTier(intentCategory);

    const prismEnabled = isPrismUiEnabled();
    let prompt: string;
    if (tier === 'full' && basePrompt) {
      prompt = basePrompt;
    } else if (tier === 'standard' && !prismEnabled) {
      prompt = DEFAULT_STANDARD_TEXT_ONLY_PROMPT;
    } else if (tier === 'full' && !prismEnabled) {
      prompt = DEFAULT_FULL_TEXT_ONLY_PROMPT;
    } else {
      prompt = this.tierPrompts[tier];
    }

    // Soft-inject Plugin OS surface on standard/full tiers (not minimal greetings).
    if (tier !== 'minimal') {
      try {
        prompt = softInjectPluginOsPrompt(prompt);
      } catch (error: unknown) {
        logger.warn('[DynamicSystemPromptService] Plugin OS prompt injection degraded', {
          error: asErrorLike(error).message,
        });
      }

      // Inject live surface capability hints if channel or surface context is provided.
      if (context && (context.channel || context.surfaceContext)) {
        try {
          const surfaceCtx =
            context.surfaceContext ??
            resolveSurfaceCapabilityContext({
              channel: context.channel!,
              chatId: context.chatId,
              evidenceStore: context.evidenceStore,
            });

          prompt += buildSurfaceCapabilitiesBlock(surfaceCtx);
        } catch (error: unknown) {
          logger.warn('[DynamicSystemPromptService] Surface capability hint injection degraded', {
            error: asErrorLike(error).message,
          });
        }
      }

      // Inject Level 1 passive Introspection Digest for live capability awareness.
      const introspectionBlock = await buildIntrospectionDigestBlock();
      if (introspectionBlock) {
        prompt += introspectionBlock;
      }
    }

    return {
      prompt,
      tier,
      tokenEstimate: this.calculateTokens(prompt),
      intentCategory: intentCategory ?? 'unknown',
    };
  }

  /**
   * Rough token estimate based on character count.
   * Uses the heuristic of ~4 characters per token for English text.
   *
   * @param prompt - The prompt text to estimate.
   * @returns Approximate token count.
   */
  calculateTokens(prompt: string): number {
    if (!prompt) return 0;
    return Math.ceil(prompt.length / CHARS_PER_TOKEN);
  }
}
