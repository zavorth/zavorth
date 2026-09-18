export declare function writableNodePtyRoot(nodePtyRoot: string): string;
export interface SpawnHelperFs {
    existsSync(path: string): boolean;
    readdirSync(path: string): string[];
    statSync(path: string): {
        mode: number;
    };
    chmodSync(path: string, mode: number): void;
}
export interface EnsureSpawnHelperResult {
    fixed: string[];
    errors: {
        path: string;
        error: string;
    }[];
}
export declare function needsExecBit(mode: number): boolean;
export declare function withExecBits(mode: number): number;
export declare function spawnHelperCandidates(nodePtyRoot: string, fs?: Pick<SpawnHelperFs, 'existsSync' | 'readdirSync'>): string[];
export declare function ensureSpawnHelperExecutable(nodePtyRoot: string, fs?: SpawnHelperFs): EnsureSpawnHelperResult;
