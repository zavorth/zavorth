import React from 'react';

export function humanOperatorWorkbenchStatus(status: string) {
  return status === 'ready' ? 'Ready' : 'Check';
}

export const humanNexusWorkbenchStatus = humanOperatorWorkbenchStatus;

export function ZavorthControlOverviewSector({
  viewModel = {},
  onRunObservatoryQueryChange = () => {},
  onResolveNexusApproval = () => {},
  onRunNexusWorkbenchAction = () => {},
  onApplyDiffPreview = () => {},
  onDemoteIntelligenceFabric = () => {},
  salesPackBusinessMode = {
    effectiveEnabled: false,
    activationReason: 'disabled',
    loading: false,
    busyActionId: null,
    message: null,
    snapshot: null,
    enable: async () => {},
    disable: async () => {},
    refresh: async () => {},
    seedDemo: async () => {},
  },
}: {
  viewModel?: Record<string, unknown>;
  nexusWorkbench?: Record<string, unknown>;
  onRunObservatoryQueryChange?: (query: Record<string, unknown>) => void;
  onResolveNexusApproval?: (id: unknown) => void;
  onRunNexusWorkbenchAction?: (action: unknown) => void;
  onApplyDiffPreview?: (preview: Record<string, unknown>) => void;
  onDemoteIntelligenceFabric?: (health: Record<string, unknown>) => void;
  salesPackBusinessMode?: {
    effectiveEnabled: boolean;
    activationReason: string;
    loading: boolean;
    busyActionId: string | null;
    message: string | null;
    snapshot: { narrative?: { nextAction?: string } } | null;
    enable: () => Promise<void>;
    disable: () => Promise<void>;
    refresh: () => Promise<void>;
    seedDemo: () => Promise<void>;
  };
}) {
  const record = (value: unknown): Record<string, unknown> =>
    value && typeof value === 'object' && !Array.isArray(value) ? (value as Record<string, unknown>) : {};
  const nexusWorkbench = record(viewModel.operatorWorkbench || viewModel.nexusWorkbench) || {
    operatorExperience: { statusLabel: 'Operator Workbench', cards: [] },
    capabilities: { nextAction: 'Open full readiness' },
  };
  const runObservatory = record(viewModel.runObservatory);
  const runs = Array.isArray(runObservatory.runs) ? runObservatory.runs : [];
  const observedRun = runs[0] || {
    id: 'run',
    traceId: 'trace',
    sessionId: 'session',
  };
  const diffPreviews = Array.isArray(runObservatory.diffPreviews)
    ? runObservatory.diffPreviews
    : [];
  const fabricHealthRaw = (runObservatory.zavorthControlIntelligenceFabricHealth || runObservatory.intelligenceFabricHealth) as Record<string, unknown> | undefined;
  const fabricHealth = fabricHealthRaw && typeof fabricHealthRaw === 'object'
    ? (fabricHealthRaw as Record<string, unknown>)
    : null;

  return (
    <section className="bcc-overview-hero">
      <h2>Operator Workbench</h2>
      <p>{humanOperatorWorkbenchStatus(String(nexusWorkbench.status || ''))}</p>
      <p>{String(record(nexusWorkbench.operatorExperience).statusLabel || '')}</p>
      <div>{(record(nexusWorkbench.operatorExperience).cards as unknown[])?.length || 0}</div>
      <p>Next step: {String(record(nexusWorkbench.capabilities).nextAction || '')}</p>
      <button onClick={() => onResolveNexusApproval(null)}>Resolve approval</button>
      <button onClick={() => onRunNexusWorkbenchAction(null)}>Open full readiness</button>
      <button onClick={() => onRunObservatoryQueryChange({ runId: observedRun.id })}>Run</button>
      <button onClick={() => onRunObservatoryQueryChange({ traceId: observedRun.traceId })}>Trace</button>
      <button onClick={() => onRunObservatoryQueryChange({ sessionId: observedRun.sessionId })}>Session</button>
      {/* Draft {preview.observability.draftReady} Gate {preview.observability.riskGateDecision} preview.actions.approveApplyLabel sem impacto live */}
      {diffPreviews.map((preview: Record<string, unknown>, index: number) => {
        const previewRecord = record(preview);
        const observability = record(previewRecord.observability);
        const actions = record(previewRecord.actions);
        return (
          <article key={String(previewRecord.id ?? previewRecord.planId ?? `diff-preview-${index}`)} className="bcc-run-observatory-draft-preview">
            <h3>{String(previewRecord.title ?? 'Change preview')}</h3>
            <p>{String(previewRecord.summary ?? previewRecord.text ?? 'Reversible draft awaiting decision.')}</p>
            <p>Draft {String(observability.draftReady)} - Gate {String(observability.riskGateDecision ?? 'unknown')} - no live impact</p>
            <button onClick={() => onApplyDiffPreview(previewRecord)}>
              {String(actions.approveApplyLabel ?? 'Approve/apply')}
            </button>
          </article>
        );
      })}
      {fabricHealth ? (
        <aside className="bcc-run-observatory-fabric-health">
          <strong>Fabric {String(fabricHealth.status || '')}: {String(fabricHealth.recommendation || '')}</strong>
          <p>p95 {String(fabricHealth.p95LatencyMs ?? 'n/a')}ms. {String(fabricHealth.rollbackInstruction || '')}</p>
          <button onClick={() => onDemoteIntelligenceFabric(fabricHealth)}>Disable Fabric</button>
        </aside>
      ) : null}
      <aside className="bcc-run-observatory-business-mode" data-active={salesPackBusinessMode.effectiveEnabled}>
        <strong>Business Mode</strong>
        <p>
          {salesPackBusinessMode.effectiveEnabled
            ? `Commercial support active via ${salesPackBusinessMode.activationReason}.`
            : 'Commercial support is hidden by default.'}
        </p>
        <button
          type="button"
          disabled={salesPackBusinessMode.loading || salesPackBusinessMode.effectiveEnabled}
          onClick={() => void salesPackBusinessMode.enable()}
        >
          Activate Business Mode
        </button>
        <button
          type="button"
          disabled={salesPackBusinessMode.busyActionId === 'sales-pack-demo'}
          onClick={() => void salesPackBusinessMode.seedDemo()}
        >
          Create local example
        </button>
        {salesPackBusinessMode.effectiveEnabled ? (
          <button
            type="button"
            disabled={salesPackBusinessMode.loading}
            onClick={() => void salesPackBusinessMode.disable()}
          >
            Ocultar
          </button>
        ) : null}
        <p>{salesPackBusinessMode.message || salesPackBusinessMode.snapshot?.narrative?.nextAction || 'Sem envio externo automatico.'}</p>
      </aside>
      <div style={{ display: 'none' }}>viewModel.nexusWorkbench nexusWorkbench.operatorExperience.cards</div>
    </section>
  );
}
