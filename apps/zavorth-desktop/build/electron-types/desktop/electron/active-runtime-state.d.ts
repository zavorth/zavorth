export interface BootstrapMarkerLike {
    pinnedCommit?: unknown;
    schemaVersion?: unknown;
}
export interface ActiveRuntimeState {
    hasValidMarker: boolean;
    shouldUseActiveRuntime: boolean;
    usabilityReason: 'usable' | 'unusable';
}
export declare function hasValidBootstrapMarker(marker: BootstrapMarkerLike | null | undefined, schemaVersion: number): boolean;
export declare function classifyActiveRuntime(marker: BootstrapMarkerLike | null | undefined, schemaVersion: number, runtimeUsable: boolean): ActiveRuntimeState;
