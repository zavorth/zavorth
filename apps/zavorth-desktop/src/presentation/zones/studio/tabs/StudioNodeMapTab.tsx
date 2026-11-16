import React, { useState } from 'react';
import {
  IconNetwork,
  IconRobot,
  IconTools,
  IconShieldLock,
  IconCpu,
  IconChartDots,
  IconCode,
} from '@tabler/icons-react';
import type { StudioSpatialNode } from '../../../../core/studio/StudioContracts';

export interface StudioNodeMapTabProps {
  readonly nodes: readonly StudioSpatialNode[];
  readonly onUpdateNodePosition?: ((id: string, x: number, y: number) => void) | undefined;
}

const DEFAULT_MERMAID_SOURCE = `graph TD
  User([User Operator]) --> Composer[Studio Chat & Composer]
  Composer --> Router{Sovereign Orchestrator}
  Router --> |Code Intent| Coder[Code Specialist Agent]
  Router --> |UI Intent| Studio[Zavorth Living Studio]
  Router --> |System Action| Gatekeeper[Security Gatekeeper]
  Gatekeeper --> |Approved| Executor[Deterministic Runtime Sandbox]
  Executor --> Prism[PrismUI Living Surface]
  Prism --> Export([Standalone Offline Bundle])`;

export const StudioNodeMapTab: React.FC<StudioNodeMapTabProps> = ({
  nodes,
  onUpdateNodePosition,
}) => {
  const [viewMode, setViewMode] = useState<'spatial' | 'mermaid'>('spatial');
  const [draggedNodeId, setDraggedNodeId] = useState<string | null>(null);
  const [dragOffset, setDragOffset] = useState<{ x: number; y: number }>({ x: 0, y: 0 });

  const handlePointerDown = (e: React.PointerEvent, node: StudioSpatialNode) => {
    e.currentTarget.setPointerCapture(e.pointerId);
    setDraggedNodeId(node.id);
    setDragOffset({
      x: e.clientX - node.x,
      y: e.clientY - node.y,
    });
  };

  const handlePointerMove = (e: React.PointerEvent) => {
    if (draggedNodeId && onUpdateNodePosition) {
      const newX = Math.max(10, e.clientX - dragOffset.x);
      const newY = Math.max(10, e.clientY - dragOffset.y);
      onUpdateNodePosition(draggedNodeId, newX, newY);
    }
  };

  const handlePointerUp = (e: React.PointerEvent) => {
    if (draggedNodeId) {
      e.currentTarget.releasePointerCapture(e.pointerId);
      setDraggedNodeId(null);
    }
  };

  return (
    <div data-testid="studio-nodemap-tab" className="flex-1 flex flex-col overflow-hidden bg-zv-code select-none">
      {/* Header */}
      <header className="h-9 px-4 bg-zv-canvas/80 border-b border-zv-line flex items-center justify-between text-[11px] text-zv-muted shrink-0">
        <div className="flex items-center gap-2">
          <IconNetwork size={14} className="text-zv-accent" />
          <span className="font-semibold text-zv-primary">2D Spatial Node Topology</span>
          <span className="text-zv-line">|</span>
          <span>{nodes.length} Active System Nodes</span>
        </div>

        {/* View Switcher */}
        <div className="flex items-center gap-0.5 bg-zv-sunken p-0.5 rounded border border-zv-line text-[10.5px]">
          <button
            type="button"
            onClick={() => setViewMode('spatial')}
            className={`flex items-center gap-1 px-2 py-0.5 rounded transition-colors cursor-pointer ${
              viewMode === 'spatial' ? 'bg-zv-raised text-zv-primary font-medium shadow-xs' : 'text-zv-muted hover:text-zv-primary'
            }`}
          >
            <IconChartDots size={12} />
            <span>Interactive Mesh</span>
          </button>
          <button
            type="button"
            onClick={() => setViewMode('mermaid')}
            className={`flex items-center gap-1 px-2 py-0.5 rounded transition-colors cursor-pointer ${
              viewMode === 'mermaid' ? 'bg-zv-raised text-zv-primary font-medium shadow-xs' : 'text-zv-muted hover:text-zv-primary'
            }`}
          >
            <IconCode size={12} />
            <span>Mermaid Diagram</span>
          </button>
        </div>
      </header>

      {/* Main Canvas Area */}
      {viewMode === 'spatial' ? (
        <div
          onPointerMove={handlePointerMove}
          onPointerUp={handlePointerUp}
          className="flex-1 overflow-auto relative p-8 bg-[radial-gradient(#27272a_1px,transparent_1px)] bg-[size:24px_24px] bg-zinc-950 min-h-[500px]"
        >
          {nodes.map((node) => {
            const isAgent = node.kind === 'agent';
            const isGate = node.kind === 'gate';
            const isService = node.kind === 'service';

            const icon = isAgent ? (
              <IconRobot size={15} className="text-zv-accent" />
            ) : isGate ? (
              <IconShieldLock size={15} className="text-zv-danger" />
            ) : isService ? (
              <IconCpu size={15} className="text-zv-success" />
            ) : (
              <IconTools size={15} className="text-zv-warning" />
            );

            return (
              <div
                key={node.id}
                onPointerDown={(e) => handlePointerDown(e, node)}
                style={{
                  transform: `translate(${node.x}px, ${node.y}px)`,
                  touchAction: 'none',
                }}
                className="absolute top-0 left-0 w-64 p-3.5 rounded-xl border border-zv-line bg-zv-raised/95 shadow-zv-lg backdrop-blur-md cursor-grab active:cursor-grabbing hover:border-zv-line-accent/50 transition-colors"
              >
                <div className="flex items-center justify-between mb-2">
                  <div className="flex items-center gap-2">
                    {icon}
                    <h4 className="font-semibold text-zv-primary text-[12px]">{node.title}</h4>
                  </div>
                  <span
                    className={`size-2 rounded-full ${
                      node.status === 'active'
                        ? 'bg-zv-success animate-pulse'
                        : node.status === 'running'
                        ? 'bg-zv-accent animate-spin'
                        : 'bg-zinc-600'
                    }`}
                    title={`Status: ${node.status}`}
                  />
                </div>

                {node.description && (
                  <p className="text-[11px] text-zv-muted leading-relaxed mb-2.5">
                    {node.description}
                  </p>
                )}

                <div className="flex items-center justify-between text-[9.5px] font-mono text-zv-muted pt-2 border-t border-zv-line/40">
                  <span className="uppercase text-zv-accent">{node.kind}</span>
                  <span>({Math.round(node.x)}, {Math.round(node.y)})</span>
                </div>
              </div>
            );
          })}
        </div>
      ) : (
        /* Mermaid Diagram Source & Structure */
        <div className="flex-1 overflow-auto p-6 flex flex-col gap-4 bg-zv-canvas font-mono select-text">
          <div className="p-4 rounded-xl border border-zv-line bg-zv-code shadow-xs">
            <div className="text-[11px] text-zv-muted uppercase font-bold mb-2 flex items-center justify-between">
              <span>Mermaid Architecture Specification</span>
              <span className="text-zv-accent">graph TD</span>
            </div>
            <pre className="text-zv-secondary text-[11.5px] leading-relaxed overflow-x-auto">
              <code>{DEFAULT_MERMAID_SOURCE}</code>
            </pre>
          </div>
        </div>
      )}
    </div>
  );
};
