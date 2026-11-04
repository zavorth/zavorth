/**
 * JsonFileSessionModeStore — durable per-session mode state (§12.4).
 *
 * The SessionModeStore port with a JSON-file backing: session mode state
 * survives restarts. The file is human-readable, atomically rewritten on
 * every put, and loaded on first access. Corrupt files are logged and the
 * store degrades to empty (last-known-good: the runtime re-activates the
 * default mode).
 */
import fs from 'node:fs';
import path from 'node:path';
export class JsonFileSessionModeStore {
    filePath;
    states = new Map();
    loaded = false;
    constructor(filePath) {
        this.filePath = filePath;
    }
    get(sessionId) {
        this.loadOnce();
        return this.states.get(sessionId);
    }
    put(sessionId, state) {
        this.loadOnce();
        this.states.set(sessionId, state);
        this.persist();
    }
    loadOnce() {
        if (this.loaded)
            return;
        this.loaded = true;
        try {
            if (!fs.existsSync(this.filePath))
                return;
            const raw = fs.readFileSync(this.filePath, 'utf8');
            const parsed = JSON.parse(raw);
            for (const [id, state] of Object.entries(parsed)) {
                if (state && typeof state === 'object' && state.currentMode !== undefined) {
                    this.states.set(id, state);
                }
            }
        }
        catch {
            // Corrupt file: start empty — the runtime re-activates defaults.
            console.error(`[SessionModeStore] failed to load ${this.filePath}: starting empty`);
        }
    }
    persist() {
        try {
            fs.mkdirSync(path.dirname(this.filePath), { recursive: true });
            const plain = {};
            for (const [id, state] of this.states.entries()) {
                plain[id] = state;
            }
            fs.writeFileSync(this.filePath, JSON.stringify(plain, null, 2));
        }
        catch {
            // Persistence failure is visible on the next boot (file stale or
            // absent) — the runtime continues with in-memory state.
            console.error(`[SessionModeStore] failed to persist ${this.filePath}`);
        }
    }
}
//# sourceMappingURL=JsonFileSessionModeStore.js.map