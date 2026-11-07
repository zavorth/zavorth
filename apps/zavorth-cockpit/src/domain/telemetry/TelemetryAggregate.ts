import { type TokenAccounting, createInitialTokenAccounting } from './TokenAccounting';
import type { NodeHealth, RuntimeConnectivityState } from './NodeHealth';

export interface TelemetryState {
  readonly tokenAccounting: TokenAccounting;
  readonly nodeHealth: NodeHealth;
  readonly lastEventReceivedAt: number;
}

export class TelemetryAggregate {
  private _state: TelemetryState;

  constructor(initialState?: Partial<TelemetryState>) {
    this._state = {
      tokenAccounting: initialState?.tokenAccounting ?? createInitialTokenAccounting(),
      nodeHealth: initialState?.nodeHealth ?? {
        state: 'disconnected',
        host: '127.0.0.1',
        port: 3000,
        latencyMs: 0,
        activeMissionsCount: 1,
        heapUsedMb: 64,
        uptimeSeconds: 0,
      },
      lastEventReceivedAt: initialState?.lastEventReceivedAt ?? Date.now(),
    };
  }

  public get state(): TelemetryState {
    return this._state;
  }

  public get tokenAccounting(): TokenAccounting {
    return this._state.tokenAccounting;
  }

  public get nodeHealth(): NodeHealth {
    return this._state.nodeHealth;
  }

  public recordTokenUsage(promptTokens: number, completionTokens: number, cachedTokens: number = 0): void {
    const total = promptTokens + completionTokens + cachedTokens;
    const prev = this._state.tokenAccounting;
    const newTotal = prev.totalTokens + total;
    const spend = (prev.promptTokens + promptTokens) * 0.00000125 + (prev.completionTokens + completionTokens) * 0.000005;

    this._state = {
      ...this._state,
      tokenAccounting: {
        promptTokens: prev.promptTokens + promptTokens,
        completionTokens: prev.completionTokens + completionTokens,
        cachedTokens: prev.cachedTokens + cachedTokens,
        totalTokens: newTotal,
        estimatedSpendUsd: Number(spend.toFixed(5)),
        tokensPerSecond: Math.max(1, Math.round(completionTokens / 1.5)),
      },
      lastEventReceivedAt: Date.now(),
    };
  }

  public updateConnectivity(state: RuntimeConnectivityState, latencyMs?: number): void {
    this._state = {
      ...this._state,
      nodeHealth: {
        ...this._state.nodeHealth,
        state,
        latencyMs: latencyMs ?? this._state.nodeHealth.latencyMs,
      },
    };
  }
}
