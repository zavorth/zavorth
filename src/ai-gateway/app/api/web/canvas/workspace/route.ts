import { NextResponse } from "next/server";
import { CanvasWorkspaceService } from "../../../../../../domain/workspace/application/CanvasWorkspaceService.js";
import { ZavorthSandboxActionService } from "../../../../../../domain/security/application/ZavorthSandboxActionService.js";
import { SandboxExecutionService } from "../../../../../../domain/execution/application/SandboxExecutionService.js";
import { getRuntimeEngineApiState } from "../../../../../../domain/gateway/application/RuntimeEngineApiStateService.js";
import { DesignCritiqueService } from "../../../../../../domain/surface/design/DesignCritiqueService.js";
import { DesignDirectEditService } from "../../../../../../domain/surface/design/DesignDirectEditService.js";
import {
  DesignCommentService,
  getDefaultDesignCommentService,
} from "../../../../../../domain/surface/design/DesignCommentService.js";
import {
  DesignSelectionBridge,
  getDefaultDesignSelectionBridge,
} from "../../../../../../domain/surface/design/DesignSelectionBridge.js";
import { LlmCanvasCodeRepairAdapter } from "../../../../../../domain/surface/canvas/infrastructure/adapters/LlmCanvasCodeRepairAdapter.js";
import {
  requestEditorCodeHeal,
  type ICanvasCodeRepairPort,
} from "../../../../../../domain/surface/canvas/application/services/CanvasEditorCodeHealService.js";
import { LlmRuntimeService } from "../../../../../../domain/providers/infrastructure/llm/LlmRuntimeService.js";
import {
  DESIGN_CONNECTION_CARD_TRANSLATABLE_ENTRIES,
  isDesignConnectionCardLocale,
  resolveDesignConnectionCardStrings,
} from "../../../../../../domain/ecosystem/application/contracts/DesignConnectionCardLocaleCatalog.js";
import type {
  CanvasConsoleEntry,
  CanvasRuntimeError,
} from "../../../../../../domain/surface/canvas/infrastructure/telemetry/CanvasRuntimeTelemetryBridge.js";
import {
  CanvasDynamicLocaleService,
  LlmCanvasLocaleTranslationAdapter,
  type CanvasGenerationRequest,
  type CanvasLocaleResolutionSource,
} from "../../../../../../domain/surface/canvas/index.js";
import { resolveCanvasLocaleFromCatalog } from "../../../../../../domain/surface/canvas/presentation/canvasLocaleCatalog.js";
import type {
  CanvasGenerationStreamEvent,
  ICanvasGenerationStreamPort,
} from "../../../../../../domain/surface/canvas/application/services/CanvasStreamingGenerationService.js";
import { LlmCanvasGenerationStreamAdapter } from "../../../../../../domain/surface/canvas/infrastructure/adapters/LlmCanvasGenerationStreamAdapter.js";
import { getCanvasTelemetrySink } from "../../../../../../domain/surface/canvas/CanvasTelemetrySinkService.js";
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

/**
 * Maps the dynamic locale service's resolution source onto the route's
 * public source vocabulary: the service distinguishes in-memory and
 * on-disk caches, while route consumers only need the cached-vs-origin
 * distinction ('catalog' | 'cache' | 'translated' | 'fallback').
 */
function toRouteLocaleSource(
  source: CanvasLocaleResolutionSource,
): "catalog" | "cache" | "translated" | "fallback" {
  if (source === "catalog") return "catalog";
  if (source === "translated") return "translated";
  if (source === "fallback") return "fallback";
  return "cache";
}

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
    const getAction = url.searchParams.get("action");
    if (getAction === "telemetry-recurrences") {
      const rawThreshold = Number(url.searchParams.get("threshold") || 2);
      const threshold = Number.isFinite(rawThreshold) && rawThreshold >= 1 ? rawThreshold : 2;
      const recurrences = getCanvasTelemetrySink().recurrences(threshold);
      return NextResponse.json({ ok: true, result: { recurrences } });
    }
    if (getAction === "latest-visual-artifact") {
      const services = getCanvasServices();
      const session = await services.sessionService.getOrCreate(url.searchParams.get("sessionId"));
      const artifact = services.sessionService.getLatestVisualArtifact(session.sessionId);
      return NextResponse.json({ ok: true, result: { artifact } });
    }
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
      // A pin's author is a display hint; the acting principal stays the
      // route-level `requestedBy`, which this surface still derives from the
      // request body (canvas is not one of the Phase 4 boundary routes).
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
      const comments = commentService.listComments(
        session ? { sessionId: session.sessionId } : undefined,
      );
      return NextResponse.json({
        ok: true,
        result: { comments, sessionId: session.sessionId },
      });
    }
    if (action === "update-document") {
      const sessionId = typeof body.sessionId === "string" && body.sessionId.trim() ? body.sessionId.trim() : null;
      const code = typeof body.code === "string" ? body.code : "";
      const language = typeof body.language === "string" && body.language.trim() ? body.language.trim() : undefined;
      if (!code.trim()) {
        return NextResponse.json(
          { ok: false, error: "update-document requires a non-empty code string" },
          { status: 400 },
        );
      }
      const session = await sessionService.getOrCreate(sessionId);
      // Persists the edited code through the canonical canvas session
      // store (CanvasSessionService's JSON-disk persistSession path).
      const updated = await sessionService.updateActiveAttemptContent(session.sessionId, {
        code,
        ...(language ? { language } : {}),
      });
      if (!updated) {
        return NextResponse.json(
          { ok: false, error: "canvas session has no active attempt to update" },
          { status: 400 },
        );
      }
      return NextResponse.json({
        ok: true,
        result: { status: "saved", sessionId: updated.sessionId, updatedAt: updated.updatedAt },
      });
    }
    if (action === "resolve-locale") {
      const locale = typeof body.locale === "string" ? body.locale.trim() : "";
      if (!locale) {
        return NextResponse.json(
          { ok: false, error: "resolve-locale requires a non-empty BCP-47 locale string" },
          { status: 400 },
        );
      }
      try {
        // Mirrors the canvas heal mount: LlmRuntimeService structurally
        // satisfies the canvas LlmChatClient port. The dynamic locale
        // service degrades LLM failures to the EN fallback internally —
        // only dependency construction can reach the catch below.
        const service = new CanvasDynamicLocaleService({
          translationPort: new LlmCanvasLocaleTranslationAdapter({ client: new LlmRuntimeService() }),
        });
        const resolved = await service.resolve(locale);
        return NextResponse.json({
          ok: true,
          result: {
            locale,
            strings: resolved.strings,
            source: toRouteLocaleSource(resolved.source),
          },
        });
      } catch {
        return NextResponse.json({
          ok: true,
          result: {
            locale,
            strings: resolveCanvasLocaleFromCatalog("en"),
            source: "fallback",
          },
        });
      }
    }
    if (action === "resolve-connection-card-strings") {
      const locale = typeof body.locale === "string" ? body.locale.trim() : "";
      if (!locale) {
        return NextResponse.json(
          { ok: false, error: "resolve-connection-card-strings requires a non-empty BCP-47 locale string" },
          { status: 400 },
        );
      }
      // The house's 37 answer straight from the static catalog — no model
      // call, no network beyond this route.
      if (isDesignConnectionCardLocale(locale)) {
        return NextResponse.json({
          ok: true,
          result: { locale, strings: resolveDesignConnectionCardStrings(locale), source: "catalog" },
        });
      }
      try {
        // A locale beyond the 37 rides the same generic entries-based
        // translation port the canvas locale path uses. The adapter never
        // throws; a refusal or a failed transport keeps the EN entry.
        const adapter = new LlmCanvasLocaleTranslationAdapter({ client: new LlmRuntimeService() });
        const translated = await adapter.translate({
          targetLocale: locale,
          entries: DESIGN_CONNECTION_CARD_TRANSLATABLE_ENTRIES,
        });
        if (translated.status === "ready" && translated.translations) {
          const en = resolveDesignConnectionCardStrings("en");
          return NextResponse.json({
            ok: true,
            result: {
              locale,
              strings: {
                connect: translated.translations.connect ?? en.connect,
                connecting: translated.translations.connecting ?? en.connecting,
                connected: translated.translations.connected ?? en.connected,
                disconnect: translated.translations.disconnect ?? en.disconnect,
                tokenPlaceholder: translated.translations.tokenPlaceholder ?? en.tokenPlaceholder,
                tokenHelp: translated.translations.tokenHelp ?? en.tokenHelp,
              },
              source: "translated",
            },
          });
        }
        return NextResponse.json({
          ok: true,
          result: { locale, strings: resolveDesignConnectionCardStrings("en"), source: "fallback" },
        });
      } catch {
        return NextResponse.json({
          ok: true,
          result: { locale, strings: resolveDesignConnectionCardStrings("en"), source: "fallback" },
        });
      }
    }
    if (action === "generate-stream") {
      const prompt = typeof body.prompt === "string" ? body.prompt.trim() : "";
      if (!prompt) {
        return NextResponse.json(
          { ok: false, error: "generate-stream requires a non-empty prompt" },
          { status: 400 },
        );
      }
      const context: Record<string, unknown> = {};
      if (body.context && typeof body.context === "object" && !Array.isArray(body.context)) {
        Object.assign(context, body.context as Record<string, unknown>);
      }
      const outputLanguage = typeof body.outputLanguage === "string" ? body.outputLanguage.trim() : "";
      if (outputLanguage) {
        context.outputLanguage = outputLanguage;
      }
      const request: CanvasGenerationRequest =
        Object.keys(context).length > 0 ? { prompt, context } : { prompt };

      const encoder = new TextEncoder();
      const stream = new ReadableStream<Uint8Array>({
        async start(controller) {
          try {
            // Mirrors the canvas heal mount: LlmRuntimeService structurally
            // satisfies the canvas LlmChatClient port (and feature-detects
            // the native streamChat API inside the adapter). Construction
            // stays inside the stream so any dependency failure degrades
            // to a single SSE error event instead of a 5xx.
            const port: ICanvasGenerationStreamPort = new LlmCanvasGenerationStreamAdapter({
              client: new LlmRuntimeService(),
            });
            for await (const event of port.streamGeneration(request)) {
              controller.enqueue(encoder.encode(`data: ${JSON.stringify(event)}\n\n`));
              if (event.type === "done" || event.type === "error") break;
            }
          } catch (error: unknown) {
            const message = error instanceof Error ? error.message : String(error);
            const failureEvent: CanvasGenerationStreamEvent = {
              type: "error",
              message: `canvas generation stream unavailable: ${message}`,
            };
            controller.enqueue(encoder.encode(`data: ${JSON.stringify(failureEvent)}\n\n`));
          } finally {
            controller.close();
          }
        },
      });
      return new Response(stream, {
        headers: {
          "Content-Type": "text/event-stream; charset=utf-8",
          "Cache-Control": "no-cache, no-transform",
          Connection: "keep-alive",
        },
      });
    }
    if (action === "ingest-telemetry") {
      const entries = Array.isArray(body.entries) ? (body.entries as CanvasConsoleEntry[]) : null;
      if (!entries) {
        return NextResponse.json(
          { ok: false, error: "ingest-telemetry requires an entries array" },
          { status: 400 },
        );
      }
      const accepted = getCanvasTelemetrySink().ingest(entries);
      return NextResponse.json({ ok: true, result: { accepted } });
    }
    return NextResponse.json({ ok: false, error: "unsupported canvas action" }, { status: 400 });
  } catch (error: unknown) {
    return NextResponse.json({ ok: false, error: error instanceof Error ? error.message : String(error) }, { status: 400 });
  }
}
