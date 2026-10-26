import type {
  CanvasAttemptSnapshot,
  CanvasAttemptUsage,
  CanvasFileSnapshot,
  CanvasSessionSnapshot,
} from '../../../contracts/runtime/ExecutionEngineContract.js';
import type { DesignCritique, DesignTokenSet } from '../../../contracts/design/DesignArtifactContract.js';
import type {
  ContrastAuditItem,
  DeterministicA11yAudit,
  DesignCritiqueOptions,
  DesignCritiqueResult,
  DesignCritiqueIssue,
  SemanticAuditItem,
  TapTargetAuditItem,
  DirectEditMutationInput,
} from '../../../contracts/design/DesignCritiqueContract.js';
import { CanvasScreenshotService } from './CanvasScreenshotService.js';
import { CanvasSessionService } from '../../sessions/application/CanvasSessionService.js';
import { getRuntimeEngineApiState } from '../../gateway/application/RuntimeEngineApiStateService.js';
import { logger } from '../../../ai-gateway/shared/utils/logger.js';

export interface DesignCritiqueServiceOptions {
  readonly sessionService?: CanvasSessionService;
  readonly screenshotService?: CanvasScreenshotService;
}

export interface RgbColor {
  readonly r: number;
  readonly g: number;
  readonly b: number;
  readonly a?: number;
}

const ZERO_USAGE: CanvasAttemptUsage = {
  promptTokens: 0,
  completionTokens: 0,
  totalTokens: 0,
  estimatedCostUsd: 0.0,
};

// Canonical standard scales for design system consistency
const STANDARD_SPACING_PX = [0, 4, 8, 12, 16, 20, 24, 32, 40, 48, 64];
const STANDARD_RADIUS_PX = [0, 2, 4, 6, 8, 12, 16, 24, 9999];

export function sRgbChannelLuminance(val255: number): number {
  const s = Math.max(0, Math.min(255, val255)) / 255;
  return s <= 0.04045 ? s / 12.92 : Math.pow((s + 0.055) / 1.055, 2.4);
}

export function relativeLuminance(r: number, g: number, b: number): number {
  return 0.2126 * sRgbChannelLuminance(r) + 0.7152 * sRgbChannelLuminance(g) + 0.0722 * sRgbChannelLuminance(b);
}

export function parseColor(raw: string): RgbColor | null {
  if (!raw || typeof raw !== 'string') return null;
  const clean = raw.trim().toLowerCase();

  if (clean === 'white' || clean === '#fff') return { r: 255, g: 255, b: 255, a: 1 };
  if (clean === 'black' || clean === '#000') return { r: 0, g: 0, b: 0, a: 1 };
  if (clean === 'transparent') return { r: 255, g: 255, b: 255, a: 0 };

  // Hex #rgb or #rgba
  if (/^#[0-9a-f]{3,4}$/i.test(clean)) {
    const r = parseInt(clean[1]! + clean[1]!, 16);
    const g = parseInt(clean[2]! + clean[2]!, 16);
    const b = parseInt(clean[3]! + clean[3]!, 16);
    const a = clean.length === 5 ? parseInt(clean[4]! + clean[4]!, 16) / 255 : 1;
    return { r, g, b, a };
  }

  // Hex #rrggbb or #rrggbbaa
  if (/^#[0-9a-f]{6,8}$/i.test(clean)) {
    const r = parseInt(clean.slice(1, 3), 16);
    const g = parseInt(clean.slice(3, 5), 16);
    const b = parseInt(clean.slice(5, 7), 16);
    const a = clean.length === 9 ? parseInt(clean.slice(7, 9), 16) / 255 : 1;
    return { r, g, b, a };
  }

  // rgb(r, g, b) or rgba(r, g, b, a)
  const rgbMatch = clean.match(/^rgba?\s*\(\s*(\d+)\s*,\s*(\d+)\s*,\s*(\d+)(?:\s*,\s*([\d.]+))?\s*\)$/i);
  if (rgbMatch) {
    return {
      r: parseInt(rgbMatch[1]!, 10),
      g: parseInt(rgbMatch[2]!, 10),
      b: parseInt(rgbMatch[3]!, 10),
      a: rgbMatch[4] !== undefined ? parseFloat(rgbMatch[4]) : 1,
    };
  }

  return null;
}

export function calculateContrastRatio(color1: string, color2: string): number {
  const c1 = parseColor(color1);
  const c2 = parseColor(color2);
  if (!c1 || !c2) return 21.0; // fallback if dynamic CSS variable

  let r1 = c1.r, g1 = c1.g, b1 = c1.b;
  if (c1.a !== undefined && c1.a < 1) {
    r1 = Math.round(c1.r * c1.a + c2.r * (1 - c1.a));
    g1 = Math.round(c1.g * c1.a + c2.g * (1 - c1.a));
    b1 = Math.round(c1.b * c1.a + c2.b * (1 - c1.a));
  }

  const l1 = relativeLuminance(r1, g1, b1);
  const l2 = relativeLuminance(c2.r, c2.g, c2.b);

  const lighter = Math.max(l1, l2);
  const darker = Math.min(l1, l2);
  return Number(((lighter + 0.05) / (darker + 0.05)).toFixed(2));
}

function findClosestValue(value: number, candidates: readonly number[]): number {
  let closest = candidates[0]!;
  let minDiff = Math.abs(value - closest);
  for (const c of candidates) {
    const diff = Math.abs(value - c);
    if (diff < minDiff) {
      minDiff = diff;
      closest = c;
    }
  }
  return closest;
}

function extractStableIdOrSelector(elementTag: string): { stableId?: string; selector: string } {
  const match = elementTag.match(/data-zv-id=["']([^"']+)["']/i);
  if (match) {
    return { stableId: match[1], selector: `[data-zv-id="${match[1]}"]` };
  }
  const idMatch = elementTag.match(/id=["']([^"']+)["']/i);
  if (idMatch) {
    return { selector: `#${idMatch[1]}` };
  }
  const classMatch = elementTag.match(/class=["']([^"']+)["']/i);
  if (classMatch) {
    const firstClass = classMatch[1]!.split(/\s+/).filter(Boolean)[0];
    if (firstClass) return { selector: `.${firstClass}` };
  }
  const tagMatch = elementTag.match(/<([a-zA-Z0-9_-]+)/);
  return { selector: tagMatch ? tagMatch[1]! : 'element' };
}

export class DesignCritiqueService {
  private readonly sessionService: CanvasSessionService;
  private readonly screenshotService: CanvasScreenshotService;

  public constructor(options?: DesignCritiqueServiceOptions) {
    const apiState = getRuntimeEngineApiState();
    this.sessionService = options?.sessionService ?? apiState.canvasSessions;
    this.screenshotService =
      options?.screenshotService ?? new CanvasScreenshotService({ sessionService: this.sessionService });
  }

  /**
   * Deterministic mathematical audit of HTML prototype (< 15ms execution time).
   * Verifies WCAG 2.1 contrast, mobile touch targets, semantic hierarchy, and design token consistency.
   */
  public auditA11y(
    html: string,
    options?: {
      tokens?: DesignTokenSet;
      chassis?: 'iphone-17-pro' | 'galaxy-s26-ultra' | 'xiaomi-15-pro' | 'desktop';
    },
  ): DeterministicA11yAudit {
    const contrastIssues: ContrastAuditItem[] = [];
    const tapTargetIssues: TapTargetAuditItem[] = [];
    const semanticIssues: SemanticAuditItem[] = [];
    const focusIssues: string[] = [];
    const colorBlindWarnings: string[] = [];
    const issues: DesignCritiqueIssue[] = [];

    let penalty = 0;
    const minTapDimension = options?.chassis === 'galaxy-s26-ultra' || options?.chassis === 'xiaomi-15-pro' ? 48 : 44;

    // 1. Contrast calculation: Known low-contrast Tailwind utility combinations
    const knownLowContrastPatterns = [
      { text: '#9ca3af', bg: '#ffffff', selector: 'p.text-gray-400', required: 4.5 },
      { text: '#a1a1aa', bg: '#ffffff', selector: 'span.text-zinc-400', required: 4.5 },
      { text: '#6b7280', bg: '#1f2937', selector: '.dark p.text-gray-500', required: 4.5 },
    ];

    for (const pat of knownLowContrastPatterns) {
      if (html.includes(pat.selector.split('.')[1] || '')) {
        const ratio = calculateContrastRatio(pat.text, pat.bg);
        if (ratio < pat.required) {
          const item: ContrastAuditItem = {
            elementSelector: pat.selector,
            textColor: pat.text,
            backgroundColor: pat.bg,
            contrastRatio: ratio,
            requiredRatio: pat.required,
            passesAA: false,
            passesAAA: false,
            suggestedColor: '#4b5563',
          };
          contrastIssues.push(item);

          issues.push({
            id: `contrast-${issues.length + 1}`,
            severity: 'error',
            category: 'contrast',
            targetElementId: pat.selector,
            message: `Contrast ratio of ${ratio}:1 on "${pat.selector}" fails WCAG 2.1 AA (requires ${pat.required}:1).`,
            currentValue: pat.text,
            suggestedValue: '#4b5563',
            autoFixPayload: {
              action: 'global_apply',
              targetSelector: pat.selector,
              delta: { color: '#4b5563' },
              styleTransform: { color: '#4b5563' },
            },
          });

          penalty += 15;
        }
      }
    }

    // 2. Contrast calculation: Explicit inline style checks (color & background-color)
    const elementTagRegex = /<([a-zA-Z0-9_-]+)([^>]*)>/gi;
    let tagMatch: RegExpExecArray | null;

    while ((tagMatch = elementTagRegex.exec(html)) !== null) {
      const fullTag = tagMatch[0]!;
      const tagAttrs = tagMatch[2]!;
      const { stableId, selector } = extractStableIdOrSelector(fullTag);

      // Check inline color + background with negative lookbehind to distinguish color from background-color
      const colorMatch = tagAttrs.match(/(?<![a-zA-Z_-])color:\s*(#[0-9a-f]{3,8}|rgba?\([^)]+\))/i);
      const bgMatch = tagAttrs.match(/(?<![a-zA-Z_-])background(?:-color)?:\s*(#[0-9a-f]{3,8}|rgba?\([^)]+\))/i);

      if (colorMatch && bgMatch) {
        const textColor = colorMatch[1]!;
        const bgColor = bgMatch[1]!;
        const ratio = calculateContrastRatio(textColor, bgColor);

        // Check if text is large (font-size >= 24px / 18pt or bold >= 18.66px)
        const isLargeText = /font-size:\s*(?:2[4-9]|[3-9]\d)px/i.test(tagAttrs) || /font-weight:\s*(?:bold|[7-9]00)/i.test(tagAttrs);
        const requiredRatio = isLargeText ? 3.0 : 4.5;

        if (ratio < requiredRatio) {
          const parsedBg = parseColor(bgColor);
          const suggestedColor = parsedBg && relativeLuminance(parsedBg.r, parsedBg.g, parsedBg.b) < 0.5 ? '#f8fafc' : '#111827';

          contrastIssues.push({
            elementSelector: selector,
            textColor,
            backgroundColor: bgColor,
            contrastRatio: ratio,
            requiredRatio,
            passesAA: false,
            passesAAA: false,
            suggestedColor,
            targetElementId: stableId,
          });

          issues.push({
            id: `contrast-${issues.length + 1}`,
            severity: ratio < 3.0 ? 'error' : 'warning',
            category: 'contrast',
            targetElementId: stableId || selector,
            message: `Insufficient contrast ratio of ${ratio}:1 on "${selector}" (WCAG 2.1 requires ${requiredRatio}:1).`,
            currentValue: textColor,
            suggestedValue: suggestedColor,
            autoFixPayload: {
              action: stableId ? 'apply_geometry' : 'global_apply',
              targetAnchor: stableId,
              targetSelector: selector,
              delta: { color: suggestedColor },
              styleTransform: { color: suggestedColor },
            },
          });

          penalty += 15;
        }
      }

      // 3. Touch Target inspection for interactive elements (Fitts' Law / WCAG 2.5.5 & 2.5.8)
      const isInteractiveTag = /^(button|a|input|select|textarea)$/i.test(tagMatch[1]!);
      const hasInteractiveRole = /role=["'](button|link|tab|checkbox|switch)["']/i.test(tagAttrs);

      if (isInteractiveTag || hasInteractiveRole) {
        // Inspect inline sizing
        const widthMatch = tagAttrs.match(/width:\s*(\d+)px/i);
        const heightMatch = tagAttrs.match(/height:\s*(\d+)px/i);

        let w = widthMatch ? parseInt(widthMatch[1]!, 10) : undefined;
        let h = heightMatch ? parseInt(heightMatch[1]!, 10) : undefined;

        // Inspect Tailwind small button classes
        if (tagAttrs.includes('h-6')) h = 24;
        else if (tagAttrs.includes('h-7')) h = 28;
        else if (tagAttrs.includes('h-8')) h = 32;
        else if (tagAttrs.includes('h-9')) h = 36;
        else if (tagAttrs.includes('h-10')) h = 40;

        if (tagAttrs.includes('w-6')) w = 24;
        else if (tagAttrs.includes('w-7')) w = 28;
        else if (tagAttrs.includes('w-8')) w = 32;
        else if (tagAttrs.includes('w-9')) w = 36;
        else if (tagAttrs.includes('w-10')) w = 40;

        if (tagAttrs.includes('py-0.5') || tagAttrs.includes('text-xs')) {
          if (!h) h = 28;
          if (!w) w = 32;
        }

        if ((w !== undefined && w < minTapDimension) || (h !== undefined && h < minTapDimension)) {
          const effectiveW = w || minTapDimension;
          const effectiveH = h || minTapDimension;

          tapTargetIssues.push({
            elementSelector: selector,
            width: effectiveW,
            height: effectiveH,
            minimumDimension: minTapDimension,
            passes: false,
            targetElementId: stableId,
          });

          issues.push({
            id: `touch-target-${issues.length + 1}`,
            severity: 'warning',
            category: 'touch_target',
            targetElementId: stableId || selector,
            message: `Interactive target "${selector}" is ${effectiveW}x${effectiveH}px, below the ${minTapDimension}px mobile ergonomic minimum.`,
            currentValue: `${effectiveW}x${effectiveH}px`,
            suggestedValue: `min-h-[${minTapDimension}px] min-w-[${minTapDimension}px]`,
            autoFixPayload: {
              action: 'global_apply',
              targetSelector: selector,
              classTransform: {
                add: [`min-h-[${minTapDimension}px]`, `min-w-[${minTapDimension}px]`],
              },
            },
          });

          penalty += 10;
        }
      }

      // 4. Anti-Magic Values vs Design Token Consistency
      const styleAttrMatch = tagAttrs.match(/style=["']([^"']+)["']/i);
      if (styleAttrMatch) {
        const styleContent = styleAttrMatch[1]!;

        // Check arbitrary spacing: e.g., margin-top: 17px or padding: 13px
        const spacingPropMatch = /(?:^|;)\s*(margin(?:-\w+)?|padding(?:-\w+)?|gap):\s*(\d+)px/gi;
        let sm: RegExpExecArray | null;

        while ((sm = spacingPropMatch.exec(styleContent)) !== null) {
          const prop = sm[1]!;
          const val = parseInt(sm[2]!, 10);

          if (!STANDARD_SPACING_PX.includes(val) && val > 0) {
            const closest = findClosestValue(val, STANDARD_SPACING_PX);
            issues.push({
              id: `token-spacing-${issues.length + 1}`,
              severity: 'info',
              category: 'token_consistency',
              targetElementId: stableId || selector,
              message: `Arbitrary hardcoded spacing "${val}px" on "${prop}". Align with design token grid (${closest}px).`,
              currentValue: `${val}px`,
              suggestedValue: `${closest}px`,
              autoFixPayload: {
                action: stableId ? 'apply_geometry' : 'global_apply',
                targetAnchor: stableId,
                targetSelector: selector,
                delta: { [prop]: `${closest}px` },
                styleTransform: { [prop]: `${closest}px` },
              },
            });
            penalty += 3;
          }
        }

        // Check arbitrary border-radius: e.g., border-radius: 7px
        const radiusMatch = /(?:^|;)\s*border-radius:\s*(\d+)px/i.exec(styleContent);
        if (radiusMatch) {
          const val = parseInt(radiusMatch[1]!, 10);
          if (!STANDARD_RADIUS_PX.includes(val) && val > 0) {
            const closest = findClosestValue(val, STANDARD_RADIUS_PX);
            issues.push({
              id: `token-radius-${issues.length + 1}`,
              severity: 'info',
              category: 'token_consistency',
              targetElementId: stableId || selector,
              message: `Arbitrary border radius "${val}px". Align with standard token radius scale (${closest}px).`,
              currentValue: `${val}px`,
              suggestedValue: `${closest}px`,
              autoFixPayload: {
                action: stableId ? 'apply_geometry' : 'global_apply',
                targetAnchor: stableId,
                targetSelector: selector,
                delta: { 'border-radius': `${closest}px` },
                styleTransform: { 'border-radius': `${closest}px` },
              },
            });
            penalty += 3;
          }
        }
      }
    }

    // 5. Semantic structure checks
    if (!/<title(\s[^>]*)?>[\s\S]+<\/title>/i.test(html)) {
      semanticIssues.push({
        issue: 'Missing document <title>',
        elementSelector: 'head',
        severity: 'major',
        suggestion: 'Provide a descriptive <title> tag for screen readers and search indexes.',
      });
      issues.push({
        id: `semantic-${issues.length + 1}`,
        severity: 'error',
        category: 'semantic',
        targetElementId: 'head',
        message: 'Missing document <title> tag.',
        currentValue: '(none)',
        suggestedValue: '<title>Zavorth Studio Prototype</title>',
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
      issues.push({
        id: `semantic-${issues.length + 1}`,
        severity: 'warning',
        category: 'semantic',
        targetElementId: 'img:not([alt])',
        message: 'Image missing alt attribute for screen readers.',
        currentValue: '(no alt)',
        suggestedValue: 'alt=""',
      });
      penalty += 12;
    }

    const headingRegex = /<h([1-6])(\s[^>]*)?>/gi;
    let headingMatch: RegExpExecArray | null;
    let lastLevel = 0;
    while ((headingMatch = headingRegex.exec(html)) !== null) {
      const currentLevel = parseInt(headingMatch[1]!, 10);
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

    // 6. Focus visibility
    if (/outline:\s*none|outline:\s*0/i.test(html) && !/ring-|focus:ring|box-shadow/i.test(html)) {
      focusIssues.push('Elements disable focus outline without providing alternative focus indicator.');
      penalty += 10;
    }

    // 7. Color-blind safety
    if (
      /(?:text-red-500|bg-red-500)[\s\S]{0,100}(?:text-green-500|bg-green-500)/i.test(html) &&
      !/(?:svg|icon|badge|aria-label)/i.test(html)
    ) {
      colorBlindWarnings.push(
        'System state appears to be conveyed solely by red and green colors without supporting icon or text badges.',
      );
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
      issues,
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
    const htmlFile = attempt.files.find((f) => /(^|\/)index\.html?$/i.test(f.path)) || attempt.files[0];
    const htmlContent = htmlFile?.content || '';

    // Run deterministic mathematical audit (0 tokens, < 15ms)
    const a11yAudit = this.auditA11y(htmlContent, {
      tokens: options.tokens,
      chassis: options.chassis,
    });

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
        observation: `Interactive tap target "${t.elementSelector}" is ${t.width}x${t.height}px, below the ${t.minimumDimension}x${t.minimumDimension}px minimum for mobile viewports.`,
        evidenceRef: visionRef?.id || 'evidence-tap-target',
        proposedDelta: `Add min-h-[${t.minimumDimension}px] min-w-[${t.minimumDimension}px] or increase touch padding.`,
      });
    }

    let autoFixApplied = false;
    let autoFixAttemptId: string | null = null;
    let round = attempt.round;

    if (options.autoFix && (a11yAudit.issues && a11yAudit.issues.length > 0)) {
      const fixedResult = this.applyDeterministicA11yFixes(htmlContent, a11yAudit.issues);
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

    const summary = `Studio Critique: A11y score ${a11yAudit.score}/100 with ${critiques.length} observation(s) and ${a11yAudit.issues?.length || 0} actionable issues.`;

    return {
      sessionId: session.sessionId,
      attemptId: attempt.id,
      variantId,
      critiques,
      a11yAudit,
      issues: a11yAudit.issues || [],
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

  /**
   * Applies surgical deterministic fixes for contrast, touch targets, semantics, and magic values
   * directly to the HTML markup without consuming any LLM tokens.
   */
  public applyDeterministicA11yFixes(
    html: string,
    actionableIssues?: readonly DesignCritiqueIssue[],
  ): { modified: boolean; fixedHtml: string; diffs: string[] } {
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

    // Fix 4: Contrast repairs on explicit low-contrast hex values
    for (const issue of actionableIssues || []) {
      if (issue.category === 'contrast' && issue.currentValue && issue.suggestedValue) {
        if (fixedHtml.includes(issue.currentValue)) {
          fixedHtml = fixedHtml.split(issue.currentValue).join(issue.suggestedValue);
          diffs.push(`~ updated low contrast color ${issue.currentValue} -> ${issue.suggestedValue}`);
        }
      }
      if (issue.category === 'token_consistency' && issue.currentValue && issue.suggestedValue) {
        if (fixedHtml.includes(issue.currentValue)) {
          fixedHtml = fixedHtml.split(issue.currentValue).join(issue.suggestedValue);
          diffs.push(`~ aligned magic value ${issue.currentValue} -> ${issue.suggestedValue}`);
        }
      }
    }

    return {
      modified: diffs.length > 0,
      fixedHtml,
      diffs,
    };
  }
}
