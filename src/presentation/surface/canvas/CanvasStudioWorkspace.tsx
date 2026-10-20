/**
 * CanvasStudioWorkspace — Marco G7/G8 Studio component: status bar,
 * scrollable canvas viewport, prompt bar for quick generation, skeleton
 * view, integrity indicator, and locale support via injected props (G9.4).
 *
 * L-series: owns the headless runtime controller — mirrors telemetry bridge
 * events, tracks generation streaming, and wires per-node retry to the
 * auto-heal flow. NO visual runtime-feedback UI lives here; the controller
 * is a pure state machine exposed to the externally-injected UX layer.
 */

import { useCallback, useEffect, useState, type ReactElement } from 'react';
import type { ICanvasGenerationProviderPort } from '../../../domain/surface/canvas/domain/ICanvasGenerationProviderPort.js';
import { CanvasDesignTokens } from './tokens.js';
import { CanvasDocumentRenderer } from './CanvasDocumentRenderer.js';
import { useCanvasDocument, type CanvasDocumentStatus } from './hooks/useCanvasDocument.js';
import type { CanvasLocaleStrings } from './localeStrings.js';
import { useCanvasRuntimeController } from './hooks/useCanvasRuntimeController.js';
import { CanvasRuntimeUxOverlay } from './components/CanvasRuntimeUxOverlay.js';
import type { CanvasRuntimeController } from './hooks/useCanvasRuntimeController.js';
import type { CanvasRuntimeTelemetryBridge } from '../../../domain/surface/canvas/infrastructure/telemetry/CanvasRuntimeTelemetryBridge.js';
import type { CanvasRuntimeError } from '../../../domain/surface/canvas/infrastructure/telemetry/CanvasRuntimeTelemetryBridge.js';
import { findDiagnosticCard } from './nodes/diagnostic.js';
import type {
  CanvasPromptGenerationServiceOptions,
} from '../../../domain/surface/canvas/application/services/CanvasPromptGenerationService.js';

export interface CanvasStudioWorkspaceProps {
  serviceOptions: CanvasPromptGenerationServiceOptions;
  /** G9.4: localized strings injected by the Studio from the Locales catalog. */
  locale: CanvasLocaleStrings;
  /** G9.3: retry callback forwarded to the renderer for diagnostic cards. */
  onRetryNode?: (nodeId: string) => void;
  /** L1: shared telemetry bridge (composition root creates/attaches it). */
  runtimeBridge?: CanvasRuntimeTelemetryBridge;
  /** BCP-47 language of the active session, forwarded to the auto-heal prompt. */
  language?: string;
  /**
   * D4: prefer the SSE generate-stream route for the prompt bar and the
   * regenerate action (default true). SSR environments (no window) always
   * take the single-shot generate path regardless of this flag.
   */
  streaming?: boolean;
  /** L6: exposes the headless runtime controller once wired (per phase hooks). */
  onControllerReady?: (controller: CanvasRuntimeController) => void;
}

function buildIntegrityBadge(
  status: CanvasDocumentStatus,
  salvaged: boolean,
  diagnosticCount: number,
  locale: { integrityIntact: string; integritySalvaged: (count: number) => string },
): ReactElement {
  const isAmber = status === 'ready' && salvaged;
  const isGreen = status === 'ready' && !salvaged;
  const bg = isAmber
    ? 'rgba(255, 255, 255, 0.06)'
    : isGreen
      ? 'rgba(255, 255, 255, 0.06)'
      : 'rgba(255, 255, 255, 0.06)';
  const border = isAmber
    ? 'rgba(255, 255, 255, 0.15)'
    : isGreen
      ? 'rgba(255, 255, 255, 0.15)'
      : CanvasDesignTokens.colors.border.subtle;
  const label = isAmber ? locale.integritySalvaged(diagnosticCount) : locale.integrityIntact;
  return (
    <span
      data-canvas-integrity={isAmber ? 'salvaged' : isGreen ? 'intact' : 'idle'}
      style={{
        fontFamily: CanvasDesignTokens.typography.sans,
        fontSize: 11,
        fontWeight: 600,
        color: CanvasDesignTokens.colors.text.primary,
        background: bg,
        border: `1px solid ${border}`,
        borderRadius: CanvasDesignTokens.radii.full,
        padding: '2px 10px',
        whiteSpace: 'nowrap',
      }}
    >
      {label}
    </span>
  );
}

function CanvasSkeletonView(): ReactElement {
  return (
    <div
      data-canvas-skeleton="true"
      style={{
        display: 'flex',
        flexDirection: 'column',
        gap: 12,
        padding: 16,
      }}
    >
      {[0, 1, 2].map((index) => (
        <div
          key={index}
          style={{
            height: 72,
            borderRadius: CanvasDesignTokens.radii.md,
            background: CanvasDesignTokens.colors.surface.elevated,
            opacity: 0.5 - index * 0.12,
            animation: 'pulse 1.5s ease-in-out infinite',
          }}
        />
      ))}
    </div>
  );
}

export function CanvasStudioWorkspace(props: CanvasStudioWorkspaceProps): ReactElement {
  const canvas = useCanvasDocument(props.serviceOptions);
  const locale = props.locale;
  const [promptInput, setPromptInput] = useState('');
  const doc = canvas.document;

  const controller = useCanvasRuntimeController({
    bridge: props.runtimeBridge ?? null,
    provider: props.serviceOptions.provider ?? null,
    outputLanguage: props.language ?? 'en',
    getDocument: () => canvas.document ?? undefined,
    applyHealedDocument: (healed) => canvas.setDocument(healed),
    localeStrings: props.locale,
  });

  // Streaming flag mirrors the document state machine (headless: the
  // external motion layer reads controller.isStreaming).
  useEffect(() => {
    controller.setStreaming(canvas.status === 'generating');
  }, [controller, canvas.status]);

  useEffect(() => {
    props.onControllerReady?.(controller);
  }, [props, controller]);

  /**
   * D4 generation choice: streaming is the default (SSE route assembles
   * the document progressively); hosts opt out with `streaming: false`
   * and SSR (no window) always takes the legacy single-shot path.
   */
  const streamingEnabled = props.streaming !== false && typeof window !== 'undefined';
  const generateFn = canvas.generateStreaming;
  const legacyGenerateFn = canvas.generate;
  const runGenerate = useCallback(
    (prompt: string): Promise<void> =>
      streamingEnabled ? generateFn(prompt) : legacyGenerateFn(prompt),
    [streamingEnabled, generateFn, legacyGenerateFn],
  );

  const handleRetryNode = useCallback(
    (nodeId: string): void => {
      if (props.onRetryNode) {
        props.onRetryNode(nodeId);
        return;
      }
      const document = canvas.document;
      if (!document) return;
      const hit = findDiagnosticCard(document, nodeId);
      if (!hit) return;
      const seeded: CanvasRuntimeError = {
        kind: 'compile',
        message: hit.body,
        source: hit.id,
        timestamp: Date.now(),
      };
      controller.seedActiveError(seeded);
      void controller.triggerAutoHeal();
    },
    [props, controller, canvas.document],
  );

  return (
    <div
      data-canvas-workspace="true"
      style={{
        display: 'flex',
        flexDirection: 'column',
        background: CanvasDesignTokens.colors.surface.background,
        border: `1px solid ${CanvasDesignTokens.colors.border.subtle}`,
        borderRadius: CanvasDesignTokens.radii.md,
        overflow: 'hidden',
        minWidth: 0,
      }}
    >
      <div
        data-canvas-status-bar="true"
        style={{
          background: CanvasDesignTokens.colors.surface.elevated,
          borderBottom: `1px solid ${CanvasDesignTokens.colors.border.subtle}`,
          padding: '10px 16px',
          display: 'flex',
          alignItems: 'center',
          gap: 12,
        }}
      >
        <span
          style={{
            fontFamily: CanvasDesignTokens.typography.sans,
            fontSize: 13,
            fontWeight: 600,
            color: CanvasDesignTokens.colors.text.primary,
            flex: 1,
            minWidth: 0,
            overflow: 'hidden',
            textOverflow: 'ellipsis',
            whiteSpace: 'nowrap',
          }}
        >
          {doc?.title ?? 'Z-Canvas'}
        </span>
        {doc ? (
          <span
            data-canvas-schema-badge="true"
            style={{
              fontFamily: CanvasDesignTokens.typography.mono,
              fontSize: 10.5,
              color: CanvasDesignTokens.colors.text.secondary,
              border: `1px solid ${CanvasDesignTokens.colors.border.subtle}`,
              borderRadius: CanvasDesignTokens.radii.full,
              padding: '1px 8px',
              whiteSpace: 'nowrap',
            }}
          >
            v{doc.schemaVersion}
          </span>
        ) : null}
        {buildIntegrityBadge(
          canvas.status,
          canvas.health.isPartiallySalvaged,
          canvas.health.diagnosticCount,
          locale,
        )}
        <button
          type="button"
          data-canvas-regenerate="true"
          disabled={canvas.status === 'generating' || !props.serviceOptions.provider}
          onClick={() => void runGenerate('Regenerate the canvas based on the current context.')}
          style={{
            fontFamily: CanvasDesignTokens.typography.sans,
            fontSize: 11.5,
            fontWeight: 600,
            color: CanvasDesignTokens.colors.text.primary,
            background: CanvasDesignTokens.colors.surface.card,
            border: `1px solid ${CanvasDesignTokens.colors.border.default}`,
            borderRadius: CanvasDesignTokens.radii.sm,
            padding: '4px 12px',
            cursor: canvas.status === 'generating' ? 'not-allowed' : 'pointer',
            opacity: canvas.status === 'generating' ? 0.5 : 1,
          }}
        >
          {canvas.status === 'generating' ? '...' : props.locale.regenerate}
        </button>
      </div>

      <div
        data-canvas-prompt-bar="true"
        style={{
          display: 'flex',
          gap: 8,
          padding: '8px 16px',
          borderTop: `1px solid ${CanvasDesignTokens.colors.border.subtle}`,
          background: CanvasDesignTokens.colors.surface.card,
        }}
      >
        <input
          data-canvas-prompt-input="true"
          type="text"
          value={promptInput}
          onChange={(e) => setPromptInput(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === 'Enter' && promptInput.trim().length > 0 && canvas.status !== 'generating') {
              void runGenerate(promptInput.trim());
              setPromptInput('');
            }
          }}
          placeholder={props.locale.promptPlaceholder}
          style={{
            flex: 1,
            fontFamily: CanvasDesignTokens.typography.sans,
            fontSize: 12.5,
            color: CanvasDesignTokens.colors.text.primary,
            background: CanvasDesignTokens.colors.surface.background,
            border: `1px solid ${CanvasDesignTokens.colors.border.default}`,
            borderRadius: CanvasDesignTokens.radii.sm,
            padding: '6px 12px',
            outline: 'none',
          }}
        />
        <button
          type="button"
          data-canvas-prompt-submit="true"
          disabled={promptInput.trim().length === 0 || canvas.status === 'generating'}
          onClick={() => {
            void runGenerate(promptInput.trim());
            setPromptInput('');
          }}
          style={{
            fontFamily: CanvasDesignTokens.typography.sans,
            fontSize: 11.5,
            fontWeight: 600,
            color: CanvasDesignTokens.colors.text.primary,
            background: CanvasDesignTokens.colors.surface.elevated,
            border: `1px solid ${CanvasDesignTokens.colors.border.default}`,
            borderRadius: CanvasDesignTokens.radii.sm,
            padding: '6px 14px',
            cursor: 'pointer',
            opacity: promptInput.trim().length === 0 || canvas.status === 'generating' ? 0.5 : 1,
          }}
        >
          {props.locale.generate}
        </button>
      </div>

      <div
        data-canvas-viewport="true"
        style={{
          position: 'relative',
          flex: 1,
          overflow: 'auto',
          padding: 16,
          maxHeight: 600,
        }}
      >
        {canvas.status === 'generating' ? (
          <CanvasSkeletonView />
        ) : canvas.status === 'error' ? (
          <div
            data-canvas-error-panel="true"
            style={{
              fontFamily: CanvasDesignTokens.typography.sans,
              fontSize: 13,
              color: CanvasDesignTokens.colors.status.negative,
              padding: 16,
            }}
          >
            {canvas.error?.message ?? locale.unknownErrorState}
          </div>
        ) : doc ? (
          <CanvasDocumentRenderer document={doc} onRetryNode={handleRetryNode} />
        ) : (
          <div
            data-canvas-empty="true"
            style={{
              fontFamily: CanvasDesignTokens.typography.sans,
              fontSize: 13,
              color: CanvasDesignTokens.colors.text.muted,
              padding: 24,
              textAlign: 'center',
            }}
          >
            {props.locale.emptyState}
          </div>
        )}
        <CanvasRuntimeUxOverlay controller={controller} localeStrings={props.locale} />
      </div>
    </div>
  );
}

export { useCanvasDocument };
