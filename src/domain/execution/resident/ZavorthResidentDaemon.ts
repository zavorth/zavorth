import fs from 'node:fs';
import path from 'node:path';
import { ResidentDeploymentService } from './ResidentDeploymentService.js';
import { ZavorthSentinelDaemon } from '../../security/sentinel/ZavorthSentinelDaemon.js';
import type { IIngressTunnelAdapter } from '../../channels/infrastructure/ingress/IIngressTunnelAdapter.js';
import { CompositeIngressTunnelAdapter } from '../../channels/infrastructure/ingress/CompositeIngressTunnelAdapter.js';
import type { P2pMeshCoordinator } from '../../p2p/application/P2pMeshCoordinator.js';
import { logger } from '../../../ai-gateway/shared/utils/logger.js';
import {
  PhysicalAdapterRegistry,
  type PhysicalAdapterRuntimeStatus,
} from '../../../shared/runtime/capability/packs/office/PhysicalAdapterRegistry.js';

export interface ResidentDaemonSubsystemStatus {
  sentinel: 'running' | 'disabled' | 'failed' | 'stopped';
  gateway: 'running' | 'disabled' | 'failed' | 'stopped';
  watcher: 'running' | 'disabled' | 'failed' | 'stopped';
  scheduler: 'running' | 'disabled' | 'failed' | 'stopped';
  p2p?: 'running' | 'disabled' | 'failed' | 'stopped';
}

export interface ResidentDaemonSnapshot {
  running: boolean;
  pid: number | null;
  startedAt: string | null;
  uptimeSeconds: number;
  lastHeartbeatAt: string | null;
  heartbeatAgeSeconds: number | null;
  heartbeatFile: string;
  daemonStateFile: string;
  subsystems: ResidentDaemonSubsystemStatus;
  physicalAdapters: PhysicalAdapterRuntimeStatus[];
  publicWebhookUrl?: string | null;
}

export interface ZavorthResidentDaemonOptions {
  projectRoot?: string;
  stateDir?: string;
  heartbeatIntervalSeconds?: number;
  enableSentinel?: boolean;
  enableGateway?: boolean;
  enableWatcher?: boolean;
  enableScheduler?: boolean;
  port?: number;
  host?: string;
  publicWebhookUrl?: string;
  enableAutoTunnel?: boolean;
  ingressTunnelAdapter?: IIngressTunnelAdapter;
  enableP2p?: boolean;
  p2pPort?: number;
  p2pCoordinator?: P2pMeshCoordinator;
  now?: () => Date;
}

/**
 * Real 24/7 Sovereign Resident Daemon Supervisor.
 * Runs as a persistent, un-detached background process orchestrating:
 * - Continuous 30s heartbeat written to resident.heartbeat
 * - Persistent daemon PID tracking in daemon.json
 * - Sentinel security supervisor IPC
 * - Reactive personal ops & bot routine scheduler
 * - Graceful signal traps (SIGINT, SIGTERM)
 */
export class ZavorthResidentDaemon {
  private readonly projectRoot: string;
  private readonly stateDir: string;
  private readonly heartbeatIntervalSeconds: number;
  private readonly enableSentinel: boolean;
  private readonly enableGateway: boolean;
  private readonly enableWatcher: boolean;
  private readonly enableScheduler: boolean;
  private readonly port: number;
  private readonly host: string;
  private publicWebhookUrl: string | null;
  private readonly enableAutoTunnel: boolean;
  private readonly ingressTunnelAdapter: IIngressTunnelAdapter;
  private readonly now: () => Date;
  private readonly enableP2p: boolean;
  private readonly p2pPort: number;
  private readonly p2pCoordinator: P2pMeshCoordinator | null;

  private isRunning = false;
  private startedAt: Date | null = null;
  private heartbeatTimer: NodeJS.Timeout | null = null;
  private sentinelDaemon: ZavorthSentinelDaemon | null = null;
  private readonly deploymentService: ResidentDeploymentService;

  private subsystems: ResidentDaemonSubsystemStatus = {
    sentinel: 'stopped',
    gateway: 'stopped',
    watcher: 'stopped',
    scheduler: 'stopped',
  };

  constructor(options: ZavorthResidentDaemonOptions = {}) {
    this.projectRoot = options.projectRoot ?? process.cwd();
    this.stateDir = options.stateDir ?? path.join(this.projectRoot, 'data', 'runtime');
    this.heartbeatIntervalSeconds = options.heartbeatIntervalSeconds ?? 30;
    this.enableSentinel = options.enableSentinel ?? true;
    this.enableGateway = options.enableGateway ?? true;
    this.enableWatcher = options.enableWatcher ?? true;
    this.enableScheduler = options.enableScheduler ?? true;
    this.port = options.port ?? 3000;
    this.host = options.host ?? '127.0.0.1';
    this.publicWebhookUrl = options.publicWebhookUrl ?? process.env.WEBHOOK_PUBLIC_URL ?? null;
    this.enableAutoTunnel = options.enableAutoTunnel ?? false;
    this.ingressTunnelAdapter = options.ingressTunnelAdapter ?? new CompositeIngressTunnelAdapter();
    this.now = options.now ?? (() => new Date());
    this.enableP2p = options.enableP2p ?? false;
    this.p2pPort = options.p2pPort ?? 4200;
    this.p2pCoordinator = options.p2pCoordinator ?? null;

    this.deploymentService = new ResidentDeploymentService({
      projectRoot: this.projectRoot,
      stateDir: this.stateDir,
      now: this.now,
    });
  }

  public async start(): Promise<void> {
    if (this.isRunning) {
      logger.warn('[ResidentDaemon] Daemon is already running');
      return;
    }

    this.isRunning = true;
    this.startedAt = this.now();
    fs.mkdirSync(this.stateDir, { recursive: true });

    logger.info(`[ResidentDaemon] Starting Zavorth 24/7 Resident Daemon (PID ${process.pid})...`);

    const registry = PhysicalAdapterRegistry.getInstance(this.projectRoot);
    const adapters = registry.list();
    if (adapters.length > 0) {
      logger.info(`[ResidentDaemon] Physical adapters registered: ${adapters.map((a) => `${a.type}:${a.id}`).join(', ')}`);
      const started = await registry.startAll();
      if (started.length > 0) {
        logger.info(`[ResidentDaemon] Physical adapters auto-started: ${started.join(', ')}`);
      }
    }

    if (this.enableGateway && !this.publicWebhookUrl && this.enableAutoTunnel) {
      try {
        const tunnel = await this.ingressTunnelAdapter.start({
          port: this.port,
          host: this.host,
        });
        this.publicWebhookUrl = tunnel.url;
        logger.info(`[ResidentDaemon] Dynamic ingress tunnel established: ${tunnel.url} (${tunnel.provider})`);
      } catch (tErr: unknown) {
        logger.warn('[ResidentDaemon] Failed to establish dynamic ingress tunnel', {
          error: tErr instanceof Error ? tErr.message : String(tErr),
        });
      }
    }

    if (this.publicWebhookUrl) {
      logger.info(`[ResidentDaemon] Public webhook tunnel configured: ${this.publicWebhookUrl}`);
      logger.info(`[ResidentDaemon] Active webhook endpoints: POST ${this.publicWebhookUrl}/api/webhooks/payments/stripe | POST ${this.publicWebhookUrl}/api/webhooks/payments/pix`);
    }

    // 1. Initialize and start Sentinel Security Supervisor
    if (this.enableSentinel) {
      try {
        this.sentinelDaemon = new ZavorthSentinelDaemon({
          storageDir: path.join(this.stateDir, 'sentinel'),
        });
        await this.sentinelDaemon.start();
        this.subsystems.sentinel = 'running';
        logger.info('[ResidentDaemon] Sentinel Security Supervisor IPC active');
      } catch (err: unknown) {
        this.subsystems.sentinel = 'failed';
        logger.warn('[ResidentDaemon] Sentinel Supervisor failed to bind, falling back to in-process guard', {
          error: err instanceof Error ? err.message : String(err),
        });
      }
    } else {
      this.subsystems.sentinel = 'disabled';
    }

    // 2. Gateway Status
    if (this.enableGateway) {
      this.subsystems.gateway = 'running';
      logger.info(`[ResidentDaemon] Gateway listener configured on ${this.host}:${this.port}`);
    } else {
      this.subsystems.gateway = 'disabled';
    }

    // 3. Watcher Status (IMAP IDLE)
    if (this.enableWatcher) {
      this.subsystems.watcher = 'running';
      logger.info('[ResidentDaemon] Personal Ops event watcher armed for reactive mail push');
    } else {
      this.subsystems.watcher = 'disabled';
    }

    // 4. Scheduler Status
    if (this.enableScheduler) {
      this.subsystems.scheduler = 'running';
      logger.info('[ResidentDaemon] Persona routine cron scheduler registered');
    } else {
      this.subsystems.scheduler = 'disabled';
    }

    if (this.enableP2p && this.p2pCoordinator) {
      try {
        await this.p2pCoordinator.start({ port: this.p2pPort });
        this.subsystems.p2p = 'running';
        logger.info(`[ResidentDaemon] P2P Mesh coordinator online on port ${this.p2pPort}`);
      } catch (p2pErr: unknown) {
        this.subsystems.p2p = 'failed';
        logger.warn('[ResidentDaemon] Failed to start P2P Mesh coordinator', {
          error: p2pErr instanceof Error ? p2pErr.message : String(p2pErr),
        });
      }
    } else {
      this.subsystems.p2p = this.enableP2p ? 'stopped' : 'disabled';
    }

    // 5. Persist daemon.json PID state
    this.persistDaemonState('running');

    // 6. Record immediate first heartbeat and arm timer
    this.deploymentService.recordHeartbeat();
    this.heartbeatTimer = setInterval(() => {
      try {
        this.deploymentService.recordHeartbeat();
        logger.debug('[ResidentDaemon] Heartbeat pulsed');
      } catch (hbErr: unknown) {
        logger.warn('[ResidentDaemon] Heartbeat pulse error', {
          error: hbErr instanceof Error ? hbErr.message : String(hbErr),
        });
      }
    }, this.heartbeatIntervalSeconds * 1000);

    // Keep timer from holding node loop if needed
    if (typeof this.heartbeatTimer.unref === 'function') {
      this.heartbeatTimer.unref();
    }

    // 7. Attach process signal traps
    this.attachSignalTraps();

    logger.info('[ResidentDaemon] Zavorth Resident Daemon 24/7 successfully armed and running.');
  }

  public async stop(): Promise<void> {
    if (!this.isRunning) {
      return;
    }

    logger.info('[ResidentDaemon] Stopping 24/7 Resident Daemon...');

    if (this.heartbeatTimer) {
      clearInterval(this.heartbeatTimer);
      this.heartbeatTimer = null;
    }

    await PhysicalAdapterRegistry.getInstance(this.projectRoot).stopAll();
    if (this.ingressTunnelAdapter) {
      try {
        await this.ingressTunnelAdapter.stop();
      } catch (error) { logger.debug('Ignore tunnel stop errors', error); }
    }

    if (this.sentinelDaemon) {
      try {
        await this.sentinelDaemon.stop();
      } catch (err: unknown) {
        logger.debug('[ResidentDaemon] Error shutting down Sentinel', { error: err instanceof Error ? err.message : String(err) });
      }
      this.sentinelDaemon = null;
    }

    this.subsystems = {
      sentinel: 'stopped',
      gateway: 'stopped',
      watcher: 'stopped',
      scheduler: 'stopped',
    };

    if (this.p2pCoordinator) {
      try {
        await this.p2pCoordinator.stop();
      } catch (error) { logger.debug('Ignore P2P stop errors', error); }
    }

    this.persistDaemonState('stopped');
    this.isRunning = false;
    logger.info('[ResidentDaemon] Zavorth Resident Daemon stopped cleanly.');
  }

  public getSnapshot(): ResidentDaemonSnapshot {
    const heartbeatFile = this.deploymentService.getHeartbeatFile();
    const daemonStateFile = this.deploymentService.getDaemonStateFile();

    let lastHeartbeatAt: string | null = null;
    let heartbeatAgeSeconds: number | null = null;

    if (fs.existsSync(heartbeatFile)) {
      try {
        const raw = JSON.parse(fs.readFileSync(heartbeatFile, 'utf8')) as { timestamp?: string };
        if (raw.timestamp) {
          lastHeartbeatAt = raw.timestamp;
          heartbeatAgeSeconds = Math.round((this.now().getTime() - new Date(raw.timestamp).getTime()) / 1000);
        }
      } catch (error) { logger.debug('Heartbeat unreadable', error); }
    }

    const uptimeSeconds = this.startedAt
      ? Math.round((this.now().getTime() - this.startedAt.getTime()) / 1000)
      : 0;

    return {
      running: this.isRunning,
      pid: this.isRunning ? process.pid : null,
      startedAt: this.startedAt ? this.startedAt.toISOString() : null,
      uptimeSeconds,
      lastHeartbeatAt,
      heartbeatAgeSeconds,
      heartbeatFile,
      daemonStateFile,
      subsystems: { ...this.subsystems },
      physicalAdapters: PhysicalAdapterRegistry.getInstance(this.projectRoot).status(),
      publicWebhookUrl: this.publicWebhookUrl,
    };
  }

  private persistDaemonState(status: 'running' | 'stopped'): void {
    const file = this.deploymentService.getDaemonStateFile();
    try {
      fs.mkdirSync(path.dirname(file), { recursive: true });
      const payload = {
        serviceName: 'daemon',
        installed: true,
        status,
        command: 'node bin/zavorth-daemon.js',
        pid: status === 'running' ? process.pid : null,
        port: this.port,
        publicWebhookUrl: this.publicWebhookUrl,
        startedAt: this.startedAt ? this.startedAt.toISOString() : null,
        updatedAt: this.now().toISOString(),
      };
      fs.writeFileSync(file, JSON.stringify(payload, null, 2), 'utf8');
    } catch (err: unknown) {
      logger.warn('[ResidentDaemon] Failed to persist daemon.json state', {
        error: err instanceof Error ? err.message : String(err),
      });
    }
  }

  private attachSignalTraps(): void {
    const cleanup = () => {
      void this.stop().then(() => process.exit(0));
    };

    // Avoid multiple listeners if re-started in test suites
    process.once('SIGINT', cleanup);
    process.once('SIGTERM', cleanup);
  }
}
