'use client';

import { useEffect, useState, useMemo, useCallback } from 'react';
import {
  ZavorthControlCanvasPanel,
  type CanvasPanelProps,
  type CanvasWorkspaceSnapshot,
  type CanvasVariantItem,
  type CanvasCritiqueReport,
  type CanvasInspectedElement,
  type CanvasDesignPin,
} from './ZavorthControlCanvasPanel.js';
import { CanvasCollabClient } from '../collab/CanvasCollabClient.js';
import type { RemoteOperatorCursorState } from './RemoteOperatorCursor.js';
import type { ZavorthGhostCursorState } from './ZavorthGhostCursor.js';
import { useCanvasDynamicLocale } from './useCanvasDynamicLocale.js';
import {
  CanvasRuntimeTelemetryBridge,
} from '../../../../../../domain/surface/canvas/infrastructure/telemetry/CanvasRuntimeTelemetryBridge.js';
import type {
  CanvasTelemetryEventTargetLike,
} from '../../../../../../domain/surface/canvas/infrastructure/telemetry/CanvasRuntimeTelemetryBridge.js';
import { CanvasStudioWorkspace } from '../../../../../../domain/surface/canvas/presentation/CanvasStudioWorkspace.js';
import type { ICanvasGenerationProviderPort } from '../../../../../../domain/surface/canvas/domain/ICanvasGenerationProviderPort.js';
import type { CanvasGenerationRequest } from '../../../../../../domain/surface/canvas/domain/ICanvasGenerationProviderPort.js';

type CanvasWorkspaceClientProps = {
  panelProps?: CanvasPanelProps;
  /**
   * L1: externally-provided telemetry bridge (single shared inbox). When
   * absent, the client creates and owns one. Mounting shells forward
   * `canvasRuntimeBridge` here.
   */
  runtimeBridge?: CanvasRuntimeTelemetryBridge;
  /**
   * D4: WebSocket endpoint for the canvas collaboration channel. Falls
   * back to NEXT_PUBLIC_CANVAS_COLLAB_WS_URL, then to null (the collab
   * client stays local-only/in-memory — the current default behavior).
   */
  collabWsUrl?: string;
};

function isSnapshot(value: unknown): value is CanvasWorkspaceSnapshot {
  if (!value || typeof value !== 'object') return false;
  const record = value as Record<string, unknown>;
  return Array.isArray(record.entities) && typeof record.generatedAt === 'string' && typeof record.workspaceRoot === 'string';
}

function asRecord(value: unknown): Record<string, unknown> {
  return value && typeof value === 'object' && !Array.isArray(value) ? (value as Record<string, unknown>) : {};
}

export function CanvasWorkspaceClient({ panelProps = {}, runtimeBridge, collabWsUrl }: CanvasWorkspaceClientProps) {
  const [snapshot, setSnapshot] = useState<CanvasWorkspaceSnapshot | null>(panelProps.snapshot || null);
  const [status, setStatus] = useState<'loading' | 'ready' | 'error'>('loading');
  const [sandboxStatus, setSandboxStatus] = useState('not previewed');
  const [designMode, setDesignMode] = useState<'draft' | 'review' | 'publish'>(panelProps.designMode || 'draft');
  const [selectedVariantId, setSelectedVariantId] = useState<string | null>(panelProps.activeVariantId || null);
  const [critiqueState, setCritiqueState] = useState<CanvasCritiqueReport | null>(panelProps.critique || null);
  const [localInspectedElement, setLocalInspectedElement] = useState<CanvasInspectedElement | null>(panelProps.inspectedElement || null);
  const [pins, setPins] = useState<CanvasDesignPin[]>(panelProps.pins || []);
  const [isCommentMode, setIsCommentMode] = useState<boolean>(panelProps.isCommentMode || false);
  const [collabClient, setCollabClient] = useState<CanvasCollabClient | null>(null);
  const [agentGhostCursor, setAgentGhostCursor] = useState<ZavorthGhostCursorState | null>(null);
  const [remoteHumanCursors, setRemoteHumanCursors] = useState<RemoteOperatorCursorState[]>([]);
  const [viewMode, setViewMode] = useState<'entities' | 'document'>('entities');

  /**
   * L1: runtime telemetry bridge — created once per component lifetime and
   * attached to the host window so every preview iframe (srcDoc or served)
   * streaming postMessage telemetry lands in one shared inbox.
   */
  const telemetryBridge = useMemo(
    () => runtimeBridge ?? new CanvasRuntimeTelemetryBridge(),
    [runtimeBridge],
  );

  /**
   * G9.4 + D4 + L9: resolved canvas locale strings (pills, fallback canvas,
   * studio workspace) — a single resolution shared by every canvas surface
   * rendered below. The session language is the explicit surface locale;
   * when the surface declares none, the BROWSER language is the session
   * language (organic detection — out-of-catalog tags then resolve through
   * the governed resolve-locale action). Static catalog locales resolve
   * synchronously; everything else is fail-closed onto the static fallback.
   */
  const sessionLocale =
    panelProps.locale
    || (typeof navigator !== 'undefined'
      ? (navigator.languages?.[0] ?? navigator.language)
      : undefined);
  const canvasLocale = useCanvasDynamicLocale(sessionLocale).strings;

  useEffect(() => {
    if (typeof window === 'undefined') return undefined;
    telemetryBridge.attach(window as unknown as CanvasTelemetryEventTargetLike);
    return () => telemetryBridge.detach();
  }, [telemetryBridge]);

  /**
   * G8: compound generation provider — tries the gateway route first
   * (POST /api/canvas/generate), gracefully falls back to a local mock
   * canvas when the gateway is offline or still building.
   */
  const studioProvider: ICanvasGenerationProviderPort = useMemo(() => ({
    async generateCanvasPayload(request: CanvasGenerationRequest) {
      try {
        const response = await fetch('/api/web/canvas/generate', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ prompt: request.prompt, context: request.context }),
        });
        if (!response.ok) throw new Error(`HTTP ${response.status}`);
        const body = (await response.json()) as Record<string, unknown>;
        if (body.ok === false) throw new Error(String(body.error || 'generation failed'));
        return body.canvas;
      } catch {
        return {
          canvasId: `canvas-local-${Date.now().toString(36)}`,
          title: request.prompt.slice(0, 60),
          nodes: [
            {
              id: 'local-container',
              type: 'container' as const,
              title: canvasLocale.gatewayOfflineCanvasTitle,
              layout: 'stack' as const,
              children: [
                {
                  id: 'local-card',
                  type: 'card' as const,
                  title: canvasLocale.gatewayOfflineCanvasCardTitle,
                  body: canvasLocale.gatewayOfflineCanvasBody,
                },
              ],
            },
          ],
        };
      }
    },
  }), [canvasLocale]);

  const currentUser = panelProps.currentUser || 'operator';

  useEffect(() => {
    const sessionId = panelProps.activeSessionId || 'default-session';
    const client = new CanvasCollabClient({
      sessionId,
      actorId: currentUser,
      displayName: currentUser,
      role: 'operator',
      // D4: explicit endpoint > build-time env > null (local-only
      // in-memory collab — the pre-existing fallback behavior).
      wsUrl: collabWsUrl ?? process.env.NEXT_PUBLIC_CANVAS_COLLAB_WS_URL ?? null,
    });
    setCollabClient(client);

    const unsubscribe = client.subscribe(({ agentGhostCursor: ghost, remoteHumanCursors: remotes }) => {
      setAgentGhostCursor(ghost);
      setRemoteHumanCursors([...remotes]);
    });

    return () => {
      unsubscribe();
      client.destroy();
    };
  }, [panelProps.activeSessionId, currentUser, collabWsUrl]);

  useEffect(() => {
    if (!collabClient) return;
    if (localInspectedElement) {
      collabClient.updateSelection(
        { nodeId: localInspectedElement.stableId || localInspectedElement.selector },
        localInspectedElement.dimensions
          ? {
              x: localInspectedElement.dimensions.x ?? 0,
              y: localInspectedElement.dimensions.y ?? 0,
              width: localInspectedElement.dimensions.width,
              height: localInspectedElement.dimensions.height,
            }
          : undefined,
      );
    } else {
      collabClient.updateSelection(null);
    }
  }, [collabClient, localInspectedElement]);

  useEffect(() => {
    if (typeof window === 'undefined') return;
    const iframes = document.querySelectorAll<HTMLIFrameElement>('iframe');
    iframes.forEach((iframe) => {
      try {
        iframe.contentWindow?.postMessage(
          {
            type: 'zavorth:collab:remote-cursors',
            cursors: remoteHumanCursors,
          },
          '*',
        );
      } catch {
        // Cross-origin safe
      }
    });
  }, [remoteHumanCursors]);

  useEffect(() => {
    if (typeof window === 'undefined') return;
    const handleSelectionMessage = (e: MessageEvent) => {
      if (e.data && typeof e.data === 'object' && e.data.type === 'zavorth:design:selection' && e.data.selection) {
        const s = e.data.selection as {
          selector?: string;
          stableId?: string;
          tagName?: string;
          boundingBox?: { width: number; height: number; x?: number; y?: number };
          computedStyles?: Record<string, string>;
        };
        setLocalInspectedElement({
          selector: s.selector || '',
          stableId: s.stableId,
          tag: s.tagName,
          dimensions: s.boundingBox,
          styles: s.computedStyles || {},
        });
      }
    };
    window.addEventListener('message', handleSelectionMessage);
    return () => window.removeEventListener('message', handleSelectionMessage);
  }, []);

  const refresh = async () => {
    setStatus('loading');
    try {
      const response = await fetch('/api/web/canvas/workspace?limit=24', { headers: { Accept: 'application/json' } });
      const payload = (await response.json()) as { snapshot?: unknown; error?: string };
      if (!response.ok || !isSnapshot(payload.snapshot)) {
        throw new Error(payload.error || 'Canvas workspace snapshot unavailable.');
      }
      setSnapshot(payload.snapshot);
      setStatus('ready');
    } catch (error: unknown) {
      setStatus('error');
    }
  };

  useEffect(() => {
    void refresh();
  }, []);

  const mutate = async (action: string, body: Record<string, unknown>) => {
    const response = await fetch('/api/web/canvas/workspace', {
      method: 'POST',
      headers: { Accept: 'application/json', 'Content-Type': 'application/json' },
      body: JSON.stringify({ action, requestedBy: currentUser, ...body }),
    });
    const payload = (await response.json()) as { ok?: boolean; result?: { snapshot?: unknown }; error?: string };
    if (!response.ok || payload.ok !== true) {
      throw new Error(payload.error || 'Canvas mutation failed.');
    }
    if (isSnapshot(payload.result?.snapshot)) {
      setSnapshot(payload.result.snapshot);
    } else {
      await refresh();
    }
  };

  const handleSelectVariant = async (variantId: string) => {
    setSelectedVariantId(variantId);
    panelProps.onSelectVariant?.(variantId);
    try {
      await mutate('select-variant', { variantId });
    } catch (error: unknown) {
      console.warn('[CanvasWorkspaceClient] select-variant mutation failed', { variantId, error: error instanceof Error ? error.message : String(error) });
    }
  };

  const handleAutoFixA11y = async () => {
    setCritiqueState((prev) =>
      prev
        ? { ...prev, autoFixApplied: true, score: Math.min(100, (prev.score || 85) + 10) }
        : { score: 98, autoFixApplied: true, issues: [] },
    );
    panelProps.onAutoFixA11y?.();
    try {
      await mutate('autofix-a11y', {});
    } catch (error: unknown) {
      console.warn('[CanvasWorkspaceClient] autofix-a11y mutation failed', { error: error instanceof Error ? error.message : String(error) });
    }
  };

  const handleDesignModeChange = async (mode: 'draft' | 'review' | 'publish') => {
    setDesignMode(mode);
    panelProps.onDesignModeChange?.(mode);
    try {
      await mutate('set-design-mode', { mode });
    } catch (error: unknown) {
      console.warn('[CanvasWorkspaceClient] set-design-mode mutation failed', { mode, error: error instanceof Error ? error.message : String(error) });
    }
  };

  useEffect(() => {
    let isMounted = true;
    const fetchComments = async () => {
      try {
        const response = await fetch('/api/web/canvas/workspace', {
          method: 'POST',
          headers: { Accept: 'application/json', 'Content-Type': 'application/json' },
          body: JSON.stringify({ action: 'list-comments', sessionId: panelProps.activeSessionId }),
        });
        const payload = (await response.json()) as { ok?: boolean; result?: { comments?: unknown[] } };
        if (isMounted && payload.ok && Array.isArray(payload.result?.comments)) {
          const loadedPins: CanvasDesignPin[] = (payload.result.comments as Array<Record<string, unknown>>).map((c, i) => ({
            id: String(c.id || `pin_${i}`),
            number: i + 1,
            xPercent: typeof c.xPercent === 'number' ? c.xPercent : 50,
            yPercent: typeof c.yPercent === 'number' ? c.yPercent : 30 + ((i * 12) % 40),
            body: String(c.body || ''),
            author: String(c.author || 'Operator'),
            createdAt: String(c.createdAt || new Date().toISOString()),
            status: 'open',
            selectionId: typeof c.selectionId === 'string' ? c.selectionId : undefined,
            commentId: String(c.id || ''),
          }));
          if (loadedPins.length > 0 && pins.length === 0) {
            setPins(loadedPins);
          }
        }
      } catch (err: unknown) {
        console.warn('[CanvasWorkspaceClient] Failed to fetch comments', err);
      }
    };
    void fetchComments();
    return () => {
      isMounted = false;
    };
  }, [panelProps.activeSessionId]);

  const handleAddPin = async (pin: CanvasDesignPin) => {
    setPins((prev) => [...prev, pin]);
    panelProps.onCommitMicroInput?.(pin);
    panelProps.onAddPin?.(pin);
    try {
      await mutate('add-comment-pin', { pin, sessionId: panelProps.activeSessionId, autoSync: true });
    } catch (error: unknown) {
      console.warn('[CanvasWorkspaceClient] add-comment-pin mutation failed', error);
    }
  };

  const handleDeletePin = async (pinId: string) => {
    setPins((prev) => prev.filter((p) => p.id !== pinId));
    panelProps.onDeletePin?.(pinId);
    try {
      await mutate('remove-comment-pin', { pinId, sessionId: panelProps.activeSessionId });
    } catch (error: unknown) {
      console.warn('[CanvasWorkspaceClient] remove-comment-pin mutation failed', error);
    }
  };

  const handleApplyPin = async (pinId: string) => {
    setPins((prev) =>
      prev.map((p) => (p.id === pinId ? { ...p, status: 'applying' as const } : p)),
    );
    const pin = pins.find((p) => p.id === pinId);
    setAgentGhostCursor({
      visible: true,
      x: ((pin?.xPercent ?? 50) / 100) * 800,
      y: ((pin?.yPercent ?? 40) / 100) * 600,
      targetX: ((pin?.xPercent ?? 50) / 100) * 800,
      targetY: ((pin?.yPercent ?? 40) / 100) * 600,
      operatorLabel: 'ZAVORTH',
      action: 'resolving-node',
      targetElementId: pin?.targetComponent || pin?.targetSelector || undefined,
    });
    try {
      setAgentGhostCursor((prev) => (prev ? { ...prev, action: 'calculating-mutation' } : null));
      const response = await fetch('/api/web/canvas/workspace', {
        method: 'POST',
        headers: { Accept: 'application/json', 'Content-Type': 'application/json' },
        body: JSON.stringify({
          action: 'apply-comment-pin',
          sessionId: panelProps.activeSessionId,
          requestedBy: currentUser,
          pinId,
          commentId: pin?.commentId,
          instruction: pin?.body,
          targetSelector: pin?.targetSelector,
          targetComponent: pin?.targetComponent,
          targetFile: pin?.targetFile,
          xPercent: pin?.xPercent,
          yPercent: pin?.yPercent,
        }),
      });
      const data = (await response.json()) as {
        ok?: boolean;
        result?: {
          diffHash?: string;
          diffSummary?: string;
          newAttemptId?: string;
          previousAttemptId?: string;
        };
        error?: string;
      };
      if (!response.ok || !data.ok) {
        throw new Error(data.error || 'Failed to apply pin mutation');
      }
      setPins((prev) =>
        prev.map((p) =>
          p.id === pinId
            ? {
                ...p,
                status: 'applied' as const,
                diffHash: data.result?.diffHash,
                diffSummary: data.result?.diffSummary,
                resultingAttemptId: data.result?.newAttemptId,
                previousAttemptId: data.result?.previousAttemptId,
              }
            : p,
        ),
      );
      setAgentGhostCursor((prev) =>
        prev
          ? {
              ...prev,
              action: 'idle',
              diffHash: data.result?.diffHash,
              previousAttemptId: data.result?.previousAttemptId,
            }
          : null,
      );
      if (typeof window !== 'undefined') {
        const targetNodeId = pin?.targetComponent || pin?.targetSelector;
        const iframes = document.querySelectorAll<HTMLIFrameElement>('iframe');
        iframes.forEach((iframe) => {
          try {
            iframe.contentWindow?.postMessage(
              {
                type: 'CANVAS_PATCH_NODE',
                payload: {
                  nodeId: targetNodeId,
                  content: pin?.body,
                  action: 'replace',
                },
              },
              '*',
            );
          } catch {
            // Cross-origin safe
          }
        });
      }
      await refresh();
      panelProps.onApplyPin?.(pinId);
    } catch (error: unknown) {
      console.warn('[CanvasWorkspaceClient] apply-comment-pin mutation failed', error);
      setPins((prev) =>
        prev.map((p) => (p.id === pinId ? { ...p, status: 'open' as const } : p)),
      );
      setAgentGhostCursor(null);
    }
  };

  const handleRevertPin = async (pinId: string) => {
    setPins((prev) =>
      prev.map((p) => (p.id === pinId ? { ...p, status: 'applying' as const } : p)),
    );
    const pin = pins.find((p) => p.id === pinId);
    try {
      const response = await fetch('/api/web/canvas/workspace', {
        method: 'POST',
        headers: { Accept: 'application/json', 'Content-Type': 'application/json' },
        body: JSON.stringify({
          action: 'revert-comment-pin',
          sessionId: panelProps.activeSessionId,
          requestedBy: currentUser,
          pinId,
          commentId: pin?.commentId,
        }),
      });
      const data = (await response.json()) as { ok?: boolean; error?: string };
      if (!response.ok || !data.ok) {
        throw new Error(data.error || 'Failed to revert pin mutation');
      }
      setPins((prev) =>
        prev.map((p) => (p.id === pinId ? { ...p, status: 'reverted' as const } : p)),
      );
      setAgentGhostCursor(null);
      if (typeof window !== 'undefined') {
        const targetNodeId = pin?.targetComponent || pin?.targetSelector;
        const iframes = document.querySelectorAll<HTMLIFrameElement>('iframe');
        iframes.forEach((iframe) => {
          try {
            iframe.contentWindow?.postMessage(
              {
                type: 'CANVAS_PATCH_NODE',
                payload: {
                  nodeId: targetNodeId,
                  action: 'replace',
                },
              },
              '*',
            );
          } catch {
            // Cross-origin safe
          }
        });
      }
      await refresh();
      panelProps.onRevertPin?.(pinId);
    } catch (error: unknown) {
      console.warn('[CanvasWorkspaceClient] revert-comment-pin mutation failed', error);
      setPins((prev) =>
        prev.map((p) => (p.id === pinId ? { ...p, status: 'applied' as const } : p)),
      );
    }
  };

  const snapshotMeta = asRecord((snapshot as Record<string, unknown> | null)?.metadata);
  const studioMeta = asRecord(snapshotMeta.studio || (snapshot as Record<string, unknown> | null)?.summary);

  const rawVariants =
    panelProps.variants ?? (Array.isArray(studioMeta.variants) ? (studioMeta.variants as CanvasVariantItem[]) : undefined);
  const rawTokens =
    panelProps.tokens ??
    (typeof studioMeta.tokens === 'object' && studioMeta.tokens !== null
      ? (studioMeta.tokens as Record<string, string>)
      : undefined);
  const rawInspectedElement =
    localInspectedElement ??
    panelProps.inspectedElement ??
    (typeof studioMeta.inspectedElement === 'object' && studioMeta.inspectedElement !== null
      ? (studioMeta.inspectedElement as CanvasInspectedElement)
      : undefined);
  const activeVariantId =
    selectedVariantId ??
    panelProps.activeVariantId ??
    (typeof studioMeta.activeVariantId === 'string' ? studioMeta.activeVariantId : undefined);
  const critique =
    critiqueState ??
    panelProps.critique ??
    (typeof studioMeta.critique === 'object' && studioMeta.critique !== null
      ? (studioMeta.critique as CanvasCritiqueReport)
      : undefined);

  const artifacts = (Array.isArray(snapshot?.attachments) ? snapshot.attachments : []).map((value) => {
    const attachment = asRecord(value);
    return {
      id: String(attachment.id || ''),
      title: String(attachment.title || ''),
      kind: String(attachment.kind || ''),
      status: String(attachment.status || ''),
      ref: String(attachment.ref || ''),
    };
  });

  const logs = (Array.isArray(snapshot?.history) ? snapshot.history : []).map((value) => {
    const event = asRecord(value);
    const eventName = typeof event.event === 'string' ? event.event : '';
    return {
      id: String(event.id || ''),
      timestamp: typeof event.at === 'number' || typeof event.at === 'string' ? event.at : '',
      level: eventName.includes('blocked') ? ('error' as const) : ('info' as const),
      message: String(event.summary || ''),
      source: 'canvas-workspace',
    };
  });

  return (
    <div data-canvas-workspace-status={status} aria-busy={status === 'loading'}>
      {/* G8: mode toggle between entity graph and document view */}
      <div style={{ display: 'flex', gap: 4, padding: '4px 8px' }}>
        <button
          type="button"
          data-canvas-mode="entities"
          onClick={() => setViewMode('entities')}
          style={{
            fontSize: 11, fontWeight: viewMode === 'entities' ? 700 : 400,
            padding: '3px 10px', cursor: 'pointer',
            border: '1px solid rgba(255,255,255,0.12)', borderRadius: '999px',
            background: viewMode === 'entities' ? 'rgba(255,255,255,0.12)' : 'transparent',
            color: viewMode === 'entities' ? '#fff' : 'rgba(255,255,255,0.5)',
          }}
          >
          {canvasLocale.modeEntitiesLabel}
        </button>
        <button
          type="button"
          data-canvas-mode="document"
          onClick={() => setViewMode('document')}
          style={{
            fontSize: 11, fontWeight: viewMode === 'document' ? 700 : 400,
            padding: '3px 10px', cursor: 'pointer',
            border: '1px solid rgba(255,255,255,0.12)', borderRadius: '999px',
            background: viewMode === 'document' ? 'rgba(255,255,255,0.12)' : 'transparent',
            color: viewMode === 'document' ? '#fff' : 'rgba(255,255,255,0.5)',
          }}
          >
          {canvasLocale.modeDocumentLabel}
        </button>
      </div>
      {viewMode === 'document' ? (
        <CanvasStudioWorkspace
          serviceOptions={{ provider: studioProvider }}
          locale={canvasLocale}
          runtimeBridge={telemetryBridge}
          language={panelProps.locale || 'pt'}
        />
      ) : (
        <>
        <ZavorthControlCanvasPanel
        {...panelProps}
        runtimeBridge={telemetryBridge}
        snapshot={snapshot}
        artifacts={panelProps.artifacts || artifacts}
        logs={panelProps.logs || logs}
        currentUser={currentUser}
        designMode={designMode}
        variants={rawVariants}
        activeVariantId={activeVariantId}
        tokens={rawTokens}
        critique={critique}
        inspectedElement={rawInspectedElement}
        onClearSelection={() => setLocalInspectedElement(null)}
        isGenerating={panelProps.isGenerating ?? (status === 'loading')}
        ghostCursor={
          panelProps.ghostCursor ??
          agentGhostCursor ??
          (localInspectedElement?.dimensions
            ? {
                visible: true,
                x: (localInspectedElement.dimensions.x ?? 180) + (localInspectedElement.dimensions.width / 2),
                y: (localInspectedElement.dimensions.y ?? 240) + 16,
                action: 'inspecting',
                targetElementId: localInspectedElement.selector || localInspectedElement.tag,
                operatorLabel: 'Zavorth Inspector',
              }
            : undefined)
        }
        remoteCursors={panelProps.remoteCursors ?? remoteHumanCursors}
        pins={panelProps.pins ?? pins}
        isCommentMode={panelProps.isCommentMode ?? isCommentMode}
        onToggleCommentMode={(active) => {
          setIsCommentMode(active);
          panelProps.onToggleCommentMode?.(active);
        }}
        onAddPin={handleAddPin}
        onCommitMicroInput={handleAddPin}
        onDeletePin={handleDeletePin}
        onApplyPin={handleApplyPin}
        onRevertPin={handleRevertPin}
        onSelectVariant={handleSelectVariant}
        onAutoFixA11y={handleAutoFixA11y}
        onDesignModeChange={handleDesignModeChange}
        onSaveLayout={(entityId, position) => mutate('save-layout', { entityId, position })}
        onAcquireLock={(entityId, ttlMs) => mutate('acquire-lock', { entityId, ttlMs })}
        onReleaseLock={(entityId) => mutate('release-lock', { entityId })}
        onApprovePlan={(planId) => mutate('approve-plan', { planId })}
        onExecuteCode={async (code, language) => {
          const response = await fetch('/api/web/canvas/workspace', {
            method: 'POST',
            headers: { Accept: 'application/json', 'Content-Type': 'application/json' },
            body: JSON.stringify({
              action: 'preview-code',
              code,
              language: language || 'javascript',
              requestedBy: currentUser,
            }),
          });
          const payload = (await response.json()) as {
            ok?: boolean;
            result?: {
              status?: string;
              summary?: string;
              details?: string[];
              mutationPlan?: { id?: string } | null;
            };
            error?: string;
          };
          if (!response.ok || payload.ok !== true) {
            setSandboxStatus(payload.error || payload.result?.summary || 'blocked');
            throw new Error(payload.error || payload.result?.summary || 'Sandbox preview blocked.');
          }
          setSandboxStatus(payload.result?.status || 'ready');
          const plan = payload.result?.mutationPlan;
          setSandboxStatus(`${payload.result?.status || 'ready'}${plan?.id ? ` · plan ${plan.id}` : ''}`);
          return {
            stdout: [payload.result?.summary, ...(payload.result?.details || [])].filter(Boolean).join('\n'),
            exitCode: payload.result?.status === 'ready' ? 0 : 2,
          };
        }}
      />
      <p className="daily-muted" data-canvas-sandbox-status aria-live="polite">
        Sandbox: {sandboxStatus}
      </p>
        </>
      )}
      {status === 'error' ? <p role="alert">Canvas workspace is unavailable. Retry by reopening the Canvas surface.</p> : null}
    </div>
  );
}
