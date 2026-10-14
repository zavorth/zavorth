import { NextResponse } from "next/server";
import { CanvasWorkspaceService } from "../../../../../../services/CanvasWorkspaceService.js";
import { ZavorthSandboxActionService } from "../../../../../../services/ZavorthSandboxActionService.js";
import { SandboxExecutionService } from "../../../../../../services/SandboxExecutionService.js";
import { getRuntimeEngineApiState } from "../../../../../../services/RuntimeEngineApiStateService.js";
import { DesignCritiqueService } from "../../../../../../services/design/DesignCritiqueService.js";
import { DesignDirectEditService } from "../../../../../../services/design/DesignDirectEditService.js";
import {
  DesignCommentService,
  getDefaultDesignCommentService,
} from "../../../../../../services/design/DesignCommentService.js";
import {
  DesignSelectionBridge,
  getDefaultDesignSelectionBridge,
} from "../../../../../../services/design/DesignSelectionBridge.js";
import { LlmCanvasCodeRepairAdapter } from "../../../../../../domain/surface/canvas/infrastructure/adapters/LlmCanvasCodeRepairAdapter.js";
import {
  requestEditorCodeHeal,
  type ICanvasCodeRepairPort,
} from "../../../../../../domain/surface/canvas/application/services/CanvasEditorCodeHealService.js";
import { LlmRuntimeService } from "../../../../../../domain/providers/infrastructure/llm/LlmRuntimeService.js";
import type {
  CanvasConsoleEntry,
  CanvasRuntimeError,
} from "../../../../../../domain/surface/canvas/infrastructure/telemetry/CanvasRuntimeTelemetryBridge.js";
import { isUnsafeCrossSiteMutation, readJsonBody } from "../../runtime-engine-state";

export const runtime = "nodejs";

/**
 * Minimal structural check for a forwarded canvas runtime error: the heal
 * pipeline needs at least kind + message + timestamp (the canonical
 * CanvasRuntimeError fields). Deeper validation belongs to the domain heal
 * service, which treats every inbound payload as untrusted.
 */
function isCanvasRuntimeErrorLike(value: unknown): value is CanvasRuntimeError {
  if (typeof value !== "object" || value === null) return false;
  const candidate = value as { kind?: unknown; message?: unknown; timestamp?: unknown };
  return (
    typeof candidate.kind === "string" &&
    typeof candidate.message === "string" &&
    typeof candidate.timestamp === "number"
  );
}

/**
 * Resolve the canvas session that owns a design comment. DesignComment is
 * session-agnostic (it references its owning attempt), so ownership is
 * derived by scanning sessions for the comment's attemptId.
 */
function resolveSessionIdForComment(
  sessionService: {
    list(): ReadonlyArray<{
      sessionId: string;
      attempts: ReadonlyArray<{ id: string }>;
    }>;
  },
  rawSessionId: string | null,
  comment: { readonly attemptId: string } | null,
): string | null {
  if (rawSessionId) return rawSessionId;
  if (!comment) return null;
  const owner = sessionService
    .list()
    .find((session) => session.attempts.some((attempt) => attempt.id === comment.attemptId));
  return owner?.sessionId ?? null;
}

const workspace = new CanvasWorkspaceService();
const sandbox = new ZavorthSandboxActionService();
const sandboxExecutor = new SandboxExecutionService();

function getCanvasServices() {
  const apiState = getRuntimeEngineApiState();
  const sessionService = apiState.canvasSessions;
  const critiqueService = new DesignCritiqueService({ sessionService });
  const directEditService = new DesignDirectEditService({ sessionService });
  const selectionBridge = getDefaultDesignSelectionBridge();
  const commentService = getDefaultDesignCommentService();
  return { sessionService, critiqueService, directEditService, selectionBridge, commentService };
}

export async function GET(request: Request) {
  try {
    const url = new URL(request.url);
    const snapshot = await workspace.buildSnapshot({
      limit: Number(url.searchParams.get("limit") || 12),
      includeSources: url.searchParams.get("includeSources") !== "false",
    });
    return NextResponse.json({ ok: true, snapshot });
  } catch (error: unknown) {
    return NextResponse.json({ ok: false, error: error instanceof Error ? error.message : String(error) }, { status: 500 });
  }
}

export async function POST(request: Request) {
  if (isUnsafeCrossSiteMutation(request)) {
    return NextResponse.json({ ok: false, error: "cross-site mutation requests are blocked" }, { status: 403 });
  }
  const body = await readJsonBody(request);
  const action = typeof body.action === "string" ? body.action : "";
  const requestedBy = typeof body.requestedBy === "string" ? body.requestedBy : "canvas-operator";
  const { sessionService, critiqueService, directEditService, selectionBridge, commentService } = getCanvasServices();

  try {
    if (action === "save-layout") {
      const result = await workspace.saveLayout({
        entityId: String(body.entityId || ""),
        position: body.position && typeof body.position === "object" ? body.position as { x?: number; y?: number; width?: number; height?: number } : {},
        requestedBy,
      });
      return NextResponse.json({ ok: result.ok, result }, { status: result.ok ? 200 : 400 });
    }
    if (action === "acquire-lock") {
      const result = await workspace.acquireLock({ entityId: String(body.entityId || ""), owner: requestedBy, ttlMs: typeof body.ttlMs === "number" ? body.ttlMs : undefined });
      return NextResponse.json({ ok: result.ok, result }, { status: result.ok ? 200 : 400 });
    }
    if (action === "release-lock") {
      const result = await workspace.releaseLock({ entityId: String(body.entityId || ""), owner: requestedBy });
      return NextResponse.json({ ok: result.ok, result }, { status: result.ok ? 200 : 400 });
    }
    if (action === "approve-plan") {
      const result = await workspace.approvePlan({ planId: String(body.planId || ""), approvedBy: requestedBy });
      return NextResponse.json({ ok: result.ok, result }, { status: result.ok ? 200 : 400 });
    }
    if (action === "preview-code") {
      const result = await sandbox.preview({
        code: typeof body.code === "string" ? body.code : "",
        language: typeof body.language === "string" ? body.language as "javascript" : "javascript",
        requestedBy,
        sourceSurface: "workspace-canvas",
        mode: "dry-run",
      });
      return NextResponse.json({ ok: result.ok, result }, { status: result.ok ? 200 : 400 });
    }
    if (action === "apply-code") {
      const planId = String(body.planId || "").trim();
      const code = typeof body.code === "string" ? body.code : "";
      if (!planId || !code) {
        return NextResponse.json({ ok: false, error: "planId and code are required for sandbox execution" }, { status: 400 });
      }
      const applied = await sandbox.apply({ planId, requestedBy });
      if (!applied.ok || !applied.envelope) {
        return NextResponse.json({ ok: false, result: applied }, { status: 400 });
      }
      const execution = await sandboxExecutor.executeEnvelope(applied.envelope, {
        code,
        language: typeof body.language === "string" ? body.language as "javascript" : "javascript",
      });
      return NextResponse.json({ ok: true, result: { applied, execution } });
    }
    if (action === "heal-code") {
      const code = typeof body.code === "string" ? body.code : "";
      const language = typeof body.language === "string" ? body.language : null;
      const outputLanguage = typeof body.outputLanguage === "string" ? body.outputLanguage : null;
      const consoleTail: CanvasConsoleEntry[] | null = Array.isArray(body.consoleTail)
        ? (body.consoleTail as unknown as CanvasConsoleEntry[])
        : null;
      const error = isCanvasRuntimeErrorLike(body.error) ? body.error : null;
      if (!code || language === null || outputLanguage === null || error === null || consoleTail === null) {
        return NextResponse.json(
          {
            ok: false,
            error:
              "heal-code requires a non-empty code string, language, outputLanguage, consoleTail array and a runtime error (kind, message, timestamp)",
          },
          { status: 400 },
        );
      }
      let repairPort: ICanvasCodeRepairPort;
      try {
        // Mirrors the canvas generate mount: LlmRuntimeService structurally
        // satisfies the canvas LlmChatClient port.
        repairPort = new LlmCanvasCodeRepairAdapter({ client: new LlmRuntimeService() });
      } catch {
        // LLM client construction is availability-dependent; the heal path
        // degrades to a failed outcome instead of a 5xx.
        return NextResponse.json({ ok: true, result: { status: "failed", message: "code repair unavailable" } });
      }
      try {
        const result = await requestEditorCodeHeal(repairPort, {
          sourceCode: code,
          languageToken: language,
          error,
          consoleEntries: consoleTail,
          outputLanguage,
        });
        return NextResponse.json({
          ok: true,
          result: {
            status: result.status,
            ...(result.code !== undefined ? { code: result.code } : {}),
            ...(result.message !== undefined ? { message: result.message } : {}),
          },
        });
      } catch (healError: unknown) {
        return NextResponse.json({
          ok: true,
          result: {
            status: "failed",
            message: healError instanceof Error ? healError.message : String(healError),
          },
        });
      }
    }
    if (action === "select-variant") {
      const sessionId = typeof body.sessionId === "string" && body.sessionId.trim() ? body.sessionId.trim() : null;
      const variantId = String(body.variantId || body.attemptId || "").trim();
      if (!variantId) {
        return NextResponse.json({ ok: false, error: "variantId is required" }, { status: 400 });
      }
      const session = await sessionService.getOrCreate(sessionId);
      const updated = await sessionService.selectAttempt(session.sessionId, variantId);
      return NextResponse.json({
        ok: true,
        result: {
          selectedVariantId: variantId,
          sessionId: session.sessionId,
          session: updated || session,
        },
      });
    }
    if (action === "autofix-a11y") {
      const sessionId = typeof body.sessionId === "string" && body.sessionId.trim() ? body.sessionId.trim() : null;
      const attemptId = typeof body.attemptId === "string" && body.attemptId.trim() ? body.attemptId.trim() : undefined;
      const session = await sessionService.getOrCreate(sessionId);
      const critiqueResult = await critiqueService.critique({
        sessionId: session.sessionId,
        attemptId,
        autoFix: true,
      });
      return NextResponse.json({
        ok: true,
        result: {
          autoFixApplied: critiqueResult.autoFixApplied,
          attemptId: critiqueResult.autoFixAttemptId || critiqueResult.attemptId,
          summary: critiqueResult.summary,
          critiqueResult,
        },
      });
    }
    if (action === "set-design-mode") {
      const sessionId = typeof body.sessionId === "string" && body.sessionId.trim() ? body.sessionId.trim() : null;
      const rawMode = String(body.mode || "draft").trim();
      const mode = rawMode === "review" || rawMode === "publish" ? rawMode : "draft";
      const session = await sessionService.getOrCreate(sessionId);
      const updated = await sessionService.setDesignMode(session.sessionId, mode);
      return NextResponse.json({
        ok: true,
        result: {
          designMode: mode,
          sessionId: session.sessionId,
          session: updated || session,
        },
      });
    }
    if (action === "direct-edit" || action === "edit-text") {
      const sessionId = typeof body.sessionId === "string" && body.sessionId.trim() ? body.sessionId.trim() : null;
      const newText = typeof body.newText === "string" ? body.newText : "";
      const elementId = typeof body.elementId === "string" ? body.elementId : undefined;
      const selector = typeof body.selector === "string" ? body.selector : undefined;
      const session = await sessionService.getOrCreate(sessionId);
      const editResult = await directEditService.editText({
        sessionId: session.sessionId,
        attemptId: typeof body.attemptId === "string" ? body.attemptId : undefined,
        elementId,
        selector,
        newText,
        requestedBy,
      });
      return NextResponse.json({
        ok: true,
        result: editResult,
      });
    }
    if (action === "add-comment-pin" || action === "comment") {
      const sessionId = typeof body.sessionId === "string" && body.sessionId.trim() ? body.sessionId.trim() : null;
      const session = await sessionService.getOrCreate(sessionId);
      const rawPin = body.pin && typeof body.pin === "object" ? (body.pin as Record<string, unknown>) : body;
      const pinId = String(rawPin.id || `pin_${Date.now()}`);
      const bodyText = String(rawPin.body || "").trim();
      if (!bodyText) {
        return NextResponse.json({ ok: false, error: "Comment body is required" }, { status: 400 });
      }
      const xPercent = typeof rawPin.xPercent === "number" ? rawPin.xPercent : 50;
      const yPercent = typeof rawPin.yPercent === "number" ? rawPin.yPercent : 50;
      const author = typeof rawPin.author === "string" && rawPin.author ? rawPin.author : requestedBy;

      const selectionId = `sel_geo_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`;
      let stableId: string | null = null;
      if (typeof rawPin.targetSelector === "string") {
        const match = rawPin.targetSelector.match(/data-zv-(?:node-)?id=["']([^"']+)["']/i);
        if (match && match[1]) {
          stableId = match[1];
        }
      }
      if (!stableId && typeof rawPin.targetComponent === "string" && rawPin.targetComponent.trim()) {
        const comp = rawPin.targetComponent.trim();
        if (!comp.startsWith('<') && !comp.includes(' ') && !comp.includes('>')) {
          stableId = comp;
        }
      }
      const selector = typeof rawPin.targetSelector === "string" && rawPin.targetSelector.trim()
        ? rawPin.targetSelector.trim()
        : (stableId ? `[data-zv-node-id="${stableId}"]` : `geometry(${xPercent}%,${yPercent}%)`);

      selectionBridge.registerSelection({
        id: selectionId,
        attemptId: session.activeAttemptId || "initial",
        round: session.attempts.length > 0 ? session.attempts.length : 1,
        anchor: stableId ? "stable-id" : "geometry",
        selector,
        stableId,
        textQuote: null,
        rect: { x: xPercent, y: yPercent, width: 24, height: 24 },
        tagName: "pin",
        computedStyles: {},
        capturedAt: new Date().toISOString(),
      });

      const comment = await commentService.createComment({
        sessionId: session.sessionId,
        selectionId,
        body: bodyText,
        author,
      });

        const pin = {
        id: pinId,
        number: typeof rawPin.number === "number" ? rawPin.number : 1,
        xPercent,
        yPercent,
        body: bodyText,
        author,
        createdAt: comment.createdAt || new Date().toISOString(),
        status: "open" as const,
        selectionId,
        commentId: comment.id,
        targetSelector: typeof rawPin.targetSelector === "string" ? rawPin.targetSelector : undefined,
        targetComponent: typeof rawPin.targetComponent === "string" ? rawPin.targetComponent : undefined,
        targetFile: typeof rawPin.targetFile === "string" ? rawPin.targetFile : undefined,
      };

      return NextResponse.json({
        ok: true,
        result: { pin, comment, sessionId: session.sessionId },
      });
    }
    if (action === "apply-comment-pin" || action === "apply-pin") {
      let commentId = String(body.commentId || "");
      let comment = commentId ? commentService.getComment(commentId) : null;
      const rawSessionId = typeof body.sessionId === "string" && body.sessionId.trim() ? body.sessionId.trim() : null;
      const sessionId = resolveSessionIdForComment(sessionService, rawSessionId, comment);
      const session = await sessionService.getOrCreate(sessionId);
      const pinId = String(body.pinId || "");
      const instruction = String(body.instruction || body.body || body.note || "").trim();

      if (!comment) {
        const xPercent = typeof body.xPercent === "number" ? body.xPercent : 50;
        const yPercent = typeof body.yPercent === "number" ? body.yPercent : 50;
        let stableId: string | null = null;
        if (typeof body.targetSelector === "string") {
          const match = body.targetSelector.match(/data-zv-(?:node-)?id=["']([^"']+)["']/i);
          if (match && match[1]) {
            stableId = match[1];
          }
        }
        if (!stableId && typeof body.targetComponent === "string" && body.targetComponent.trim()) {
          const comp = body.targetComponent.trim();
          if (!comp.startsWith('<') && !comp.includes(' ') && !comp.includes('>')) {
            stableId = comp;
          }
        }
        const selector = typeof body.targetSelector === "string" && body.targetSelector.trim()
          ? body.targetSelector.trim()
          : (stableId ? `[data-zv-node-id="${stableId}"]` : `geometry(${xPercent}%,${yPercent}%)`);
        const selectionId = `sel_geo_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`;
        selectionBridge.registerSelection({
          id: selectionId,
        attemptId: session.activeAttemptId || "initial",
        round: session.attempts.length > 0 ? session.attempts.length : 1,
          anchor: stableId ? "stable-id" : "geometry",
          selector,
          stableId,
          textQuote: null,
          rect: { x: xPercent, y: yPercent, width: 24, height: 24 },
          tagName: "pin",
          computedStyles: {},
          capturedAt: new Date().toISOString(),
        });

        comment = await commentService.createComment({
          sessionId: session.sessionId,
          selectionId,
          body: instruction || "Apply visual adjustment",
          author: requestedBy,
        });
        commentId = comment.id;
      } else {
        const existingSelection = selectionBridge.getSelection(comment.selectionId);
        if (existingSelection && !existingSelection.stableId) {
          let updatedStableId: string | null = null;
          if (typeof body.targetSelector === "string") {
            const match = body.targetSelector.match(/data-zv-(?:node-)?id=["']([^"']+)["']/i);
            if (match && match[1]) {
              updatedStableId = match[1];
            }
          }
          if (!updatedStableId && typeof body.targetComponent === "string" && body.targetComponent.trim()) {
            const comp = body.targetComponent.trim();
            if (!comp.startsWith('<') && !comp.includes(' ') && !comp.includes('>')) {
              updatedStableId = comp;
            }
          }
          if (updatedStableId) {
            selectionBridge.registerSelection({
              ...existingSelection,
              stableId: updatedStableId,
              anchor: "stable-id",
              selector: typeof body.targetSelector === "string" && body.targetSelector.trim()
                ? body.targetSelector.trim()
                : `[data-zv-node-id="${updatedStableId}"]`,
            });
          }
        }
      }

      const refinementResult = await commentService.applyCommentRefinement({
        sessionId: session.sessionId,
        commentId: comment.id,
        instruction: instruction || comment.body,
        author: requestedBy,
      });

      return NextResponse.json({
        ok: true,
        result: {
          pinId,
          commentId: comment.id,
          status: "applied",
          diffHash: refinementResult.diffHash,
          diffSummary: refinementResult.summary,
          modifiedFile: refinementResult.modifiedFile,
          previousAttemptId: refinementResult.previousAttemptId,
          newAttemptId: refinementResult.newAttemptId,
          sessionId: session.sessionId,
          refinementResult,
        },
      });
    }
    if (action === "revert-comment-pin" || action === "revert-pin") {
      let commentId = String(body.commentId || "");
      let comment = commentId ? commentService.getComment(commentId) : null;
      const rawSessionId = typeof body.sessionId === "string" && body.sessionId.trim() ? body.sessionId.trim() : null;
      const sessionId = resolveSessionIdForComment(sessionService, rawSessionId, comment);
      const session = await sessionService.getOrCreate(sessionId);
      const pinId = String(body.pinId || "");

      if (!commentId && !comment) {
        const sessionAttemptIds = new Set(session.attempts.map((attempt) => attempt.id));
        const sessionComments = commentService
          .listComments()
          .filter((c) => sessionAttemptIds.has(c.attemptId));
        if (sessionComments.length > 0) {
          comment = sessionComments[sessionComments.length - 1]!;
          commentId = comment.id;
        }
      }

      const targetCommentId = commentId || (comment ? comment.id : "");
      const revertResult = await commentService.revertCommentRefinement(targetCommentId, session.sessionId);
      return NextResponse.json({
        ok: true,
        result: {
          pinId,
          commentId: targetCommentId,
          status: "reverted",
          sessionId: session.sessionId,
          revertResult,
        },
      });
    }
    if (action === "remove-comment-pin" || action === "dismiss-comment") {
      const commentId = String(body.commentId || body.pinId || "").trim();
      const sessionId = typeof body.sessionId === "string" && body.sessionId.trim() ? body.sessionId.trim() : null;
      const session = await sessionService.getOrCreate(sessionId);
      if (commentId) {
        await commentService.dismissComment(commentId);
      }
      return NextResponse.json({
        ok: true,
        result: { dismissedId: commentId, sessionId: session.sessionId },
      });
    }
    if (action === "list-comments") {
      const sessionId = typeof body.sessionId === "string" && body.sessionId.trim() ? body.sessionId.trim() : null;
      const session = await sessionService.getOrCreate(sessionId);
      const comments = commentService.listComments();
      return NextResponse.json({
        ok: true,
        result: { comments, sessionId: session.sessionId },
      });
    }
    return NextResponse.json({ ok: false, error: "unsupported canvas action" }, { status: 400 });
  } catch (error: unknown) {
    return NextResponse.json({ ok: false, error: error instanceof Error ? error.message : String(error) }, { status: 400 });
  }
}
