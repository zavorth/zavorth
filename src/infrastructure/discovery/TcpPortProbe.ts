import net from 'node:net';
import { randomUUID } from 'node:crypto';
import { logger } from '../../logger.js';

/**
 * Small TCP helpers for the local discovery collectors (Phase P1.b.3).
 *
 * `probeTcpPort` answers "is anything listening?" and `acpHandshake`
 * performs the same quick JSON-RPC `initialize` handshake the house
 * AcpTransportProbe writes over stdio, applied to an open TCP port. Both
 * helpers always release the socket and never leak timers.
 */

export interface AcpHandshakeResult {
  readonly ok: boolean;
  readonly result?: unknown;
  readonly reason?: string;
}

/** Resolves true when a TCP connect succeeds within the timeout. */
export function probeTcpPort(host: string, port: number, timeoutMs: number): Promise<boolean> {
  return new Promise((resolve) => {
    let settled = false;
    const socket = new net.Socket();
    const finish = (open: boolean) => {
      if (settled) {
        return;
      }
      settled = true;
      clearTimeout(timer);
      socket.removeAllListeners();
      socket.destroy();
      resolve(open);
    };
    const timer = setTimeout(() => finish(false), timeoutMs);
    socket.once('connect', () => finish(true));
    socket.once('error', () => finish(false));
    socket.once('close', () => finish(false));
    try {
      socket.connect(port, host);
    } catch {
      finish(false);
    }
  });
}

/**
 * Quick and safe ACP handshake over an open TCP port: one newline-delimited
 * JSON-RPC `initialize` request (same clientInfo the stdio probe sends),
 * waiting for the first protocol line carrying the matching id.
 */
export function acpHandshake(host: string, port: number, timeoutMs: number): Promise<AcpHandshakeResult> {
  return new Promise((resolve) => {
    const requestId = randomUUID();
    let buffer = '';
    let settled = false;
    const socket = new net.Socket();

    const finish = (result: AcpHandshakeResult) => {
      if (settled) {
        return;
      }
      settled = true;
      clearTimeout(timer);
      socket.removeAllListeners();
      socket.destroy();
      resolve(result);
    };

    const timer = setTimeout(
      () => finish({ ok: false, reason: `no ACP initialize response within ${timeoutMs}ms` }),
      timeoutMs,
    );

    socket.once('error', (error: unknown) =>
      finish({ ok: false, reason: error instanceof Error ? error.message : String(error) }),
    );
    socket.once('close', () => {
      if (!settled) {
        finish({ ok: false, reason: 'connection closed before initialize response' });
      }
    });
    socket.on('data', (chunk: Buffer) => {
      buffer += chunk.toString('utf8');
      let newlineIndex = buffer.indexOf('\n');
      while (newlineIndex >= 0) {
        const line = buffer.slice(0, newlineIndex).trim();
        buffer = buffer.slice(newlineIndex + 1);
        if (line.startsWith('{')) {
          try {
            const parsed = JSON.parse(line) as { id?: string | number | null; result?: unknown; error?: { message?: string } | null };
            if (String(parsed.id ?? '') === requestId) {
              if (parsed.error) {
                finish({ ok: false, reason: `initialize rejected: ${parsed.error.message ?? 'unknown error'}` });
                return;
              }
              finish({ ok: true, result: parsed.result ?? {} });
              return;
            }
          } catch (error) { logger.debug('Not a JSON line (banner); keep reading.', error); }
        }
        newlineIndex = buffer.indexOf('\n');
      }
    });

    try {
      socket.connect(port, host);
      socket.write(
        `${JSON.stringify({
          jsonrpc: '2.0',
          id: requestId,
          method: 'initialize',
          params: { clientInfo: { name: 'zavorth', protocol: 'ACP', governedBy: 'Zavorth' } },
        })}\n`,
      );
    } catch (error: unknown) {
      finish({ ok: false, reason: error instanceof Error ? error.message : String(error) });
    }
  });
}
