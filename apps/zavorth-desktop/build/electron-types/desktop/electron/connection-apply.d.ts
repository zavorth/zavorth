declare function applyConnectionChange({ cancelAndWait, isPrimary, rehomePrimary, scope, sendApplied, stopPool, teardownPrimary, teardownSsh }: {
    cancelAndWait: any;
    isPrimary: any;
    rehomePrimary?: any;
    scope: any;
    sendApplied: any;
    stopPool: any;
    teardownPrimary: any;
    teardownSsh: any;
}): Promise<void>;
declare function commitConnectionFailure(current: any, starting: any, commit: any): boolean;
declare function resolveTerminalConnection(getTarget: any, ensureBackend: any): Promise<any>;
declare function resolveTerminalConnectionForSender(webContentsId: any, getTarget: any, ensureBackend: any): Promise<any>;
/** A second before-quit must still wait for an in-flight remote kill.
 *
 *  teardownSshConnection deletes the sshConnections entry first, then
 *  SSH-execs kill. backendShutdown's finally() calls app.quit() and
 *  re-enters before-quit with an empty map. Without `inFlight`, Electron
 *  exits while disconnect is running and the detached serve --isolated
 *  stays at pid 1 (post-#95085 leftover on #91668: window X on Windows). */
declare function sshQuitShouldBlock({ teardownDone, connectionCount, bootstrapPending, inFlight }: {
    teardownDone: any;
    connectionCount: any;
    bootstrapPending: any;
    inFlight: any;
}): boolean;
declare function teardownSshState(state: any, { cleanupRemote }: {
    cleanupRemote: any;
}): Promise<void>;
export { applyConnectionChange, commitConnectionFailure, resolveTerminalConnection, resolveTerminalConnectionForSender, sshQuitShouldBlock, teardownSshState };
