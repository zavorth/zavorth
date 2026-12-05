import React, { useState } from 'react';
import {
  IconNetwork,
  IconRobot,
  IconTool,
  IconShieldCheck,
  IconCpu,
  IconServer,
  IconSearch,
  IconCode,
  IconCopy,
  IconCheck,
  IconX,
} from '@tabler/icons-react';
import type { StudioSpatialNode } from '../../../../core/studio/StudioContracts';

export interface StudioNodeMapTabProps {
  readonly nodes: readonly StudioSpatialNode[];
  readonly onUpdatePosition?: (nodeId: string, x: number, y: number) => void;
}

export const StudioNodeMapTab: React.FC<StudioNodeMapTabProps> = ({
  nodes,
  onUpdatePosition,
}) => {
  const [selectedNodeId, setSelectedNodeId] = useState<string | null>(null);
  const [kindFilter, setKindFilter] = useState<'all' | 'agent' | 'tool' | 'gate' | 'service' | 'model'>('all');
  const [search, setSearch] = useState<string>('');
  const [viewMode, setViewMode] = useState<'canvas' | 'mermaid'>('canvas');
  const [copiedMermaid, setCopiedMermaid] = useState<boolean>(false);

  const selectedNode = nodes.find((n) => n.id === selectedNodeId) || null;

  const filteredNodes = nodes.filter((n) => {
    const matchesKind = kindFilter === 'all' || n.kind === kindFilter;
    const matchesSearch =
      search.trim() === '' ||
      n.title.toLowerCase().includes(search.toLowerCase()) ||
      (n.description && n.description.toLowerCase().includes(search.toLowerCase()));
    return matchesKind && matchesSearch;
  });

  const generateMermaid = (): string => {
    const lines: string[] = ['graph TD', '  %% Zavorth Sovereign Fabric Topology'];
    nodes.forEach((n) => {
      const sanitizedId = n.id.replace(/[^a-zA-Z0-9]/g, '_');
      lines.push(`  ${sanitizedId}["${n.title} (${n.kind})"]`);
    });
    // Link orchestrator to agents, gates, and services
    const orchestrator = nodes.find((n) => n.kind === 'agent');
    if (orchestrator) {
      const orchId = orchestrator.id.replace(/[^a-zA-Z0-9]/g, '_');
      nodes.filter((n) => n.id !== orchestrator.id).forEach((n) => {
        const targetId = n.id.replace(/[^a-zA-Z0-9]/g, '_');
        lines.push(`  ${orchId} --> ${targetId}`);
      });
    }
    return lines.join('\n');
  };

  const handleCopyMermaid = () => {
    const code = generateMermaid();
    navigator.clipboard?.writeText(code);
    setCopiedMermaid(true);
    setTimeout(() => setCopiedMermaid(false), 2000);
  };

  const getKindIcon = (kind: StudioSpatialNode['kind']) => {
    switch (kind) {
      case 'agent':
        return <IconRobot size={15} className="text-zv-accent" />;
      case 'tool':
        return <IconTool size={15} className="text-zv-warning" />;
      case 'gate':
        return <IconShieldCheck size={15} className="text-zv-success" />;
      case 'service':
        return <IconServer size={15} className="text-zv-info" />;
      case 'model':
        return <IconCpu size={15} className="text-zv-violet" />;
    }
  };

  const getStatusBadge = (status: StudioSpatialNode['status']) => {
    switch (status) {
      case 'active':
        return (
          <span className="inline-flex items-center gap-1 text-[10px] font-mono font-semibold px-1.5 py-0.5 rounded bg-zv-success-soft text-zv-success border border-zv-line-success/20">
            <span className="size-1.5 rounded-full bg-zv-success-solid animate-pulse" />
            ACTIVE
          </span>
        );
      case 'idle':
        return (
          <span className="inline-flex items-center gap-1 text-[10px] font-mono px-1.5 py-0.5 rounded bg-zv-sunken text-zv-muted border border-zv-line">
            <span className="size-1.5 rounded-full bg-zv-muted" />
            IDLE
          </span>
        );
      case 'running':
        return (
          <span className="inline-flex items-center gap-1 text-[10px] font-mono font-semibold px-1.5 py-0.5 rounded bg-zv-info-soft text-zv-info border border-zv-line-info/20">
            <span className="size-1.5 rounded-full bg-zv-info animate-spin" />
            RUNNING
          </span>
        );
      case 'warning':
        return (
          <span className="inline-flex items-center gap-1 text-[10px] font-mono font-semibold px-1.5 py-0.5 rounded bg-zv-warning-soft text-zv-warning border border-zv-line-warning/20">
            <span className="size-1.5 rounded-full bg-zv-warning" />
            WARN
          </span>
        );
    }
  };

  return (
    <div data-testid="studio-nodemap-tab" className="flex-1 flex flex-col bg-zv-canvas overflow-hidden">
      <div className="min-h-11 py-2 border-b border-zv-line bg-zv-raised px-4 flex flex-wrap items-center justify-between gap-2 shrink-0">
        <div className="flex flex-wrap items-center gap-2.5">
          <div className="flex items-center gap-1.5 text-zv-primary font-semibold text-xs whitespace-nowrap">
            <IconNetwork size={15} className="text-zv-muted" />
            <span>2D Mesh Topology</span>
            <span className="text-[10.5px] font-mono text-zv-muted bg-zv-sunken px-1.5 py-0.5 rounded-md border border-zv-line">
              {nodes.length}
            </span>
          </div>

          <div className="inline-flex items-center bg-zv-sunken p-0.5 rounded-lg border border-zv-line text-[11px]">
            <button
              type="button"
              onClick={() => setViewMode('canvas')}
              className={`px-2.5 py-1 rounded-md whitespace-nowrap transition-all cursor-pointer ${
                viewMode === 'canvas' ? 'bg-zv-canvas text-zv-primary font-medium shadow-xs' : 'text-zv-muted hover:text-zv-primary'
              }`}
            >
              Interactive
            </button>
            <button
              type="button"
              onClick={() => setViewMode('mermaid')}
              className={`px-2.5 py-1 rounded-md whitespace-nowrap transition-all cursor-pointer ${
                viewMode === 'mermaid' ? 'bg-zv-canvas text-zv-primary font-medium shadow-xs' : 'text-zv-muted hover:text-zv-primary'
              }`}
            >
              Mermaid
            </button>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <div className="relative">
            <IconSearch size={13} className="absolute left-2.5 top-2 text-zv-muted pointer-events-none" />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search nodes..."
              className="bg-zv-sunken border border-zv-line rounded-lg pl-8 pr-3 py-1 text-[11.5px] text-zv-primary placeholder-zv-muted outline-hidden focus:border-zv-primary/40 w-40"
            />
          </div>

          <div className="inline-flex items-center gap-0.5 bg-zv-sunken p-0.5 rounded-lg border border-zv-line text-[11px]">
            {(['all', 'agent', 'tool', 'gate', 'service'] as const).map((k) => (
              <button
                key={k}
                type="button"
                onClick={() => setKindFilter(k)}
                className={`px-2 py-0.5 rounded text-[10.5px] uppercase font-mono whitespace-nowrap transition-all cursor-pointer ${
                  kindFilter === k
                    ? 'bg-zv-canvas text-zv-primary font-medium shadow-xs'
                    : 'text-zv-muted hover:text-zv-primary'
                }`}
              >
                {k}
              </button>
            ))}
          </div>
        </div>
      </div>

      {viewMode === 'mermaid' ? (
        <div className="flex-1 p-6 flex flex-col justify-center overflow-auto bg-zv-surface/20">
          <div className="w-full max-w-2xl mx-auto rounded-2xl bg-zv-canvas border border-zv-line/80 p-5 flex flex-col gap-4 shadow-xs">
            <div className="flex items-center justify-between gap-3">
              <span className="text-xs text-zv-secondary">
                Mermaid diagram ready to copy into docs or Notion.
              </span>
              <button
                type="button"
                onClick={handleCopyMermaid}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full bg-zv-primary text-zv-canvas hover:opacity-90 text-[11.5px] font-medium transition-opacity cursor-pointer"
              >
                {copiedMermaid ? <IconCheck size={12} /> : <IconCopy size={12} />}
                <span>{copiedMermaid ? 'Copied' : 'Copy Mermaid'}</span>
              </button>
            </div>
            <pre className="p-4 rounded-xl bg-zv-surface/55 text-xs font-mono text-zv-primary leading-6 overflow-x-auto select-text">
              {generateMermaid()}
            </pre>
          </div>
        </div>
      ) : (
        <div className="flex-1 flex overflow-hidden relative">
          <div className="zv-workflow-canvas-grid flex-1 overflow-auto p-6 relative">
            {filteredNodes.length === 0 ? (
              <div className="h-full min-h-[200px] flex flex-col items-center justify-center text-center gap-2 text-zv-muted">
                <IconNetwork size={20} className="opacity-60" />
                <span className="text-xs">No topology nodes to display.</span>
              </div>
            ) : (
            <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4 max-w-5xl">
              {filteredNodes.map((node) => {
                const isSelected = selectedNodeId === node.id;
                return (
                  <div
                    key={node.id}
                    data-testid={`spatial-node-${node.id}`}
                    onClick={() => setSelectedNodeId(node.id)}
                    className={`rounded-2xl border transition-all cursor-pointer flex flex-col bg-zv-canvas shadow-xs hover:shadow-md overflow-hidden ${
                      isSelected
                        ? 'border-zv-primary ring-2 ring-zv-primary/15'
                        : 'border-zv-line hover:border-zv-primary/40'
                    }`}
                  >
                    <div className="px-3.5 py-2.5 border-b border-zv-line/60 flex items-center justify-between gap-2">
                      <div className="flex items-center gap-2 min-w-0">
                        <span className="w-6 h-6 rounded-lg bg-zv-surface border border-zv-line/80 flex items-center justify-center shrink-0">
                          {getKindIcon(node.kind)}
                        </span>
                        <span className="font-semibold text-zv-primary text-xs truncate">{node.title}</span>
                      </div>
                      {getStatusBadge(node.status)}
                    </div>

                    <div className="px-3.5 py-3 flex flex-col gap-2">
                      <p className="text-xs text-zv-secondary line-clamp-2 leading-relaxed">
                        {node.description || 'Autonomous node participating in the workflow.'}
                      </p>
                      <span className="text-[10.5px] font-mono uppercase tracking-wide text-zv-muted">
                        {node.kind}
                      </span>
                    </div>
                  </div>
                );
              })}
            </div>
            )}
          </div>

          {selectedNode && (
            <div className="w-80 border-l border-zv-line bg-zv-raised p-5 flex flex-col gap-4 shrink-0 overflow-y-auto animate-in slide-in-from-right duration-200">
              <div className="flex items-center justify-between pb-3 border-b border-zv-line">
                <div className="flex items-center gap-2">
                  {getKindIcon(selectedNode.kind)}
                  <h4 className="font-bold text-[13.5px] text-zv-primary">{selectedNode.title}</h4>
                </div>
                <button
                  type="button"
                  onClick={() => setSelectedNodeId(null)}
                  className="p-1 rounded text-zv-muted hover:text-zv-primary"
                >
                  <IconX size={14} />
                </button>
              </div>

              <div className="flex flex-col gap-2 text-[12px]">
                <div className="flex justify-between items-center py-1">
                  <span className="text-zv-muted">Status:</span>
                  {getStatusBadge(selectedNode.status)}
                </div>
                <div className="flex justify-between items-center py-1">
                  <span className="text-zv-muted">Kind:</span>
                  <span className="font-mono uppercase text-zv-primary">{selectedNode.kind}</span>
                </div>
                <div className="flex justify-between items-center py-1">
                  <span className="text-zv-muted">Coordinates:</span>
                  <span className="font-mono text-zv-primary">({selectedNode.x}, {selectedNode.y})</span>
                </div>
              </div>

              <div className="pt-2 border-t border-zv-line">
                <span className="text-[11px] font-semibold text-zv-muted uppercase tracking-wider block mb-1">
                  Description:
                </span>
                <p className="text-[12px] text-zv-primary leading-relaxed">
                  {selectedNode.description || 'No extended documentation provided.'}
                </p>
              </div>

              <div className="pt-2 border-t border-zv-line">
                <span className="text-[11px] font-semibold text-zv-muted uppercase tracking-wider block mb-2">
                  Node Metadata:
                </span>
                <div className="bg-zv-sunken p-3 rounded-lg border border-zv-line text-[11px] font-mono text-zv-muted flex flex-col gap-1">
                  <div>ID: {selectedNode.id}</div>
                  <div>Status: {selectedNode.status}</div>
                  <div>Kind: {selectedNode.kind}</div>
                </div>
              </div>
            </div>
          )}
        </div>
      )}
    </div>
  );
};
