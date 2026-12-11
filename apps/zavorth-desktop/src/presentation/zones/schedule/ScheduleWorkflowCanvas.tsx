import React, { useEffect, useMemo, useRef, useState } from 'react';
import { useTranslator } from '@zavorth/ui';
import {
  IconArrowsHorizontal,
  IconArrowsVertical,
  IconCheck,
  IconChevronDown,
  IconChevronRight,
  IconClock,
  IconCopy,
  IconFocusCentered,
  IconLayoutSidebar,
  IconMinus,
  IconPlayerPlay,
  IconPlus,
  IconRobot,
  IconSend,
  IconShieldCheck,
  IconSparkles,
  IconX,
} from '@tabler/icons-react';
import type { CronJob } from '../../../../electron/bridge/IpcContracts';
import { rendererLogger } from '../../../core/logging/rendererLogger.js';

export interface ScheduleWorkflowCanvasProps {
  readonly jobs: readonly CronJob[];
  readonly totalJobsCount: number;
  readonly busyIds: ReadonlySet<string>;
  readonly formatCadence: (expr: string | null | undefined) => string;
  readonly onTrigger: (job: CronJob) => void;
  readonly onToggle: (job: CronJob) => void;
  readonly onCreateNew: () => void;
  readonly onClearFilters: () => void;
}

type WorkflowNodeStage = 'trigger' | 'agent' | 'delivery';
type FlowOrientation = 'horizontal' | 'vertical';
type ExtraWorkflowNodeKind = 'mcp-tool' | 'approval-gate' | 'transform';

interface ExtraWorkflowNode {
  readonly id: string;
  readonly kind: ExtraWorkflowNodeKind;
  readonly label: string;
}

const WORKFLOW_NODES_STORAGE_KEY = 'zavorth:schedule:workflow-nodes:v1';

function loadExtraNodesMap(): Record<string, ExtraWorkflowNode[]> {
  try {
    const raw = localStorage.getItem(WORKFLOW_NODES_STORAGE_KEY);
    if (!raw) return {};
    const parsed = JSON.parse(raw) as unknown;
    return parsed && typeof parsed === 'object' && !Array.isArray(parsed)
      ? (parsed as Record<string, ExtraWorkflowNode[]>)
      : {};
  } catch {
    return {};
  }
}

function saveExtraNodesMap(map: Record<string, ExtraWorkflowNode[]>): void {
  try {
    localStorage.setItem(WORKFLOW_NODES_STORAGE_KEY, JSON.stringify(map));
  } catch (error) { rendererLogger.debug('Ignore storage quota errors cleanly', error); }
}

const MIN_ZOOM = 0.6;
const MAX_ZOOM = 1.5;
const ZOOM_STEP = 0.15;

function escapeMermaidLabel(text: string): string {
  return text.replace(/"/g, "'").replace(/\r?\n/g, ' ').trim();
}

function buildCleanMermaid(
  job: CronJob,
  cadenceLabel: string,
  deliveryLabel: string,
  orientation: FlowOrientation,
  extraNodes: readonly ExtraWorkflowNode[] = [],
): string {
  const dir = orientation === 'vertical' ? 'TD' : 'LR';
  const triggerText = escapeMermaidLabel(cadenceLabel);
  const agentText = escapeMermaidLabel(job.name || job.id);
  const deliveryText = escapeMermaidLabel(deliveryLabel);

  const lines = [`flowchart ${dir}`, `  A(["${triggerText}"]) --> B["${agentText}"]`];
  let prevId = 'B';
  extraNodes.forEach((node, idx) => {
    const nodeId = `N${idx + 1}`;
    lines.push(`  ${prevId} --> ${nodeId}["${escapeMermaidLabel(node.label)}"]`);
    prevId = nodeId;
  });
  lines.push(`  ${prevId} --> C[("${deliveryText}")]`);
  return lines.join('\n');
}

export const ScheduleWorkflowCanvas: React.FC<ScheduleWorkflowCanvasProps> = ({
  jobs,
  totalJobsCount,
  busyIds,
  formatCadence,
  onTrigger,
  onToggle,
  onCreateNew,
  onClearFilters,
}) => {
  const t = useTranslator();
  const [selectedJobId, setSelectedJobId] = useState<string | null>(jobs[0]?.id ?? null);
  const [selectedStage, setSelectedStage] = useState<WorkflowNodeStage | null>(null);
  const [orientation, setOrientation] = useState<FlowOrientation>('horizontal');
  const [railOpen, setRailOpen] = useState(true);
  const [zoom, setZoom] = useState(1);
  const [pan, setPan] = useState<{ x: number; y: number }>({ x: 0, y: 0 });
  const [isPanning, setIsPanning] = useState(false);
  const [copiedMermaid, setCopiedMermaid] = useState(false);
  const [extraNodesByJob, setExtraNodesByJob] = useState<Record<string, ExtraWorkflowNode[]>>(() =>
    loadExtraNodesMap(),
  );

  const panStartRef = useRef<{ x: number; y: number; origX: number; origY: number } | null>(null);

  useEffect(() => {
    if (jobs.length === 0) {
      setSelectedJobId(null);
      return;
    }
    if (!selectedJobId || !jobs.some((j) => j.id === selectedJobId)) {
      setSelectedJobId(jobs[0].id);
    }
  }, [jobs, selectedJobId]);

  const activeJob = useMemo(
    () => jobs.find((j) => j.id === selectedJobId) ?? jobs[0] ?? null,
    [jobs, selectedJobId],
  );

  const handleResetView = () => {
    setZoom(1);
    setPan({ x: 0, y: 0 });
  };

  const handleZoomIn = () => setZoom((z) => Math.min(MAX_ZOOM, Number((z + ZOOM_STEP).toFixed(2))));
  const handleZoomOut = () => setZoom((z) => Math.max(MIN_ZOOM, Number((z - ZOOM_STEP).toFixed(2))));

  const handleCanvasWheel = (e: React.WheelEvent<HTMLDivElement>) => {
    if (!e.ctrlKey && !e.metaKey) return;
    e.preventDefault();
    const delta = e.deltaY < 0 ? 0.1 : -0.1;
    setZoom((z) => Math.min(MAX_ZOOM, Math.max(MIN_ZOOM, Number((z + delta).toFixed(2)))));
  };

  const handlePointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    if ((e.target as HTMLElement).closest('button')) return;
    setIsPanning(true);
    panStartRef.current = { x: e.clientX, y: e.clientY, origX: pan.x, origY: pan.y };
    e.currentTarget.setPointerCapture(e.pointerId);
  };

  const handlePointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    if (!isPanning || !panStartRef.current) return;
    const dx = e.clientX - panStartRef.current.x;
    const dy = e.clientY - panStartRef.current.y;
    setPan({ x: panStartRef.current.origX + dx, y: panStartRef.current.origY + dy });
  };

  const handlePointerUp = (e: React.PointerEvent<HTMLDivElement>) => {
    if (!isPanning) return;
    setIsPanning(false);
    panStartRef.current = null;
    if (e.currentTarget.hasPointerCapture(e.pointerId)) {
      e.currentTarget.releasePointerCapture(e.pointerId);
    }
  };

  if (jobs.length === 0 || !activeJob) {
    return (
      <div
        data-testid="schedule-workflows-canvas"
        className="zv-workflow-canvas-grid flex flex-col items-center justify-center py-16 px-6 rounded-3xl bg-zv-surface/25 border border-zv-line text-center gap-5"
      >
        <div className="flex flex-wrap items-center justify-center gap-2 sm:gap-0">
          <div className="relative flex items-center gap-2 px-3.5 py-2 rounded-xl bg-zv-canvas border border-zv-line shadow-xs text-xs">
            <span className="w-5 h-5 rounded-md bg-zv-success-soft text-zv-success flex items-center justify-center">
              <IconClock size={12} />
            </span>
            <span className="font-medium text-zv-primary">{t('schedule.workflows.stageTrigger')}</span>
          </div>
          <div className="hidden sm:flex items-center w-10 px-1">
            <div className="zv-workflow-edge-track w-full" />
            <IconChevronRight size={12} className="-ml-1.5 text-zv-muted shrink-0" />
          </div>
          <div className="relative flex items-center gap-2 px-3.5 py-2 rounded-xl bg-zv-canvas border border-zv-line shadow-xs text-xs">
            <span className="w-5 h-5 rounded-md bg-zv-primary text-zv-canvas flex items-center justify-center">
              <IconRobot size={12} />
            </span>
            <span className="font-medium text-zv-primary">{t('schedule.workflows.stageAgent')}</span>
          </div>
          <div className="hidden sm:flex items-center w-10 px-1">
            <div className="zv-workflow-edge-track w-full" />
            <IconChevronRight size={12} className="-ml-1.5 text-zv-muted shrink-0" />
          </div>
          <div className="relative flex items-center gap-2 px-3.5 py-2 rounded-xl bg-zv-canvas border border-zv-line shadow-xs text-xs">
            <span className="w-5 h-5 rounded-md bg-zv-info-soft text-zv-info flex items-center justify-center">
              <IconSend size={12} />
            </span>
            <span className="font-medium text-zv-primary">{t('schedule.workflows.stageDelivery')}</span>
          </div>
        </div>

        <div className="flex flex-col items-center gap-1.5">
          <span className="text-sm font-semibold text-zv-primary">
            {t('schedule.workflows.emptyTitle')}
          </span>
          <span className="text-xs text-zv-secondary max-w-md leading-relaxed">
            {t('schedule.workflows.emptyBody')}
          </span>
        </div>

        {totalJobsCount === 0 ? (
          <button
            type="button"
            onClick={onCreateNew}
            className="inline-flex items-center gap-1.5 px-4 py-2 rounded-full bg-zv-primary text-zv-canvas hover:opacity-90 text-xs font-medium transition-opacity cursor-pointer"
          >
            <IconPlus size={13} />
            <span>{t('schedule.newTask')}</span>
          </button>
        ) : (
          <button
            type="button"
            onClick={onClearFilters}
            className="inline-flex items-center gap-1.5 px-4 py-1.5 rounded-full bg-zv-canvas border border-zv-line text-zv-primary hover:bg-zv-hover text-xs font-medium transition-colors cursor-pointer"
          >
            <span>{t('action.clearSearch')}</span>
          </button>
        )}
      </div>
    );
  }

  const busy = busyIds.has(activeJob.id);
  const cadenceLabel = formatCadence(activeJob.schedule);
  const deliveryLabel = activeJob.deliver || t('schedule.workflows.sessionOutput');
  const activeExtraNodes = extraNodesByJob[activeJob.id] ?? [];
  const mermaidSource = buildCleanMermaid(
    activeJob,
    cadenceLabel,
    deliveryLabel,
    orientation,
    activeExtraNodes,
  );

  const handleAddExtraNode = (kind: ExtraWorkflowNodeKind, label: string) => {
    const nextNode: ExtraWorkflowNode = {
      id: `${kind}-${Date.now()}`,
      kind,
      label,
    };
    setExtraNodesByJob((prev) => {
      const next = {
        ...prev,
        [activeJob.id]: [...(prev[activeJob.id] ?? []), nextNode],
      };
      saveExtraNodesMap(next);
      return next;
    });
  };

  const handleRemoveExtraNode = (nodeId: string) => {
    setExtraNodesByJob((prev) => {
      const next = {
        ...prev,
        [activeJob.id]: (prev[activeJob.id] ?? []).filter((n) => n.id !== nodeId),
      };
      saveExtraNodesMap(next);
      return next;
    });
  };

  const handleCopyMermaid = () => {
    navigator.clipboard?.writeText(mermaidSource);
    setCopiedMermaid(true);
    setTimeout(() => setCopiedMermaid(false), 1800);
  };

  const handleDownloadMermaid = () => {
    const blob = new Blob([mermaidSource], { type: 'text/plain;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `${activeJob.id}.mmd`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const isVertical = orientation === 'vertical';

  return (
    <div
      data-testid="schedule-workflows-canvas"
      className={`rounded-2xl border border-zv-line bg-zv-canvas overflow-hidden shadow-xs grid grid-cols-1 ${
        railOpen ? 'lg:grid-cols-[216px_1fr]' : 'lg:grid-cols-1'
      } min-h-[500px]`}
    >
      {/* Collapsible Left Workflow Selector Rail */}
      {railOpen && (
        <aside className="bg-zv-surface/35 border-b lg:border-b-0 lg:border-r border-zv-line flex flex-col">
          <div className="px-4 py-3 border-b border-zv-line/70 flex items-center justify-between">
            <span className="text-[11px] font-semibold uppercase tracking-wider text-zv-muted">
              {t('schedule.view.workflows')}
            </span>
            <span className="text-[10.5px] font-mono px-1.5 py-0.5 rounded-md bg-zv-canvas border border-zv-line text-zv-muted">
              {jobs.length}
            </span>
          </div>

          <div className="flex-1 overflow-y-auto p-2 flex flex-col gap-1">
            {jobs.map((job) => {
              const isSelected = job.id === activeJob.id;
              return (
                <button
                  key={job.id}
                  type="button"
                  onClick={() => {
                    setSelectedJobId(job.id);
                    setSelectedStage(null);
                  }}
                  className={`w-full text-left px-3 py-2.5 rounded-xl transition-all cursor-pointer flex items-start gap-2.5 border ${
                    isSelected
                      ? 'bg-zv-canvas border-zv-line shadow-xs text-zv-primary'
                      : 'border-transparent hover:bg-zv-hover/60 text-zv-secondary'
                  }`}
                >
                  <span
                    className={`mt-1.5 w-2 h-2 rounded-full shrink-0 ${
                      job.enabled ? 'bg-zv-success-solid' : 'bg-zv-muted/40'
                    }`}
                  />
                  <div className="min-w-0 flex-1 flex flex-col gap-0.5">
                    <span className="text-xs font-medium truncate text-zv-primary">
                      {job.name || job.id}
                    </span>
                    <span className="text-[11px] text-zv-muted truncate">
                      {formatCadence(job.schedule)}
                    </span>
                  </div>
                </button>
              );
            })}
          </div>
        </aside>
      )}

      {/* Right Interactive Flow & Simplified Mermaid Canvas */}
      <div className="flex flex-col min-w-0 bg-zv-surface/15 relative">
        {/* Top Canvas Toolbar */}
        <div className="px-4 py-2.5 bg-zv-canvas border-b border-zv-line flex flex-wrap items-center justify-between gap-2.5">
          <div className="flex items-center gap-2 min-w-0">
            <button
              type="button"
              onClick={() => setRailOpen((prev) => !prev)}
              title={t('schedule.workflows.toggleRail')}
              aria-label={t('schedule.workflows.toggleRail')}
              className="p-1.5 rounded-lg text-zv-muted hover:text-zv-primary hover:bg-zv-hover transition-colors cursor-pointer shrink-0"
            >
              <IconLayoutSidebar size={15} />
            </button>
            <span className="text-[13px] font-semibold text-zv-primary truncate">
              {activeJob.name || activeJob.id}
            </span>
            <span
              className={`inline-flex items-center gap-1.5 px-2 py-0.5 rounded-full text-[11px] font-medium shrink-0 ${
                activeJob.enabled
                  ? 'bg-zv-success-soft text-zv-success'
                  : 'bg-zv-sunken text-zv-muted'
              }`}
            >
              <span
                className={`w-1.5 h-1.5 rounded-full ${
                  activeJob.enabled ? 'bg-zv-success-solid' : 'bg-zv-muted'
                }`}
              />
              <span>
                {activeJob.enabled ? t('schedule.status.active') : t('schedule.status.paused')}
              </span>
            </span>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              disabled={busy}
              onClick={() => onTrigger(activeJob)}
              className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-zv-primary text-zv-canvas hover:opacity-90 text-[11.5px] font-medium transition-opacity cursor-pointer disabled:opacity-50"
            >
              <IconPlayerPlay size={12} />
              <span>{t('schedule.runNow')}</span>
            </button>

            <button
              type="button"
              disabled={busy}
              onClick={() => onToggle(activeJob)}
              className="px-2.5 py-1 rounded-lg bg-zv-surface/70 border border-zv-line text-[11.5px] font-medium text-zv-secondary hover:text-zv-primary hover:bg-zv-hover transition-colors cursor-pointer disabled:opacity-50"
            >
              {activeJob.enabled ? t('schedule.pause') : t('schedule.resume')}
            </button>

            <button
              type="button"
              data-testid="workflow-add-mcp-node"
              onClick={() => handleAddExtraNode('mcp-tool', 'MCP / Skill')}
              className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-zv-surface/70 border border-zv-line text-[11px] font-medium text-zv-secondary hover:text-zv-primary hover:bg-zv-hover transition-colors cursor-pointer"
            >
              <IconPlus size={11.5} />
              <IconSparkles size={11.5} className="text-zv-accent" />
              <span>MCP</span>
            </button>

            <button
              type="button"
              data-testid="workflow-add-approval-node"
              onClick={() => handleAddExtraNode('approval-gate', t('settings.grants.tabTitle'))}
              className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-zv-surface/70 border border-zv-line text-[11px] font-medium text-zv-secondary hover:text-zv-primary hover:bg-zv-hover transition-colors cursor-pointer"
            >
              <IconPlus size={11.5} />
              <IconShieldCheck size={11.5} className="text-zv-accent" />
              <span>{t('settings.grants.tabTitle')}</span>
            </button>

            <button
              type="button"
              onClick={handleCopyMermaid}
              title={t('schedule.workflows.copyMermaid')}
              aria-label={t('schedule.workflows.copyMermaid')}
              className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-zv-surface/70 border border-zv-line text-[11.5px] font-medium text-zv-secondary hover:text-zv-primary hover:bg-zv-hover transition-colors cursor-pointer"
            >
              {copiedMermaid ? <IconCheck size={12} /> : <IconCopy size={12} />}
              <span>{copiedMermaid ? t('schedule.workflows.copied') : t('schedule.workflows.downloadMermaid')}</span>
            </button>
          </div>
        </div>

        <div
          onWheel={handleCanvasWheel}
            onPointerDown={handlePointerDown}
            onPointerMove={handlePointerMove}
            onPointerUp={handlePointerUp}
            className={`zv-workflow-canvas-grid flex-1 relative overflow-hidden flex items-center justify-center p-6 select-none ${
              isPanning ? 'cursor-grabbing' : 'cursor-grab'
            }`}
          >
            {/* Interactive Pan & Zoom Viewport */}
            <div
              style={{
                transform: `translate3d(${pan.x}px, ${pan.y}px, 0) scale(${zoom})`,
                transformOrigin: 'center center',
              }}
              className={`transition-transform ${isPanning ? 'duration-0' : 'duration-150 ease-out'} ${
                isVertical ? 'w-full max-w-sm' : 'w-max min-w-full px-4'
              }`}
            >
              <div
                className={
                  isVertical
                    ? 'flex flex-col items-center gap-0'
                    : 'flex items-center justify-center gap-0'
                }
              >
                {/* Node 01: Trigger */}
                <button
                  type="button"
                  onClick={() => setSelectedStage((s) => (s === 'trigger' ? null : 'trigger'))}
                  className={`relative text-left rounded-2xl bg-zv-canvas border transition-all cursor-pointer shadow-xs hover:shadow-md ${
                    isVertical ? 'w-full' : 'w-[188px] shrink-0'
                  } ${
                    selectedStage === 'trigger'
                      ? 'border-zv-primary ring-2 ring-zv-primary/15'
                      : 'border-zv-line hover:border-zv-primary/40'
                  }`}
                >
                  <div className="px-3.5 py-2.5 border-b border-zv-line/60 flex items-center justify-between gap-2">
                    <div className="flex items-center gap-2 min-w-0">
                      <span className="w-6 h-6 rounded-lg bg-zv-success-soft text-zv-success flex items-center justify-center shrink-0">
                        <IconClock size={13} />
                      </span>
                      <span className="text-[11.5px] font-semibold text-zv-primary truncate">
                        {t('schedule.workflows.stageTrigger')}
                      </span>
                    </div>
                    <span className="text-[10px] font-mono text-zv-muted">01</span>
                  </div>
                  <div className="px-3.5 py-3 flex flex-col gap-1.5">
                    <span className="text-xs font-medium text-zv-primary truncate">
                      {cadenceLabel}
                    </span>
                    {activeJob.schedule && (
                      <span className="inline-flex self-start px-2 py-0.5 rounded-md bg-zv-sunken text-[10.5px] font-mono text-zv-muted">
                        {activeJob.schedule}
                      </span>
                    )}
                  </div>
                  <span
                    className={
                      isVertical
                        ? 'absolute left-1/2 -translate-x-1/2 -bottom-1.5 w-3 h-3 rounded-full bg-zv-canvas border-2 border-zv-primary/50'
                        : 'absolute -right-1.5 top-1/2 -translate-y-1/2 w-3 h-3 rounded-full bg-zv-canvas border-2 border-zv-primary/50'
                    }
                  />
                </button>

                {/* Added Intermediate Workflow Nodes (MCP / Approval / Transform) */}
                {activeExtraNodes.map((node, idx) => (
                  <React.Fragment key={node.id}>
                    {isVertical ? (
                      <div className="flex flex-col items-center py-1 relative">
                        <div className="w-0.5 h-8 bg-zv-line" />
                        <IconChevronDown size={13} className="-mt-0.5 text-zv-muted" />
                      </div>
                    ) : (
                      <div className="flex items-center relative px-1.5 w-[52px] shrink-0">
                        <div
                          className={`w-full ${
                            activeJob.enabled
                              ? 'zv-workflow-edge-track zv-workflow-edge-track--active'
                              : 'zv-workflow-edge-track'
                          }`}
                        />
                        <IconChevronRight size={13} className="-ml-1.5 text-zv-muted shrink-0" />
                      </div>
                    )}

                    <div
                      data-testid={`workflow-extra-node-${node.kind}`}
                      className={`relative text-left rounded-2xl bg-zv-canvas border border-zv-accent/50 shadow-xs ${
                        isVertical ? 'w-full' : 'w-[178px] shrink-0'
                      }`}
                    >
                      <div className="px-3.5 py-2.5 border-b border-zv-line/60 flex items-center justify-between gap-2">
                        <div className="flex items-center gap-2 min-w-0">
                          <span className="w-6 h-6 rounded-lg bg-zv-accent-soft text-zv-accent flex items-center justify-center shrink-0">
                            {node.kind === 'approval-gate' ? (
                              <IconShieldCheck size={13} />
                            ) : (
                              <IconSparkles size={13} />
                            )}
                          </span>
                          <span className="text-[11.5px] font-semibold text-zv-primary truncate">
                            {node.label}
                          </span>
                        </div>
                        <button
                          type="button"
                          onClick={() => handleRemoveExtraNode(node.id)}
                          aria-label={t('action.close')}
                          className="rounded-md p-0.5 text-zv-muted hover:text-zv-primary hover:bg-zv-hover cursor-pointer"
                        >
                          <IconX size={12} />
                        </button>
                      </div>
                      <div className="px-3.5 py-2.5 text-[11px] text-zv-muted font-mono">
                        {`02.${idx + 1} · ${node.kind}`}
                      </div>
                    </div>
                  </React.Fragment>
                ))}

                {/* Edge 01 -> 02 */}
                {isVertical ? (
                  <div className="flex flex-col items-center py-1 relative">
                    <div className="w-0.5 h-8 bg-zv-line" />
                    <span className="px-2 py-0.5 rounded-full bg-zv-canvas border border-zv-line text-[9.5px] font-mono text-zv-muted">
                      {t('schedule.workflows.edgeTrigger')}
                    </span>
                    <IconChevronDown size={13} className="-mt-0.5 text-zv-muted" />
                  </div>
                ) : (
                  <div className="flex items-center relative px-1.5 w-[52px] shrink-0">
                    <div
                      className={`w-full ${
                        activeJob.enabled
                          ? 'zv-workflow-edge-track zv-workflow-edge-track--active'
                          : 'zv-workflow-edge-track'
                      }`}
                    />
                    <span className="absolute left-1/2 -translate-x-1/2 -top-5 px-2 py-0.5 rounded-full bg-zv-canvas border border-zv-line text-[9.5px] font-mono text-zv-muted whitespace-nowrap">
                      {t('schedule.workflows.edgeTrigger')}
                    </span>
                    <IconChevronRight size={13} className="-ml-1.5 text-zv-muted shrink-0" />
                  </div>
                )}

                {/* Node 02: Agent */}
                <button
                  type="button"
                  onClick={() => setSelectedStage((s) => (s === 'agent' ? null : 'agent'))}
                  className={`relative text-left rounded-2xl bg-zv-canvas border transition-all cursor-pointer shadow-sm hover:shadow-md ${
                    isVertical ? 'w-full' : 'w-[210px] shrink-0'
                  } ${
                    selectedStage === 'agent'
                      ? 'border-zv-primary ring-2 ring-zv-primary/15'
                      : 'border-zv-line hover:border-zv-primary/40'
                  }`}
                >
                  <span
                    className={
                      isVertical
                        ? 'absolute left-1/2 -translate-x-1/2 -top-1.5 w-3 h-3 rounded-full bg-zv-canvas border-2 border-zv-primary/50'
                        : 'absolute -left-1.5 top-1/2 -translate-y-1/2 w-3 h-3 rounded-full bg-zv-canvas border-2 border-zv-primary/50'
                    }
                  />
                  <div className="px-3.5 py-2.5 border-b border-zv-line/60 flex items-center justify-between gap-2">
                    <div className="flex items-center gap-2 min-w-0">
                      <span className="w-6 h-6 rounded-lg bg-zv-primary text-zv-canvas flex items-center justify-center shrink-0">
                        <IconRobot size={13} />
                      </span>
                      <span className="text-[11.5px] font-semibold text-zv-primary truncate">
                        {t('schedule.workflows.stageAgent')}
                      </span>
                    </div>
                    <span className="text-[10px] font-mono text-zv-muted">02</span>
                  </div>
                  <div className="px-3.5 py-3 flex flex-col gap-1">
                    <p className="text-xs text-zv-secondary line-clamp-3 leading-relaxed">
                      {activeJob.prompt || activeJob.name || activeJob.id}
                    </p>
                  </div>
                  <span
                    className={
                      isVertical
                        ? 'absolute left-1/2 -translate-x-1/2 -bottom-1.5 w-3 h-3 rounded-full bg-zv-canvas border-2 border-zv-primary/50'
                        : 'absolute -right-1.5 top-1/2 -translate-y-1/2 w-3 h-3 rounded-full bg-zv-canvas border-2 border-zv-primary/50'
                    }
                  />
                </button>

                {/* Added Intermediate Workflow Nodes (MCP / Approval / Transform) */}
                {activeExtraNodes.map((node, idx) => (
                  <React.Fragment key={node.id}>
                    {isVertical ? (
                      <div className="flex flex-col items-center py-1 relative">
                        <div className="w-0.5 h-8 bg-zv-line" />
                        <IconChevronDown size={13} className="-mt-0.5 text-zv-muted" />
                      </div>
                    ) : (
                      <div className="flex items-center relative px-1.5 w-[52px] shrink-0">
                        <div
                          className={`w-full ${
                            activeJob.enabled
                              ? 'zv-workflow-edge-track zv-workflow-edge-track--active'
                              : 'zv-workflow-edge-track'
                          }`}
                        />
                        <IconChevronRight size={13} className="-ml-1.5 text-zv-muted shrink-0" />
                      </div>
                    )}

                    <div
                      data-testid={`workflow-extra-node-${node.kind}`}
                      className={`relative text-left rounded-2xl bg-zv-canvas border border-zv-accent/50 shadow-xs ${
                        isVertical ? 'w-full' : 'w-[178px] shrink-0'
                      }`}
                    >
                      <div className="px-3.5 py-2.5 border-b border-zv-line/60 flex items-center justify-between gap-2">
                        <div className="flex items-center gap-2 min-w-0">
                          <span className="w-6 h-6 rounded-lg bg-zv-accent-soft text-zv-accent flex items-center justify-center shrink-0">
                            {node.kind === 'approval-gate' ? (
                              <IconShieldCheck size={13} />
                            ) : (
                              <IconSparkles size={13} />
                            )}
                          </span>
                          <span className="text-[11.5px] font-semibold text-zv-primary truncate">
                            {node.label}
                          </span>
                        </div>
                        <button
                          type="button"
                          onClick={() => handleRemoveExtraNode(node.id)}
                          aria-label={t('action.close')}
                          className="rounded-md p-0.5 text-zv-muted hover:text-zv-primary hover:bg-zv-hover cursor-pointer"
                        >
                          <IconX size={12} />
                        </button>
                      </div>
                      <div className="px-3.5 py-2.5 text-[11px] text-zv-muted font-mono">
                        {`02.${idx + 1} · ${node.kind}`}
                      </div>
                    </div>
                  </React.Fragment>
                ))}

                {/* Edge 02 -> 03 */}
                {isVertical ? (
                  <div className="flex flex-col items-center py-1 relative">
                    <div className="w-0.5 h-8 bg-zv-line" />
                    <span className="px-2 py-0.5 rounded-full bg-zv-canvas border border-zv-line text-[9.5px] font-mono text-zv-muted">
                      {t('schedule.workflows.edgeOutput')}
                    </span>
                    <IconChevronDown size={13} className="-mt-0.5 text-zv-muted" />
                  </div>
                ) : (
                  <div className="flex items-center relative px-1.5 w-[52px] shrink-0">
                    <div
                      className={`w-full ${
                        activeJob.enabled
                          ? 'zv-workflow-edge-track zv-workflow-edge-track--active'
                          : 'zv-workflow-edge-track'
                      }`}
                    />
                    <span className="absolute left-1/2 -translate-x-1/2 -top-5 px-2 py-0.5 rounded-full bg-zv-canvas border border-zv-line text-[9.5px] font-mono text-zv-muted whitespace-nowrap">
                      {t('schedule.workflows.edgeOutput')}
                    </span>
                    <IconChevronRight size={13} className="-ml-1.5 text-zv-muted shrink-0" />
                  </div>
                )}

                {/* Node 03: Delivery */}
                <button
                  type="button"
                  onClick={() => setSelectedStage((s) => (s === 'delivery' ? null : 'delivery'))}
                  className={`relative text-left rounded-2xl bg-zv-canvas border transition-all cursor-pointer shadow-xs hover:shadow-md ${
                    isVertical ? 'w-full' : 'w-[188px] shrink-0'
                  } ${
                    selectedStage === 'delivery'
                      ? 'border-zv-primary ring-2 ring-zv-primary/15'
                      : 'border-zv-line hover:border-zv-primary/40'
                  }`}
                >
                  <span
                    className={
                      isVertical
                        ? 'absolute left-1/2 -translate-x-1/2 -top-1.5 w-3 h-3 rounded-full bg-zv-canvas border-2 border-zv-primary/50'
                        : 'absolute -left-1.5 top-1/2 -translate-y-1/2 w-3 h-3 rounded-full bg-zv-canvas border-2 border-zv-primary/50'
                    }
                  />
                  <div className="px-3.5 py-2.5 border-b border-zv-line/60 flex items-center justify-between gap-2">
                    <div className="flex items-center gap-2 min-w-0">
                      <span className="w-6 h-6 rounded-lg bg-zv-info-soft text-zv-info flex items-center justify-center shrink-0">
                        <IconSend size={13} />
                      </span>
                      <span className="text-[11.5px] font-semibold text-zv-primary truncate">
                        {t('schedule.workflows.stageDelivery')}
                      </span>
                    </div>
                    <span className="text-[10px] font-mono text-zv-muted">03</span>
                  </div>
                  <div className="px-3.5 py-3 flex flex-col gap-1">
                    <span className="text-xs font-medium text-zv-primary truncate">
                      {deliveryLabel}
                    </span>
                    <span className="text-[11px] text-zv-muted truncate">
                      {activeJob.enabled ? t('schedule.status.active') : t('schedule.status.paused')}
                    </span>
                  </div>
                </button>
              </div>
            </div>

            {/* Floating Bottom-Left Canvas Controls Dock (Zoom, Reset, Orientation) */}
            <div
              data-testid="workflow-canvas-controls"
              className="absolute bottom-4 left-4 inline-flex items-center gap-0.5 p-1 rounded-xl bg-zv-canvas/95 backdrop-blur-xs border border-zv-line shadow-sm"
            >
              <button
                type="button"
                onClick={handleZoomOut}
                title={t('schedule.workflows.zoomOut')}
                aria-label={t('schedule.workflows.zoomOut')}
                className="p-1.5 rounded-lg text-zv-muted hover:text-zv-primary hover:bg-zv-hover transition-colors cursor-pointer"
              >
                <IconMinus size={13} />
              </button>
              <span className="px-1.5 text-[11px] font-mono text-zv-secondary min-w-[42px] text-center">
                {Math.round(zoom * 100)}%
              </span>
              <button
                type="button"
                onClick={handleZoomIn}
                title={t('schedule.workflows.zoomIn')}
                aria-label={t('schedule.workflows.zoomIn')}
                className="p-1.5 rounded-lg text-zv-muted hover:text-zv-primary hover:bg-zv-hover transition-colors cursor-pointer"
              >
                <IconPlus size={13} />
              </button>
              <div className="w-px h-4 bg-zv-line mx-0.5" />
              <button
                type="button"
                onClick={handleResetView}
                title={t('schedule.workflows.resetView')}
                aria-label={t('schedule.workflows.resetView')}
                className="p-1.5 rounded-lg text-zv-muted hover:text-zv-primary hover:bg-zv-hover transition-colors cursor-pointer"
              >
                <IconFocusCentered size={13} />
              </button>
              <button
                type="button"
                onClick={() => setOrientation((o) => (o === 'horizontal' ? 'vertical' : 'horizontal'))}
                title={
                  isVertical
                    ? t('schedule.workflows.layoutHorizontal')
                    : t('schedule.workflows.layoutVertical')
                }
                aria-label={
                  isVertical
                    ? t('schedule.workflows.layoutHorizontal')
                    : t('schedule.workflows.layoutVertical')
                }
                className="p-1.5 rounded-lg text-zv-muted hover:text-zv-primary hover:bg-zv-hover transition-colors cursor-pointer"
              >
                {isVertical ? <IconArrowsHorizontal size={13} /> : <IconArrowsVertical size={13} />}
              </button>
            </div>

            {/* Contextual Floating Node Inspector (only shown when a node is clicked) */}
            {selectedStage && (
              <div className="absolute bottom-4 right-4 max-w-sm rounded-2xl bg-zv-canvas/95 backdrop-blur-xs border border-zv-line px-4 py-3 shadow-md flex items-start justify-between gap-3">
                <div className="min-w-0 flex flex-col gap-0.5">
                  <span className="text-[10.5px] font-semibold uppercase tracking-wider text-zv-muted">
                    {selectedStage === 'trigger'
                      ? t('schedule.workflows.stageTrigger')
                      : selectedStage === 'agent'
                      ? t('schedule.workflows.stageAgent')
                      : t('schedule.workflows.stageDelivery')}
                  </span>
                  <p className="text-xs text-zv-primary leading-relaxed break-words">
                    {selectedStage === 'trigger'
                      ? `${cadenceLabel}${activeJob.schedule ? ` • ${activeJob.schedule}` : ''}`
                      : selectedStage === 'agent'
                      ? activeJob.prompt || activeJob.name || activeJob.id
                      : deliveryLabel}
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => setSelectedStage(null)}
                  className="p-1 rounded-lg text-zv-muted hover:text-zv-primary hover:bg-zv-hover transition-colors cursor-pointer shrink-0"
                >
                  <IconX size={13} />
                </button>
              </div>
            )}
          </div>
      </div>
    </div>
  );
};
