export interface PrimaryConnectionRehomeOptions {
    clearLocalBootstrapFailure: () => void;
    mode: string;
    notifyConnectionApplied: () => void;
    resumeFirstRunRemote: () => boolean;
    teardownPrimaryBackend: (options: {
        soft: boolean;
    }) => Promise<void>;
}
export declare function rehomePrimaryConnection({ clearLocalBootstrapFailure, mode, notifyConnectionApplied, resumeFirstRunRemote, teardownPrimaryBackend }: PrimaryConnectionRehomeOptions): Promise<{
    resumedFirstRunRemote: boolean;
}>;
