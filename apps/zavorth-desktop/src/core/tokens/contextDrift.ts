export interface SessionContextDrift {
  readonly hasModelDrift: boolean;
  readonly previousModel: string | null;
  readonly currentModel: string | null;
}

/**
 * Detects whether the active model in a session differs from the model(s)
 * used in earlier recorded turns of the same session.
 */
export function detectSessionContextDrift(input: {
  readonly activeModel: string;
  readonly priorTurnModels: readonly string[];
}): SessionContextDrift {
  const normalizedActive = (input.activeModel || '').trim().toLowerCase();
  if (!normalizedActive || normalizedActive === 'default' || normalizedActive === 'auto') {
    return { hasModelDrift: false, previousModel: null, currentModel: normalizedActive || null };
  }

  for (let i = input.priorTurnModels.length - 1; i >= 0; i -= 1) {
    const prev = (input.priorTurnModels[i] || '').trim().toLowerCase();
    if (!prev || prev === 'default' || prev === 'auto') continue;
    if (prev !== normalizedActive) {
      return {
        hasModelDrift: true,
        previousModel: input.priorTurnModels[i] ?? prev,
        currentModel: input.activeModel,
      };
    }
  }

  return { hasModelDrift: false, previousModel: null, currentModel: input.activeModel };
}
