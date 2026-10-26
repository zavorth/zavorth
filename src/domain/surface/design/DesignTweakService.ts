import type {
  CanvasAttemptSnapshot,
  CanvasAttemptUsage,
  CanvasSessionSnapshot,
} from '../../../contracts/runtime/ExecutionEngineContract.js';
import { CanvasSessionService } from '../../sessions/application/CanvasSessionService.js';
import { CanvasPreviewServer } from '../application/CanvasPreviewServer.js';
import { getRuntimeEngineApiState } from '../../gateway/application/RuntimeEngineApiStateService.js';
import { logger } from '../../../ai-gateway/shared/utils/logger.js';

export interface TweakableTokenDescriptor {
  readonly key: string;
  readonly cssVar: string;
  readonly label: string;
  readonly category: 'color' | 'spacing' | 'typography' | 'radius' | 'shadow';
  readonly value: string;
  readonly controlType: 'color-picker' | 'slider' | 'select' | 'text';
  readonly range?: {
    readonly min: number;
    readonly max: number;
    readonly step: number;
    readonly unit?: string;
  };
}

export interface LiveTweakResult {
  readonly sessionId: string;
  readonly appliedCount: number;
  readonly normalizedTweaks: Record<string, string>;
}

export interface CommitTweaksInput {
  readonly sessionId: string;
  readonly tweaks: Record<string, string>;
  readonly summary?: string;
}

export interface CommitTweaksResult {
  readonly sessionId: string;
  readonly attemptId: string;
  readonly round: number;
  readonly previewUrl: string | null;
  readonly tokensCommitted: Record<string, string>;
  readonly usage: CanvasAttemptUsage;
  readonly summary: string;
}

export interface DesignTweakServiceOptions {
  readonly sessionService?: CanvasSessionService;
  readonly previewServer?: CanvasPreviewServer;
}

const DEFAULT_TWEAKABLE_CONFIG: ReadonlyArray<Omit<TweakableTokenDescriptor, 'value'>> = [
  { key: 'color.bg', cssVar: '--zv-bg', label: 'Canvas Background', category: 'color', controlType: 'color-picker' },
  { key: 'color.surface', cssVar: '--zv-surface', label: 'Surface Container', category: 'color', controlType: 'color-picker' },
  { key: 'color.border', cssVar: '--zv-border', label: 'Border Color', category: 'color', controlType: 'color-picker' },
  { key: 'color.primary', cssVar: '--zv-primary', label: 'Primary Brand Accent', category: 'color', controlType: 'color-picker' },
  { key: 'color.text', cssVar: '--zv-text', label: 'Text Foreground', category: 'color', controlType: 'color-picker' },
  { key: 'color.muted', cssVar: '--zv-muted', label: 'Muted Foreground', category: 'color', controlType: 'color-picker' },
  { key: 'color.accent', cssVar: '--zv-accent', label: 'Secondary Accent', category: 'color', controlType: 'color-picker' },
  { key: 'spacing.xs', cssVar: '--zv-spacing-xs', label: 'Extra Small Spacing', category: 'spacing', controlType: 'slider', range: { min: 2, max: 16, step: 2, unit: 'px' } },
  { key: 'spacing.sm', cssVar: '--zv-spacing-sm', label: 'Small Spacing', category: 'spacing', controlType: 'slider', range: { min: 4, max: 24, step: 2, unit: 'px' } },
  { key: 'spacing.md', cssVar: '--zv-spacing-md', label: 'Medium Spacing (Gutter)', category: 'spacing', controlType: 'slider', range: { min: 8, max: 48, step: 4, unit: 'px' } },
  { key: 'spacing.lg', cssVar: '--zv-spacing-lg', label: 'Large Spacing', category: 'spacing', controlType: 'slider', range: { min: 16, max: 64, step: 4, unit: 'px' } },
  { key: 'spacing.xl', cssVar: '--zv-spacing-xl', label: 'Extra Large Spacing', category: 'spacing', controlType: 'slider', range: { min: 24, max: 96, step: 8, unit: 'px' } },
  { key: 'radius.sm', cssVar: '--zv-radius-sm', label: 'Small Radius', category: 'radius', controlType: 'slider', range: { min: 0, max: 16, step: 2, unit: 'px' } },
  { key: 'radius.md', cssVar: '--zv-radius-md', label: 'Medium Radius (Cards)', category: 'radius', controlType: 'slider', range: { min: 0, max: 32, step: 2, unit: 'px' } },
  { key: 'radius.lg', cssVar: '--zv-radius-lg', label: 'Large Radius', category: 'radius', controlType: 'slider', range: { min: 0, max: 48, step: 4, unit: 'px' } },
  { key: 'typography.baseSize', cssVar: '--zv-font-base', label: 'Base Font Size', category: 'typography', controlType: 'slider', range: { min: 12, max: 24, step: 1, unit: 'px' } },
  { key: 'typography.headingScale', cssVar: '--zv-heading-scale', label: 'Heading Scale Factor', category: 'typography', controlType: 'slider', range: { min: 1.0, max: 2.0, step: 0.05, unit: '' } },
];

export class DesignTweakService {
  private readonly sessionService: CanvasSessionService;
  private readonly previewServer: CanvasPreviewServer;

  public constructor(options?: DesignTweakServiceOptions) {
    const apiState = getRuntimeEngineApiState();
    this.sessionService = options?.sessionService ?? apiState.canvasSessions;
    this.previewServer = options?.previewServer ?? apiState.canvasPreviewServer;
  }

  public async getTweakableTokens(sessionId: string): Promise<TweakableTokenDescriptor[]> {
    const session = await this.sessionService.getOrCreate(sessionId);
    const activeAttempt: CanvasAttemptSnapshot | undefined =
      session.attempts.find((a) => a.id === session.activeAttemptId) ||
      session.attempts[session.attempts.length - 1];

    const htmlFile = activeAttempt?.files.find((f) => /(^|\/)index\.html?$/i.test(f.path));
    const extractedVariables = htmlFile ? this.extractRootCssVariables(htmlFile.content) : {};

    return DEFAULT_TWEAKABLE_CONFIG.map((config) => {
      const liveValue = extractedVariables[config.cssVar] || this.getDefaultFallbackValue(config.cssVar);
      return {
        ...config,
        value: liveValue,
      };
    });
  }

  public applyLiveTweak(sessionId: string, tweaks: Record<string, string>): LiveTweakResult {
    const normalizedTweaks = this.normalizeTweaks(tweaks);
    const count = Object.keys(normalizedTweaks).length;

    if (count > 0) {
      this.previewServer.broadcastTokens(sessionId, normalizedTweaks);
    }

    return {
      sessionId,
      appliedCount: count,
      normalizedTweaks,
    };
  }

  public async commitTweaks(input: CommitTweaksInput): Promise<CommitTweaksResult> {
    const session = await this.sessionService.getOrCreate(input.sessionId);
    if (!session || session.attempts.length === 0) {
      throw new Error(`Canvas session "${input.sessionId}" has no attempts to commit tweaks to.`);
    }

    const activeAttempt: CanvasAttemptSnapshot =
      session.attempts.find((a) => a.id === session.activeAttemptId) ||
      session.attempts[session.attempts.length - 1]!;

    const htmlFile = activeAttempt.files.find((f) => /(^|\/)index\.html?$/i.test(f.path)) || activeAttempt.files[0];
    if (!htmlFile) {
      throw new Error(`No HTML file found in attempt "${activeAttempt.id}".`);
    }

    const normalizedTweaks = this.normalizeTweaks(input.tweaks);
    if (Object.keys(normalizedTweaks).length === 0) {
      throw new Error('At least one token tweak must be provided to commit.');
    }

    const updatedHtml = this.injectOrUpdateRootCssVariables(htmlFile.content, normalizedTweaks);
    const updatedFiles = activeAttempt.files.map((f) =>
      f.path === htmlFile.path ? { ...f, content: updatedHtml } : f,
    );

    const newRound = activeAttempt.round + 1;
    const summary = input.summary?.trim() || `Design token tweaks committed (${Object.keys(normalizedTweaks).length} tokens)`;

    const zeroUsage: CanvasAttemptUsage = {
      promptTokens: 0,
      completionTokens: 0,
      totalTokens: 0,
      estimatedCostUsd: 0.0,
    };

    const updatedSession = await this.sessionService.addAttempt({
      sessionId: session.sessionId,
      summary,
      files: updatedFiles,
      diffs: [`~ ${htmlFile.path} (committed ${Object.keys(normalizedTweaks).length} CSS token tweaks)`],
      logs: [
        `Committed token tweaks to :root custom properties. Zero LLM tokens consumed.`,
        `Keys: ${Object.keys(normalizedTweaks).join(', ')}`,
      ],
      status: 'ready',
      usage: zeroUsage,
      metadata: {
        ...(activeAttempt.metadata || {}),
        tokenTweaks: normalizedTweaks,
        tweakCommit: true,
        committedAt: new Date().toISOString(),
      },
    });

    const finalSession: CanvasSessionSnapshot = updatedSession || session;
    const newAttempt = finalSession.attempts[finalSession.attempts.length - 1];
    const newAttemptId = finalSession.activeAttemptId || newAttempt?.id || `attempt:${activeAttempt.round + 1}`;

    this.previewServer.broadcastPatch(session.sessionId, {
      sessionId: session.sessionId,
      attemptId: newAttemptId,
      round: newRound,
      tokens: normalizedTweaks,
      html: updatedHtml,
    });

    return {
      sessionId: session.sessionId,
      attemptId: newAttemptId,
      round: newRound,
      previewUrl: finalSession.previewUrl,
      tokensCommitted: normalizedTweaks,
      usage: zeroUsage,
      summary,
    };
  }

  public normalizeTweaks(tweaks: Record<string, string>): Record<string, string> {
    const normalized: Record<string, string> = {};
    for (const [key, val] of Object.entries(tweaks)) {
      if (typeof val !== 'string' || !val.trim()) continue;
      const cleanVal = val.trim();
      let cssVar = key.trim();

      if (!cssVar.startsWith('--')) {
        const found = DEFAULT_TWEAKABLE_CONFIG.find((c) => c.key === cssVar);
        if (found) {
          cssVar = found.cssVar;
        } else {
          cssVar = `--zv-${cssVar.replace(/\\./g, '-')}`;
        }
      }

      normalized[cssVar] = cleanVal;
    }
    return normalized;
  }

  private extractRootCssVariables(html: string): Record<string, string> {
    const variables: Record<string, string> = {};
    const rootMatch = html.match(/:root\s*\{([^}]+)\}/i);
    if (!rootMatch || !rootMatch[1]) return variables;

    const block = rootMatch[1];
    const lineRegex = /(--[a-zA-Z0-9_-]+)\s*:\s*([^;]+);/g;
    let match: RegExpExecArray | null;

    while ((match = lineRegex.exec(block)) !== null) {
      if (match[1] && match[2]) {
        variables[match[1]] = match[2].trim();
      }
    }

    return variables;
  }

  private injectOrUpdateRootCssVariables(html: string, tweaks: Record<string, string>): string {
    const rootRegex = /(:root\s*\{)([^}]*)(\})/i;
    const match = rootRegex.exec(html);

    if (match) {
      let innerBlock = match[2] || '';
      for (const [cssVar, val] of Object.entries(tweaks)) {
        const varRegex = new RegExp(`(${cssVar}\\s*:\\s*)([^;]+)(;)`, 'i');
        if (varRegex.test(innerBlock)) {
          innerBlock = innerBlock.replace(varRegex, `$1${val}$3`);
        } else {
          innerBlock = `${innerBlock.trimEnd()}\n    ${cssVar}: ${val};\n  `;
        }
      }
      return html.replace(rootRegex, `$1${innerBlock}$3`);
    }

    const cssRules = Object.entries(tweaks)
      .map(([k, v]) => `    ${k}: ${v};`)
      .join('\n');
    const styleBlock = `<style>\n  :root {\n${cssRules}\n  }\n</style>`;

    if (/<head(\s[^>]*)?>/i.test(html)) {
      return html.replace(/<head(\s[^>]*)?>/i, (m) => `${m}\n  ${styleBlock}`);
    }
    return `${styleBlock}\n${html}`;
  }

  private getDefaultFallbackValue(cssVar: string): string {
    const fallbackMap: Record<string, string> = {
      '--zv-bg': '#07140f',
      '--zv-surface': '#0d241b',
      '--zv-border': '#1b4d3a',
      '--zv-primary': '#00e88f',
      '--zv-text': '#effaf3',
      '--zv-muted': '#8ba697',
      '--zv-accent': '#38bdf8',
      '--zv-spacing-xs': '4px',
      '--zv-spacing-sm': '8px',
      '--zv-spacing-md': '16px',
      '--zv-spacing-lg': '24px',
      '--zv-spacing-xl': '32px',
      '--zv-radius-sm': '4px',
      '--zv-radius-md': '8px',
      '--zv-radius-lg': '16px',
      '--zv-font-base': '16px',
      '--zv-heading-scale': '1.25',
    };
    return fallbackMap[cssVar] || '';
  }
}

let defaultDesignTweakService: DesignTweakService | null = null;

export function getDefaultDesignTweakService(): DesignTweakService {
  if (!defaultDesignTweakService) {
    defaultDesignTweakService = new DesignTweakService();
  }
  return defaultDesignTweakService;
}
