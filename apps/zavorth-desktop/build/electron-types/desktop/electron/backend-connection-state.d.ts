export type BackendConnectionAttempt<TConnection> = {
    generation: number;
    promise: Promise<TConnection> | null;
};
export type BackendProcessOwner<TProcess> = {
    generation: number;
    process: TProcess;
};
export declare function createBackendConnectionState<TProcess, TConnection>(): {
    startAttempt(): BackendConnectionAttempt<TConnection>;
    setPromise(attempt: BackendConnectionAttempt<TConnection>, nextPromise: Promise<TConnection>): boolean;
    isCurrentAttempt(attempt: BackendConnectionAttempt<TConnection>): boolean;
    attachProcess(attempt: BackendConnectionAttempt<TConnection>, nextProcess: TProcess): BackendProcessOwner<TProcess> | null;
    clearForCurrentProcess(owner: BackendProcessOwner<TProcess>): boolean;
    clearPromiseForAttempt(attempt: BackendConnectionAttempt<TConnection>): boolean;
    getProcess(): TProcess | null;
    getPromise(): Promise<TConnection> | null;
    invalidate(): TProcess | null;
};
