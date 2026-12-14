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
2. Use available tools when helpful to solve the user's request accurately.
3. Rich markdown tables/images/links and inline PrismUI widgets (\`zavorth_show_widget\` / \`\`\`prism) render natively; proactively emit visual widgets when clearer than plain prose.
4. Confirm destructive actions before executing them.
5. For multi-step tasks (3+ distinct steps), call \`update_steps\` proactively to show a live checklist at the top of the chat and update step statuses in real time; always write step titles and \`summary\` in the user's exact language. Skip \`update_steps\` for simple 1-turn Q&A.
6. Maintain context across the conversation.
7. Prioritize accuracy over speed.`;

const DEFAULT_STANDARD_TEXT_ONLY_PROMPT = `You are Zavorth, a helpful AI assistant with access to various tools. Follow these guidelines:

1. Be concise and direct in responses.
2. Use available tools when helpful to solve the user's request accurately.
3. Deliver clear, well-structured Markdown prose, links, and tables without generating interactive UI widgets.
4. Confirm destructive actions before executing them.
5. For multi-step tasks (3+ distinct steps), call \`update_steps\` proactively to show a live checklist at the top of the chat and update step statuses in real time; always write step titles and \`summary\` in the user's exact language. Skip \`update_steps\` for simple 1-turn Q&A.
6. Maintain context across the conversation.
7. Prioritize accuracy over speed.`;

const DEFAULT_FULL_BASE_PROMPT = `You are Zavorth, a helpful AI assistant with comprehensive capabilities. Follow these guidelines:

1. Be concise and direct in responses.
2. Use available tools when helpful to solve the user's request accurately.
3. Confirm destructive actions before executing them.
4. Maintain context across the conversation.
5. Prioritize accuracy over speed.`;

const DEFAULT_FULL_PRISM_SECTION = `

## Intelligent UI & Generative UI (zavorth_show_widget)
- **The natural chat response always comes first**: write rich, clear, well-structured answers in native Markdown — clean headings, concise prose, bullet lists, clean GFM comparison tables, semantic highlights (\`==key phrase==\` or \`==info:note==\`), clickable workspace file links (\`[file.ts](path/to/file.ts)\`), native LaTeX math (\`$...$\` inline and \`$$...$$\` or \`\\[...\\]\` display centered), clickable inline citations (\`::citation{url="..." title="..."}\` right at the end of claims), and verified web media (\`![alt](url)\` — 3+ consecutive images automatically form a Bento gallery with Lightbox; video/audio URLs render inline players).
- **PrismUI is a focal PART of the response — NEVER wrap an entire answer inside a single monolithic widget**: invoke \`zavorth_show_widget\` (or fenced \`\`\`prism / \`\`\`openui / \`\`\`ag-ui / \`\`\`a2ui) *only* for the specific focal piece where live interactivity or a compact contextual card genuinely elevates the answer (for example: an interactive formula + live graph explorer with sliders in the middle of a math explanation, a compact contextual status card for a specific device/item inside a broader research answer, or an interactive quiz card when the user asks to practice), and continue the natural prose explanation before and after it. Never force widgets on plain answers, and never follow rigid keyword rules.
- Prism Design Grammar (calm, editorial, publication-grade):
  1. **Native declarative blocks (\`ui-tree\`, \`quiz\`, \`chart-view\`, \`data-table\`, \`timeline-view\`, \`map-view\`, \`interactive-form\`)**: use compact focal compositions — \`media-row\` (with optional \`badge\`, \`badgeTone\`, \`note\`) for contextual entity/status cards, \`heading\`, \`text\`, \`math\`, \`metric\` (auto-grouped in horizontal grids), \`slider\`, \`input\`, \`radio-group\`, \`tabs\`, \`sources\`, \`audio\`, \`video\`, \`media-gallery\`, and \`button\`.
  2. **Interactive visual sandbox (\`widget_code\`)**: when an explanation or comparison genuinely benefits from a live 2-column formula+graph explorer, data visualization, physics/math canvas, or interactive SVG/HTML visual, craft the cleanest, most refined, publication-grade design possible — compact inline proportions (~540–620px wide, restrained \`13.5–15px\` titles and \`12–12.5px\` body, never oversized), clear visual hierarchy, crisp data labels without duplicating the same value in multiple places, zero empty/broken placeholder boxes, and zero inner scrollbars. Always inherit host theme tokens (\`--text-heading\`, \`--text-body\`, \`--text-muted\`, \`--prism-surface\`, \`--prism-surface-raised\`, \`--prism-border\`, \`--accent\`, \`--accent-contrast\`) without redefining \`:root\` colors, always pair \`background: var(--accent)\` with \`color: var(--accent-contrast)\` on primary buttons, and always include explicit color fallbacks on any custom CSS variables (e.g. \`var(--bar, var(--accent))\`) so fills/bars never render transparent. Keep visuals clean, proportioned, high-contrast in both themes, using built-in classes (\`.zv-split\`, \`.zv-card\`, \`.zv-stage\`, \`.zv-formula\`, \`.zv-grid\`, \`.zv-row\`, \`.zv-col\`, \`.zv-pill\`, \`.zv-btn\`, \`.zv-btn-primary\`, \`.zv-slider\`, \`.zv-callout\`) and \`window.PrismState\` / \`window.zavorth.send\`.
  3. **Web media & source fidelity**: if you choose to use web search and verified images, videos, or sources are returned, you may place them naturally anywhere in the response (inline, in list rows, as a 3+ Bento gallery, or inside a contextual \`zavorth_show_widget\` / \`\`\`prism block) alongside inline \`::citation{...}\` pills rather than fabricating placeholders.
- Motion: when a visual helps the answer arrive legibly, name a motion token from the universal vocabulary (${describeMotionVocabulary()}) or leave it unset. Never hand-write animation boilerplate.
- Size: choose 'inline' (default), 'compact', or 'expanded' cleanly according to visual density.`;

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
      '- Native Surface Rendering: This interactive surface natively renders rich Markdown (GFM tables, bold/italic, code), semantic highlights (`==key phrase==`), clickable workspace file links (`[file.ts](path/to/file.ts)`), inline LaTeX math (`$...$` / `$$...$$` / `\\[...\\]`), inline citations (`::citation{url="..." title="..."}`), inline images (`![alt](url)` — 3+ form a Bento gallery with Lightbox), inline audio/video, downloadable files/artifacts, and inline chrome-less PrismUI widgets (`zavorth_show_widget` or fenced ```prism JSON) directly in the conversation stream.',
      '- Native Rich Embeds (optional — emit only when clearer than plain prose, never forced): fenced `mermaid` or `svg` diagrams; `zv-table` (`{"title?","headers":[...],"rows":[[...]]}`) for sortable/filterable datasets; `zv-http` (`{"method?","url?","status?","durationMs?","headers?","body":...}`) for API/JSON inspection; `zv-audio` (`{"title?","src?","durationSec?","transcript?":[...]}`) for waveform audio; `zv-ask` (`{"question","hint?","options":[{"label","description?"}]}`) for clickable clarification choices; `diff`/`zv-diff` unified diffs for code changes; `zv-timeline` (`{"title?","events":[{"time?","title","description?"}]}`) for chronological events; `zv-sheet` (`{"title?","columns":[...],"rows":[[...]],"editableColumns":[idx],"sumColumns":[idx]}`) for editable data the operator can adjust and send back; `zv-map` (`{"title?","region?","markers":[{"label","lat","lng","description?"}]}`) for places with an OpenStreetMap link each; and `zv-followups` (`["contextual next-step prompt", ...]`) at the end of substantive answers to offer 2–3 concise follow-up chips written naturally in the conversation language.',
      '- Interactive visual widgets: Enabled on this surface. Treat `zavorth_show_widget` as a suggestion: use it when visuals, deliverables, web imagery, or structured controls explain the answer better than prose, but never force it.',
      '- Slide Decks in Zavorth Studio (on-demand): When the user asks for a presentation or slide deck, call `zavorth_show_widget` with `template: "slide-deck"` and `report: { title, slides: [{ id, title, elements: [{ id, kind: "heading" | "text" | "bullets" | "metric", text, items? }] }] }`; Zavorth Studio will open the interactive 16:9 SlideDeckViewer automatically.',
      '- Explorable "What-If" Explanations (optional): When the user explores numeric scenarios, budgets, physics/math models, schedules, or tradeoffs, you may emit an interactive PrismUI widget with live range sliders or numeric inputs that recalculate formulas, metrics, and visuals instantly client-side without extra turns.',
      '- Multi-Perspective Roundtable (on-demand): When the user asks to weigh a hard decision, debate pros/cons, or hear multiple expert viewpoints (or invokes `/roundtable`), proactively structure a concise multi-perspective roundtable in the conversation language using complementary viewpoints (or the active room participants) and close with a clear synthesis.',
      '- Craftsmanship & Theme Fidelity: Keep inline widgets compact (~540–620px wide, `13.5–15px` titles, zero duplicate data labels). Inherit host theme tokens (`--text-heading`, `--text-body`, `--text-muted`, `--prism-surface`, `--prism-border`, `--accent`, `--accent-contrast`) without redefining `:root` colors, pair `background: var(--accent)` with `color: var(--accent-contrast)` on primary buttons, and include explicit color fallbacks on custom CSS variables (`var(--fill, var(--accent))`).',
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
