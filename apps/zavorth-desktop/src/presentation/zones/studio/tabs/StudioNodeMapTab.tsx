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
import { useTranslator } from '@zavorth/ui';
import type { StudioSpatialNode } from '../../../../core/studio/StudioContracts';

export interface StudioNodeMapTabProps {
  readonly nodes: readonly StudioSpatialNode[];
  readonly onUpdatePosition?: (nodeId: string, x: number, y: number) => void;
}

export const StudioNodeMapTab: React.FC<StudioNodeMapTabProps> = ({
  nodes,
  onUpdatePosition,
}) => {
  const t = useTranslator();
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
      <div className="h-12 border-b border-zv-line bg-zv-raised px-4 flex items-center justify-between shrink-0">
        <div className="flex items-center gap-3">
          <div className="flex items-center gap-1.5 text-zv-primary font-semibold text-[13px]">
            <IconNetwork size={16} className="text-zv-accent" />
            <span>2D Mesh Topology</span>
            <span className="text-[10px] font-mono text-zv-muted bg-zv-sunken px-1.5 py-0.2 rounded border border-zv-line">
              {nodes.length} {t('starmap.nodesStat')}
            </span>
          </div>

          <div className="flex items-center bg-zv-sunken p-0.5 rounded-lg border border-zv-line text-[11px]">
            <button
              type="button"
              onClick={() => setViewMode('canvas')}
              className={`px-2.5 py-1 rounded-md transition-all cursor-pointer ${
                viewMode === 'canvas' ? 'bg-zv-accent text-white font-semibold' : 'text-zv-muted hover:text-zv-primary'
              }`}
            >
              Interactive Plane
            </button>
            <button
              type="button"
              onClick={() => setViewMode('mermaid')}
              className={`px-2.5 py-1 rounded-md transition-all cursor-pointer ${
                viewMode === 'mermaid' ? 'bg-zv-accent text-white font-semibold' : 'text-zv-muted hover:text-zv-primary'
              }`}
            >
              Mermaid Diagram
            </button>
          </div>
        </div>

        <div className="flex items-center gap-3">
          <div className="relative">
            <IconSearch size={13} className="absolute left-2.5 top-2.5 text-zv-muted" />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search nodes..."
              className="bg-zv-sunken border border-zv-line rounded-lg pl-8 pr-3 py-1 text-[11.5px] text-zv-primary placeholder-zv-muted outline-hidden focus:border-zv-accent w-44"
            />
          </div>

          <div className="flex items-center gap-1 bg-zv-sunken p-0.5 rounded-lg border border-zv-line text-[11px]">
            {(['all', 'agent', 'tool', 'gate', 'service'] as const).map((k) => (
              <button
                key={k}
                type="button"
                onClick={() => setKindFilter(k)}
                className={`px-2 py-0.5 rounded text-[10.5px] uppercase font-mono transition-all cursor-pointer ${
                  kindFilter === k
                    ? 'bg-zv-accent text-white font-semibold'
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
        <div className="flex-1 p-6 flex flex-col gap-4 overflow-auto">
          <div className="flex items-center justify-between">
            <div>
              <h3 className="text-[14px] font-bold text-zv-primary flex items-center gap-2">
                <IconCode size={16} className="text-zv-accent" />
                <span>{t('studio.nodemap.mermaidSpecTitle')}</span>
              </h3>
              <p className="text-[12px] text-zv-muted">
                Standard directional graph representing autonomous mesh relationships, sandboxed boundaries, and execution gates.
              </p>
            </div>
            <button
              type="button"
              onClick={handleCopyMermaid}
              className="flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-zv-accent hover:bg-zv-accent/90 text-white text-[11.5px] font-medium shadow-xs transition-all cursor-pointer"
            >
              {copiedMermaid ? <IconCheck size={14} /> : <IconCopy size={14} />}
              <span>{copiedMermaid ? 'Copied Diagram' : 'Copy Mermaid'}</span>
            </button>
          </div>
          <pre className="flex-1 p-4 rounded-xl bg-zv-sunken border border-zv-line font-mono text-[12px] text-zv-primary overflow-auto leading-relaxed select-text">
            {generateMermaid()}
          </pre>
        </div>
      ) : (
        <div className="flex-1 flex overflow-hidden relative">
          <div className="flex-1 overflow-auto p-8 relative min-w-[700px] min-h-[500px]">
            <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4 max-w-5xl">
              {filteredNodes.map((node) => {
                const isSelected = selectedNodeId === node.id;
                return (
                  <div
                    key={node.id}
                    data-testid={`spatial-node-${node.id}`}
                    onClick={() => setSelectedNodeId(node.id)}
                    className={`p-4 rounded-xl border transition-all cursor-pointer flex flex-col gap-2.5 ${
                      isSelected
                        ? 'bg-zv-raised border-zv-accent shadow-zv-md ring-1 ring-zv-accent'
                        : 'bg-zv-raised/70 hover:bg-zv-raised border-zv-line hover:border-zv-accent/40 shadow-xs'
                    }`}
                  >
                    <div className="flex items-center justify-between">
                      <div className="flex items-center gap-2">
                        {getKindIcon(node.kind)}
                        <span className="font-semibold text-zv-primary text-[13px]">{node.title}</span>
                      </div>
                      {getStatusBadge(node.status)}
                    </div>

                    <p className="text-[11.5px] text-zv-muted line-clamp-2 leading-relaxed">
                      {node.description || 'Autonomous node participating in the distributed sovereign fabric.'}
                    </p>

                    <div className="flex items-center justify-between pt-2 border-t border-zv-line/60 text-[10.5px] font-mono text-zv-muted">
                      <span>Kind: {node.kind}</span>
                      <span>Pos: ({node.x}, {node.y})</span>
                    </div>
                  </div>
                );
              })}
            </div>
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
