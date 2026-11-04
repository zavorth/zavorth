import { type ModeSpec } from './ModeSpec.js';
import type { Unsubscribe } from './ModeEventBus.js';
export interface ModeRecord {
    readonly id: string;
    readonly version: number;
    readonly schemaVersion: string;
    readonly status: ModeSpec['status'];
    readonly spec: ModeSpec;
    readonly createdBy: string;
    readonly createdAt: string;
    readonly updatedAt: string;
    readonly checksum: string;
}
export type ModeRepositoryChange = {
    readonly kind: 'saved';
    readonly record: ModeRecord;
} | {
    readonly kind: 'deleted';
    readonly id: string;
};
export interface ModeRepository {
    list(): Promise<ModeRecord[]>;
    get(id: string, version?: number): Promise<ModeRecord | undefined>;
    save(record: ModeRecord): Promise<ModeRecord>;
    delete(id: string): Promise<void>;
    watch(handler: (change: ModeRepositoryChange) => void): Unsubscribe;
}
export declare function specChecksum(spec: ModeSpec): string;
export declare function buildModeRecord(spec: ModeSpec, createdBy: string, now?: string): ModeRecord;
/**
 * JSON-file repository (§17.2 v1): one file per mode, all versions inside,
 * checksums verified on read. The directory is injected so tests and hosts
 * choose the location (~/.zavorth/modes or .zavorth/modes).
 */
export declare class JsonFileModeRepository implements ModeRepository {
    private readonly directory;
    private readonly watchers;
    private readonly problems;
    constructor(directory: string);
    /** Files that failed checksum/spec verification, for boot diagnostics. */
    loadProblems(): readonly string[];
    list(): Promise<ModeRecord[]>;
    get(id: string, version?: number): Promise<ModeRecord | undefined>;
    save(record: ModeRecord): Promise<ModeRecord>;
    delete(id: string): Promise<void>;
    watch(handler: (change: ModeRepositoryChange) => void): Unsubscribe;
    private notify;
    private modeFiles;
    private fileFor;
    /**
     * Fail-closed file load (§17.5): a checksum mismatch or an invalid spec
     * disables the whole file for this boot and records why — it never breaks
     * the registry, and it never silently trusts tampered bytes.
     */
    private loadFile;
}
/**
 * Boot bridge: load every persisted record into the registry. Invalid specs
 * become disabled registrations (§17.5) — the boot continues, the problem is
 * visible in the returned report.
 */
export interface RepositoryLoadReport {
    readonly loaded: number;
    readonly disabled: readonly string[];
    readonly failed: readonly string[];
}
export declare function loadRepositoryIntoRegistry(repository: ModeRepository, registry: import('./ModeRegistry.js').ModeRegistry): Promise<RepositoryLoadReport>;
//# sourceMappingURL=ModeRepository.d.ts.map