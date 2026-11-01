import type { UiExtensionDescriptor, UiExtensionSlot } from '../../../contracts/ui/UiExtensionContract.js';
import { type SystemLifecycleBus } from '../../governance/infrastructure/lifecycle/SystemLifecycleBus.js';
export interface UiExtensionRegistryOptions {
    readonly lifecycleBus?: SystemLifecycleBus;
    readonly persistencePath?: string;
}
export declare class UiExtensionRegistry {
    private static instance;
    private readonly extensions;
    private readonly lifecycleBus;
    private readonly persistencePath;
    constructor(options?: UiExtensionRegistryOptions);
    static getInstance(options?: UiExtensionRegistryOptions): UiExtensionRegistry;
    static setInstanceForTesting(inst: UiExtensionRegistry | null): void;
    static resetForTests(newPersistencePath?: string): void;
    register(extension: UiExtensionDescriptor): void;
    unregister(extensionId: string): boolean;
    clear(): void;
    get(extensionId: string): UiExtensionDescriptor | null;
    private lastLoadedMtimeMs;
    private maybeReloadFromDisk;
    getExtensionsForSlot(slot: UiExtensionSlot): readonly UiExtensionDescriptor[];
    listAll(): readonly UiExtensionDescriptor[];
    list(): readonly UiExtensionDescriptor[];
    reloadFromDisk(): void;
    recordFailure(extensionId: string, slot: UiExtensionSlot, error: unknown): void;
    private loadPersistedState;
    private savePersistedState;
}
