'use client';

/**
 * CanvasArtifactDrawer â€” the Studio artifact drawer (presentation only).
 *
 * A retractable right-side panel that slides in when the agent emits a
 * visual artifact, rendering the artifact document through the real
 * CanvasDocumentRenderer (the same renderer the Studio workspace uses).
 * Client-pure: the artifact arrives via props; zero server imports.
 */

import React from 'react';
import { CanvasDocumentRenderer } from '../../../../../../domain/surface/canvas/presentation/CanvasDocumentRenderer.js';
import type { CanvasDocument } from '../../../../../../domain/surface/canvas/domain/CanvasNodeSchemas.js';

export interface CanvasArtifact {
  readonly attemptId: string;
  readonly title: string;
  readonly kind: string;
  readonly document: CanvasDocument;
}

export interface CanvasArtifactDrawerProps {
  readonly open: boolean;
  readonly artifact: CanvasArtifact | null;
  readonly onClose: () => void;
  /** When true, renders embedded inside the unified sidebar rather than as a fixed viewport overlay (ADR-001). */
  readonly embedded?: boolean;
}

export function CanvasArtifactDrawer({ open, artifact, onClose, embedded = false }: CanvasArtifactDrawerProps): React.ReactElement {
  if (embedded) {
    if (!open && !artifact) {
      return (
        <div className="zv-artifact-drawer-empty p-6 text-center text-xs text-muted-foreground/60">
          No active visual artifact in this session.
        </div>
      );
    }
    return (
      <div
        data-canvas-artifact-drawer={open ? 'open' : 'closed'}
        aria-label="Agent artifact drawer"
        className="zv-artifact-drawer-embedded flex flex-col h-full w-full bg-[#131416]/95 overflow-hidden"
      >
        <div className="flex items-center justify-between px-4 py-2.5 border-b border-white/10 shrink-0">
          <div className="flex items-center gap-2 min-w-0">
            <span className="font-mono text-[10px] text-white/50 border border-white/15 rounded-full px-2 py-0.5 whitespace-nowrap">
              {artifact?.kind ?? 'artifact'}
            </span>
            <strong className="text-[13px] font-semibold text-white truncate">
              {artifact?.title ?? 'Artifact'}
            </strong>
          </div>
          <button
            type="button"
            data-canvas-drawer-close="true"
            aria-label="Close artifact drawer"
            onClick={onClose}
            className="w-6 h-6 rounded-full bg-white/5 hover:bg-white/10 border border-white/10 text-white/70 hover:text-white flex items-center justify-center text-xs transition-colors cursor-pointer"
          >
            ✕
          </button>
        </div>
        <div className="flex-1 min-h-0 overflow-y-auto p-4">
          {artifact?.document ? (
            <CanvasDocumentRenderer document={artifact.document} />
          ) : (
            <div className="p-6 text-center text-xs text-white/40">
              No artifact content available.
            </div>
          )}
        </div>
      </div>
    );
  }
  return (
    <aside
      data-canvas-artifact-drawer={open ? 'open' : 'closed'}
      aria-label="Agent artifact drawer"
      aria-hidden={!open}
      style={{
        position: 'fixed',
        top: 0,
        right: 0,
        height: '100vh',
        width: 'min(560px, 46vw)',
        zIndex: 90,
        display: 'flex',
        flexDirection: 'column',
        background: 'rgba(19, 20, 22, 0.97)',
        borderLeft: '1px solid rgba(255, 255, 255, 0.09)',
        boxShadow: '-24px 0 64px rgba(0, 0, 0, 0.55)',
        transform: open ? 'translateX(0)' : 'translateX(105%)',
        transition: 'transform 260ms cubic-bezier(0.22, 1, 0.36, 1)',
        pointerEvents: open ? 'auto' : 'none',
        visibility: open ? 'visible' : 'hidden',
      }}
    >
      <div
        style={{
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'space-between',
          padding: '10px 16px',
          borderBottom: '1px solid rgba(255, 255, 255, 0.07)',
        }}
      >
        <div style={{ display: 'flex', alignItems: 'center', gap: 10, minWidth: 0 }}>
          <span
            style={{
              fontFamily: 'ui-monospace, monospace',
              fontSize: 10,
              color: 'rgba(255,255,255,0.5)',
              border: '1px solid rgba(255,255,255,0.12)',
              borderRadius: 999,
              padding: '2px 8px',
              whiteSpace: 'nowrap',
            }}
          >
            {artifact?.kind ?? 'artifact'}
          </span>
          <strong
            style={{
              fontSize: 13.5,
              fontWeight: 600,
              color: '#F3F4F6',
              overflow: 'hidden',
              textOverflow: 'ellipsis',
              whiteSpace: 'nowrap',
            }}
          >
            {artifact?.title ?? 'Artifact'}
          </strong>
        </div>
        <button
          type="button"
          data-canvas-drawer-close="true"
          aria-label="Close artifact drawer"
          onClick={onClose}
          style={{
            background: 'rgba(255,255,255,0.06)',
            border: '1px solid rgba(255,255,255,0.1)',
            borderRadius: 999,
            color: 'rgba(255,255,255,0.75)',
            width: 26,
            height: 26,
            cursor: 'pointer',
            fontSize: 12,
            lineHeight: 1,
          }}
        >
          âœ•
        </button>
      </div>

      <div style={{ flex: 1, overflow: 'auto', padding: 16 }}>
        {artifact ? (
          <CanvasDocumentRenderer document={artifact.document} />
        ) : (
          <p style={{ color: 'rgba(255,255,255,0.4)', fontSize: 12.5 }}>No artifact emitted yet.</p>
        )}
      </div>
    </aside>
  );
}
