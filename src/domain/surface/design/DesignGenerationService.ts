import { randomUUID } from 'node:crypto';
import type {
  CanvasAttemptUsage,
  CanvasFileSnapshot,
  CanvasSessionSnapshot,
} from '../../../contracts/runtime/ExecutionEngineContract.js';
import type {
  DesignTokenSet,
  DesignVariant,
  DesignViewport,
  DesignReference,
} from '../../../contracts/design/DesignArtifactContract.js';
import type {
  ILlmProvider,
  ChatMessage,
  LlmResponse,
  ProviderChatOptions,
} from '../../providers/domain/ports/ILanguageModelProvider.js';
import { createCanvasLiveBridgeScript } from '../canvas/infrastructure/live/CanvasLiveDataBridge.js';
import { CanvasSessionService } from '../../sessions/application/CanvasSessionService.js';
import { getRuntimeEngineApiState } from '../../gateway/application/RuntimeEngineApiStateService.js';
import { logger } from '../../../ai-gateway/shared/utils/logger.js';
import { TokenCounter } from '../../observability/monitoring/TokenCounter.js';

export interface DesignStreamDeltaEvent {
  readonly sessionId: string;
  readonly delta: string;
  readonly accumulated: string;
  readonly chunkIndex: number;
  readonly done: boolean;
}

export interface DesignGenerateInput {
  prompt: string;
  sessionId?: string | null;
  title?: string;
  viewport?: DesignViewport;
  designMode?: 'draft' | 'review' | 'publish';
  tokens?: Partial<DesignTokenSet>;
  framework?: 'html-tailwind' | 'react' | 'svg';
  model?: string;
  /** Optional visual reference (mock/screenshot) the prototype must reproduce. */
  reference?: DesignReference | null;
  /**
   * When true, the generated HTML includes the canvas live-data bridge
   * script so the host can push real-time updates into data-zv-id elements.
   */
  live?: boolean;
  /** Optional incremental stream callback fired as the LLM emits HTML tokens. */
  onStreamDelta?: (event: DesignStreamDeltaEvent) => void;
}

export interface DesignGenerationResult {
  sessionId: string;
  attemptId: string;
  round: number;
  previewUrl: string | null;
  files: CanvasFileSnapshot[];
  summary: string;
  tokens: DesignTokenSet;
  variant: DesignVariant;
  usage: CanvasAttemptUsage;
}

/**
 * Whether the service may answer without a language model.
 *
 * `allowed` keeps the deterministic prototype for compositions that
 * intentionally run model-free. `forbidden` makes a missing or failing model a
 * named failure, so a surface that promises a generated design never receives
 * a template instead.
 */
export type DesignSynthesisPolicy = 'allowed' | 'forbidden';

export type DesignGenerationErrorCode =
  | 'provider-required'
  | 'provider-failed'
  | 'empty-answer';

/** A named failure that a strict generation caller can report honestly. */
export class DesignGenerationError extends Error {
  public constructor(
    public readonly code: DesignGenerationErrorCode,
    message: string,
    options?: { readonly cause?: unknown },
  ) {
    super(message, options);
    this.name = 'DesignGenerationError';
  }
}

const DEFAULT_TOKENS: DesignTokenSet = {
  id: 'token-default-dark',
  name: 'Zavorth High-Contrast Dark',
  color: {
    bg: '#07140f',
    surface: '#0d241b',
    border: '#1b4d3a',
    primary: '#00e88f',
    text: '#effaf3',
    muted: '#8ba697',
    accent: '#38bdf8',
  },
  spacing: {
    xs: '4px',
    sm: '8px',
    md: '16px',
    lg: '24px',
    xl: '32px',
  },
  typography: {
    sans: 'Inter, system-ui, sans-serif',
    mono: 'JetBrains Mono, monospace',
    baseSize: '16px',
    headingScale: '1.25',
  },
  radius: {
    sm: '4px',
    md: '8px',
    lg: '16px',
    full: '9999px',
  },
  shadow: {
    sm: '0 1px 2px rgba(0, 0, 0, 0.25)',
    md: '0 4px 6px -1px rgba(0, 0, 0, 0.3)',
    lg: '0 10px 15px -3px rgba(0, 0, 0, 0.4)',
  },
};

export class DesignGenerationService {
  private readonly sessionService: CanvasSessionService;
  private readonly llmProvider: ILlmProvider | null;
  private readonly synthesis: DesignSynthesisPolicy;
  private readonly reasoningEffort: ProviderChatOptions['reasoningEffort'];

  public constructor(options?: {
    sessionService?: CanvasSessionService;
    llmProvider?: ILlmProvider | null;
    synthesis?: DesignSynthesisPolicy;
    /**
     * How much provider reasoning this generation may spend before writing the
     * document. Omitted keeps the provider's default; a surface that promises a
     * document within a fixed completion budget asks for a bounded effort.
     */
    reasoningEffort?: ProviderChatOptions['reasoningEffort'];
  }) {
    this.sessionService = options?.sessionService ?? getRuntimeEngineApiState().canvasSessions;
    this.llmProvider = options?.llmProvider ?? null;
    this.synthesis = options?.synthesis ?? 'allowed';
    this.reasoningEffort = options?.reasoningEffort;
  }

  public estimateCost(prompt: string, modelName?: string): CanvasAttemptUsage {
    const promptTokens = TokenCounter.countTokens(prompt);
    const estimatedPromptTokens = Math.max(120, promptTokens + 600);
    const estimatedCompletionTokens = 1800;
    const totalTokens = estimatedPromptTokens + estimatedCompletionTokens;

    const isLocalModel = modelName?.toLowerCase().includes('ollama')
      || modelName?.toLowerCase().includes('local')
      || modelName?.toLowerCase().includes('vllm');

    const estimatedCostUsd = isLocalModel
      ? 0.0
      : Number(((estimatedPromptTokens * 0.000003) + (estimatedCompletionTokens * 0.000015)).toFixed(6));

    return {
      promptTokens: estimatedPromptTokens,
      completionTokens: estimatedCompletionTokens,
      totalTokens,
      estimatedCostUsd,
    };
  }

  public async generate(input: DesignGenerateInput): Promise<DesignGenerationResult> {
    const rawTokens: DesignTokenSet = {
      ...DEFAULT_TOKENS,
      ...(input.tokens || {}),
      color: { ...DEFAULT_TOKENS.color, ...(input.tokens?.color || {}) },
      spacing: { ...DEFAULT_TOKENS.spacing, ...(input.tokens?.spacing || {}) },
      typography: { ...DEFAULT_TOKENS.typography, ...(input.tokens?.typography || {}) },
      radius: { ...DEFAULT_TOKENS.radius, ...(input.tokens?.radius || {}) },
      shadow: { ...DEFAULT_TOKENS.shadow, ...(input.tokens?.shadow || {}) },
    };

    const title = input.title?.trim() || 'Living Prototype';
    const preflight = this.estimateCost(input.prompt, input.model);

    let generatedHtml: string;
    let actualUsage: CanvasAttemptUsage = preflight;

    if (input.reference && !this.llmProvider) {
      throw new DesignGenerationError(
        'provider-required',
        'A visual reference was provided but no language model provider is configured; '
        + 'reproducing a reference image requires a vision-capable provider.',
      );
    }

    if (!this.llmProvider && this.synthesis === 'forbidden') {
      throw new DesignGenerationError(
        'provider-required',
        'Design generation requires a configured language model provider.',
      );
    }

    if (this.llmProvider) {
      try {
        const messages: ChatMessage[] = [
          {
            role: 'system',
            content: this.buildSystemPrompt(rawTokens),
          },
          input.reference
            ? {
                role: 'user' as const,
                content: this.buildReferenceUserPrompt(input.prompt, title, input.reference),
                inlineData: [
                  {
                    mimeType: input.reference.mimeType,
                    data: input.reference.base64,
                  },
                ],
              }
            : {
                role: 'user' as const,
                content: `Design Brief: ${input.prompt}\nTitle: ${title}`,
              },
        ];

        logger.info(`[DesignGenerationService] Invoking LLM for prototype generation ("${title}")...`);
        const startTime = Date.now();
        const chatOptions: ProviderChatOptions = {
          modelName: input.model,
          temperature: 0.2,
          maxTokens: 8192,
          ...(this.reasoningEffort ? { reasoningEffort: this.reasoningEffort } : {}),
        };

        let response: LlmResponse;
        if (input.onStreamDelta && typeof this.llmProvider.streamChat === 'function') {
          let accumulated = '';
          let chunkIndex = 0;
          let finalResponse: LlmResponse | null = null;
          const sid = input.sessionId ?? '';

          for await (const ev of this.llmProvider.streamChat(messages, undefined, chatOptions)) {
            if (ev.type === 'delta' && ev.delta) {
              accumulated = ev.accumulated ?? `${accumulated}${ev.delta}`;
              input.onStreamDelta({
                sessionId: sid,
                delta: ev.delta,
                accumulated,
                chunkIndex: ev.chunkIndex ?? chunkIndex++,
                done: false,
              });
            } else if (ev.type === 'done' && ev.response) {
              finalResponse = ev.response;
            }
          }

          response = finalResponse ?? {
            content: accumulated,
            toolCalls: [],
            finishReason: 'stop',
          };
          input.onStreamDelta({
            sessionId: sid,
            delta: '',
            accumulated: response.content ?? accumulated,
            chunkIndex,
            done: true,
          });
        } else {
          response = await this.llmProvider.chat(messages, undefined, chatOptions);
        }
        const elapsed = Date.now() - startTime;
        logger.info(`[DesignGenerationService] LLM responded in ${elapsed}ms (${response.content?.length ?? 0} chars)`);

        if (this.synthesis === 'forbidden' && !(response.content ?? '').trim()) {
          throw new DesignGenerationError(
            'empty-answer',
            'The language model returned an empty design document.',
          );
        }

        if (response.tokens) {
          const promptTokens = response.tokens.input;
          const completionTokens = response.tokens.output;
          const totalTokens = promptTokens + completionTokens;
          const isLocal = input.model?.toLowerCase().includes('local') || input.model?.toLowerCase().includes('ollama');
          actualUsage = {
            promptTokens,
            completionTokens,
            totalTokens,
            estimatedCostUsd: isLocal ? 0.0 : Number(((promptTokens * 0.000003) + (completionTokens * 0.000015)).toFixed(6)),
          };
        }

        generatedHtml = this.extractHtmlFromResponse(response.content || '', title, rawTokens);
      } catch (error: unknown) {
        if (error instanceof DesignGenerationError) {
          throw error;
        }
        if (input.reference || this.synthesis === 'forbidden') {
          const reason = error instanceof Error ? error.message : String(error);
          logger.error('[DesignGenerationService] Generation failed; synthesis is not allowed for this caller', error);
          throw new DesignGenerationError(
            'provider-failed',
            `Design generation failed: ${reason}`,
            { cause: error },
          );
        }
        logger.warn('[DesignGenerationService] LLM invocation failed, generating deterministic fallback prototype', error);
        generatedHtml = this.synthesizeInteractivePrototype(input.prompt, title, rawTokens);
      }
    } else {
      generatedHtml = this.synthesizeInteractivePrototype(input.prompt, title, rawTokens);
    }

    const finalHtml = input.live
      ? this.ensureStableElementAnchors(generatedHtml) + '\n' + createCanvasLiveBridgeScript()
      : this.ensureStableElementAnchors(generatedHtml);

    const files: CanvasFileSnapshot[] = [
      {
        path: 'index.html',
        content: finalHtml,
        mimeType: 'text/html',
      },
    ];

    const variant: DesignVariant = {
      id: `variant-${randomUUID().slice(0, 8)}`,
      label: title,
      rationale: input.reference
        ? `Reproduced from visual reference${input.reference.label ? ` "${input.reference.label}"` : ''} with brief: "${input.prompt.slice(0, 100)}"`
        : `Generated from brief: "${input.prompt.slice(0, 100)}"`,
      tokens: rawTokens,
      files,
    };

    let session: CanvasSessionSnapshot;
    let round: number;
    let attemptId: string;

    if (input.sessionId) {
      const existing = await this.sessionService.getOrCreate(input.sessionId);
      round = existing.attempts.length + 1;
      const updated = await this.sessionService.addAttempt({
        sessionId: existing.sessionId,
        summary: `Iteration round ${round}: ${title}`,
        files,
        diffs: [`+ ${files[0]?.path ?? 'index.html'}`],
        logs: [`Interactive prototype generated for round ${round}`],
        status: 'ready',
        usage: actualUsage,
        metadata: {
          variantId: variant.id,
          framework: input.framework || 'html-tailwind',
          title,
        },
      });
      session = updated || existing;
      attemptId = session.activeAttemptId || session.attempts[session.attempts.length - 1]?.id || `attempt:${randomUUID()}`;
    } else {
      round = 1;
      session = await this.sessionService.create({
        designMode: input.designMode || 'draft',
        summary: title,
        files,
        diffs: [`+ ${files[0]?.path ?? 'index.html'}`],
        logs: ['Initial interactive design created.'],
        usage: actualUsage,
        metadata: {
          variantId: variant.id,
          framework: input.framework || 'html-tailwind',
          title,
        },
      });
      attemptId = session.activeAttemptId || session.attempts[0]?.id || `attempt:${randomUUID()}`;
    }

    return {
      sessionId: session.sessionId,
      attemptId,
      round,
      previewUrl: session.previewUrl,
      files,
      summary: `Prototype "${title}" is ready in round ${round}.`,
      tokens: rawTokens,
      variant,
      usage: actualUsage,
    };
  }

  private buildReferenceUserPrompt(prompt: string, title: string, reference: DesignReference): string {
    return [
      `Design Brief: ${prompt}`,
      `Title: ${title}`,
      reference.label ? `Reference: ${reference.label}` : 'Reference: attached image.',
      '',
      'A visual reference image is attached to this message. Reproduce its layout, hierarchy,',
      'spacing, color relationships and component structure faithfully. Preserve every text and',
      'control from the reference as real HTML elements. Apply the brief only where the reference',
      'is ambiguous or silent.',
    ].join('\n');
  }

  private buildSystemPrompt(tokens: DesignTokenSet): string {
    return [
      'You are the Zavorth Studio Universal Visual Engine, an elite product designer adhering to world-class standards (Google Stitch, Claude Design, Apple HIG, Linear).',
      'Generate a complete, modern, interactive living HTML prototype following these strict requirements:',
      '1. Return a single complete HTML5 document starting with <!doctype html>.',
      '2. Include the Tailwind browser runtime (<script src="https://cdn.jsdelivr.net/npm/@tailwindcss/browser@4"></script>).',
      '3. Viewport & Mobile Safe Areas (iOS HIG Standard):',
      '   - Always include: <meta name="viewport" content="width=device-width, initial-scale=1.0, maximum-scale=1.0, user-scalable=no">',
      '   - Reset box-sizing on all elements: * { box-sizing: border-box; }',
      '   - Apply iOS Safe Areas on container/body: overflow-x: hidden; padding-top: max(16px, env(safe-area-inset-top, 47px)); padding-bottom: max(16px, env(safe-area-inset-bottom, 34px));',
      '4. Strict Anti-Slop & Negative Rules (MANDATORY):',
      '   - STRICT PROHIBITION OF ARBITRARY UPPERCASE: It is strictly forbidden to use uppercase in titles, headings, section headers, or general labels (never write "GOOD MORNING", "SERVIÇOS", or "ESCOLHA O SERVIÇO"). Always use refined Sentence case ("Bom dia", "Escolha o serviço", "Serviços disponíveis", "Confirmar agendamento"). Uppercase is ONLY permitted for micro-badges of 10px (e.g. class="text-[10px] tracking-wider uppercase font-semibold text-zinc-400").',
      '   - Controlled Typography Hierarchy: Mobile display/hero headings must NEVER exceed 22px (use text-xl font-semibold -tracking-tight). Section headers must be 13px-14px (text-sm font-medium text-zinc-400). Body text 13px (text-[13px] text-zinc-300). Tabular data and numerals must use font-mono tabular-nums.',
      '   - Depth Through Light, Not Rigid Hard Borders: Use organic velvety surfaces (bg-zinc-900/60 with backdrop-blur-md, or clean paper cream #faf9f6 for light mode). Replace solid opaque borders with subtle light-translucent strokes (border border-white/10 or border-black/5). Organic corner radiuses: rounded-2xl for cards, rounded-full for chips/pills.',
      '   - Sophisticated Palette: FORBIDDEN: harsh pitch-black with toxic neon green. Use dark slate (#0f1117, #141721) with champagne gold or warm amber accents (#f59e0b, #d97706), or editorial sand/paper neutrals.',
      '   - Tab Bar & Bottom Navigation without Overflow: Any bottom navigation must use display: grid; grid-template-columns: repeat(N, minmax(0, 1fr)) or balanced flex with 100% width, guaranteeing all buttons are fully visible without horizontal cutoff.',
      '5. Embed design tokens in :root CSS custom properties based on this specification:',
      `   --zv-bg: ${tokens.color.bg};`,
      `   --zv-surface: ${tokens.color.surface};`,
      `   --zv-border: ${tokens.color.border};`,
      `   --zv-primary: ${tokens.color.primary};`,
      `   --zv-text: ${tokens.color.text};`,
      `   --zv-muted: ${tokens.color.muted};`,
      '6. Stable Element Anchors: Every significant interactive, navigation, and content element MUST include a stable anchor attribute: data-zv-id="<unique-semantic-id>" (e.g. data-zv-id="nav-header", data-zv-id="main-action-btn", data-zv-id="service-card-1").',
      '7. Vanilla JS Interactivity: Include working, delightful interactive state management inside a <script> tag (e.g., card selection, tab switching, modal toggle, booking flow steps).',
      '8. Reasoning Constraint: Keep internal thoughts under 50 words. Focus 100% of your tokens on immediately producing the complete HTML document.',
      '9. Output only the HTML document wrapped in a single ```html ``` code block. Never output conversational filler or text outside the code block.',
    ].join('\n');
  }

  private extractHtmlFromResponse(content: string, title: string, tokens: DesignTokenSet): string {
    let candidate = content.trim();
    const htmlBlockMatch = candidate.match(/```(?:html)?\s*([\s\S]*?)```/i);
    if (htmlBlockMatch && htmlBlockMatch[1]) {
      candidate = htmlBlockMatch[1].trim();
    } else {
      const openFence = candidate.match(/^```(?:html)?\s*([\s\S]*)/i);
      if (openFence && openFence[1]) {
        candidate = openFence[1].trim();
      }
    }

    if (candidate.toLowerCase().includes('<!doctype html>')) {
      return this.ensureDocumentClosed(candidate);
    }
    if (candidate.toLowerCase().includes('<html')) {
      return this.ensureDocumentClosed(`<!doctype html>\n${candidate}`);
    }

    return this.wrapFragmentIntoDocument(candidate || '<div>Generated Interface</div>', title, tokens);
  }

  private ensureDocumentClosed(html: string): string {
    let result = html.trim();
    if (!result.toLowerCase().includes('</body>')) {
      result += '\n</body>';
    }
    if (!result.toLowerCase().includes('</html>')) {
      result += '\n</html>';
    }
    return result;
  }

  private wrapFragmentIntoDocument(fragment: string, title: string, tokens: DesignTokenSet): string {
    return `<!doctype html>
<html lang="en">
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width, initial-scale=1.0, maximum-scale=1.0, user-scalable=no">
  <title>${title}</title>
  <script src="https://cdn.jsdelivr.net/npm/@tailwindcss/browser@4"></script>
  <style>
    * {
      box-sizing: border-box;
    }
    :root {
      --zv-bg: ${tokens.color.bg};
      --zv-surface: ${tokens.color.surface};
      --zv-border: ${tokens.color.border};
      --zv-primary: ${tokens.color.primary};
      --zv-text: ${tokens.color.text};
      --zv-muted: ${tokens.color.muted};
    }
    body {
      background-color: var(--zv-bg);
      color: var(--zv-text);
      font-family: ${tokens.typography.sans};
      overflow-x: hidden;
      padding-top: max(16px, env(safe-area-inset-top, 47px));
      padding-bottom: max(16px, env(safe-area-inset-bottom, 34px));
    }
  </style>
</head>
<body class="min-h-screen p-6 antialiased">
  <main data-zv-id="main-content" class="max-w-4xl mx-auto">
    ${fragment}
  </main>
</body>
</html>`;
  }

  private synthesizeInteractivePrototype(prompt: string, title: string, tokens: DesignTokenSet): string {
    const cleanPrompt = prompt.replace(/[<>"]/g, '');
    return `<!doctype html>
<html lang="en">
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width, initial-scale=1">
  <title>${title}</title>
  <script src="https://cdn.jsdelivr.net/npm/@tailwindcss/browser@4"></script>
  <style>
    :root {
      --zv-bg: ${tokens.color.bg};
      --zv-surface: ${tokens.color.surface};
      --zv-border: ${tokens.color.border};
      --zv-primary: ${tokens.color.primary};
      --zv-text: ${tokens.color.text};
      --zv-muted: ${tokens.color.muted};
      --zv-accent: ${tokens.color.accent};
    }
    body {
      background-color: var(--zv-bg);
      color: var(--zv-text);
      font-family: ${tokens.typography.sans};
    }
  </style>
</head>
<body class="min-h-screen p-6 md:p-12 flex flex-col justify-between antialiased">
  <header data-zv-id="header-bar" class="w-full max-w-5xl mx-auto flex items-center justify-between pb-6 border-b border-white/10">
    <div data-zv-id="brand-logo" class="flex items-center space-x-3">
      <div class="w-8 h-8 rounded-lg bg-[var(--zv-primary)] flex items-center justify-center font-bold text-black text-sm">Z</div>
      <span class="font-semibold tracking-wide text-lg">${title}</span>
    </div>
    <nav data-zv-id="nav-controls" class="flex items-center gap-3">
      <button data-zv-id="tab-overview" id="btn-tab-overview" class="px-3 py-1.5 text-xs font-medium rounded-md bg-white/10 text-white transition hover:bg-white/20">Overview</button>
      <button data-zv-id="tab-metrics" id="btn-tab-metrics" class="px-3 py-1.5 text-xs font-medium rounded-md text-[var(--zv-muted)] hover:text-white transition">Metrics</button>
    </nav>
  </header>

  <main data-zv-id="main-stage" class="w-full max-w-5xl mx-auto my-8">
    <div data-zv-id="hero-banner" class="p-8 rounded-2xl bg-[var(--zv-surface)] border border-[var(--zv-border)] shadow-xl relative overflow-hidden">
      <div class="relative z-10">
        <span data-zv-id="tag-badge" class="px-2.5 py-1 rounded-full text-xs font-semibold bg-[var(--zv-primary)]/15 text-[var(--zv-primary)] border border-[var(--zv-primary)]/30 inline-block mb-3">Live Interactive State</span>
        <h1 data-zv-id="hero-title" class="text-3xl md:text-4xl font-extrabold tracking-tight mb-3">${title}</h1>
        <p data-zv-id="hero-description" class="text-[var(--zv-muted)] text-base max-w-2xl mb-6">${cleanPrompt}</p>

        <div data-zv-id="counter-widget" class="flex flex-wrap items-center gap-4 pt-2">
          <div class="flex items-center rounded-xl bg-black/40 border border-white/10 p-1.5">
            <button data-zv-id="counter-decrement" id="btn-dec" class="w-9 h-9 rounded-lg bg-white/5 hover:bg-white/15 active:scale-95 text-white font-bold transition flex items-center justify-center">-</button>
            <span data-zv-id="counter-display" id="counter-value" class="w-14 text-center font-mono font-semibold text-lg">1</span>
            <button data-zv-id="counter-increment" id="btn-inc" class="w-9 h-9 rounded-lg bg-[var(--zv-primary)] hover:brightness-110 active:scale-95 text-black font-bold transition flex items-center justify-center">+</button>
          </div>
          <button data-zv-id="primary-action-btn" id="btn-action" class="px-5 py-2.5 rounded-xl bg-[var(--zv-primary)] text-black font-semibold text-sm hover:brightness-110 active:scale-95 transition shadow-lg shadow-[var(--zv-primary)]/20">
            Confirm Configuration
          </button>
        </div>
      </div>
    </div>
  </main>

  <footer data-zv-id="footer-status" class="w-full max-w-5xl mx-auto pt-6 border-t border-white/10 flex items-center justify-between text-xs text-[var(--zv-muted)]">
    <span data-zv-id="footer-anchor-note">Zavorth Studio • Stable Anchors Active</span>
    <span data-zv-id="footer-timestamp">Generated • Pure Front-First</span>
  </footer>

  <script>
    (() => {
      let count = 1;
      const counterEl = document.getElementById('counter-value');
      const incBtn = document.getElementById('btn-inc');
      const decBtn = document.getElementById('btn-dec');
      const actionBtn = document.getElementById('btn-action');

      if (incBtn && counterEl) {
        incBtn.addEventListener('click', () => {
          count++;
          counterEl.textContent = count;
        });
      }

      if (decBtn && counterEl) {
        decBtn.addEventListener('click', () => {
          if (count > 0) count--;
          counterEl.textContent = count;
        });
      }

      if (actionBtn) {
        actionBtn.addEventListener('click', () => {
          actionBtn.textContent = 'Configuration Confirmed!';
          actionBtn.classList.remove('bg-[var(--zv-primary)]');
          actionBtn.classList.add('bg-emerald-400');
          setTimeout(() => {
            actionBtn.textContent = 'Confirm Configuration';
            actionBtn.classList.add('bg-[var(--zv-primary)]');
            actionBtn.classList.remove('bg-emerald-400');
          }, 2000);
        });
      }
    })();
  </script>
</body>
</html>`;
  }

  private ensureStableElementAnchors(html: string): string {
    const targetTagPattern = /<(header|nav|main|footer|section|article|aside|button|a|input|select|h1|h2|h3)(?![^>]*\bdata-zv-id=)([^>]*)>/gi;
    let anchorCounter = 1;

    return html.replace(targetTagPattern, (fullTag, tagName, attributes) => {
      const generatedId = `zv-${tagName.toLowerCase()}-${anchorCounter++}`;
      return `<${tagName} data-zv-id="${generatedId}"${attributes}>`;
    });
  }
}
