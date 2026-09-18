import { describe, expect, it, vi } from 'vitest';
import { createMediaProtocolHandler, isStreamableMediaPath, mediaRequestHeaders, remoteMediaEndpoint } from './media-protocol';
function dependencies(overrides = {}) {
    return {
        ensureRemoteBearer: vi.fn(async (_baseUrl) => null),
        fetchLocal: vi.fn(async (_resolvedPath, _headers) => new Response('local', { status: 206 })),
        fetchRemote: vi.fn(async (_url, _headers) => new Response('remote', { status: 206 })),
        fetchRemoteWithCookies: vi.fn(async (_url, _headers) => new Response('cookie', { status: 206 })),
        resolveLocalFile: vi.fn(async (filePath) => filePath),
        resolveRemoteConnection: vi.fn(async (_scope) => ({
            authMode: 'token',
            baseUrl: 'https://gateway.test',
            mode: 'remote',
            token: 'secret'
        })),
        ...overrides
    };
}
function request(url, headers = {}, method = 'GET') {
    return { headers: new Headers(headers), method, url };
}
describe('media protocol helpers', () => {
    it('recognises only supported audio/video extensions case-insensitively', () => {
        expect(isStreamableMediaPath('/tmp/render.MP4')).toBe(true);
        expect(isStreamableMediaPath('/tmp/voice.flac')).toBe(true);
        expect(isStreamableMediaPath('/tmp/secrets.txt')).toBe(false);
    });
    it('forwards range/cache negotiation headers but strips renderer credentials', () => {
        const headers = mediaRequestHeaders(new Headers({
            Accept: 'video/mp4',
            Authorization: 'Bearer renderer-secret',
            Cookie: 'session=renderer-secret',
            Host: 'attacker.test',
            Range: 'bytes=10-20'
        }));
        expect(Object.fromEntries(headers)).toEqual({ accept: 'video/mp4', range: 'bytes=10-20' });
    });
    it('preserves a configured gateway path prefix', () => {
        const endpoint = new URL(remoteMediaEndpoint('https://gateway.test/hermes/', '/tmp/a b.mp4'));
        expect(endpoint.pathname).toBe('/hermes/api/files/stream');
        expect(endpoint.searchParams.get('path')).toBe('/tmp/a b.mp4');
    });
});
describe('createMediaProtocolHandler', () => {
    it('streams local media through the resolved local-file dependency', async () => {
        const deps = dependencies();
        const response = await createMediaProtocolHandler(deps)(request('hermes-media://stream/%2Ftmp%2Fclip.mp4', {
            Authorization: 'Bearer renderer-secret',
            Range: 'bytes=1-3'
        }));
        expect(response.status).toBe(206);
        expect(deps.resolveLocalFile).toHaveBeenCalledWith('/tmp/clip.mp4');
        expect(deps.fetchLocal).toHaveBeenCalledOnce();
        const [, headers] = vi.mocked(deps.fetchLocal).mock.calls[0];
        expect(headers.get('range')).toBe('bytes=1-3');
        expect(headers.get('authorization')).toBeNull();
    });
    it('preserves explicit HEAD requests through the local stream fetch', async () => {
        const fetchLocal = vi.fn(async (..._args) => new Response(null, { status: 200 }));
        const deps = dependencies({
            fetchLocal: fetchLocal
        });
        const response = await createMediaProtocolHandler(deps)(request('hermes-media://stream/%2Ftmp%2Fclip.mp4', {}, 'HEAD'));
        expect(response.status).toBe(200);
        expect(fetchLocal).toHaveBeenCalledOnce();
        expect(fetchLocal.mock.calls[0]?.[2]).toBe('HEAD');
        expect(deps.resolveRemoteConnection).not.toHaveBeenCalled();
    });
    it('proxies token-auth remote media without placing the token in the URL', async () => {
        const deps = dependencies({
            resolveRemoteConnection: vi.fn(async () => ({
                authMode: 'token',
                baseUrl: 'https://gateway.test/hermes',
                mode: 'remote',
                token: 's e/cret'
            }))
        });
        const response = await createMediaProtocolHandler(deps)(request('hermes-media://remote/%2Froot%2Foutputs%2Frender.mp4?connectionId=work-ssh&profile=reviewer', {
            Range: 'bytes=0-1023'
        }));
        expect(response.status).toBe(206);
        expect(deps.resolveRemoteConnection).toHaveBeenCalledWith({ connectionId: 'work-ssh', profile: 'reviewer' });
        expect(deps.fetchRemote).toHaveBeenCalledOnce();
        const [rawUrl, headers] = vi.mocked(deps.fetchRemote).mock.calls[0];
        const url = new URL(rawUrl);
        expect(url.pathname).toBe('/hermes/api/files/stream');
        expect(url.searchParams.get('path')).toBe('/root/outputs/render.mp4');
        expect(url.searchParams.has('token')).toBe(false);
        expect(headers.get('x-hermes-session-token')).toBe('s e/cret');
        expect(headers.get('range')).toBe('bytes=0-1023');
    });
    it('adds profile scope when one registry backend serves multiple profiles', async () => {
        const deps = dependencies({
            resolveRemoteConnection: vi.fn(async () => ({
                authMode: 'token',
                baseUrl: 'https://gateway.test',
                mode: 'remote',
                sharedRemote: true,
                token: 'secret'
            }))
        });
        await createMediaProtocolHandler(deps)(request('hermes-media://remote/%2Froot%2Foutputs%2Frender.mp4?connectionId=cloud&profile=research'));
        const [rawUrl] = vi.mocked(deps.fetchRemote).mock.calls[0];
        const url = new URL(rawUrl);
        expect(url.searchParams.get('path')).toBe('/root/outputs/render.mp4');
        expect(url.searchParams.get('profile')).toBe('research');
    });
    it('preserves explicit HEAD requests through the token-auth remote proxy', async () => {
        const fetchRemote = vi.fn(async (..._args) => new Response(null, { status: 200 }));
        const deps = dependencies({
            fetchRemote: fetchRemote
        });
        const response = await createMediaProtocolHandler(deps)(request('hermes-media://remote/%2Froot%2Foutputs%2Frender.mp4', {}, 'HEAD'));
        expect(response.status).toBe(200);
        expect(fetchRemote).toHaveBeenCalledOnce();
        expect(fetchRemote.mock.calls[0]?.[2]).toBe('HEAD');
    });
    it('rejects protocol methods other than GET and HEAD', async () => {
        const deps = dependencies();
        const response = await createMediaProtocolHandler(deps)(request('hermes-media://remote/%2Froot%2Foutputs%2Frender.mp4', {}, 'POST'));
        expect(response.status).toBe(405);
        expect(response.headers.get('allow')).toBe('GET, HEAD');
        expect(deps.resolveRemoteConnection).not.toHaveBeenCalled();
        expect(deps.fetchRemote).not.toHaveBeenCalled();
    });
    it('uses a refreshed native bearer for OAuth remote media when available', async () => {
        const deps = dependencies({
            ensureRemoteBearer: vi.fn(async () => 'native-access-token'),
            resolveRemoteConnection: vi.fn(async () => ({
                authMode: 'oauth',
                baseUrl: 'https://gateway.test',
                mode: 'remote',
                token: null
            }))
        });
        const response = await createMediaProtocolHandler(deps)(request('hermes-media://remote/%2Ftmp%2Fclip.mp4'));
        expect(response.status).toBe(206);
        expect(deps.fetchRemote).toHaveBeenCalledOnce();
        expect(deps.fetchRemoteWithCookies).not.toHaveBeenCalled();
        const [, headers] = vi.mocked(deps.fetchRemote).mock.calls[0];
        expect(headers.get('authorization')).toBe('Bearer native-access-token');
    });
    it('preserves explicit HEAD requests through the native-bearer remote fetch', async () => {
        const fetchRemote = vi.fn(async (..._args) => new Response(null, { status: 200 }));
        const deps = dependencies({
            ensureRemoteBearer: vi.fn(async () => 'native-access-token'),
            fetchRemote: fetchRemote,
            resolveRemoteConnection: vi.fn(async () => ({
                authMode: 'oauth',
                baseUrl: 'https://gateway.test',
                mode: 'remote',
                token: null
            }))
        });
        const response = await createMediaProtocolHandler(deps)(request('hermes-media://remote/%2Ftmp%2Fclip.mp4', {}, 'HEAD'));
        expect(response.status).toBe(200);
        expect(fetchRemote).toHaveBeenCalledOnce();
        expect((fetchRemote.mock.calls[0]?.[1]).get('authorization')).toBe('Bearer native-access-token');
        expect(fetchRemote.mock.calls[0]?.[2]).toBe('HEAD');
        expect(deps.fetchRemoteWithCookies).not.toHaveBeenCalled();
    });
    it('uses the isolated OAuth cookie session when no native bearer exists', async () => {
        const deps = dependencies({
            resolveRemoteConnection: vi.fn(async () => ({
                authMode: 'oauth',
                baseUrl: 'https://gateway.test',
                mode: 'remote',
                token: null
            }))
        });
        const response = await createMediaProtocolHandler(deps)(request('hermes-media://remote/%2Ftmp%2Fclip.mp4'));
        expect(response.status).toBe(206);
        expect(deps.fetchRemote).not.toHaveBeenCalled();
        expect(deps.fetchRemoteWithCookies).toHaveBeenCalledOnce();
        const [, headers] = vi.mocked(deps.fetchRemoteWithCookies).mock.calls[0];
        expect(headers.get('authorization')).toBeNull();
    });
    it('preserves explicit HEAD requests through the isolated-cookie remote fetch', async () => {
        const fetchRemoteWithCookies = vi.fn(async (..._args) => new Response(null, { status: 200 }));
        const deps = dependencies({
            fetchRemoteWithCookies: fetchRemoteWithCookies,
            resolveRemoteConnection: vi.fn(async () => ({
                authMode: 'oauth',
                baseUrl: 'https://gateway.test',
                mode: 'remote',
                token: null
            }))
        });
        const response = await createMediaProtocolHandler(deps)(request('hermes-media://remote/%2Ftmp%2Fclip.mp4', {}, 'HEAD'));
        expect(response.status).toBe(200);
        expect(fetchRemoteWithCookies).toHaveBeenCalledOnce();
        expect((fetchRemoteWithCookies.mock.calls[0]?.[1]).get('authorization')).toBeNull();
        expect(fetchRemoteWithCookies.mock.calls[0]?.[2]).toBe('HEAD');
        expect(deps.fetchRemote).not.toHaveBeenCalled();
    });
    it('fails closed for unsupported extensions and missing remote auth', async () => {
        const deps = dependencies({
            resolveRemoteConnection: vi.fn(async () => ({
                authMode: 'token',
                baseUrl: 'https://gateway.test',
                mode: 'remote',
                token: null
            }))
        });
        const handler = createMediaProtocolHandler(deps);
        expect((await handler(request('hermes-media://remote/%2Ftmp%2Fsecret.txt'))).status).toBe(415);
        expect((await handler(request('hermes-media://remote/%2Ftmp%2Fclip.mp4'))).status).toBe(401);
        expect(deps.fetchRemote).not.toHaveBeenCalled();
    });
});
