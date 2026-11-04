export class InMemorySessionModeStore {
    states = new Map();
    get(sessionId) {
        return this.states.get(sessionId);
    }
    put(sessionId, state) {
        this.states.set(sessionId, state);
    }
}
//# sourceMappingURL=SessionModeStore.js.map