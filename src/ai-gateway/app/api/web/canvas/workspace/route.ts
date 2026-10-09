import { NextResponse } from "next/server";
import { CanvasWorkspaceService } from "../../../../../../services/CanvasWorkspaceService.js";
import { ZavorthSandboxActionService } from "../../../../../../services/ZavorthSandboxActionService.js";
import { SandboxExecutionService } from "../../../../../../services/SandboxExecutionService.js";
import { getRuntimeEngineApiState } from "../../../../../../services/RuntimeEngineApiStateService.js";
import { DesignCritiqueService } from "../../../../../../services/design/DesignCritiqueService.js";
import { DesignDirectEditService } from "../../../../../../services/design/DesignDirectEditService.js";
import { isUnsafeCrossSiteMutation, readJsonBody } from "../../runtime-engine-state";

export const runtime = "nodejs";

const workspace = new CanvasWorkspaceService();
const sandbox = new ZavorthSandboxActionService();
const sandboxExecutor = new SandboxExecutionService();

function getCanvasServices() {
  const apiState = getRuntimeEngineApiState();
  const sessionService = apiState.canvasSessions;
  const critiqueService = new DesignCritiqueService({ sessionService });
  const directEditService = new DesignDirectEditService({ sessionService });
  return { sessionService, critiqueService, directEditService };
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
  const { sessionService, critiqueService, directEditService } = getCanvasServices();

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
    return NextResponse.json({ ok: false, error: "unsupported canvas action" }, { status: 400 });
  } catch (error: unknown) {
    return NextResponse.json({ ok: false, error: error instanceof Error ? error.message : String(error) }, { status: 400 });
  }
}
