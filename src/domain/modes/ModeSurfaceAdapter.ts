/**
 * ModeSurfaceAdapter — the one contract every surface implements (PLAN §14.2).
 *
 * All behavior lives in the domain services; a surface lists, renders state,
 * sends commands, and listens. Subclasses carry ONLY a surface id and
 * presentation sugar — a surface with mode logic of its own is a bug.
 */
import type { ModeRegistry } from './ModeRegistry.js';
import type { ModeSwitchService } from './ModeSwitchService.js';
import type { ModeEventBus, ModeEvent } from './ModeEventBus.js';
import type { Unsubscribe } from './ModeEventBus.js';
import type { ModeApprovalDecision, ModeCommand, ModeState, ModeSwitchResult, ModeView } from './ModeState.js';
import { modeView } from './ModeState.js';

export interface ModeSurfaceAdapter {
  readonly surfaceId: string;
  listModes(): ModeView[];
  getState(sessionId: string): ModeState;
  requestSwitch(command: ModeCommand): Promise<ModeSwitchResult>;
  approve(requestId: string, decision: ModeApprovalDecision): Promise<ModeSwitchResult>;
  cancel(sessionId: string, actor: string): ModeSwitchResult;
  applyPendingAtTurnBoundary(sessionId: string): ModeState;
  subscribe(sessionId: string, handler: (event: ModeEvent) => void): Unsubscribe;
}

export abstract class BaseModeSurface implements ModeSurfaceAdapter {
  abstract readonly surfaceId: string;

  constructor(
    protected readonly switchService: ModeSwitchService,
    protected readonly registry: ModeRegistry,
    protected readonly bus: ModeEventBus,
  ) {}

  /** Same catalog for every surface — no per-surface mode lists (§14.5). */
  listModes(): ModeView[] {
    return this.registry.list().map(modeView);
  }

  getState(sessionId: string): ModeState {
    return this.switchService.getState(sessionId);
  }

  async requestSwitch(command: ModeCommand): Promise<ModeSwitchResult> {
    return this.switchService.requestSwitch(command);
  }

  async approve(requestId: string, decision: ModeApprovalDecision): Promise<ModeSwitchResult> {
    return this.switchService.decide(requestId, decision);
  }

  cancel(sessionId: string, actor: string): ModeSwitchResult {
    return this.switchService.cancel(sessionId, actor);
  }

  applyPendingAtTurnBoundary(sessionId: string): ModeState {
    return this.switchService.applyPendingAtTurnBoundary(sessionId);
  }

  /** Session-scoped subscription; reconnects re-sync via getState (§14.7). */
  subscribe(sessionId: string, handler: (event: ModeEvent) => void): Unsubscribe {
    return this.bus.subscribeAll((event) => {
      if (event.sessionId === sessionId) handler(event);
    });
  }
}
