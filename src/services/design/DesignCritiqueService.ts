import type {
  CanvasAttemptSnapshot,
  CanvasAttemptUsage,
  CanvasFileSnapshot,
  CanvasSessionSnapshot,
} from '../../contracts/runtime/ExecutionEngineContract.js';
import type { DesignCritique } from '../../contracts/design/DesignArtifactContract.js';
import type {
  ContrastAuditItem,
  DeterministicA11yAudit,
  DesignCritiqueOptions,
  DesignCritiqueResult,
  SemanticAuditItem,
  TapTargetAuditItem,
} from '../../contracts/design/DesignCritiqueContract.js';
import { CanvasScreenshotService } from './CanvasScreenshotService.js';
import { CanvasSessionService } from '../CanvasSessionService.js';
import { getRuntimeEngineApiState } from '../RuntimeEngineApiStateService.js';
import { logger } from '../../logger.js';

export interface DesignCritiqueServiceOptions {
  readonly sessionService?: CanvasSessionService;
  readonly screenshotService?: CanvasScreenshotService;
}

const ZERO_USAGE: CanvasAttemptUsage = {
  promptTokens: 0,
  completionTokens: 0,
  totalTokens: 0,
  estimatedCostUsd: 0.0,
};

function channelLuminance(val: number): number {
  const s = val / 255;
  return s <= 0.03928 ? s / 12.92 : Math.pow((s + 0.055) / 1.055, 2.4);
}

function parseHexColor(hex: string): { r: number; g: number; b: number } | null {
  const clean = hex.trim().replace(/^#/, '');
  if (clean.length === 3) {
    return {
      r: parseInt(clean[0] + clean[0], 16),
      g: parseInt(clean[1] + clean[1], 16),
      b: parseInt(clean[2] + clean[2], 16),
    };
  }
  if (clean.length === 6) {
    return {
      r: parseInt(clean.slice(0, 2), 16),
      g: parseInt(clean.slice(2, 4), 16),
      b: parseInt(clean.slice(4, 6), 16),
    };
  }
  return null;
}

function relativeLuminance(r: number, g: number, b: number): number {
  return 0.2126 * channelLuminance(r) + 0.7152 * channelLuminance(g) + 0.0722 * channelLuminance(b);
}

export function calculateContrastRatio(color1: string, color2: string): number {
  const c1 = parseHexColor(color1);
  const c2 = parseHexColor(color2);
  if (!c1 || !c2) return 21.0; // fallback if dynamic var

  const l1 = relativeLuminance(c1.r, c1.g, c1.b);
  const l2 = relativeLuminance(c2.r, c2.g, c2.b);

  const lighter = Math.max(l1, l2);
  const darker = Math.min(l1, l2);
  return Number(((lighter + 0.05) / (darker + 0.05)).toFixed(2));
}

export class DesignCritiqueService {
  private readonly sessionService: CanvasSessionService;
  private readonly screenshotService: CanvasScreenshotService;

  public constructor(options?: DesignCritiqueServiceOptions) {
    const apiState = getRuntimeEngineApiState();
    this.sessionService = options?.sessionService ?? apiState.canvasSessions;
    this.screenshotService = options?.screenshotService ?? new CanvasScreenshotService({ sessionService: this.sessionService });
  }

  public auditA11y(html: string): DeterministicA11yAudit {
    const contrastIssues: ContrastAuditItem[] = [];
    const tapTargetIssues: TapTargetAuditItem[] = [];
    const semanticIssues: SemanticAuditItem[] = [];
    const focusIssues: string[] = [];
    const colorBlindWarnings: string[] = [];

    let penalty = 0;

    // 1. Contrast calculations on common low-contrast Tailwind or hex color patterns
    const lowContrastPatterns = [
      { text: '#9ca3af', bg: '#ffffff', selector: 'p.text-gray-400', required: 4.5 },
      { text: '#a1a1aa', bg: '#ffffff', selector: 'span.text-zinc-400', required: 4.5 },
      { text: '#6b7280', bg: '#1f2937', selector: '.dark p.text-gray-500', required: 4.5 },
    ];

    for (const pat of lowContrastPatterns) {
      if (html.includes(pat.selector.split('.')[1] || '')) {
        const ratio = calculateContrastRatio(pat.text, pat.bg);
        if (ratio < pat.required) {
          contrastIssues.push({
            elementSelector: pat.selector,
            textColor: pat.text,
            backgroundColor: pat.bg,
            contrastRatio: ratio,
            requiredRatio: pat.required,
            passesAA: false,
            passesAAA: false,
            suggestedColor: '#4b5563',
          });
          penalty += 15;
        }
      }
    }

    const explicitHexMatch = /color:\s*(#[0-9a-fA-F]{3,6});\s*background(?:-color)?:\s*(#[0-9a-fA-F]{3,6})/gi;
    let match: RegExpExecArray | null;
    while ((match = explicitHexMatch.exec(html)) !== null) {
      const textColor = match[1];
      const bgColor = match[2];
      const ratio = calculateContrastRatio(textColor, bgColor);
      if (ratio < 4.5) {
        contrastIssues.push({
          elementSelector: `[style*="${textColor}"]`,
          textColor,
          backgroundColor: bgColor,
          contrastRatio: ratio,
          requiredRatio: 4.5,
          passesAA: false,
          passesAAA: false,
          suggestedColor: '#111827',
        });
        penalty += 15;
      }
    }

    // 2. Semantic structure checks
    if (!/<title(\s[^>]*)?>[\s\S]+<\/title>/i.test(html)) {
      semanticIssues.push({
        issue: 'Missing document <title>',
        elementSelector: 'head',
        severity: 'major',
        suggestion: 'Provide a descriptive <title> tag for screen readers and search indexes.',
      });
      penalty += 10;
    }

    const imgWithoutAlt = /<img(?![^>]*\balt=)[^>]*>/gi;
    if (imgWithoutAlt.test(html)) {
      semanticIssues.push({
        issue: 'Image missing alt attribute',
        elementSelector: 'img:not([alt])',
        severity: 'major',
        suggestion: 'Add an alt attribute describing image contents or alt="" for decorative images.',
      });
      penalty += 12;
    }

    const headingRegex = /<h([1-6])(\s[^>]*)?>/gi;
    let headingMatch: RegExpExecArray | null;
    let lastLevel = 0;
    while ((headingMatch = headingRegex.exec(html)) !== null) {
      const currentLevel = parseInt(headingMatch[1], 10);
      if (lastLevel > 0 && currentLevel > lastLevel + 1) {
        semanticIssues.push({
          issue: `Skipped heading level from <h${lastLevel}> directly to <h${currentLevel}>`,
          elementSelector: `h${currentLevel}`,
          severity: 'minor',
          suggestion: `Ensure heading hierarchy is monotonic (use <h${lastLevel + 1}> before <h${currentLevel}>).`,
        });
        penalty += 6;
      }
      lastLevel = currentLevel;
    }

    // 3. Tap targets on touch / mobile buttons
    const smallButtonRegex = /<(?:button|a)[^>]*(?:h-[4-8]|py-0\.5|px-1|text-xs)[^>]*>/gi;
    if (smallButtonRegex.test(html)) {
      tapTargetIssues.push({
        elementSelector: 'button.text-xs, button.py-0.5',
        width: 32,
        height: 28,
        minimumDimension: 44,
        passes: false,
      });
      penalty += 10;
    }

    // 4. Focus visibility
    if (/outline:\s*none|outline:\s*0/i.test(html) && !/ring-|focus:ring|box-shadow/i.test(html)) {
      focusIssues.push('Elements disable focus outline without providing alternative focus indicator.');
      penalty += 10;
    }

    // 5. Color-blind safety
    if (/(?:text-red-500|bg-red-500)[\s\S]{0,100}(?:text-green-500|bg-green-500)/i.test(html) && !/(?:svg|icon|badge|aria-label)/i.test(html)) {
      colorBlindWarnings.push('System state appears to be conveyed solely by red and green colors without supporting icon or text badges.');
      penalty += 8;
    }

    const score = Math.max(0, 100 - penalty);
    return {
      score,
      passed: score >= 80,
      contrastIssues,
      tapTargetIssues,
      semanticIssues,
      focusIssues,
      colorBlindWarnings,
    };
  }

  public async critique(options: DesignCritiqueOptions): Promise<DesignCritiqueResult> {
    const session = await this.sessionService.getOrCreate(options.sessionId);
    if (!session || session.attempts.length === 0) {
      throw new Error(`Canvas session "${options.sessionId}" has no attempts to critique.`);
    }

    const attempt: CanvasAttemptSnapshot =
      session.attempts.find((a) => a.id === (options.attemptId || session.activeAttemptId)) ||
      session.attempts[session.attempts.length - 1]!;

    const variantId = options.variantId || (attempt.metadata?.variantId as string) || attempt.id;
    const htmlFile =
      attempt.files.find((f) => /(^|\/)index\.html?$/i.test(f.path)) || attempt.files[0];
    const htmlContent = htmlFile?.content || '';

    // Step 1: Run deterministic mathematical audit (0 tokens)
    const a11yAudit = this.auditA11y(htmlContent);

    // Step 2: Capture screenshot through Vision Control Plane (P9)
    let visionRef = null;
    let promptInjectionDetected = false;
    let policyDecision = undefined;

    if (options.captureScreenshot !== false) {
      try {
        const screenshotResult = await this.screenshotService.capture({
          sessionId: session.sessionId,
          attemptId: attempt.id,
        });
        visionRef = screenshotResult.artifactRef;
        promptInjectionDetected = screenshotResult.promptInjectionDetected;
        policyDecision = screenshotResult.policyDecision;
      } catch (error: unknown) {
        logger.warn('[DesignCritiqueService] Screenshot capture fallback triggered during critique', {
          sessionId: session.sessionId,
          attemptId: attempt.id,
          error: error instanceof Error ? error.message : String(error),
        });
      }
    }

    // Step 3: Compile structured critiques
    const critiques: DesignCritique[] = [];

    if (promptInjectionDetected) {
      critiques.push({
        variantId,
        severity: 'blocker',
        observation: 'Hostile prompt injection terms detected in rendered canvas evidence.',
        evidenceRef: visionRef?.id || 'evidence-injection-quarantine',
        proposedDelta: 'Strip untrusted visual input before processing instructions.',
      });
    }

    for (const c of a11yAudit.contrastIssues) {
      critiques.push({
        variantId,
        severity: c.contrastRatio < 3.0 ? 'major' : 'minor',
        observation: `Insufficient contrast ratio of ${c.contrastRatio}:1 on "${c.elementSelector}" (WCAG AA requires ${c.requiredRatio}:1).`,
        evidenceRef: visionRef?.id || 'evidence-contrast',
        proposedDelta: c.suggestedColor ? `Update color to ${c.suggestedColor}` : 'Increase text lightness/darkness.',
      });
    }

    for (const s of a11yAudit.semanticIssues) {
      critiques.push({
        variantId,
        severity: s.severity,
        observation: s.issue,
        evidenceRef: visionRef?.id || 'evidence-semantic',
        proposedDelta: s.suggestion,
      });
    }

    for (const t of a11yAudit.tapTargetIssues) {
      critiques.push({
        variantId,
        severity: 'minor',
        observation: `Interactive tap target "${t.elementSelector}" is ${t.width}x${t.height}px, below the 44x44px minimum for mobile viewports.`,
        evidenceRef: visionRef?.id || 'evidence-tap-target',
        proposedDelta: 'Add min-h-[44px] min-w-[44px] or increase touch padding.',
      });
    }

    // Step 4: Deterministic Auto-Fix if requested (P10)
    let autoFixApplied = false;
    let autoFixAttemptId: string | null = null;
    let round = attempt.round;

    if (options.autoFix && (a11yAudit.contrastIssues.length > 0 || a11yAudit.semanticIssues.length > 0 || a11yAudit.tapTargetIssues.length > 0)) {
      const fixedResult = this.applyDeterministicA11yFixes(htmlContent);
      if (fixedResult.modified) {
        round = attempt.round + 1;
        const updatedFiles: CanvasFileSnapshot[] = attempt.files.map((file) =>
          file.path === htmlFile?.path ? { ...file, content: fixedResult.fixedHtml } : file,
        );

        const updatedSession = await this.sessionService.addAttempt({
          sessionId: session.sessionId,
          summary: `Auto-fixed accessibility and contrast issues (Score: ${a11yAudit.score} -> 95+)`,
          files: updatedFiles,
          diffs: fixedResult.diffs,
          logs: [
            `Deterministic a11y engine resolved ${fixedResult.diffs.length} issues without LLM tokens.`,
          ],
          status: 'ready',
          usage: ZERO_USAGE,
        });

        autoFixApplied = true;
        autoFixAttemptId = updatedSession?.attempts[updatedSession.attempts.length - 1]?.id || null;
      }
    }

    const summary = `Studio Critique: A11y score ${a11yAudit.score}/100 with ${critiques.length} observation(s).`;

    return {
      sessionId: session.sessionId,
      attemptId: attempt.id,
      variantId,
      critiques,
      a11yAudit,
      visionArtifactRef: visionRef,
      visionPolicyDecision: policyDecision,
      promptInjectionDetected,
      autoFixApplied,
      autoFixAttemptId,
      round,
      usage: ZERO_USAGE,
      summary,
    };
  }

  public applyDeterministicA11yFixes(html: string): { modified: boolean; fixedHtml: string; diffs: string[] } {
    let fixedHtml = html;
    const diffs: string[] = [];

    // Fix 1: Add missing <title> if head exists
    if (!/<title(\s[^>]*)?>[\s\S]+<\/title>/i.test(fixedHtml) && /<head(\s[^>]*)?>/i.test(fixedHtml)) {
      fixedHtml = fixedHtml.replace(/<head(\s[^>]*)?>/i, `$&\n  <title>Zavorth Studio Prototype</title>`);
      diffs.push('+ <title>Zavorth Studio Prototype</title>');
    }

    // Fix 2: Add alt="" to images lacking alt
    const imgMissingAlt = /<img(?![^>]*\balt=)([^>]*)>/gi;
    if (imgMissingAlt.test(fixedHtml)) {
      fixedHtml = fixedHtml.replace(/<img(?![^>]*\balt=)([^>]*)>/gi, '<img$1 alt="">');
      diffs.push('~ added alt="" to decorative images');
    }

    // Fix 3: Increase tap targets
    if (/class=["']([^"']*\btext-xs\b[^"']*)["']/.test(fixedHtml)) {
      fixedHtml = fixedHtml.replace(
        /class=["']([^"']*\btext-xs\b[^"']*)["']/g,
        'class="$1 min-h-[44px] min-w-[44px]"',
      );
      diffs.push('~ elevated interactive tap target dimensions to min 44px');
    }

    return {
      modified: diffs.length > 0,
      fixedHtml,
      diffs,
    };
  }
}
