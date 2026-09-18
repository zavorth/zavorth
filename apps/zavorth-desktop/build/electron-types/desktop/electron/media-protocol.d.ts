export declare const MEDIA_PROTOCOL = "hermes-media";
export interface MediaRemoteScope {
    connectionId?: string;
    profile?: string;
}
export interface MediaRemoteConnection {
    authMode?: 'oauth' | 'token';
    baseUrl: string;
    mode?: 'local' | 'remote';
    token?: null | string;
    sharedRemote?: boolean;
}
type MediaRequestMethod = 'GET' | 'HEAD';
export interface MediaProtocolDependencies {
    ensureRemoteBearer: (baseUrl: string) => Promise<null | string>;
    fetchLocal: (resolvedPath: string, headers: Headers, method: MediaRequestMethod) => Promise<Response>;
    fetchRemote: (url: string, headers: Headers, method: MediaRequestMethod) => Promise<Response>;
    fetchRemoteWithCookies: (url: string, headers: Headers, method: MediaRequestMethod) => Promise<Response>;
    resolveLocalFile: (filePath: string) => Promise<string>;
    resolveRemoteConnection: (scope: MediaRemoteScope) => Promise<MediaRemoteConnection>;
}
export declare function isStreamableMediaPath(filePath: string): boolean;
export declare function mediaRequestHeaders(source: Headers): Headers;
export declare function remoteMediaEndpoint(baseUrl: string, filePath: string, profile?: string): string;
export declare function createMediaProtocolHandler(dependencies: MediaProtocolDependencies): (request: Pick<Request, "headers" | "method" | "url">) => Promise<Response>;
export {};
