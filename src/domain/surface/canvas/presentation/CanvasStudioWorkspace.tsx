/**
 * CanvasStudioWorkspace — Marco G7 Studio component: status bar ( Canvas
 * elevated surface), scrollable canvas viewport, skeleton view during
 * generation, and the integrity indicator driven by the G4 salvage
 * diagnostics.
 */

import { useState, type ReactElement } from 'react';
import type { ICanvasGenerationProviderPort } from '../domain/ICanvasGenerationProviderPort.js';
import { CanvasDesignTokens } from './tokens.js';
import { CanvasDocumentRenderer } from './CanvasDocumentRenderer.js';
import { useCanvasDocument, type CanvasDocumentStatus } from './hooks/useCanvasDocument.js';
import type {
  CanvasPromptGenerationServiceOptions,
} from '../application/services/CanvasPromptGenerationService.js';

export interface CanvasStudioWorkspaceProps {
  /** Provider construction options for the G1 service (the Studio injects the wired client). */
  serviceOptions: CanvasPromptGenerationServiceOptions;
}

const PROMPT_PLACEHOLDER = 'Describe the panel you want to generate...';

const STATUS_LABEL: Record<CanvasDocumentStatus, string> = {
  idle: 'Ready',
  generating: 'Generating...',
  ready: 'Ready',
  error: 'Erro na geração',
};

function IntegrityBadge(props: {
  status: CanvasDocumentStatus;
  salvaged: boolean;
  diagnosticCount: number;
}): ReactElement {
  const { status, salvaged, diagnosticCount } = props;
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
  const label = isAmber ? `${diagnosticCount} nó(s) recuperado(s)` : 'Íntegro';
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
  const [prompt, setPrompt] = useState('');
  const doc = canvas.document;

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
      {/* Status bar (elevated surface) */}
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
        <IntegrityBadge
          status={canvas.status}
          salvaged={canvas.health.isPartiallySalvaged}
          diagnosticCount={canvas.health.diagnosticCount}
        />
        <button
          type="button"
          data-canvas-regenerate="true"
          disabled={canvas.status === 'generating' || !props.serviceOptions.provider}
          onClick={() => void canvas.generate('Regenerate the canvas based on the current context.')}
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
          {canvas.status === 'generating' ? '...' : 'Regenerate'}
        </button>
      </div>
      {/* G8: quick generation prompt bar */}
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
          value={prompt}
          onChange={(e) => setPrompt(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === 'Enter' && prompt.trim().length > 0 && canvas.status !== 'generating') {
              void canvas.generate(prompt.trim());
              setPrompt('');
            }
          }}
          placeholder={PROMPT_PLACEHOLDER}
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
          disabled={prompt.trim().length === 0 || canvas.status === 'generating'}
          onClick={() => {
            void canvas.generate(prompt.trim());
            setPrompt('');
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
            opacity: prompt.trim().length === 0 || canvas.status === 'generating' ? 0.5 : 1,
          }}
        >
          Gerar
        </button>
      </div>

      {/* Scrollable viewport */}
      <div
        data-canvas-viewport="true"
        style={{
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
            {canvas.error?.message ?? 'Erro desconhecido.'}
          </div>
        ) : doc ? (
          <CanvasDocumentRenderer document={doc} />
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
            Nenhum canvas gerado ainda. Envie um prompt para começar.
          </div>
        )}
      </div>
    </div>
  );
}

// Re-export the hook for tree-shaking consumers that only need the state.
export { useCanvasDocument };
