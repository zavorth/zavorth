import { modeView } from './ModeState.js';
export class BaseModeSurface {
    switchService;
    registry;
    bus;
    constructor(switchService, registry, bus) {
        this.switchService = switchService;
        this.registry = registry;
        this.bus = bus;
    }
    /** Same catalog for every surface — no per-surface mode lists (§14.5). */
    listModes() {
        return this.registry.list().map(modeView);
    }
    getState(sessionId) {
        return this.switchService.getState(sessionId);
    }
    async requestSwitch(command) {
        return this.switchService.requestSwitch(command);
    }
    async approve(requestId, decision) {
        return this.switchService.decide(requestId, decision);
    }
    cancel(sessionId, actor) {
        return this.switchService.cancel(sessionId, actor);
    }
    applyPendingAtTurnBoundary(sessionId) {
        return this.switchService.applyPendingAtTurnBoundary(sessionId);
    }
    /** Session-scoped subscription; reconnects re-sync via getState (§14.7). */
    subscribe(sessionId, handler) {
        return this.bus.subscribeAll((event) => {
            if (event.sessionId === sessionId)
                handler(event);
        });
    }
}
//# sourceMappingURL=ModeSurfaceAdapter.js.map