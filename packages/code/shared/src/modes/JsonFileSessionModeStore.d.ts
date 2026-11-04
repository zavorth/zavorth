import type { ModeState } from './ModeState.js';
import type { SessionModeStore } from './SessionModeStore.js';
export declare class JsonFileSessionModeStore implements SessionModeStore {
    private readonly filePath;
    private readonly states;
    private loaded;
    constructor(filePath: string);
    get(sessionId: string): ModeState | undefined;
    put(sessionId: string, state: ModeState): void;
    private loadOnce;
    private persist;
}
//# sourceMappingURL=JsonFileSessionModeStore.d.ts.map