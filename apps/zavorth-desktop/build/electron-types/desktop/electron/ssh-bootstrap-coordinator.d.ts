declare function sshConfigFingerprint(scope: any, config: any): string;
declare function createBootstrapCoordinator(): {
    active: Set<any>;
    cancel: (scope: any) => void;
    cancelAll: () => void;
    cancelAndWait: (scope: any) => Promise<void>;
    forceCleanupAll: () => Promise<void>;
    pending: Map<string, any>;
    promises: () => any[];
    shutdown: () => void;
    start: (scope: any, fingerprint: any, run: any, metadata?: any) => any;
};
export { createBootstrapCoordinator, sshConfigFingerprint };
