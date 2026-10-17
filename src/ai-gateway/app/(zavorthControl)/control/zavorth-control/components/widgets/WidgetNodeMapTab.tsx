'use client';

/**
 * WidgetNodeMapTab — the Tab 4 2D spatial node map of the Zavorth Studio
 * canvas, extracted verbatim from ZavorthControlCanvasPanel (FASE 3),
 * including the lazy mermaid diagram renderer. Client-pure presentation:
 * data and callbacks arrive exclusively via props.
 */
import { useEffect, useRef, useState } from 'react';

import type * as React from 'react';
import { CheckIcon, LockIcon } from './canvasStudioIcons.js';
import type { CanvasEntity, CanvasEntityPosition, CanvasWorkspaceSnapshot } from './canvasPanelTypes.js';

export interface WidgetNodeMapTabProps {
  spatialEntities: CanvasEntity[];
  snapshot: CanvasWorkspaceSnapshot | null | undefined;
  nodePositions: Record<string, CanvasEntityPosition>;
  startNodeDrag: (event: React.PointerEvent<HTMLElement>, entity: CanvasEntity) => void;
  moveNodeDrag: (event: React.PointerEvent<HTMLElement>) => void;
  stopNodeDrag: () => void;
  mutationState: Record<string, 'running' | 'success' | 'failed'>;
  runMutation: (key: string, operation: () => Promise<void> | void) => Promise<void>;
  onApprovePlan?: (planId: string) => Promise<void> | void;
  onReleaseLock?: (entityId: string) => Promise<void> | void;
  onAcquireLock?: (entityId: string, ttlMs?: number) => Promise<void> | void;
  onSaveLayout?: (entityId: string, position: Partial<CanvasEntityPosition>) => Promise<void> | void;
}
function CanvasMermaid({ source, id }: { source: string; id: string }) {
  const hostRef = useRef<HTMLDivElement>(null);
  const [error, setError] = useState<string | null>(null);
  useEffect(() => {
    let cancelled = false;
    void import('mermaid').then(async ({ default: mermaid }) => {
      if (cancelled || !hostRef.current) return;
      try {
        mermaid.initialize({ startOnLoad: false, securityLevel: 'strict', theme: 'dark' });
        const rendered = await mermaid.render(`zv-canvas-mermaid-${id.replace(/[^a-z0-9]/gi, '-')}`, source);
        if (!cancelled && hostRef.current) hostRef.current.innerHTML = rendered.svg;
      } catch (renderError) {
        if (!cancelled) setError(renderError instanceof Error ? renderError.message : String(renderError));
      }
    }).catch((loadError: unknown) => setError(loadError instanceof Error ? loadError.message : String(loadError)));
    return () => { cancelled = true; };
  }, [id, source]);
  return error ? <div className="zv-canvas-diagram-error" role="alert">Diagram unavailable: {error}<pre>{source}</pre></div> : (
    <div>
      <div ref={hostRef} className="zv-canvas-mermaid" aria-label="Rendered Mermaid diagram" />
      <details className="zv-canvas-diagram-source"><summary>Diagram source</summary><pre>{source}</pre></details>
    </div>
  );
}

export function WidgetNodeMapTab({
  spatialEntities,
  snapshot,
  nodePositions,
  startNodeDrag,
  moveNodeDrag,
  stopNodeDrag,
  mutationState,
  runMutation,
  onApprovePlan,
  onReleaseLock,
  onAcquireLock,
  onSaveLayout,
}: WidgetNodeMapTabProps) {
  return (
          <div id="zv-canvas-nodemap-panel" role="tabpanel" className="zv-canvas-view-container zv-canvas-nodemap-view" data-testid="zv-canvas-nodemap-view">
            <header className="zv-canvas-nodemap-header">
              <div className="zv-canvas-nodemap-title-group">
                <h3>2D Spatial Node Map</h3>
                <span className="zv-badge zv-badge--sm">{spatialEntities.length} Entities</span>
                <span className="zv-badge zv-badge--neutral">
                  Posture: {snapshot?.summary?.posture || 'healthy'}
                </span>
              </div>
              <p className="zv-canvas-nodemap-sub">
                Visual topology of workspace nodes, automations, approval gates, and control plane entities.
              </p>
            </header>

            <div className="zv-canvas-nodemap-grid" data-testid="zv-canvas-nodemap-grid" style={{ position: 'relative', minHeight: 520, overflow: 'auto' }}>
              {spatialEntities.map((entity) => {
                const entityLock = snapshot?.locks?.find((l) => l.entityId === entity.id);
                const position = nodePositions[entity.id] || entity.position;
                const planId = typeof entity.metadata?.planId === 'string' ? entity.metadata.planId : entity.id;
                const mutationKey = `approval:${planId}`;
                return (
                  <article
                    key={entity.id}
                    className={`zv-canvas-node-card zv-canvas-node-card--${entity.kind} zv-canvas-node-card--${entity.status}`}
                    data-entity-id={entity.id}
                    data-entity-kind={entity.kind}
                    data-entity-status={entity.status}
                    onPointerDown={(event) => startNodeDrag(event, entity)}
                    onPointerMove={moveNodeDrag}
                    onPointerUp={stopNodeDrag}
                    style={{ position: 'absolute', left: position.x, top: position.y, width: position.width || 260, minHeight: position.height || 150, touchAction: 'none' }}
                  >
                    <header className="zv-canvas-node-card__header">
                      <div className="zv-canvas-node-card__badge-group">
                        <span className={`zv-entity-badge zv-entity-badge--${entity.kind}`}>
                          {entity.kind.toUpperCase()}
                        </span>
                        <span className={`zv-status-badge zv-status-badge--${entity.status}`}>
                          {entity.status.replace('_', ' ').toUpperCase()}
                        </span>
                      </div>
                      <strong className="zv-canvas-node-card__title">{entity.title}</strong>
                    </header>

                    <p className="zv-canvas-node-card__summary">{entity.summary}</p>

                    {entityLock ? (
                      <div className="zv-canvas-node-card__lock-badge">
                        <span className="zv-canvas-lock-icon"><LockIcon /></span> Locked by <strong>{entityLock.owner}</strong>
                      </div>
                    ) : null}

                    <footer className="zv-canvas-node-card__actions">
                      {entity.status === 'waiting_approval' ? (
                        <button
                          type="button"
                          className="zv-btn zv-btn--xs zv-btn--success"
                           disabled={mutationState[mutationKey] === 'running'}
                           onClick={() => void runMutation(mutationKey, () => onApprovePlan?.(planId))}
                        >
                          <CheckIcon /> <span>Approve Plan</span>
                        </button>
                      ) : null}

                      {entityLock ? (
                        <button
                          type="button"
                          className="zv-btn zv-btn--xs zv-btn--warning"
                           disabled={mutationState[`release:${entity.id}`] === 'running'}
                           onClick={() => void runMutation(`release:${entity.id}`, () => onReleaseLock?.(entity.id))}
                        >
                          Release Lock
                        </button>
                      ) : (
                        <button
                          type="button"
                          className="zv-btn zv-btn--xs zv-btn--ghost"
                           disabled={mutationState[`lock:${entity.id}`] === 'running'}
                           onClick={() => void runMutation(`lock:${entity.id}`, () => onAcquireLock?.(entity.id, undefined))}
                        >
                          Acquire Lock
                        </button>
                      )}

                      <button
                        type="button"
                        className="zv-btn zv-btn--xs zv-btn--ghost"
                         disabled={mutationState[`layout:${entity.id}`] === 'running'}
                         onClick={() => void runMutation(`layout:${entity.id}`, () => onSaveLayout?.(entity.id, position))}
                        title="Persist Layout Position"
                      >
                        Save Pos
                      </button>
                    </footer>
                  </article>
                );
              })}
            </div>

            {/* Diagrams section if available in snapshot */}
            {snapshot?.diagrams && snapshot.diagrams.length > 0 ? (
              <div className="zv-canvas-diagrams-section">
                <h4>Architecture &amp; Flow Diagrams</h4>
                <div className="zv-canvas-diagrams-grid">
                  {snapshot.diagrams.map((diag) => (
                    <div key={diag.id} className="zv-canvas-diagram-card">
                      <strong>{diag.title}</strong>
                      <CanvasMermaid id={diag.id} source={diag.mermaid} />
                    </div>
                  ))}
                </div>
              </div>
            ) : null}
          </div>
  );
}
