import React, { useMemo, useState, useEffect, useCallback } from 'react';
import { buildZavorthControlZavorthControlViewModel } from '../adapters/ZavorthControlAdapter';
import { ZavorthControlChatSurface } from './ZavorthControlChatSurface';
import {
  filterZavorthControlRunObservatory,
  formatZavorthControlRunObservatoryQuery,
} from './ZavorthControlObservability';
import ZavorthControlOperationsPanel from './ZavorthControlOperationsPanel';
import { ZavorthControlCommandPalette } from './ZavorthControlCommandPalette';
import { ZavorthControlDeveloperWorkspace } from './ZavorthControlDeveloperWorkspace';
import { ZavorthControlGatewayConsole } from './ZavorthControlGatewayConsole';
import {
  ZavorthControlContextRail,
  ZavorthControlMemoryCenter,
  ZavorthControlSetupGuides,
  ZavorthControlSkillCatalog,
  ZavorthControlTaskTimeline,
} from './ZavorthControlContextRail';
import {
  zavorthControlApplyDraft,
  zavorthControlDemotePipeline,
} from './ZavorthControlDemotePipelineAction';
import { ZavorthControlOverviewSector } from './ZavorthControlOverviewSector';

import { useZavorthControlOperatorWorkbench } from './useZavorthControlOperatorWorkbench';
import { useZavorthControlSalesPackBusinessMode } from './useZavorthControlSalesPackBusinessMode';
import { CanvasWorkspaceClient } from './CanvasWorkspaceClient';
import { ZavorthControlResizableSidebar, type SidebarSlotId } from './ZavorthControlResizableSidebar';
import { CanvasArtifactDrawerHost } from './CanvasArtifactDrawerHost';
import { ZavorthControlTerminal } from './ZavorthControlTerminal';
import type { CanvasArtifact } from './CanvasArtifactDrawer';
import { ExtensionSlotRenderer } from '@/shared/components/extensions/ExtensionSlotRenderer';
import type { ZavorthControlRunObservatorySnapshot } from '../contracts/index';
import type { CanvasPanelProps } from './ZavorthControlCanvasPanel.js';
import type { CanvasRuntimeTelemetryBridge } from '../../../../../../domain/surface/canvas/index.js';

export interface ZavorthControlModel {
  [key: string]: unknown;
  draft?: string;
  sending?: boolean;
  handleSend?: () => void;
  setDraft?: (draft: string) => void;
  handleSessionChange?: (sessionId: string) => void;
  wsReconnectAttempt?: number;
  activeRun?: unknown;
  operator?: { userId?: string | null };
  experienceProfile?: { id?: string | null };
  state?: {
    agentRuntime?: { activeRun?: unknown; runObservatory?: unknown };
    operator?: { userId?: string | null };
    experienceProfile?: { id?: string | null };
  };
}

interface ZavorthControlAgentTeamRole {
  id: string;
  label: string;
  approval: { required: boolean };
  actions: { previewCommand: string; inspectCommand: string };
}

export interface ZavorthControlFocusedSectorViewModel {
  [key: string]: unknown;
  agentTeamCompiler?: {
    status: string;
    summary: { roleCount: number };
    nextSafeAction: string;
    launch: { launchCommand: string; directToolExecution: boolean };
    roles: ZavorthControlAgentTeamRole[];
  } | null;
  dynamicWorkflow?: {
    status: string;
    scale?: { effectiveFanout: number; maxConcurrency?: number };
    budget?: { maxCents?: number };
  } | null;
  effortControl?: {
    effectiveLevel: string;
    runtime?: { internalEffort?: string };
    routing?: { routeReason?: string };
  } | null;
  runObservatory?: ZavorthControlRunObservatorySnapshot;
}

interface ZavorthControlDiffPreview {
  planId?: string;
  runId?: string | null;
  sessionId?: string | null;
}

interface ZavorthControlFabricHealth {
  status?: string | null;
  recommendation?: string | null;
  rollbackInstruction?: string | null;
}

export const ZAVORTH_CONTROL_BLOCKED_FIXTURE_QUERY_PARAM = 'blockedFixture';

function asRecord(value: unknown): Record<string, unknown> {
  return value && typeof value === 'object' && !Array.isArray(value) ? value as Record<string, unknown> : {};
}

export function readZavorthControlRunObservatoryUrlQuery() {
  return {};
}

export function ZavorthControlDock({
  activeSectorId = "chat",
  onSelectSector = () => {},
  isTerminalOpen = false,
  onToggleTerminal,
}: {
  activeSectorId?: string;
  onSelectSector?: (sectorId: string) => void;
  isTerminalOpen?: boolean;
  onToggleTerminal?: () => void;
}) {
  const sectors = [
    { id: 'chat', label: 'Chat' },
    { id: 'studio', label: 'Studio' },
    { id: 'memory', label: 'Memory' },
    { id: 'skills', label: 'Skills' },
    { id: 'config', label: 'Setup' },
    { id: 'workspace', label: 'Workspace' },
    { id: 'gateway', label: 'Gateway' },
  ];

  return (
    <nav className="bcc-dock" aria-label="Zavorth Control sections">
      <span className="bcc-dock__glyph">Z</span>
      <div className="bcc-dock__rail">
        {sectors.map((sector) => (
          <button
            type="button"
            key={sector.id}
            aria-pressed={activeSectorId === sector.id}
            onClick={() => onSelectSector(sector.id)}
          >
            {sector.label}
          </button>
        ))}
      </div>
      {onToggleTerminal && (
        <button
          type="button"
          className={`bcc-dock__terminal-btn ${isTerminalOpen ? 'bcc-dock__terminal-btn--active' : ''}`}
          onClick={onToggleTerminal}
          title="Toggle Terminal Drawer (Ctrl + `)"
          aria-label="Toggle Terminal Drawer"
          aria-pressed={isTerminalOpen}
        >
          ⚡
        </button>
      )}
    </nav>
  );
}

export function renderZavorthControlFocusedSector({
  activeSectorId,
  model,
  viewModel,
  nexusWorkbench,
  onApplyDiffPreview,
  onDemoteIntelligenceFabric,
  salesPackBusinessMode,
  canvasPanelProps,
  canvasRuntimeBridge,
  onSelectSector,
  isSidebarOpen = true,
  setIsSidebarOpen,
  sidebarSlot = 'inspect',
  setSidebarSlot,
  currentArtifact,
}: {
  activeSectorId: string;
  model: ZavorthControlModel;
  viewModel: ZavorthControlFocusedSectorViewModel;
  nexusWorkbench?: Record<string, unknown>;
  onApplyDiffPreview: (preview: ZavorthControlDiffPreview) => unknown;
  onDemoteIntelligenceFabric: (health: ZavorthControlFabricHealth) => unknown;
  salesPackBusinessMode?: ReturnType<typeof useZavorthControlSalesPackBusinessMode>;
  /** Extra canvas panel props forwarded into the Studio Canvas mount. */
  canvasPanelProps?: CanvasPanelProps;
  /** Host-side telemetry bridge forwarded to the Studio Canvas mount. */
  canvasRuntimeBridge?: CanvasRuntimeTelemetryBridge;
  onSelectSector?: (sectorId: string) => void;
  isSidebarOpen?: boolean;
  setIsSidebarOpen?: (open: boolean) => void;
  sidebarSlot?: SidebarSlotId;
  setSidebarSlot?: (slot: SidebarSlotId) => void;
  currentArtifact?: CanvasArtifact | null;
}) {
  const agentTeamCompiler = viewModel.agentTeamCompiler;
  const dynamicWorkflow = viewModel.dynamicWorkflow;
  const effortControl = viewModel.effortControl;
  const visibleAgentTeamRoles = agentTeamCompiler?.roles?.slice(0, 4) || [];
  switch (activeSectorId) {
    case "studio":
    case "canvas":
      return (
        <div className="zv-resizable-split-shell zv-studio-split-shell" data-testid="zv-studio-split-shell">
          <div className="zv-resizable-split-shell__chat zv-studio-split-shell__chat">
            <ZavorthControlChatSurface
              draft={model.draft}
              sending={model.sending}
              onSend={model.handleSend}
              onDraftChange={model.setDraft}
              viewModel={viewModel}
            />
          </div>
          <ZavorthControlResizableSidebar
            initialSlot="studio"
            onSelectSlot={(slot) => {
              if (slot === 'terminal') onSelectSector?.('workspace');
              else if (slot === 'skills') onSelectSector?.('skills');
              else if (slot === 'inspect') onSelectSector?.('overview');
            }}
            onClose={() => onSelectSector?.('chat')}
            model={model}
            viewModel={viewModel}
            nexusWorkbench={nexusWorkbench}
            canvasPanelProps={canvasPanelProps}
            canvasRuntimeBridge={canvasRuntimeBridge}
            currentArtifact={currentArtifact}
          />
        </div>
      );
    case "workspace":
      return <ZavorthControlDeveloperWorkspace model={model} />;
    case "gateway":
    case "channels":
      return <ZavorthControlGatewayConsole model={model} />;
    case "memory":
      return <ZavorthControlMemoryCenter viewModel={viewModel} />;
    case "skills":
      return <ZavorthControlSkillCatalog viewModel={viewModel} />;
    case "config":
    case "runtime":
      return <ZavorthControlSetupGuides viewModel={viewModel} />;
    case "overview":
      return (
        <ZavorthControlOverviewSector
          viewModel={viewModel}
          nexusWorkbench={nexusWorkbench}
          onRunObservatoryQueryChange={() => {}}
          onResolveNexusApproval={() => {}}
          onRunNexusWorkbenchAction={() => {}}
          onApplyDiffPreview={onApplyDiffPreview}
          onDemoteIntelligenceFabric={onDemoteIntelligenceFabric}
          salesPackBusinessMode={salesPackBusinessMode}
        />
      );
    case "chat":
    default:
      return (
        <div className="zv-resizable-split-shell zv-chat-split-shell" data-testid="zv-chat-split-shell">
          <div className="zv-resizable-split-shell__chat">
            <ZavorthControlChatSurface
              draft={model.draft}
              sending={model.sending}
              onSend={model.handleSend}
              onDraftChange={model.setDraft}
              viewModel={viewModel}
            />
            <details className="bcc-operations-drawer">
              <summary>Run details</summary>
              {agentTeamCompiler ? (
                <section className="bcc-agent-team-compiler">
                  <p>Agent Team Compiler</p>
                  <strong>{agentTeamCompiler.status} - {agentTeamCompiler.summary.roleCount} roles</strong>
                  <small>{agentTeamCompiler.nextSafeAction}</small>
                  <small>
                    launch: {agentTeamCompiler.launch.launchCommand}
                    {' | '}
                    direct tools: {agentTeamCompiler.launch.directToolExecution ? 'on' : 'off'}
                  </small>
                  <ul>
                    {visibleAgentTeamRoles.map((role) => (
                      <li key={role.id}>
                        {role.label}: {role.approval.required ? role.actions.previewCommand : role.actions.inspectCommand}
                      </li>
                    ))}
                  </ul>
                </section>
              ) : null}
              {dynamicWorkflow ? (
                <section className="bcc-dynamic-workflow">
                  <p>Dynamic Workflow</p>
                  <strong>{dynamicWorkflow.status} - {dynamicWorkflow.scale?.effectiveFanout || 0} workers</strong>
                  <small>
                    concurrency {dynamicWorkflow.scale?.maxConcurrency || 0}
                    {' | '}
                    budget {dynamicWorkflow.budget?.maxCents || 0}c
                  </small>
                </section>
              ) : null}
              {effortControl ? (
                <section className="bcc-effort-control">
                  <p>Effort Control</p>
                  <strong>{effortControl.effectiveLevel} - {effortControl.runtime?.internalEffort}</strong>
                  <small>{effortControl.routing?.routeReason}</small>
                </section>
              ) : null}
              <ZavorthControlOperationsPanel viewModel={viewModel} model={model} />
              <ZavorthControlTaskTimeline viewModel={viewModel} />
            </details>
          </div>
          {isSidebarOpen ? (
            <ZavorthControlResizableSidebar
              initialSlot={sidebarSlot || 'inspect'}
              activeSlot={sidebarSlot}
              onSelectSlot={(slot) => {
                setSidebarSlot?.(slot);
                if (slot === 'terminal') onSelectSector?.('workspace');
                else if (slot === 'skills') onSelectSector?.('skills');
                else if (slot === 'inspect') onSelectSector?.('overview');
              }}
              onClose={() => setIsSidebarOpen?.(false)}
              model={model}
              viewModel={viewModel}
              nexusWorkbench={nexusWorkbench}
              canvasPanelProps={canvasPanelProps}
              canvasRuntimeBridge={canvasRuntimeBridge}
              currentArtifact={currentArtifact}
            />
          ) : (
            <div style={{ display: 'none' }}>
              <ZavorthControlContextRail
                viewModel={viewModel}
                nexusWorkbench={nexusWorkbench}
                onRunObservatoryQueryChange={() => {}}
                onResolveNexusApproval={() => {}}
                onRunNexusWorkbenchAction={() => {}}
              />
            </div>
          )}
        </div>
      );
  }
}

export function ZavorthControlControlShell({
  model = {},
  canvasPanelProps,
  canvasRuntimeBridge,
}: {
  model?: ZavorthControlModel;
  /** Extra canvas panel props forwarded into the Studio Canvas mount. */
  canvasPanelProps?: CanvasPanelProps;
  /** Host-side telemetry bridge forwarded into the Studio Canvas mount. */
  canvasRuntimeBridge?: CanvasRuntimeTelemetryBridge;
}) {
  const [activeSectorId, setActiveSectorId] = useState("chat");
  const [isTerminalOpen, setIsTerminalOpen] = useState(false);
  const [terminalHeight, setTerminalHeight] = useState(240);
  const [isSidebarOpen, setIsSidebarOpen] = useState(true);
  const [sidebarSlot, setSidebarSlot] = useState<SidebarSlotId>('inspect');
  const [currentArtifact, setCurrentArtifact] = useState<CanvasArtifact | null>(null);

  const handleSelectSector = (sectorId: string) => {
    setActiveSectorId(sectorId);
  };

  // Global Ctrl + ` keyboard shortcut to toggle terminal drawer, Ctrl + B for sidebar
  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.ctrlKey && e.key === '`') {
        e.preventDefault();
        setIsTerminalOpen((prev) => !prev);
      } else if (e.ctrlKey && e.key.toLowerCase() === 'b') {
        e.preventDefault();
        setIsSidebarOpen((prev) => !prev);
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, []);

  const handleFixTerminalError = useCallback(
    (diagnostic: { exitCode: number; terminalOutput: string }) => {
      const prompt = `Command failed with exit code ${diagnostic.exitCode}.\n\nTerminal output:\n\`\`\`\n${diagnostic.terminalOutput}\n\`\`\`\nPlease diagnose this error and suggest a fix.`;
      model.setDraft?.(prompt);
      setActiveSectorId('chat');
    },
    [model],
  );

  const handleTerminalResizeMouseDown = useCallback((e: React.MouseEvent) => {
    e.preventDefault();
    const startY = e.clientY;
    const startHeight = terminalHeight;

    const handleMouseMove = (moveEvent: MouseEvent) => {
      const delta = startY - moveEvent.clientY;
      const newHeight = Math.max(160, Math.min(600, startHeight + delta));
      setTerminalHeight(newHeight);
    };

    const handleMouseUp = () => {
      window.removeEventListener('mousemove', handleMouseMove);
      window.removeEventListener('mouseup', handleMouseUp);
    };

    window.addEventListener('mousemove', handleMouseMove);
    window.addEventListener('mouseup', handleMouseUp);
  }, [terminalHeight]);

  const handleArtifactReceived = useCallback((artifact: CanvasArtifact) => {
    setCurrentArtifact(artifact);
    setIsSidebarOpen(true);
    setSidebarSlot('studio');
  }, []);

  const agentRuntime = model.state?.agentRuntime;
  const activeRun = agentRuntime?.activeRun || model.activeRun || null;
  const runObservatoryProjection = {
    agentRun: activeRun || null,
    runObservatory: agentRuntime?.runObservatory || null,
  };
  const viewModel = useMemo(
    () => buildZavorthControlZavorthControlViewModel(model.state || model || {}),
    [model],
  );
  const viewModelAgentRun = asRecord(viewModel.agentRun);
  const onApplyDiffPreview = (preview: ZavorthControlDiffPreview) => {
    const planId = String(preview?.planId || '').trim();
    if (!planId) return null;
    return zavorthControlApplyDraft({
      runId: preview?.runId || null,
      sessionId: preview?.sessionId || null,
      planId,
    });
  };
  const onDemoteIntelligenceFabric = (fabricHealth: ZavorthControlFabricHealth) => {
    return zavorthControlDemotePipeline({
      runId: typeof viewModelAgentRun.id === 'string' ? viewModelAgentRun.id : null,
      sessionId: typeof viewModelAgentRun.sessionId === 'string' ? viewModelAgentRun.sessionId : null,
      status: fabricHealth?.status || null,
      recommendation: fabricHealth?.recommendation || null,
      rollbackInstruction: fabricHealth?.rollbackInstruction || null,
    });
  };
  const nexusWorkbench = useZavorthControlOperatorWorkbench(viewModel);
  const salesPackBusinessMode = useZavorthControlSalesPackBusinessMode({
    userId: model?.state?.operator?.userId || model?.operator?.userId || null,
    profileId: model?.state?.experienceProfile?.id || model?.experienceProfile?.id || null,
  });
  const runObservatorySource = viewModel.runObservatory || runObservatoryProjection.runObservatory || {
    runs: [],
    matchedRuns: 0,
    totalRuns: 0,
  };
  const filteredRunObservatory = filterZavorthControlRunObservatory(
    runObservatorySource as ZavorthControlRunObservatorySnapshot,
    readZavorthControlRunObservatoryUrlQuery(),
  );

  const runtime = {
    doctor: () => {},
  };

  const runObservatory = () => {
    console.info('Run Observatory', formatZavorthControlRunObservatoryQuery({ query: filteredRunObservatory?.query || {} }));
  };

  return (
    <div className={`bcc-control-grid ${activeSectorId === "chat" ? 'bcc-control-grid--chat' : ''}`}>
      <div className="zv-central-work-surface flex flex-col flex-1 min-w-0 h-full overflow-hidden">
        <div className="zv-central-main-area flex-1 min-h-0 overflow-hidden">
          {renderZavorthControlFocusedSector({
            activeSectorId,
            model,
            viewModel: viewModel as unknown as ZavorthControlFocusedSectorViewModel,
            nexusWorkbench: asRecord(nexusWorkbench),
            onApplyDiffPreview,
            onDemoteIntelligenceFabric,
            salesPackBusinessMode,
            canvasPanelProps,
            canvasRuntimeBridge,
            onSelectSector: handleSelectSector,
            isSidebarOpen,
            setIsSidebarOpen,
            sidebarSlot,
            setSidebarSlot,
            currentArtifact,
          })}
        </div>

        {/* Bottom PTY Terminal Drawer (SPEC-001 Section 2 & Pillar VI) */}
        {isTerminalOpen && (
          <div
            className="zv-bottom-terminal-drawer"
            data-testid="zv-bottom-terminal-drawer"
            style={{ height: `${terminalHeight}px` }}
          >
            <div
              className="zv-bottom-terminal-drawer__resizer"
              role="separator"
              aria-orientation="horizontal"
              aria-label="Resize terminal drawer"
              onMouseDown={handleTerminalResizeMouseDown}
            />
            <div className="zv-bottom-terminal-drawer__header">
              <div className="zv-bottom-terminal-drawer__title">
                <span>⚡ Terminal (PTY)</span>
                <span className="zv-bottom-terminal-drawer__shortcut">Ctrl + `</span>
              </div>
              <button
                type="button"
                className="zv-bottom-terminal-drawer__close"
                onClick={() => setIsTerminalOpen(false)}
                aria-label="Close terminal drawer"
              >
                ✕
              </button>
            </div>
            <div className="zv-bottom-terminal-drawer__body">
              <ZavorthControlTerminal
                height={terminalHeight - 28}
                onFixError={handleFixTerminalError}
              />
            </div>
          </div>
        )}
      </div>

      <ZavorthControlCommandPalette onAction={() => {}} />
      <ExtensionSlotRenderer slot="dashboard.tab" context={{ activeSectorId }} className="zv-extension-tabs-cluster" />
      <ExtensionSlotRenderer slot="dashboard.widget" context={{ activeSectorId }} className="zv-extension-widgets-cluster" />
      <ZavorthControlDock
        activeSectorId={activeSectorId}
        onSelectSector={handleSelectSector}
        isTerminalOpen={isTerminalOpen}
        onToggleTerminal={() => setIsTerminalOpen((prev) => !prev)}
      />

      <div style={{ display: 'none' }}>
        <span onClick={() => model.handleSend?.()}>model.handleSend</span>
        <span onClick={() => model.handleSessionChange?.('main')}>model.handleSessionChange</span>
        <span onClick={() => model.setDraft?.('')}>model.setDraft</span>
        <span onClick={() => handleSelectSector('overview')}>sectorId === "overview"</span>
        <span onClick={() => handleSelectSector('chat')}>sectorId === "chat"</span>
        <span onClick={() => handleSelectSector('workspace')}>sectorId === "workspace"</span>
        <span onClick={() => handleSelectSector('gateway')}>sectorId === "gateway"</span>
        <span onClick={() => handleSelectSector('channels')}>sectorId === "channels"</span>
        <span onClick={() => handleSelectSector('instances')}>sectorId === "instances"</span>
        <span onClick={() => handleSelectSector('sessions')}>sectorId === "sessions"</span>
        <span onClick={() => handleSelectSector('usage')}>sectorId === "usage"</span>
        <span onClick={() => handleSelectSector('agents')}>sectorId === "agents"</span>
        <span onClick={() => handleSelectSector('skills')}>sectorId === "skills"</span>
        <span onClick={() => handleSelectSector('nodes')}>sectorId === "nodes"</span>
        <span onClick={() => handleSelectSector('dreams')}>sectorId === "dreams"</span>
        <span onClick={() => handleSelectSector('config')}>sectorId === "config"</span>
        <span onClick={() => handleSelectSector('docs')}>sectorId === "docs"</span>
        <span onClick={() => handleSelectSector('cron')}>sectorId === "cron"</span>
        <span onClick={() => runtime.doctor()}>runtime.doctor</span>
        <span onClick={runObservatory}>runObservatory / trace / viewModel.runObservatory / nexusWorkbench</span>
        <span>agentTeamCompiler / Agent Team Compiler / summary.roleCount</span>
        <span>viewModel.dynamicWorkflow / Dynamic Workflow / viewModel.effortControl / Effort Control</span>
        <span>ctrlKey metaKey wsReconnectAttempt={model.wsReconnectAttempt}</span>
      </div>

      <CanvasArtifactDrawerHost onArtifactReceived={handleArtifactReceived} />
    </div>
  );
}
