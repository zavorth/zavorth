export interface TerminalIpcDeps {
    isWindows: boolean;
    findOnPath: (command: string) => null | string;
    rememberLog: (line: string) => void;
    activeSshTerminalTarget: (webContentsId: number) => unknown;
    ensureBackend: (webContentsId: number) => Promise<unknown>;
    getSshConnectionState: (scope: string) => undefined | {
        remotePlatform?: string;
    };
}
export interface TerminalIpcApi {
    disposeTerminalSession: (id: string) => boolean;
    disposeTerminalSessionsForSshScope: (scope: string) => void;
    disposeAllTerminalSessions: () => void;
}
export declare function registerTerminalIpc({ isWindows, findOnPath, rememberLog, activeSshTerminalTarget, ensureBackend, getSshConnectionState }: TerminalIpcDeps): TerminalIpcApi;
