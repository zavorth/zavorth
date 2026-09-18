export interface RegistryGatewayWsConnection {
    authMode: string;
    baseUrl: string;
    wsUrl: string;
    headers?: Record<string, string>;
    profile?: null | string;
    sharedRemote?: boolean;
}
interface RegistryGatewayWsUrlDependencies {
    ensureBackend: (connectionId: unknown, profile: unknown) => Promise<RegistryGatewayWsConnection>;
    mintTicket: (baseUrl: string, headers?: Record<string, string>) => Promise<string>;
    buildTicketUrl: (baseUrl: string, ticket: string) => string;
    rememberHeaders: (wsUrl: string, headers?: Record<string, string>) => void;
}
interface RemoteRequestDetails {
    url: string;
    requestHeaders?: Record<string, string>;
}
type RemoteRequestCallback = (result: {
    requestHeaders?: Record<string, string>;
}) => void;
export declare function createRemoteWsHeaderStore(limit?: number): {
    headersFor: (requestUrl: string) => Record<string, string>;
    remember: (wsUrl: string, headers?: Record<string, string>) => void;
};
export declare function applyRemoteRequestHeaders(details: RemoteRequestDetails, callback: RemoteRequestCallback, headersForRequest: (requestUrl: string) => Record<string, string>): void;
export declare function createRegistryGatewayWsUrlHandler(dependencies: RegistryGatewayWsUrlDependencies): (payload: unknown) => Promise<string>;
export {};
