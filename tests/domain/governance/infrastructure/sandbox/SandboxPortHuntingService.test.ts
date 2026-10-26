import net from 'node:net';
import { SandboxPortHuntingService } from '../../../../../src/domain/governance/infrastructure/sandbox/SandboxPortHuntingService.js';
import { SandboxPortExhaustionException } from '../../../../../src/domain/governance/infrastructure/sandbox/SandboxExceptions.js';
import { SandboxPolicyService } from '../../../../../src/domain/governance/infrastructure/sandbox/SandboxPolicyService.js';

describe('SandboxPortHuntingService (Phase 1)', () => {
  let huntingService: SandboxPortHuntingService;
  let policyService: SandboxPolicyService;

  beforeEach(() => {
    policyService = new SandboxPolicyService();
    huntingService = new SandboxPortHuntingService(policyService);
  });

  describe('isPortAvailable', () => {
    it('returns false for invalid port numbers', async () => {
      expect(await huntingService.isPortAvailable(-1)).toBe(false);
      expect(await huntingService.isPortAvailable(0)).toBe(false);
      expect(await huntingService.isPortAvailable(70000)).toBe(false);
    });

    it('returns true for an unallocated port and false once a server binds to it', async () => {
      const server = net.createServer();
      await new Promise<void>((resolve) => {
        server.listen(0, '127.0.0.1', () => resolve());
      });
      const boundPort = (server.address() as net.AddressInfo).port;

      expect(await huntingService.isPortAvailable(boundPort, '127.0.0.1')).toBe(false);

      await new Promise<void>((resolve) => server.close(() => resolve()));

      expect(await huntingService.isPortAvailable(boundPort, '127.0.0.1')).toBe(true);
    });
  });

  describe('findAvailablePort in Range 4000-4099', () => {
    it('advances to the next available port when the initial port is busy', async () => {
      const server = net.createServer();
      let occupiedPort = 4050;

      // Bind to an ephemeral port or candidate in range
      const bound = await new Promise<boolean>((resolve) => {
        server.once('error', () => resolve(false));
        server.once('listening', () => resolve(true));
        server.listen(occupiedPort, '127.0.0.1');
      });

      if (!bound) {
        occupiedPort = 4055;
        await new Promise<void>((resolve) => {
          server.listen(occupiedPort, '127.0.0.1', () => resolve());
        });
      }

      const availablePort = await huntingService.findAvailablePort({
        startPort: occupiedPort,
        endPort: occupiedPort + 5,
        host: '127.0.0.1',
      });

      expect(availablePort).toBeGreaterThan(occupiedPort);
      expect(availablePort).toBeLessThanOrEqual(occupiedPort + 5);

      await new Promise<void>((resolve) => server.close(() => resolve()));
    });

    it('throws SandboxPortExhaustionException when all candidate ports are exhausted', async () => {
      const server = net.createServer();
      const testPort = 4088;

      await new Promise<void>((resolve) => {
        server.listen(testPort, '127.0.0.1', () => resolve());
      });

      await expect(
        huntingService.findAvailablePort({
          startPort: testPort,
          endPort: testPort,
          host: '127.0.0.1',
        }),
      ).rejects.toThrow(SandboxPortExhaustionException);

      await new Promise<void>((resolve) => server.close(() => resolve()));
    });
  });

  describe('waitForPortRelease', () => {
    it('resolves true once a listening server is closed', async () => {
      const server = net.createServer();
      await new Promise<void>((resolve) => {
        server.listen(0, '127.0.0.1', () => resolve());
      });
      const boundPort = (server.address() as net.AddressInfo).port;

      setTimeout(() => {
        server.close();
      }, 50);

      const released = await huntingService.waitForPortRelease(boundPort, '127.0.0.1', 1000);
      expect(released).toBe(true);
    });
  });
});
