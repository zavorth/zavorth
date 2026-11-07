import { EventEmitter } from 'node:events';
import type { ChildProcess } from 'node:child_process';
import { LoopbackIngressTunnelAdapter } from '../../../../../src/domain/channels/infrastructure/ingress/LoopbackIngressTunnelAdapter.js';
import { CloudflareQuickTunnelAdapter } from '../../../../../src/domain/channels/infrastructure/ingress/CloudflareQuickTunnelAdapter.js';
import { CompositeIngressTunnelAdapter } from '../../../../../src/domain/channels/infrastructure/ingress/CompositeIngressTunnelAdapter.js';
import { ZavorthResidentDaemon } from '../../../../../src/domain/execution/resident/ZavorthResidentDaemon.js';

describe('IngressTunnelAdapters', () => {
  describe('LoopbackIngressTunnelAdapter', () => {
    it('returns local loopback URL by default and closes cleanly', async () => {
      const adapter = new LoopbackIngressTunnelAdapter();
      const info = await adapter.start({ port: 8080 });

      expect(info.url).toBe('http://127.0.0.1:8080');
      expect(info.isPublic).toBe(false);
      expect(info.provider).toBe('loopback');
      expect(info.status).toBe('active');

      await adapter.stop();
      expect(adapter.getInfo()?.status).toBe('closed');
    });

    it('honors custom public URL when provided', async () => {
      const adapter = new LoopbackIngressTunnelAdapter();
      const info = await adapter.start({
        port: 8080,
        customPublicUrl: 'https://zavorth.internal.corp',
      });

      expect(info.url).toBe('https://zavorth.internal.corp');
      expect(info.isPublic).toBe(true);
      expect(info.provider).toBe('custom');
      await adapter.stop();
    });
  });

  describe('CloudflareQuickTunnelAdapter', () => {
    function createMockProcess(emitUrl: string | null, shouldFail: boolean = false): ChildProcess {
      const proc = new EventEmitter() as ChildProcess;
      const stdout = new EventEmitter();
      const stderr = new EventEmitter();
      Object.assign(proc, {
        stdout,
        stderr,
        pid: 9999,
        kill: jest.fn(),
      });

      process.nextTick(() => {
        if (shouldFail) {
          proc.emit('error', new Error('spawn cloudflared ENOENT'));
        } else if (emitUrl) {
          stderr.emit(
            'data',
            Buffer.from(`2026-11-07 INF +--------------------------------------------------------------------------------------------+\n2026-11-07 INF |  Your quick Tunnel has been created! Visit it at (it may take some time to be reachable):  |\n2026-11-07 INF |  ${emitUrl}                                          |\n2026-11-07 INF +--------------------------------------------------------------------------------------------+\n`),
          );
        }
      });

      return proc;
    }

    it('parses trycloudflare.com URL and activates public tunnel', async () => {
      const mockUrl = 'https://shiny-alpha-1234.trycloudflare.com';
      const spawner = jest.fn(() => createMockProcess(mockUrl));

      const adapter = new CloudflareQuickTunnelAdapter({ spawner, timeoutMs: 2000 });
      const info = await adapter.start({ port: 3000 });

      expect(info.url).toBe(mockUrl);
      expect(info.isPublic).toBe(true);
      expect(info.provider).toBe('cloudflare');
      expect(info.status).toBe('active');

      await adapter.stop();
      expect(adapter.getInfo()?.status).toBe('closed');
    });

    it('handles spawn failure gracefully by rejecting with descriptive error', async () => {
      const spawner = jest.fn(() => createMockProcess(null, true));
      const adapter = new CloudflareQuickTunnelAdapter({ spawner, timeoutMs: 1000 });

      await expect(adapter.start({ port: 3000 })).rejects.toThrow('Failed to spawn cloudflared');
    });
  });

  describe('CompositeIngressTunnelAdapter', () => {
    it('uses Cloudflare tunnel when it succeeds', async () => {
      const mockCfUrl = 'https://active-agent-tunnel.trycloudflare.com';
      const mockCfAdapter = {
        start: jest.fn().mockResolvedValue({
          url: mockCfUrl,
          provider: 'cloudflare',
          localPort: 3000,
          isPublic: true,
          createdAt: new Date().toISOString(),
          status: 'active',
        }),
        stop: jest.fn().mockResolvedValue(undefined),
        getInfo: jest.fn().mockReturnValue(null),
      };

      const composite = new CompositeIngressTunnelAdapter({
        cloudflareAdapter: mockCfAdapter,
      });

      const info = await composite.start({ port: 3000 });
      expect(info.url).toBe(mockCfUrl);
      expect(info.provider).toBe('cloudflare');
      expect(info.isPublic).toBe(true);
      await composite.stop();
    });

    it('gracefully degrades to loopback when Cloudflare tunnel fails without crashing', async () => {
      const mockCfAdapter = {
        start: jest.fn().mockRejectedValue(new Error('Binary not in PATH')),
        stop: jest.fn().mockResolvedValue(undefined),
        getInfo: jest.fn().mockReturnValue(null),
      };

      const composite = new CompositeIngressTunnelAdapter({
        cloudflareAdapter: mockCfAdapter,
      });

      const info = await composite.start({ port: 3000 });
      expect(info.url).toBe('http://127.0.0.1:3000');
      expect(info.provider).toBe('loopback');
      expect(info.isPublic).toBe(false);
      expect(info.diagnostics?.publicTunnelAttemptFailed).toBe(true);
      expect(info.diagnostics?.fallbackReason).toContain('Binary not in PATH');
      await composite.stop();
    });
  });

  describe('ZavorthResidentDaemon auto-tunnel integration', () => {
    it('activates ingress tunnel automatically when enableAutoTunnel is true', async () => {
      const mockTunnel = {
        url: 'https://auto-provisioned-tunnel.trycloudflare.com',
        provider: 'cloudflare' as const,
        localPort: 4500,
        isPublic: true,
        createdAt: new Date().toISOString(),
        status: 'active' as const,
      };

      const mockAdapter = {
        start: jest.fn().mockResolvedValue(mockTunnel),
        stop: jest.fn().mockResolvedValue(undefined),
        getInfo: jest.fn().mockReturnValue(mockTunnel),
      };

      const daemon = new ZavorthResidentDaemon({
        enableSentinel: false,
        enableWatcher: false,
        enableScheduler: false,
        enableGateway: true,
        enableAutoTunnel: true,
        port: 4500,
        ingressTunnelAdapter: mockAdapter,
      });

      await daemon.start();
      const snapshot = daemon.getSnapshot();
      expect(snapshot.publicWebhookUrl).toBe(mockTunnel.url);
      expect(mockAdapter.start).toHaveBeenCalledWith({ port: 4500, host: '127.0.0.1' });

      await daemon.stop();
      expect(mockAdapter.stop).toHaveBeenCalled();
    });
  });
});
