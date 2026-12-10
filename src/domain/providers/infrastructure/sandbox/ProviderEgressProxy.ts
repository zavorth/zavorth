/**
 * The egress gatekeeper of a provider plugin.
 *
 * The plugin declares what it needs to reach (the endpoint in its manifest, and
 * whether it may reach the local network). This proxy is the enforcement: the
 * plugin's process can only talk to what it declared, because the only way out
 * it is given is this door.
 *
 * It is a plain HTTP proxy: the plugin's own `fetch` uses it through the
 * environment (`HTTPS_PROXY`), so the plugin does not change a line. The
 * proxy sees the host of every call and lets through only the allowed ones —
 * the plugin cannot see the paths of an HTTPS call, and it does not need to.
 *
 * The proxy listens on the loopback interface only, on an ephemeral port, and
 * lives as long as the plugin session.
 */

import net from 'node:net';
import type { ZavorthPackagePermission } from '../../../ecosystem/application/contracts/ZavorthPackageManifest.js';
import { logger } from '../../../../logger.js';

const LOCAL_HOST_PATTERNS: readonly RegExp[] = [
  /^localhost$/i,
  /^127\.\d{1,3}\.\d{1,3}\.\d{1,3}$/,
  /^\[?::1\]?$/,
  /^10\.\d{1,3}\.\d{1,3}\.\d{1,3}$/,
  /^192\.168\.\d{1,3}\.\d{1,3}$/,
  /^172\.(1[6-9]|2\d|3[01])\.\d{1,3}\.\d{1,3}$/,
  /\.local$/i,
  /\.localhost$/i,
];

/** The hosts a plugin may reach, from its own declaration. */
export class ProviderEgressAllowlist {
  private readonly hosts: ReadonlySet<string>;
  private readonly localAllowed: boolean;

  constructor(input: { baseUrl?: string | null; permissions?: ZavorthPackagePermission[] }) {
    const permissions = input.permissions ?? [];
    this.localAllowed = permissions.some((permission) =>
      permission.kind === 'network.local' || permission.kind === 'network.websocket');
    const hosts = new Set<string>();
    const baseUrl = String(input.baseUrl || '').trim();
    if (baseUrl.length > 0) {
      try {
        hosts.add(new URL(baseUrl).hostname.toLowerCase());
      } catch (error) { logger.debug('An unreadable endpoint contributes no host; nothing else is allowed.', error); }
    }
    this.hosts = hosts;
  }

  public isAllowedHost(host: string): boolean {
    const clean = String(host || '').replace(/^\[|\]$/g, '').toLowerCase();
    if (clean.length === 0) {
      return false;
    }
    if (this.hosts.has(clean)) {
      return true;
    }
    return this.localAllowed && LOCAL_HOST_PATTERNS.some((pattern) => pattern.test(clean));
  }
}

export class ProviderEgressProxy {
  private readonly allow: (host: string) => boolean;
  private readonly server: net.Server;
  private port: number | null = null;

  constructor(allow: (host: string) => boolean) {
    this.allow = allow;
    this.server = net.createServer((socket) => {
      socket.once('data', (chunk) => this.dispatch(socket, chunk));
    });
  }

  /** Starts the proxy on a private loopback port and returns its URL. */
  public async start(): Promise<string> {
    if (this.port !== null) {
      return this.url();
    }
    await new Promise<void>((resolve) => {
      this.server.listen(0, '127.0.0.1', () => resolve());
    });
    const address = this.server.address();
    this.port = typeof address === 'object' && address !== null ? address.port : null;
    if (this.port === null) {
      throw new Error('The egress proxy could not bind a loopback port.');
    }
    return this.url();
  }

  public close(): void {
    try {
      this.server.close();
    } catch (error) { logger.debug('The server may already be closed.', error); }
    this.port = null;
  }

  private url(): string {
    return `http://127.0.0.1:${String(this.port ?? 0)}`;
  }

  private dispatch(socket: net.Socket, chunk: Buffer): void {
    const head = chunk.toString('utf8');
    const firstLine = head.split('\r\n', 1)[0] ?? '';

    if (firstLine.startsWith('CONNECT ')) {
      this.handleConnect(socket, chunk, firstLine);
      return;
    }
    const plain = /^(\S+)\s+http:\/\/([^/\s:]+)/.exec(firstLine);
    if (plain) {
      this.handlePlainHttp(socket, chunk, firstLine);
      return;
    }
    this.refuse(socket);
  }

  /** The HTTPS tunnel: the proxy only ever sees the host, which is all it needs. */
  private handleConnect(socket: net.Socket, chunk: Buffer, firstLine: string): void {
    const target = firstLine.slice('CONNECT '.length).trim().split(' ')[0] ?? '';
    const separator = target.lastIndexOf(':');
    const host = separator >= 0 ? target.slice(0, separator) : target;
    const port = separator >= 0 ? Number(target.slice(separator + 1)) : 443;
    if (!this.allow(host)) {
      this.refuse(socket);
      return;
    }
    const upstream = net.connect(Number.isFinite(port) && port > 0 ? port : 443, host.replace(/^\[|\]$/g, ''));
    upstream.on('error', () => {
      socket.end('HTTP/1.1 502 Bad Gateway\r\n\r\n');
    });
    upstream.on('connect', () => {
      socket.write('HTTP/1.1 200 Connection established\r\n\r\n', () => {
        socket.pipe(upstream);
        upstream.pipe(socket);
      });
    });
  }

  /** The plain HTTP call: the request carries the full absolute URI. */
  private handlePlainHttp(socket: net.Socket, chunk: Buffer, firstLine: string): void {
    const target = /^(\S+)\s+http:\/\/([^/\s]+)/.exec(firstLine)?.[2] ?? '';
    const separator = target.lastIndexOf(':');
    const host = separator >= 0 ? target.slice(0, separator) : target;
    const port = separator >= 0 ? Number(target.slice(separator + 1)) : 80;
    if (!this.allow(host)) {
      this.refuse(socket);
      return;
    }
    const upstream = net.connect(Number.isFinite(port) && port > 0 ? port : 80, host.replace(/^\[|\]$/g, ''));
    upstream.on('error', () => socket.destroy());
    upstream.on('connect', () => {
      upstream.write(chunk, () => {
        socket.pipe(upstream);
        upstream.pipe(socket);
      });
    });
  }

  private refuse(socket: net.Socket): void {
    socket.end('HTTP/1.1 403 Forbidden\r\ncontent-length: 0\r\n\r\n');
  }
}
