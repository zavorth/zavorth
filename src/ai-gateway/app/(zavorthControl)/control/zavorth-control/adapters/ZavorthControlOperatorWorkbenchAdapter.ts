type AnyRecord = Record<string, unknown>;

function record(value: unknown): AnyRecord {
  return value && typeof value === 'object' && !Array.isArray(value) ? value as AnyRecord : {};
}

function array(value: unknown): AnyRecord[] {
  return Array.isArray(value) ? value.map((entry) => record(entry)) : [];
}

export function normalizeStatus(value: unknown): string {
  const status = String(value || '').trim();
  return status || 'unknown';
}

export function normalizeActionKind(value: unknown): string {
  const kind = String(value || '').trim();
  return kind || 'readiness';
}

export function buildOperatorWorkbench(input: AnyRecord = {}): AnyRecord | null {
  const runtimeInput = record(input.runtime);
  const workbench = record(input.operatorWorkbench || input.nexusWorkbench || runtimeInput.operatorWorkbench || runtimeInput.nexusWorkbench);
  if (!Object.keys(workbench).length) {
    return null;
  }

  const workbenchRuntime = record(workbench.runtime);
  const operatorExperience = record(workbench.operatorExperience);
  const capabilities = record(workbench.capabilities);
  const echoExperience = record(workbench.echoExperience);
  const provider = record(echoExperience.provider);
  const fallback = record(echoExperience.fallback);
  const voice = record(echoExperience.voice);
  return {
    ...workbench,
    canonicalApiPath: '/api/v2/nexus/workbench',
    status: normalizeStatus(workbench.status || (workbench.ok === false ? 'degraded' : 'ready')),
    headline: workbench.headline || (input.operatorWorkbench ? 'Operator Workbench ready through the main runtime.' : 'Nexus ready through the main runtime.'),
    runtime: {
      ...workbenchRuntime,
      primaryLabel: workbenchRuntime.primary === 'ZavorthAgentGateway'
        ? 'Runtime principal'
        : workbenchRuntime.primaryLabel || workbenchRuntime.primary,
    },
    operatorExperience: {
      statusLabel: operatorExperience.statusLabel || 'Operator Workbench',
      cards: array(operatorExperience.cards),
      ...operatorExperience,
    },
    capabilities: {
      safe_execution: true,
      nextAction: capabilities.nextAction || 'Abrir readiness completo',
      ...capabilities,
      lifecycleCount: array(capabilities.lifecycle).length,
      maturityCount: array(capabilities.maturity).length,
    },
    echoExperience: {
      ...echoExperience,
      online: echoExperience.online ?? provider.online,
      providerName: echoExperience.providerName || provider.providerName,
      model: echoExperience.model || provider.model,
      recentExecutions: echoExperience.recentExecutions ?? fallback.recentExecutions,
      voiceRequests: echoExperience.voiceRequests ?? voice.totalRequests,
    },
    actions: array(workbench.actions).map((action) => ({
      ...action,
      kind: normalizeActionKind(action.kind),
    })),
  };
}

export const buildNexusWorkbench = buildOperatorWorkbench;
