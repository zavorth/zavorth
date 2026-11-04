/** Bounded replay window: reconnecting consumers sync from here (§14.7). */
const DEFAULT_EVENT_HISTORY = 1000;
export class ModeEventBus {
    sequence = 0;
    byType = new Map();
    all = new Set();
    history = [];
    historyLimit;
    constructor(historyLimit = DEFAULT_EVENT_HISTORY) {
        this.historyLimit = Math.max(1, historyLimit);
    }
    publish(type, sessionId, payload, occurredAt = new Date().toISOString()) {
        const event = {
            type,
            sequence: ++this.sequence,
            sessionId,
            occurredAt,
            payload,
        };
        this.history.push(event);
        if (this.history.length > this.historyLimit)
            this.history.shift();
        for (const handler of this.byType.get(type) ?? [])
            handler(event);
        for (const handler of this.all)
            handler(event);
        return event;
    }
    /**
     * Replay for reconnection (§14.7): every event published after `sequence`.
     * Combined with getState this makes a lost connection fully recoverable.
     */
    eventsSince(sequence) {
        return this.history.filter((event) => event.sequence > sequence);
    }
    subscribe(type, handler) {
        const set = this.byType.get(type) ?? new Set();
        const cast = handler;
        set.add(cast);
        this.byType.set(type, set);
        return () => set.delete(cast);
    }
    /** Every event on every session — reconnect/sync listeners use this. */
    subscribeAll(handler) {
        this.all.add(handler);
        return () => this.all.delete(handler);
    }
    lastSequence() {
        return this.sequence;
    }
}
//# sourceMappingURL=ModeEventBus.js.map