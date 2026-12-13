// @vitest-environment node
import { describe, expect, it, vi } from 'vitest';
import {
  applyRemoteRequestHeaders,
  attachRemoteRequestHeaderListener,
  collectRemoteHeaderSources,
  createRemoteWsHeaderStore,
  formatLoadUrlExtraHeaders,
  oauthLoginLoadUrlOptions,
  resolveRemoteRequestHeaders,
} from '../electron/bridge/gateway/RemoteWsHeaders.js';

describe('collectRemoteHeaderSources', () => {
  it('keeps remote/cloud sources with headers, longest URL first', () => {
    const sources = collectRemoteHeaderSources({
      connections: [
        { kind: 'local', url: 'http://local.example.com', headers: { 'X-A': '1' } },
        { kind: 'remote', url: 'https://gw.example.com', headers: { 'X-A': '1' } },
        { kind: 'cloud', url: 'https://prefix.example.com/gw', headers: { 'X-B': '2' } },
        { kind: 'remote', url: 'https://empty.example.com', headers: {} },
      ],
      v1Remote: { url: 'https://legacy.example.com', headers: { 'X-C': '3' } },
    });
    expect(sources.map((s) => s.url)).toEqual([
      'https://prefix.example.com/gw',
      'https://legacy.example.com',
      'https://gw.example.com',
    ]);
  });
});

describe('resolveRemoteRequestHeaders', () => {
  const sources = [
    { url: 'https://gw.example.com/app', headers: { 'X-Access-Key': 'deep' } },
    { url: 'https://gw.example.com', headers: { 'X-Access-Key': 'shallow' } },
  ];

  it('exact headers win over sources', () => {
    expect(resolveRemoteRequestHeaders('https://gw.example.com/app/ws', { sources, exactHeaders: { 'X-Exact': '1' } })).toEqual({
      'X-Exact': '1',
    });
  });

  it('longest matching base wins and non-matching hosts get nothing', () => {
    expect(resolveRemoteRequestHeaders('https://gw.example.com/app/ws', { sources })).toEqual({ 'X-Access-Key': 'deep' });
    expect(resolveRemoteRequestHeaders('https://other.example.com/', { sources })).toEqual({});
    expect(resolveRemoteRequestHeaders('https://gw.example.com.evil.com/', { sources })).toEqual({});
  });
});

describe('createRemoteWsHeaderStore', () => {
  it('remembers by exact URL with bounded LRU eviction', () => {
    const store = createRemoteWsHeaderStore(2);
    store.remember('ws://a/', { 'X-A': '1' });
    store.remember('ws://b/', { 'X-B': '2' });
    expect(store.headersFor('ws://a/')).toEqual({ 'X-A': '1' });
    store.remember('ws://c/', { 'X-C': '3' });
    // a was just touched, b is the least recently used.
    expect(store.headersFor('ws://b/')).toEqual({});
    expect(store.headersFor('ws://a/')).toEqual({ 'X-A': '1' });
    store.remember('', { 'X-Z': '9' });
    store.remember('ws://d/', {});
    expect(store.headersFor('ws://d/')).toEqual({});
  });
});

describe('loadURL extra headers formatting', () => {
  it('joins name/value lines and omits empty blocks', () => {
    expect(formatLoadUrlExtraHeaders({ 'X-A': '1', 'X-B': '2' })).toBe('X-A: 1\nX-B: 2');
    expect(oauthLoginLoadUrlOptions({})).toEqual({});
    expect(oauthLoginLoadUrlOptions({ 'X-A': '1' })).toEqual({ extraHeaders: 'X-A: 1' });
  });
});

describe('webRequest listener application', () => {
  it('merges resolved headers into the request callback', () => {
    const callback = vi.fn();
    applyRemoteRequestHeaders(
      { url: 'https://gw.example.com/', requestHeaders: { 'X-Orig': 'yes' } },
      callback,
      () => ({ 'X-Access-Key': 'k' }),
    );
    expect(callback).toHaveBeenCalledWith({ requestHeaders: { 'X-Orig': 'yes', 'X-Access-Key': 'k' } });
  });

  it('passes an empty result when nothing resolves', () => {
    const callback = vi.fn();
    applyRemoteRequestHeaders({ url: 'https://gw.example.com/' }, callback, () => ({}));
    expect(callback).toHaveBeenCalledWith({});
  });

  it('attaches through the session webRequest seam', () => {
    const onBeforeSendHeaders = vi.fn();
    attachRemoteRequestHeaderListener({ webRequest: { onBeforeSendHeaders } }, () => ({}));
    expect(onBeforeSendHeaders).toHaveBeenCalledTimes(1);
  });
});
