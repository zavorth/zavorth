interface FirstRunSetupBackend {
    activeRoot?: string;
    kind?: string;
    platform?: string;
}
interface FirstRunSetupGateOptions {
    hideChoice?: () => void;
    log?: (message: string) => void;
    onStuck?: (backend: FirstRunSetupBackend, stuckAfterMs: number) => void;
    promptChoice?: (backend: FirstRunSetupBackend) => void;
    stuckAfterMs?: number;
}
export type FirstRunSetupDecision = 'continue-local' | 'remote-applied' | 'reset';
export declare function createFirstRunSetupGate({ hideChoice, log, onStuck, promptChoice, stuckAfterMs }?: FirstRunSetupGateOptions): {
    abandonForRemoteApply: () => boolean;
    continueLocal: () => void;
    hasWaiter: () => boolean;
    isLocalBootstrapConfirmed: () => boolean;
    resetForRepair: () => void;
    resetForRetry: () => void;
    shouldGate: (backend?: FirstRunSetupBackend | null) => boolean;
    wait: (backend?: FirstRunSetupBackend | null) => Promise<FirstRunSetupDecision>;
};
export {};
