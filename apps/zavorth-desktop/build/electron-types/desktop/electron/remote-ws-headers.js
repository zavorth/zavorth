import { registryGatewayWsUrl } from './plugin-profile-routes';
export function createRemoteWsHeaderStore(limit = 100) {
    const headersByUrl = new Map();
    const remember = (wsUrl, headers = {}) => {
        if (!wsUrl || Object.keys(headers).length === 0) {
            return;
        }
        headersByUrl.set(String(wsUrl), headers);
        while (headersByUrl.size > limit) {
            const oldest = headersByUrl.keys().next().value;
            if (!oldest) {
                break;
            }
            headersByUrl.delete(oldest);
        }
    };
    const headersFor = (requestUrl) => {
        const key = String(requestUrl);
        const headers = headersByUrl.get(key);
        if (!headers) {
            return {};
        }
        headersByUrl.delete(key);
        headersByUrl.set(key, headers);
        return headers;
    };
    return { headersFor, remember };
}
export function applyRemoteRequestHeaders(details, callback, headersForRequest) {
    const headers = headersForRequest(details.url);
    if (Object.keys(headers).length === 0) {
        callback({});
        return;
    }
    callback({ requestHeaders: { ...details.requestHeaders, ...headers } });
}
export function createRegistryGatewayWsUrlHandler(dependencies) {
    return async (payload) => {
        const { connectionId, profile } = payload && typeof payload === 'object' ? payload : {};
        const connection = await dependencies.ensureBackend(connectionId, profile);
        let wsUrl = connection.wsUrl;
        if (connection.authMode === 'oauth') {
            const ticket = await dependencies.mintTicket(connection.baseUrl, connection.headers);
            wsUrl = dependencies.buildTicketUrl(connection.baseUrl, ticket);
        }
        const finalWsUrl = registryGatewayWsUrl(connection, wsUrl);
        dependencies.rememberHeaders(finalWsUrl, connection.headers);
        return finalWsUrl;
    };
}
