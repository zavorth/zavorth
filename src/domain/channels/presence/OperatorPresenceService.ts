export type OperatorSurfaceKind = 'web' | 'desktop' | 'cli' | 'chat_channel' | 'companion' | (string & NonNullable<unknown>);

export type TurnControllerKind = 'agent' | 'human_operator' | 'shared';

export interface OperatorPresenceInput {
  id: string;
  name: string;
  surface: OperatorSurfaceKind;
  avatarUrl?: string | null;
  sessionId?: string;
  isTyping?: boolean;
}

export interface OperatorPresenceRecord {
  id: string;
  name: string;
  surface: OperatorSurfaceKind;
  avatarUrl: string | null;
  sessionId: string;
  isTyping: boolean;
  firstSeenAt: number;
  lastSeenAt: number;
}

export interface TurnHandoffRequest {
  controller: TurnControllerKind;
  reason?: string;
  operatorId?: string;
}

export interface TurnHandoffState {
  sessionId: string;
  activeController: TurnControllerKind;
  operatorId: string | null;
  reason: string | null;
  updatedAt: number;
}

export interface OperatorPresenceSnapshot {
  timestamp: number;
  operators: OperatorPresenceRecord[];
  activeOperatorCount: number;
  typingOperatorIds: string[];
  handoffState: TurnHandoffState | null;
}

export class OperatorPresenceService {
  private static instance: OperatorPresenceService | null = null;
  private readonly operators = new Map<string, OperatorPresenceRecord>();
  private readonly handoffs = new Map<string, TurnHandoffState>();
  private readonly inactivityThresholdMs: number;

  constructor(inactivityThresholdMs = 60_000) {
    this.inactivityThresholdMs = inactivityThresholdMs;
  }

  public static getInstance(): OperatorPresenceService {
    if (!OperatorPresenceService.instance) {
      OperatorPresenceService.instance = new OperatorPresenceService();
    }
    return OperatorPresenceService.instance;
  }

  public recordOperatorPresence(input: OperatorPresenceInput): OperatorPresenceRecord {
    const now = Date.now();
    const existing = this.operators.get(input.id);

    const record: OperatorPresenceRecord = {
      id: input.id,
      name: input.name,
      surface: input.surface,
      avatarUrl: input.avatarUrl ?? existing?.avatarUrl ?? null,
      sessionId: input.sessionId || existing?.sessionId || 'default',
      isTyping: input.isTyping ?? existing?.isTyping ?? false,
      firstSeenAt: existing ? existing.firstSeenAt : now,
      lastSeenAt: now,
    };

    this.operators.set(input.id, record);
    return record;
  }

  public setTyping(operatorId: string, isTyping: boolean): void {
    const operator = this.operators.get(operatorId);
    if (operator) {
      operator.isTyping = isTyping;
      operator.lastSeenAt = Date.now();
    }
  }

  public setTurnHandoff(sessionId: string, request: TurnHandoffRequest): TurnHandoffState {
    const state: TurnHandoffState = {
      sessionId,
      activeController: request.controller,
      operatorId: request.operatorId || null,
      reason: request.reason || null,
      updatedAt: Date.now(),
    };
    this.handoffs.set(sessionId, state);
    return state;
  }

  public getTurnHandoff(sessionId: string): TurnHandoffState {
    const existing = this.handoffs.get(sessionId);
    if (existing) {
      return existing;
    }
    return {
      sessionId,
      activeController: 'shared',
      operatorId: null,
      reason: null,
      updatedAt: Date.now(),
    };
  }

  public getSnapshot(sessionId?: string): OperatorPresenceSnapshot {
    this.pruneInactive();
    const all = Array.from(this.operators.values());
    const filtered = sessionId ? all.filter((op) => op.sessionId === sessionId) : all;

    return {
      timestamp: Date.now(),
      operators: filtered,
      activeOperatorCount: filtered.length,
      typingOperatorIds: filtered.filter((op) => op.isTyping).map((op) => op.id),
      handoffState: sessionId ? this.getTurnHandoff(sessionId) : null,
    };
  }

  public pruneInactive(): number {
    const cutoff = Date.now() - this.inactivityThresholdMs;
    let pruned = 0;
    for (const [id, record] of this.operators.entries()) {
      if (record.lastSeenAt < cutoff) {
        this.operators.delete(id);
        pruned++;
      }
    }
    return pruned;
  }

  public clear(): void {
    this.operators.clear();
    this.handoffs.clear();
  }
}
