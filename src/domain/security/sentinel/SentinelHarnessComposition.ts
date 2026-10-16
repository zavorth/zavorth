import { logger } from '../../../logger.js';
import { AgentContextTaintTracker, globalAgentContextTaintTracker } from './AgentContextTaintTracker.js';
import { globalContainedSessionRegistry } from './ContainedSessionRegistry.js';
import { ScopedContainmentService } from './ScopedContainmentService.js';
import { SentinelPersonaBridge } from './SentinelPersonaBridge.js';
import { SurrogateTokenService, globalSurrogateTokenService } from './SurrogateTokenService.js';
import { ZavorthSentinelDaemon, getDefaultSentinelSocketPath } from './ZavorthSentinelDaemon.js';
import { SentinelIpcClient } from './SentinelIpcClient.js';
import { SentinelOperationalGuard } from '../../../security/sentinel/SentinelOperationalGuard.js';
import { ZavorthSubagentLifecycleSupervisor } from '../../../runtime/agents/ZavorthSubagentLifecycleSupervisor.js';
import { ZavorthProcessKillswitch } from '../../../execution/ZavorthProcessKillswitch.js';

export type SentinelHarnessState = 'not-started' | 'starting' | 'listening' | 'degraded' | 'stopped';

export interface SentinelHarnessStatus {
  state: SentinelHarnessState;
  socketPath: string;
  pid: number | null;
  startedAt: string | null;
  lastError: string | null;
  mode: 'in-process-supervisor';
}

/**
 * Sentinel harness composition point (production wiring hub).
 *
 * Owns the single process-level Sentinel daemon, the authenticated IPC client
 * and the persona bridge so every surface (CLI, channels, personas, transactions)
 * shares the same security authority instead of constructing private, silent twins.
 *
 * The daemon runs in-process as a supervised net server bound to a local
 * socket/pipe; out-of-process hard isolation remains the confidential-VM class
 * evolution, without pretending parity here.
 */
export class SentinelHarnessComposition {
  private static instance: SentinelHarnessComposition | null = null;

  private readonly daemon: ZavorthSentinelDaemon;
  private bridge: SentinelPersonaBridge;
  private readonly operationalGuard: SentinelOperationalGuard;
  private readonly subagentSupervisor: ZavorthSubagentLifecycleSupervisor;
  private readonly killswitch: ZavorthProcessKillswitch;
  private ipcClient: SentinelIpcClient | null = null;
  private containment: ScopedContainmentService | null = null;
  private state: SentinelHarnessState = 'not-started';
  private startedAt: string | null = null;
  private lastError: string | null = null;
  private startInFlight: Promise<void> | null = null;

  private constructor() {
    this.daemon = new ZavorthSentinelDaemon();
    this.operationalGuard = new SentinelOperationalGuard(undefined, this.daemon);
    this.killswitch = ZavorthProcessKillswitch.getInstance();
    this.subagentSupervisor = new ZavorthSubagentLifecycleSupervisor({
      killswitch: this.killswitch,
    });
    this.bridge = new SentinelPersonaBridge({
      taintTracker: globalAgentContextTaintTracker,
      surrogateService: globalSurrogateTokenService,
    });
  }

  private attachIpcClient(client: SentinelIpcClient): void {
    this.ipcClient = client;
    this.bridge = new SentinelPersonaBridge({
      taintTracker: globalAgentContextTaintTracker,
      surrogateService: globalSurrogateTokenService,
      sentinelClient: client,
    });
  }

  public static getInstance(): SentinelHarnessComposition {
    if (!SentinelHarnessComposition.instance) {
      SentinelHarnessComposition.instance = new SentinelHarnessComposition();
    }
    return SentinelHarnessComposition.instance;
  }

  public static resetForTests(): void {
    SentinelHarnessComposition.instance = null;
  }

  public getBridge(): SentinelPersonaBridge {
    return this.bridge;
  }

  public getTaintTracker(): AgentContextTaintTracker {
    return globalAgentContextTaintTracker;
  }

  public getContainment(): ScopedContainmentService {
    this.containment ??= new ScopedContainmentService({ containment: globalContainedSessionRegistry });
    return this.containment;
  }

  public getSurrogateTokenService(): SurrogateTokenService {
    return globalSurrogateTokenService;
  }

  public getIpcClient(): SentinelIpcClient | null {
    return this.ipcClient;
  }

  public getOperationalGuard(): SentinelOperationalGuard {
    return this.operationalGuard;
  }

  public getSubagentSupervisor(): ZavorthSubagentLifecycleSupervisor {
    return this.subagentSupervisor;
  }

  public getProcessKillswitch(): ZavorthProcessKillswitch {
    return this.killswitch;
  }

  public getDaemon(): ZavorthSentinelDaemon {
    return this.daemon;
  }

  /**
   * Starts the Sentinel daemon and connects the authenticated IPC client.
   * Idempotent: concurrent callers share the same in-flight start promise.
   * Failures downgrade the harness to `degraded` without swallowing evidence.
   */
  public async ensureStarted(): Promise<SentinelHarnessStatus> {
    if (this.state === 'listening') {
      return this.getStatus();
    }
    if (!this.startInFlight) {
      this.startInFlight = this.performStart();
    }
    try {
      await this.startInFlight;
    } finally {
      this.startInFlight = null;
    }
    return this.getStatus();
  }

  public async stop(): Promise<SentinelHarnessStatus> {
    if (this.ipcClient) {
      try {
        await this.ipcClient.disconnect();
      } catch {
        // Client teardown is best-effort; daemon stop is authoritative.
      }
      this.ipcClient = null;
    }
    await this.daemon.stop();
    // Rebuild the bridge without the stale IPC client so post-stop use is
    // explicit local-only (taint + surrogate), never a dangling socket handle.
    this.bridge = new SentinelPersonaBridge({
      taintTracker: globalAgentContextTaintTracker,
      surrogateService: globalSurrogateTokenService,
    });
    this.state = 'stopped';
    return this.getStatus();
  }

  public getStatus(): SentinelHarnessStatus {
    return {
      state: this.state,
      socketPath: getDefaultSentinelSocketPath('default'),
      pid: process.pid || null,
      startedAt: this.startedAt,
      lastError: this.lastError,
      mode: 'in-process-supervisor',
    };
  }

  private async performStart(): Promise<void> {
    this.state = 'starting';
    this.lastError = null;
    try {
      await this.daemon.start();
      const client = new SentinelIpcClient({
        socketPath: this.daemon.getSocketPath(),
        authToken: this.daemon.getAuthToken(),
      });
      await client.connect();
      this.attachIpcClient(client);
      this.state = 'listening';
      this.startedAt = new Date().toISOString();
      logger.info('[SentinelHarness] Daemon listening', { socketPath: this.daemon.getSocketPath() });
    } catch (error: unknown) {
      this.state = 'degraded';
      this.lastError = error instanceof Error ? error.message : String(error);
      logger.warn('[SentinelHarness] Daemon start degraded', { error: this.lastError });
    }
  }
}

export function getSentinelHarness(): SentinelHarnessComposition {
  return SentinelHarnessComposition.getInstance();
}
