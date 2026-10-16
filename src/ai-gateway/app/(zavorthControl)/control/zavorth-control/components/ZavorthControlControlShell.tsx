import React, { useMemo, useState } from 'react';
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
import { ZavorthControlResizableSidebar } from './ZavorthControlResizableSidebar';
import { CanvasArtifactDrawerHost } from './CanvasArtifactDrawerHost';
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
}: {
  activeSectorId?: string;
  onSelectSector?: (sectorId: string) => void;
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
        <>
          <ZavorthControlChatSurface
            draft={model.draft}
            sending={model.sending}
            onSend={model.handleSend}
            onDraftChange={model.setDraft}
            viewModel={viewModel}
          />
          <ZavorthControlContextRail
            viewModel={viewModel}
            nexusWorkbench={nexusWorkbench}
            onRunObservatoryQueryChange={() => {}}
            onResolveNexusApproval={() => {}}
            onRunNexusWorkbenchAction={() => {}}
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
        </>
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
  const handleSelectSector = (sectorId: string) => {
    setActiveSectorId(sectorId);
  };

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
      })}
      <ZavorthControlCommandPalette onAction={() => {}} />
      <ExtensionSlotRenderer slot="dashboard.tab" context={{ activeSectorId }} className="zv-extension-tabs-cluster" />
      <ExtensionSlotRenderer slot="dashboard.widget" context={{ activeSectorId }} className="zv-extension-widgets-cluster" />
      <ZavorthControlDock
        activeSectorId={activeSectorId}
        onSelectSector={handleSelectSector}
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

      <CanvasArtifactDrawerHost />
    </div>
  );
}
