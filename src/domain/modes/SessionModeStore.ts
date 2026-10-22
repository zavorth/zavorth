/**
 * SessionModeStore — persistence port for per-session mode state.
 *
 * The ModeSwitchService is the only writer; surfaces only read. The v1
 * implementation is in-memory — Phase 4 swaps it for a durable store without
 * touching a single caller.
 */
import type { ModeState } from './ModeState.js';

export interface SessionModeStore {
  get(sessionId: string): ModeState | undefined;
  put(sessionId: string, state: ModeState): void;
}

export class InMemorySessionModeStore implements SessionModeStore {
  private readonly states = new Map<string, ModeState>();

  get(sessionId: string): ModeState | undefined {
    return this.states.get(sessionId);
  }

  put(sessionId: string, state: ModeState): void {
    this.states.set(sessionId, state);
  }
}
