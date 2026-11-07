import { type ModelDescriptor, SOVEREIGN_MODEL_CATALOG } from './ModelDescriptor';
import { type ProviderKeyVault, type ProviderHealthStatus, DEFAULT_KEY_VAULT } from './ProviderKeyVault';

export interface CognitiveModelMeshState {
  readonly models: readonly ModelDescriptor[];
  readonly vault: ProviderKeyVault;
  readonly activeModelId: string;
  readonly fallbackModelId: string;
}

export class CognitiveModelMesh {
  private _state: CognitiveModelMeshState;

  constructor(initialState?: Partial<CognitiveModelMeshState>) {
    this._state = {
      models: initialState?.models ?? SOVEREIGN_MODEL_CATALOG,
      vault: initialState?.vault ?? DEFAULT_KEY_VAULT,
      activeModelId: initialState?.activeModelId ?? 'gemini-2.5-pro',
      fallbackModelId: initialState?.fallbackModelId ?? 'gemini-2.5-flash',
    };
  }

  public get state(): CognitiveModelMeshState {
    return this._state;
  }

  public get activeModel(): ModelDescriptor {
    return (
      this._state.models.find((m) => m.id === this._state.activeModelId) ??
      this._state.models[0]
    );
  }

  public get fallbackModel(): ModelDescriptor {
    return (
      this._state.models.find((m) => m.id === this._state.fallbackModelId) ??
      this._state.models[1]
    );
  }

  public setActiveModel(modelId: string): void {
    const exists = this._state.models.some((m) => m.id === modelId);
    if (!exists) return;
    this._state = {
      ...this._state,
      activeModelId: modelId,
    };
  }

  public setFallbackModel(modelId: string): void {
    const exists = this._state.models.some((m) => m.id === modelId);
    if (!exists) return;
    this._state = {
      ...this._state,
      fallbackModelId: modelId,
    };
  }

  public updateProviderHealth(providerId: string, health: ProviderHealthStatus, latencyMs?: number): void {
    const providers = this._state.vault.providers.map((p) => {
      if (p.providerId === providerId) {
        return {
          ...p,
          healthStatus: health,
          latencyMs: latencyMs ?? p.latencyMs,
          lastTestedAt: Date.now(),
        };
      }
      return p;
    });

    this._state = {
      ...this._state,
      vault: {
        ...this._state.vault,
        providers,
      },
    };
  }
}
