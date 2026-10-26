import { randomUUID } from 'node:crypto';
import type {
  CanvasAttemptSnapshot,
  CanvasAttemptUsage,
  CanvasFileSnapshot,
  CanvasSessionSnapshot,
} from '../../../contracts/runtime/ExecutionEngineContract.js';
import type {
  ComputeAlignGuidesInput,
  DesignAlignGuide,
  DesignGeometryInput,
  DesignGeometryResult,
  DesignGlobalApplyRequest,
  DesignGlobalApplyResult,
  DesignTextEdit,
  DesignTextEditInput,
  DesignTextEditResult,
} from '../../../contracts/design/DesignDirectEditContract.js';
import type { DesignSelection, DesignAnchorKind } from '../../../contracts/design/DesignSelectionContract.js';
import { CanvasSessionService } from '../../sessions/application/CanvasSessionService.js';
import { CanvasPreviewServer } from '../application/CanvasPreviewServer.js';
import {
  DesignSelectionBridge,
  getDefaultDesignSelectionBridge,
} from './DesignSelectionBridge.js';
import { ZavorthMutationPlaneService } from '../../security/infrastructure/mutation/ZavorthMutationPlaneService.js';
import { getRuntimeEngineApiState } from '../../gateway/application/RuntimeEngineApiStateService.js';
import { logger } from '../../../ai-gateway/shared/utils/logger.js';

export interface DesignDirectEditServiceOptions {
  readonly sessionService?: CanvasSessionService;
  readonly previewServer?: CanvasPreviewServer;
  readonly selectionBridge?: DesignSelectionBridge;
  readonly mutationPlane?: ZavorthMutationPlaneService | null;
}

function escapeRegExp(value: string): string {
  return value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

const ZERO_USAGE: CanvasAttemptUsage = {
  promptTokens: 0,
  completionTokens: 0,
  totalTokens: 0,
  estimatedCostUsd: 0.0,
};

export class DesignDirectEditService {
  private readonly sessionService: CanvasSessionService;
  private readonly previewServer: CanvasPreviewServer;
  private readonly selectionBridge: DesignSelectionBridge;
  private readonly mutationPlane: ZavorthMutationPlaneService | null;

  public constructor(options?: DesignDirectEditServiceOptions) {
    const apiState = getRuntimeEngineApiState();
    this.sessionService = options?.sessionService ?? apiState.canvasSessions;
    this.previewServer = options?.previewServer ?? apiState.canvasPreviewServer;
    this.selectionBridge = options?.selectionBridge ?? getDefaultDesignSelectionBridge();
    this.mutationPlane = options?.mutationPlane ?? null;
  }

  public sanitizePlainText(raw: string): string {
    if (!raw) return '';
    const cleaned = raw
      .replace(/<script\b[^<]*(?:(?!<\/script>)<[^<]*)*<\/script>/gi, '')
      .replace(/<style\b[^<]*(?:(?!<\/style>)<[^<]*)*<\/style>/gi, '')
      .replace(/<iframe\b[^<]*(?:(?!<\/iframe>)<[^<]*)*<\/iframe>/gi, '')
      .replace(/<object\b[^<]*(?:(?!<\/object>)<[^<]*)*<\/object>/gi, '')
      .replace(/<embed\b[^<]*(?:(?!<\/embed>)<[^<]*)*<\/embed>/gi, '')
      .replace(/<applet\b[^<]*(?:(?!<\/applet>)<[^<]*)*<\/applet>/gi, '')
      .replace(/<svg\b[^<]*(?:(?!<\/svg>)<[^<]*)*<\/svg>/gi, '')
      .replace(/<[^>]+>/g, '')
      .replace(/javascript:/gi, '')
      .replace(/vbscript:/gi, '')
      .replace(/data:text\/html/gi, '')
      .replace(/on\w+\s*=/gi, '')
      .replace(/[\x00-\x08\x0B\x0C\x0E-\x1F\x7F]/g, '');

    return cleaned.trim();
  }

  public escapeHtmlEntities(text: string): string {
    return text
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;')
      .replace(/'/g, '&#39;');
  }

  public async editText(input: DesignTextEditInput): Promise<DesignTextEditResult> {
    const rawNewText = input.newText;
    if (typeof rawNewText !== 'string') {
      throw new Error('Property "newText" must be provided as a string.');
    }

    const sanitizedText = this.sanitizePlainText(rawNewText);
    const escapedText = this.escapeHtmlEntities(sanitizedText);

    const session = await this.sessionService.getOrCreate(input.sessionId);
    if (!session || session.attempts.length === 0) {
      throw new Error(`Canvas session "${input.sessionId}" has no attempts to edit text in.`);
    }

    const activeAttempt: CanvasAttemptSnapshot =
      session.attempts.find((a) => a.id === (input.attemptId || session.activeAttemptId)) ||
      session.attempts[session.attempts.length - 1]!;

    const htmlFile =
      activeAttempt.files.find((f) => /(^|\/)index\.html?$/i.test(f.path)) || activeAttempt.files[0];
    if (!htmlFile) {
      throw new Error(`No HTML file found in attempt "${activeAttempt.id}".`);
    }

    const targetAnchor = (input.targetAnchor || input.elementId || input.selector || '').trim();
    if (!targetAnchor) {
      throw new Error('A targetAnchor, elementId, or selector is required for direct text edit.');
    }

    const selection = this.resolveOrSynthesizeSelection(targetAnchor, activeAttempt);
    const targetText = input.previousText ?? selection.textQuote?.match ?? null;
    const previousText = targetText;

    const updatedHtml = this.replaceElementText(htmlFile.content, selection, escapedText, targetText);
    if (updatedHtml === htmlFile.content) {
      throw new Error(
        `Failed to locate target element for text edit: anchor "${targetAnchor}".`,
      );
    }

    const updatedFiles: CanvasFileSnapshot[] = activeAttempt.files.map((file) =>
      file.path === htmlFile.path ? { ...file, content: updatedHtml } : file,
    );

    const newRound = activeAttempt.round + 1;
    const author = input.author?.trim() || 'user';
    const summary =
      input.summary?.trim() ||
      `Direct text edit on <${selection.tagName}>: "${sanitizedText.slice(0, 32)}${sanitizedText.length > 32 ? '...' : ''}"`;

    const editRecord: DesignTextEdit = {
      id: `dte_${Date.now()}_${randomUUID().slice(0, 8)}`,
      sessionId: session.sessionId,
      attemptId: activeAttempt.id,
      round: newRound,
      anchor: selection.anchor,
      targetSelector: selection.selector,
      stableId: selection.stableId,
      newText: sanitizedText,
      previousText,
      sanitized: true,
      appliedAt: new Date().toISOString(),
    };

    const diff = `~ ${htmlFile.path} (direct text edit on ${selection.selector || selection.stableId || selection.tagName})`;
    const updatedSession = await this.sessionService.addAttempt({
      sessionId: session.sessionId,
      summary,
      files: updatedFiles,
      diffs: [diff],
      logs: [
        `Direct text edit applied by ${author}. Zero LLM tokens consumed.`,
        `Anchor: ${selection.anchor} (${selection.stableId || selection.selector})`,
        `New text: "${sanitizedText}"`,
      ],
      status: 'ready',
      usage: ZERO_USAGE,
    });

    if (!updatedSession) {
      throw new Error(`Failed to add attempt to canvas session "${session.sessionId}"`);
    }

    const newAttempt = updatedSession.attempts[updatedSession.attempts.length - 1]!;

    this.previewServer.broadcastPatch(session.sessionId, {
      sessionId: session.sessionId,
      type: 'text-update',
      targetSelector: selection.selector,
      stableId: selection.stableId ?? undefined,
      newText: sanitizedText,
      round: newRound,
    });

    const previewUrl = this.previewServer.getVariantUrl
      ? this.previewServer.getVariantUrl(session.sessionId, newAttempt.id)
      : this.previewServer.getPreviewUrl(session.sessionId, newAttempt.id);

    return {
      textEdit: editRecord,
      sessionId: session.sessionId,
      previousAttemptId: activeAttempt.id,
      newAttemptId: newAttempt.id,
      round: newRound,
      previewUrl,
      usage: ZERO_USAGE,
      modifiedFile: htmlFile.path,
      summary,
    };
  }

  public async applyGeometry(input: DesignGeometryInput): Promise<DesignGeometryResult> {
    const session = await this.sessionService.getOrCreate(input.sessionId);
    if (!session || session.attempts.length === 0) {
      throw new Error(`Canvas session "${input.sessionId}" has no attempts.`);
    }

    const activeAttempt: CanvasAttemptSnapshot =
      session.attempts.find((a) => a.id === (input.attemptId || session.activeAttemptId)) ||
      session.attempts[session.attempts.length - 1]!;

    const selection = this.resolveOrSynthesizeSelection(input.targetAnchor, activeAttempt);
    const normalizedStyles: Record<string, string> = {};
    const tokenMutations: Record<string, string> = {};

    if (input.delta.width !== undefined && Number.isFinite(input.delta.width)) {
      normalizedStyles['width'] = `${Math.round(input.delta.width)}px`;
    }
    if (input.delta.height !== undefined && Number.isFinite(input.delta.height)) {
      normalizedStyles['height'] = `${Math.round(input.delta.height)}px`;
    }
    if (input.delta.x !== undefined || input.delta.y !== undefined) {
      const x = Math.round(input.delta.x ?? 0);
      const y = Math.round(input.delta.y ?? 0);
      normalizedStyles['transform'] = `translate(${x}px, ${y}px)`;
    }
    if (input.delta.margin) {
      normalizedStyles['margin'] = input.delta.margin;
      if (input.delta.margin.startsWith('var(--zv-')) {
        const tokenMatch = /var\((--zv-[^)]+)\)/.exec(input.delta.margin);
        if (tokenMatch) tokenMutations[tokenMatch[1]] = input.delta.margin;
      }
    }
    if (input.delta.padding) {
      normalizedStyles['padding'] = input.delta.padding;
    }
    if (input.delta.transform) {
      normalizedStyles['transform'] = input.delta.transform;
    }

    let committedAttemptId: string | null = null;
    let newRound = activeAttempt.round;

    if (input.commit) {
      const htmlFile =
        activeAttempt.files.find((f) => /(^|\/)index\.html?$/i.test(f.path)) || activeAttempt.files[0];
      if (!htmlFile) {
        throw new Error(`No HTML file found in attempt "${activeAttempt.id}".`);
      }

      const updatedHtml = this.injectInlineStylesOnElement(
        htmlFile.content,
        selection,
        normalizedStyles,
      );

      const updatedFiles: CanvasFileSnapshot[] = activeAttempt.files.map((file) =>
        file.path === htmlFile.path ? { ...file, content: updatedHtml } : file,
      );

      newRound = activeAttempt.round + 1;
      const summary =
        input.summary?.trim() ||
        `Applied geometry delta to <${selection.tagName}>: ${Object.keys(normalizedStyles).join(', ')}`;

      const updatedSession = await this.sessionService.addAttempt({
        sessionId: session.sessionId,
        summary,
        files: updatedFiles,
        diffs: [`~ ${htmlFile.path} (geometry delta applied)`],
        logs: [
          `Geometry update committed with zero LLM tokens.`,
          `Styles: ${JSON.stringify(normalizedStyles)}`,
        ],
        status: 'ready',
        usage: ZERO_USAGE,
      });

      if (!updatedSession) {
        throw new Error(`Failed to add attempt to canvas session "${session.sessionId}"`);
      }

      committedAttemptId = updatedSession.attempts[updatedSession.attempts.length - 1]!.id;
    }

    this.previewServer.broadcastPatch(session.sessionId, {
      sessionId: session.sessionId,
      type: 'geometry-update',
      targetSelector: selection.selector,
      stableId: selection.stableId ?? undefined,
      styles: normalizedStyles,
      tokenMutations,
      round: newRound,
    });

    return {
      sessionId: session.sessionId,
      targetAnchor: input.targetAnchor,
      normalizedStyles,
      tokenMutations: Object.keys(tokenMutations).length > 0 ? tokenMutations : undefined,
      committedAttemptId,
      round: newRound,
      usage: ZERO_USAGE,
    };
  }

  public computeAlignGuides(input: ComputeAlignGuidesInput): DesignAlignGuide[] {
    const threshold = input.snapThreshold ?? 5;
    const guides: DesignAlignGuide[] = [];
    const target = input.targetRect;

    const targetLeft = target.x;
    const targetCenter = target.x + target.width / 2;
    const targetRight = target.x + target.width;

    const targetTop = target.y;
    const targetMiddle = target.y + target.height / 2;
    const targetBottom = target.y + target.height;

    for (const sibling of input.siblingRects) {
      const sibLeft = sibling.x;
      const sibCenter = sibling.x + sibling.width / 2;
      const sibRight = sibling.x + sibling.width;

      const sibTop = sibling.y;
      const sibMiddle = sibling.y + sibling.height / 2;
      const sibBottom = sibling.y + sibling.height;

      const distLL = Math.abs(targetLeft - sibLeft);
      if (distLL <= threshold) {
        guides.push({
          type: 'vertical',
          position: sibLeft,
          snapDistance: distLL,
          label: 'Align Left',
        });
      }
      const distCC = Math.abs(targetCenter - sibCenter);
      if (distCC <= threshold) {
        guides.push({
          type: 'vertical',
          position: sibCenter,
          snapDistance: distCC,
          label: 'Align Center',
        });
      }
      const distRR = Math.abs(targetRight - sibRight);
      if (distRR <= threshold) {
        guides.push({
          type: 'vertical',
          position: sibRight,
          snapDistance: distRR,
          label: 'Align Right',
        });
      }

      const distTT = Math.abs(targetTop - sibTop);
      if (distTT <= threshold) {
        guides.push({
          type: 'horizontal',
          position: sibTop,
          snapDistance: distTT,
          label: 'Align Top',
        });
      }
      const distMM = Math.abs(targetMiddle - sibMiddle);
      if (distMM <= threshold) {
        guides.push({
          type: 'horizontal',
          position: sibMiddle,
          snapDistance: distMM,
          label: 'Align Middle',
        });
      }
      const distBB = Math.abs(targetBottom - sibBottom);
      if (distBB <= threshold) {
        guides.push({
          type: 'horizontal',
          position: sibBottom,
          snapDistance: distBB,
          label: 'Align Bottom',
        });
      }
    }

    return guides.sort((a, b) => a.snapDistance - b.snapDistance);
  }

  public async applyGlobal(input: DesignGlobalApplyRequest): Promise<DesignGlobalApplyResult> {
    const session = await this.sessionService.getOrCreate(input.sessionId);
    if (!session || session.attempts.length === 0) {
      throw new Error(`Canvas session "${input.sessionId}" has no attempts.`);
    }

    const activeAttempt: CanvasAttemptSnapshot =
      session.attempts.find((a) => a.id === (input.attemptId || session.activeAttemptId)) ||
      session.attempts[session.attempts.length - 1]!;

    let matchedElementsCount = 0;
    const modifiedFiles: string[] = [];
    const diffs: string[] = [];

    const updatedFiles: CanvasFileSnapshot[] = activeAttempt.files.map((file) => {
      if (!/(^|\/)index\.html?$/i.test(file.path) && !file.path.endsWith('.html')) {
        return file;
      }

      let content = file.content;
      let fileModified = false;

      if (input.tokenKey && input.tokenValue) {
        const tokenPattern = new RegExp(`(${input.tokenKey}\\s*:\\s*)([^;]+)(;)`, 'g');
        if (tokenPattern.test(content)) {
          content = content.replace(tokenPattern, `$1${input.tokenValue}$3`);
          matchedElementsCount++;
          fileModified = true;
          diffs.push(`~ ${file.path} (updated token ${input.tokenKey} -> ${input.tokenValue})`);
        } else if (content.includes(':root')) {
          content = content.replace(/:root\s*\{([^}]*)\}/, (match, body) => {
            return `:root {\n    ${input.tokenKey}: ${input.tokenValue};${body}\n  }`;
          });
          matchedElementsCount++;
          fileModified = true;
          diffs.push(`+ ${file.path} (injected token ${input.tokenKey} into :root)`);
        }
      }

      if (input.classTransform && (input.classTransform.add || input.classTransform.remove)) {
        const removeClasses = new Set(input.classTransform.remove || []);
        const addClasses = input.classTransform.add || [];
        const selector = input.targetSelector?.trim();

        const classAttrRegex = /class=["']([^"']*)["']/g;
        content = content.replace(classAttrRegex, (fullMatch, existingClassesStr) => {
          if (selector && !fullMatch.includes(selector.replace(/^\./, ''))) {
            return fullMatch;
          }
          const classes = existingClassesStr.split(/\s+/).filter(Boolean);
          const filtered = classes.filter((cls: string) => !removeClasses.has(cls));
          for (const toAdd of addClasses) {
            if (!filtered.includes(toAdd)) {
              filtered.push(toAdd);
            }
          }
          const updatedClassesStr = filtered.join(' ');
          if (updatedClassesStr !== existingClassesStr) {
            matchedElementsCount++;
            fileModified = true;
            return `class="${updatedClassesStr}"`;
          }
          return fullMatch;
        });
      }

      if (input.styleTransform && Object.keys(input.styleTransform).length > 0) {
        const selector = input.targetSelector?.trim();
        const styleDeclarations = Object.entries(input.styleTransform)
          .map(([k, v]) => `${k}: ${v}`)
          .join('; ');

        if (selector && selector.startsWith('<') && selector.endsWith('>')) {
          const tagName = selector.slice(1, -1);
          const tagRegex = new RegExp(`<(${tagName})(\\s[^>]*)?>`, 'gi');
          content = content.replace(tagRegex, (fullMatch, tag, attrs = '') => {
            matchedElementsCount++;
            fileModified = true;
            if (/style=["']([^"']*)["']/.test(attrs)) {
              return `<${tag}${attrs.replace(/style=["']([^"']*)["']/, `style="$1; ${styleDeclarations}"`)}>`;
            }
            return `<${tag}${attrs} style="${styleDeclarations}">`;
          });
        }
      }

      if (fileModified) {
        modifiedFiles.push(file.path);
        return { ...file, content };
      }
      return file;
    });

    if (modifiedFiles.length === 0 && matchedElementsCount === 0) {
      throw new Error(
        'Global apply matched 0 elements or tokens. No changes were made to the artifact.',
      );
    }

    let mutationPlanId: string | null = null;
    let isApproved = !input.requireApproval;
    const author = input.author?.trim() || 'user';

    if (input.requireApproval && this.mutationPlane) {
      try {
        if (input.mutationPlanId) {
          const existingPlan = this.mutationPlane.readPlan(input.mutationPlanId);
          if (existingPlan) {
            mutationPlanId = existingPlan.id;
            isApproved = existingPlan.status === 'approved' || !existingPlan.approval.required;
          }
        }

        if (!mutationPlanId) {
          const plan = this.mutationPlane.createPlan({
            domain: 'workspace-canvas',
            actionId: 'studio.global_apply',
            title: `Global Apply: ${input.summary || 'Transform artifact elements'}`,
            summary: `Global transform affecting ${matchedElementsCount} element(s) across ${modifiedFiles.join(', ')}`,
            riskLevel: 'high',
            approvalRequired: true,
            approvalReason: 'Global apply alters multiple elements across the artifact.',
            payload: {
              sessionId: session.sessionId,
              targetSelector: input.targetSelector,
              tokenKey: input.tokenKey,
              modifiedFiles,
            },
          });
          mutationPlanId = plan.id;
          if (input.userApproved === true) {
            const approvedPlan = this.mutationPlane.approvePlan(plan.id, { approvedBy: author });
            isApproved = approvedPlan.status === 'approved';
          } else {
            isApproved = plan.status === 'approved' || !plan.approval.required;
          }
        }
      } catch (err: unknown) {
        logger.warn('[DesignDirectEditService] Failed to evaluate mutation plan lifecycle', err);
      }
    } else if (input.requireApproval && !this.mutationPlane) {
      isApproved = input.userApproved === true;
    }

    let newRound = activeAttempt.round;
    let newAttemptId = activeAttempt.id;
    let summary =
      input.summary?.trim() ||
      `Global apply executed: ${matchedElementsCount} element(s) updated across ${modifiedFiles.length} file(s)`;

    if (isApproved) {
      newRound = activeAttempt.round + 1;
      const updatedSession = await this.sessionService.addAttempt({
        sessionId: session.sessionId,
        summary,
        files: updatedFiles,
        diffs: diffs.length > 0 ? diffs : [`~ modified ${modifiedFiles.join(', ')}`],
        logs: [
          `Global apply executed by ${author}. Matched: ${matchedElementsCount}. Zero LLM tokens.`,
          `Modified files: ${modifiedFiles.join(', ')}`,
        ],
        status: 'ready',
        usage: ZERO_USAGE,
      });

      if (!updatedSession) {
        throw new Error(`Failed to add attempt to canvas session "${session.sessionId}"`);
      }

      newAttemptId = updatedSession.attempts[updatedSession.attempts.length - 1]!.id;
    } else {
      summary = `Global apply registered under mutation plan "${mutationPlanId}"; pending user approval before applying changes to canvas.`;
    }

    return {
      sessionId: session.sessionId,
      previousAttemptId: activeAttempt.id,
      newAttemptId,
      round: newRound,
      matchedElementsCount,
      modifiedFiles,
      diffs,
      usage: ZERO_USAGE,
      mutationPlanId,
      isApproved,
      summary,
    };
  }

  private resolveOrSynthesizeSelection(
    targetAnchor: string,
    attempt: CanvasAttemptSnapshot,
  ): DesignSelection {
    const existing = this.selectionBridge.getSelection(targetAnchor);
    if (existing) {
      return existing;
    }

    const trimmed = (targetAnchor || '').trim();
    let anchor: DesignAnchorKind = 'css-path';
    let stableId: string | null = null;
    let selector = trimmed;

    if (trimmed.startsWith('zv-') || /^[a-zA-Z0-9_-]{8,32}$/.test(trimmed)) {
      anchor = 'stable-id';
      stableId = trimmed;
      selector = `[data-zv-id="${trimmed}"]`;
    } else if (trimmed.includes('data-zv-id=')) {
      anchor = 'stable-id';
      const match = /data-zv-id=["']([^"']+)["']/.exec(trimmed);
      if (match) {
        stableId = match[1];
        selector = `[data-zv-id="${stableId}"]`;
      }
    } else if (!trimmed.startsWith('#') && !trimmed.startsWith('.') && trimmed.length > 15 && !trimmed.includes('<')) {
      anchor = 'text-quote';
    }

    return {
      id: `syn_${Date.now()}_${randomUUID().slice(0, 6)}`,
      attemptId: attempt.id,
      round: attempt.round,
      anchor,
      selector,
      stableId,
      textQuote: anchor === 'text-quote' ? { before: '', match: trimmed, after: '' } : null,
      rect: { x: 0, y: 0, width: 0, height: 0 },
      tagName: selector.startsWith('#') || selector.startsWith('.') ? 'div' : selector.split(/[\s.#>[:]/)[0] || 'div',
      computedStyles: {},
      capturedAt: new Date().toISOString(),
    };
  }

  public replaceTextInInnerHtml(
    innerHtml: string,
    targetText: string | null | undefined,
    escapedNewText: string,
  ): string {
    if (!/<[a-zA-Z0-9_-]+(\s[^>]*)?>/i.test(innerHtml)) {
      return escapedNewText;
    }

    const searchTarget = targetText ? targetText.trim() : null;
    const tokenRegex = /(<[^>]+>)|([^<]+)/g;
    let match: RegExpExecArray | null;
    const segments: Array<{ isTag: boolean; content: string }> = [];

    while ((match = tokenRegex.exec(innerHtml)) !== null) {
      if (match[1]) {
        segments.push({ isTag: true, content: match[1] });
      } else if (match[2]) {
        segments.push({ isTag: false, content: match[2] });
      }
    }

    let replaced = false;

    if (searchTarget) {
      for (const seg of segments) {
        if (!seg.isTag && seg.content.includes(searchTarget)) {
          seg.content = seg.content.replace(searchTarget, escapedNewText);
          replaced = true;
          break;
        }
      }

      if (!replaced) {
        const lowerTarget = searchTarget.toLowerCase();
        for (const seg of segments) {
          if (!seg.isTag && seg.content.toLowerCase().includes(lowerTarget)) {
            const idx = seg.content.toLowerCase().indexOf(lowerTarget);
            seg.content =
              seg.content.slice(0, idx) +
              escapedNewText +
              seg.content.slice(idx + searchTarget.length);
            replaced = true;
            break;
          }
        }
      }
    }

    if (!replaced) {
      for (const seg of segments) {
        if (!seg.isTag && seg.content.trim().length > 0) {
          seg.content = escapedNewText;
          replaced = true;
          break;
        }
      }
    }

    return segments.map((s) => s.content).join('');
  }

  private replaceElementText(
    html: string,
    selection: DesignSelection,
    escapedText: string,
    targetText?: string | null,
  ): string {
    const resolution = this.selectionBridge.resolveElementInHtml(html, selection);
    if (resolution.found && resolution.startOffset !== undefined && resolution.endOffset !== undefined) {
      const outer = html.slice(resolution.startOffset, resolution.endOffset);
      const tagMatch = /^<([a-zA-Z0-9_-]+)(\s[^>]*)?>([\s\S]*)<\/([a-zA-Z0-9_-]+)>$/.exec(outer);

      if (tagMatch) {
        const tagName = tagMatch[1];
        const attrs = tagMatch[2] || '';
        const inner = tagMatch[3];
        const closingTag = tagMatch[4];

        const newInner = this.replaceTextInInnerHtml(inner, targetText, escapedText);
        const newOuter = `<${tagName}${attrs}>${newInner}</${closingTag}>`;

        return (
          html.slice(0, resolution.startOffset) +
          newOuter +
          html.slice(resolution.endOffset)
        );
      }
    }

    if (selection.stableId) {
      const escapedId = escapeRegExp(selection.stableId);
      const stableRegex = new RegExp(
        `(<[a-zA-Z0-9_-]+[^>]*\\bdata-zv-id=["']${escapedId}["'][^>]*>)([\\s\\S]*?)(<\\/[a-zA-Z0-9_-]+>)`,
        'i',
      );
      const match = stableRegex.exec(html);
      if (match) {
        const openTag = match[1];
        const inner = match[2];
        const closeTag = match[3];
        const newInner = this.replaceTextInInnerHtml(inner, targetText, escapedText);
        return html.replace(stableRegex, `${openTag}${newInner}${closeTag}`);
      }
    }

    if (selection.selector && selection.selector.startsWith('#')) {
      const idVal = escapeRegExp(selection.selector.slice(1));
      const idRegex = new RegExp(
        `(<[a-zA-Z0-9_-]+[^>]*\\bid=["']${idVal}["'][^>]*>)([\\s\\S]*?)(<\\/[a-zA-Z0-9_-]+>)`,
        'i',
      );
      const match = idRegex.exec(html);
      if (match) {
        const openTag = match[1];
        const inner = match[2];
        const closeTag = match[3];
        const newInner = this.replaceTextInInnerHtml(inner, targetText, escapedText);
        return html.replace(idRegex, `${openTag}${newInner}${closeTag}`);
      }
    }

    return html;
  }

  private mergeInlineStyles(
    existingStyleAttr: string | undefined,
    newStyles: Record<string, string>,
  ): string {
    const styleMap = new Map<string, string>();

    if (existingStyleAttr) {
      const declarations = existingStyleAttr.split(';');
      for (const decl of declarations) {
        const colonIdx = decl.indexOf(':');
        if (colonIdx !== -1) {
          const key = decl.slice(0, colonIdx).trim().toLowerCase();
          const val = decl.slice(colonIdx + 1).trim();
          if (key && val) {
            styleMap.set(key, val);
          }
        }
      }
    }

    for (const [key, val] of Object.entries(newStyles)) {
      const normKey = key.trim().toLowerCase();
      const normVal = val.trim();
      if (normKey && normVal) {
        styleMap.set(normKey, normVal);
      }
    }

    return Array.from(styleMap.entries())
      .map(([k, v]) => `${k}: ${v}`)
      .join('; ');
  }

  private updateOpenTagStyleAttribute(
    openTag: string,
    styles: Record<string, string>,
  ): string {
    const styleMatch = /\bstyle=(["'])(.*?)\1/i.exec(openTag);
    if (styleMatch) {
      const quote = styleMatch[1];
      const existingContent = styleMatch[2];
      const merged = this.mergeInlineStyles(existingContent, styles);
      return openTag.replace(styleMatch[0], `style=${quote}${merged}${quote}`);
    }

    const merged = this.mergeInlineStyles('', styles);
    if (openTag.endsWith('/>')) {
      return openTag.slice(0, -2).trimEnd() + ` style="${merged}"/>`;
    }
    return openTag.slice(0, -1).trimEnd() + ` style="${merged}">`;
  }

  private injectInlineStylesOnElement(
    html: string,
    selection: DesignSelection,
    styles: Record<string, string>,
  ): string {
    const resolution = this.selectionBridge.resolveElementInHtml(html, selection);
    if (resolution.found && resolution.startOffset !== undefined) {
      const sliceFromStart = html.slice(resolution.startOffset);
      const openTagMatch = /^<[a-zA-Z0-9_-]+(\s[^>]*)?>/i.exec(sliceFromStart);
      if (openTagMatch) {
        const originalOpenTag = openTagMatch[0];
        const updatedOpenTag = this.updateOpenTagStyleAttribute(originalOpenTag, styles);
        return (
          html.slice(0, resolution.startOffset) +
          updatedOpenTag +
          html.slice(resolution.startOffset + originalOpenTag.length)
        );
      }
    }

    if (selection.stableId) {
      const escapedId = escapeRegExp(selection.stableId);
      const regex = new RegExp(`(<[a-zA-Z0-9_-]+[^>]*\\bdata-zv-id=["']${escapedId}["'][^>]*)>`, 'i');
      if (regex.test(html)) {
        return html.replace(regex, (match, openTag) => {
          return this.updateOpenTagStyleAttribute(`${openTag}>`, styles);
        });
      }
    }

    if (selection.selector && selection.selector.startsWith('#')) {
      const idVal = escapeRegExp(selection.selector.slice(1));
      const regex = new RegExp(`(<[a-zA-Z0-9_-]+[^>]*\\bid=["']${idVal}["'][^>]*)>`, 'i');
      if (regex.test(html)) {
        return html.replace(regex, (match, openTag) => {
          return this.updateOpenTagStyleAttribute(`${openTag}>`, styles);
        });
      }
    }

    return html;
  }
}
