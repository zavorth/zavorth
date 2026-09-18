export interface ReadableLike {
    on(event: 'data', listener: (chunk: Buffer | Uint8Array | string) => void): unknown;
    on(event: 'end', listener: () => void): unknown;
    on(event: 'error', listener: (err: Error) => void): unknown;
    pause?: () => void;
    resume?: () => void;
    destroy?: (err?: Error) => void;
}
export interface WriteStreamLike {
    write(chunk: Buffer): boolean;
    end(cb: () => void): void;
    close?(cb: (err?: Error | null) => void): void;
    destroy(err?: Error): void;
    on(event: 'error', listener: (err: Error) => void): unknown;
    once(event: 'close' | 'drain' | 'open', listener: () => void): unknown;
}
export interface PumpDeps {
    createWriteStream: (tempPath: string) => WriteStreamLike;
    rename: (fromPath: string, toPath: string) => Promise<unknown>;
    unlink: (tempPath: string) => Promise<unknown>;
    tempPathFor?: (destPath: string) => string;
}
export declare function fsPumpDeps(): PumpDeps;
export interface GatewayFileBackendDeps<T> {
    ensureLegacy: (profile: null | string) => Promise<T>;
    ensureRegistry: (connectionId: string, profile: null | string) => Promise<T>;
}
export interface GatewayFileBackendRoute<T> {
    connection: T;
    connectionId: null | string;
    profile: null | string;
}
export interface GatewayFileRequestPaths {
    dataUrl: string;
    download: string;
}
export declare function gatewayFileRequestPaths(filePath: string, scopePath: (requestPath: string) => string): GatewayFileRequestPaths;
/**
 * Resolve the backend that owns a renderer-requested gateway file. Registered
 * connections must never fall through to the legacy profile pool: that pool
 * can point at another machine with another authentication credential.
 */
export declare function resolveGatewayFileBackend<T>(payload: {
    connectionId?: unknown;
    profile?: unknown;
}, deps: GatewayFileBackendDeps<T>): Promise<GatewayFileBackendRoute<T>>;
export declare function downloadTempPath(destPath: string): string;
export declare function pumpStreamToFile(res: ReadableLike, destPath: string, deps: PumpDeps): Promise<void>;
export declare function writeBufferToFile(buffer: Buffer, destPath: string, deps: PumpDeps): Promise<void>;
export declare function parseDataUrlToBuffer(dataUrl: string): Buffer;
export declare function filenameFromContentDisposition(value: unknown): string;
export declare function gatewayFilePath(rawPath: unknown): string;
export declare function isNotFoundError(error: unknown): boolean;
