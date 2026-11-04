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
export declare class InMemorySessionModeStore implements SessionModeStore {
    private readonly states;
    get(sessionId: string): ModeState | undefined;
    put(sessionId: string, state: ModeState): void;
}
//# sourceMappingURL=SessionModeStore.d.ts.map