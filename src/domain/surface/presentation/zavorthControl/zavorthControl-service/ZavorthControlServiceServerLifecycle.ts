import * as http from 'http';
import * as fs from 'fs';
import type { Socket } from 'net';
import type { ZavorthControlFacadeCompat } from './ZavorthControlServiceHelpers.js';
import { logger } from '../../../../../logger.js';

export interface ZavorthControlServerService extends ZavorthControlFacadeCompat {
  isRunning: boolean;
  server: http.Server | null;
  stopping: Promise<void> | null;
  host: string;
  port: number;
  runtimeStateFile: string;
  runtimeState: import('../ZavorthControlRuntimeStateService.js').ZavorthControlRuntimeStateService;
  openSockets: Set<Socket>;
  routeRequest(req: http.IncomingMessage, res: http.ServerResponse): Promise<void>;
}

export async function startZavorthControlService(service: ZavorthControlServerService): Promise<string> {
  if (service.isRunning) {
    return service.getUrl();
  }

  return new Promise((resolve, reject) => {
    service.server = http.createServer((req, res) => {
      // CORS is emitted here so every route - including the browser upgrade
      // ticket - answers preflights from the origins the gateway allows.
      const corsApplied = service.webApp.applyCorsHeaders(req, res);
      if (corsApplied && req.method === 'OPTIONS') {
        res.writeHead(204);
        res.end();
        return;
      }

      Promise.resolve(service.routeRequest(req, res)).catch((error: unknown) => {
        const message = error instanceof Error ? error.message : String(error);
        service.logRepo.log(
          'error',
          'ZavorthControlService',
          `HTTP failure in ZavorthControl: ${message}`,
        );
        service.responseWriter.writeJson(res, { error: 'Internal Server Error' }, 500);
      });
    });

    service.server.on('upgrade', (req: http.IncomingMessage, socket: Socket, head: Buffer) => {
      if (service.webApp.handleUpgrade(req, socket, head)) {
        return;
      }
      socket.destroy();
    });

    service.server.on('connection', (socket: Socket) => {
      service.openSockets.add(socket);
      socket.on('close', () => {
        service.openSockets.delete(socket);
      });
    });

    service.server.on('error', (err: NodeJS.ErrnoException) => {
      if (err.code === 'EADDRINUSE') {
        service.port += 1;
        service.server?.listen(service.port, service.host);
        return;
      }
      reject(err);
    });

    service.server.listen(service.port, service.host, () => {
      service.isRunning = true;
      const address = service.server?.address();
      if (address && typeof address === 'object') {
        service.port = address.port;
      }
      service.runtimeState.write({
        filePath: service.runtimeStateFile,
        host: service.host,
        port: service.port,
        url: service.getUrl(),
        pid: process.pid,
      });
      const readyFile = process.env.ZAVORTH_DESKTOP_READY_FILE;
      if (readyFile) {
        try {
          fs.writeFileSync(readyFile, JSON.stringify({ port: service.port }), 'utf8');
        } catch (error) { logger.debug('ignore', error); }
      }
      process.stdout.write(`ZAVORTH_BACKEND_READY port=${service.port}\n`);
      service.webApp.start();
      resolve(service.getUrl());
    });
  });
}

export async function stopZavorthControlService(service: ZavorthControlServerService): Promise<void> {
  service.webApp.stop();
  if (service.stopping) {
    return service.stopping;
  }

  if (!service.server || !service.isRunning) {
    service.server = null;
    service.isRunning = false;
    service.runtimeState.clear(service.runtimeStateFile, process.pid);
    return;
  }

  const server = service.server;
  service.server = null;
  service.isRunning = false;
  service.stopping = new Promise<void>((resolve) => {
    server.closeIdleConnections?.();
    server.closeAllConnections?.();
    for (const socket of service.openSockets) {
      socket.destroy();
    }
    service.openSockets.clear();
    server.close(() => {
      server.unref?.();
      service.runtimeState.clear(service.runtimeStateFile, process.pid);
      service.stopping = null;
      resolve();
    });
    server.unref?.();
  });

  return service.stopping;
}
