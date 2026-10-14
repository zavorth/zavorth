import net from 'node:net';
import { SandboxPortExhaustionException } from './SandboxExceptions.js';
import { SandboxPolicyService } from './SandboxPolicyService.js';

export interface PortHuntOptions {
  readonly startPort?: number;
  readonly endPort?: number;
  readonly host?: string;
  readonly policyService?: SandboxPolicyService;
}

export class SandboxPortHuntingService {
  public static readonly DEFAULT_STUDIO_PORT_START = 4000;
  public static readonly DEFAULT_STUDIO_PORT_END = 4099;
  public static readonly DEFAULT_PROXY_PORT_START = 4100;
  public static readonly DEFAULT_PROXY_PORT_END = 4299;

  private readonly policyService: SandboxPolicyService;

  public constructor(policyService?: SandboxPolicyService) {
    this.policyService = policyService || new SandboxPolicyService();
  }

  public async isPortAvailable(port: number, host = '127.0.0.1'): Promise<boolean> {
    if (!Number.isInteger(port) || port < 1 || port > 65535) {
      return false;
    }

    return new Promise<boolean>((resolve) => {
      const server = net.createServer();

      server.once('error', () => {
        resolve(false);
      });

      server.once('listening', () => {
        server.close(() => {
          resolve(true);
        });
      });

      try {
        server.listen(port, host);
      } catch {
        resolve(false);
      }
    });
  }

  public async findAvailablePort(options: PortHuntOptions = {}): Promise<number> {
    const startPort = options.startPort ?? SandboxPortHuntingService.DEFAULT_STUDIO_PORT_START;
    const endPort = options.endPort ?? SandboxPortHuntingService.DEFAULT_STUDIO_PORT_END;
    const host = options.host ?? '127.0.0.1';

    if (startPort > endPort) {
      throw new SandboxPortExhaustionException(startPort, endPort, host);
    }

    for (let currentPort = startPort; currentPort <= endPort; currentPort++) {
      if (!this.policyService.isPortAllowed(currentPort)) {
        continue;
      }

      const available = await this.isPortAvailable(currentPort, host);
      if (available) {
        return currentPort;
      }
    }

    throw new SandboxPortExhaustionException(startPort, endPort, host);
  }

  public async findAvailableProxyPort(targetPort: number, host = '127.0.0.1'): Promise<number> {
    for (
      let currentPort = SandboxPortHuntingService.DEFAULT_PROXY_PORT_START;
      currentPort <= SandboxPortHuntingService.DEFAULT_PROXY_PORT_END;
      currentPort++
    ) {
      if (currentPort === targetPort) {
        continue;
      }

      if (!this.policyService.isPortAllowed(currentPort)) {
        continue;
      }

      const available = await this.isPortAvailable(currentPort, host);
      if (available) {
        return currentPort;
      }
    }

    return this.findAvailablePort({
      startPort: 50000,
      endPort: 50200,
      host,
    });
  }

  public async waitForPortRelease(
    port: number,
    host = '127.0.0.1',
    timeoutMs = 2000,
  ): Promise<boolean> {
    const deadline = Date.now() + timeoutMs;
    const intervalMs = 50;

    while (Date.now() < deadline) {
      const free = await this.isPortAvailable(port, host);
      if (free) {
        return true;
      }
      await new Promise((resolve) => setTimeout(resolve, intervalMs));
    }

    return this.isPortAvailable(port, host);
  }
}
