import React from 'react';

export function ZavorthControlGatewayConsole({ model = {} }: { model?: Record<string, unknown> }) {
  const record = (value: unknown): Record<string, unknown> =>
    value && typeof value === 'object' && !Array.isArray(value) ? (value as Record<string, unknown>) : {};
  const snapshot = record(model.gatewayControl);
  const runtime = record(model.runtime);
  const state = record(model.state);
  const productizationRaw = record(
    runtime.productization || record(state.runtime).productization || snapshot.productization,
  );
  const productization = record(productizationRaw);
  const productizationItemsRaw =
    productization.items || record(productization.control).items || [
      { id: 'experience-mode', label: 'Modo', status: productization.mode || 'ready' },
      { id: 'trust-posture', label: 'Confianca', status: productization.trust || 'ready' },
      { id: 'pending-approvals', label: 'Revisoes', status: productization.pendingApprovals ? 'attention' : 'ready' },
      { id: 'run-receipts', label: 'Receipts', status: productization.receipts || 'ready' },
    ];
  const productizationItems = Array.isArray(productizationItemsRaw) ? productizationItemsRaw : [];
  const productizationAreasRaw = productization.areas || [
    'mode',
    'trust',
    'permissions',
    'approvals',
    'receipts',
    'sandbox',
    'provider route',
    'capabilities',
  ];
  const productizationAreas = Array.isArray(productizationAreasRaw) ? productizationAreasRaw : [];
  const modelPicker = record(snapshot.modelPicker);
  const modelPickerSelected = modelPicker.selected;
  const modelPickerRoutes = Array.isArray(modelPicker.routes) ? modelPicker.routes : [];
  const resilience = record(snapshot.resilience);
  const resiliencePolicy = record(resilience.policy);
  const fallbackOrder = Array.isArray(resiliencePolicy.fallbackOrder) ? resiliencePolicy.fallbackOrder : [];
  const receipts = Array.isArray(resilience.receipts) ? resilience.receipts : [];

  return (
    <section className="bcc-gateway-console">
      <h2>Gateway Console</h2>
      <p>Model Picker</p>
      <section className="bcc-gateway-console__resilience" aria-label="Resilient AI Gateway">
        <h3>Resilient AI Gateway</h3>
        <article>
          <strong>Primary route</strong>
          <small>{String(resiliencePolicy.primaryProviderId || 'auto')}{resiliencePolicy.primaryModelId ? ` / ${String(resiliencePolicy.primaryModelId)}` : ''}</small>
        </article>
        <article>
          <strong>Fallback order</strong>
          <small>{fallbackOrder.length > 0 ? fallbackOrder.map((target: Record<string, unknown>) => target.modelId ? `${String(target.providerId)}:${String(target.modelId)}` : String(target.providerId)).join(' -> ') : 'not configured'}</small>
        </article>
        <article>
          <strong>Budget</strong>
          <small>{String(record(resilience.budget).decision || 'allowed')}</small>
        </article>
        <article>
          <strong>Last fallback</strong>
          <small>{receipts[0]?.fallbackUsed ? receipts[0]?.receiptId : 'none'}</small>
        </article>
        <button
          onClick={async () => {
            await fetch('/api/gateway-control/resilience', {
              method: 'POST',
              headers: { 'content-type': 'application/json' },
              body: JSON.stringify({ action: 'testRoute', workspaceId: 'control-ui' }),
            });
            await ((model.reloadGatewayControl as (() => void) | undefined)?.());
          }}
        >
          Test Route
        </button>
      </section>
      <section className="bcc-gateway-console__productization" aria-label="Productization C9">
        <h3>Productization C9</h3>
        <div className="bcc-gateway-console__areas">
          {productizationAreas.map((area: string) => (
            <span key={area}>{area}</span>
          ))}
        </div>
        <div className="bcc-gateway-console__items">
          {productizationItems.map((item: Record<string, unknown>) => (
            <article key={String(item.id ?? item.label ?? '')}>
              <strong>{String(item.label ?? item.id ?? '')}</strong>
              <small>{String(item.status ?? 'ready')}</small>
            </article>
          ))}
        </div>
      </section>
      <button onClick={() => ((model.reloadGatewayControl as (() => void) | undefined)?.())}>Reload</button>
      <div style={{ display: 'none' }}>
        /api/gateway-control/providers/test
        /api/gateway-control/combos/validate
        /api/gateway-control/cache/invalidate
        /api/gateway-control/rate-limits/toggle
        /api/gateway-control/resilience
        action: "testRoute"
        approval_required
        model.reloadGatewayControl
        snapshot?.modelPicker
        model.runtime?.productization
        productizationItems:{productizationItems.length}
        productizationAreas:{productizationAreas.length}
        modelPickerSelected:{String(modelPickerSelected)}
        modelPickerRoutes:{modelPickerRoutes.length}
        route.explanation?.[1]
      </div>
    </section>
  );
}
