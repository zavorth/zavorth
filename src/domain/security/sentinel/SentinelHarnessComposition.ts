import { logger } from '../../../logger.js';
import { AgentContextTaintTracker, globalAgentContextTaintTracker } from './AgentContextTaintTracker.js';
import { globalContainedSessionRegistry } from './ContainedSessionRegistry.js';
import { ScopedContainmentService } from './ScopedContainmentService.js';
import { SentinelPersonaBridge } from './SentinelPersonaBridge.js';
import { SurrogateTokenService, globalSurrogateTokenService } from './SurrogateTokenService.js';
import { ZavorthSentinelDaemon, getDefaultSentinelSocketPath, type SentinelViolationRecord } from './ZavorthSentinelDaemon.js';
import { SentinelIpcClient } from './SentinelIpcClient.js';
import { SentinelOperationalGuard } from './SentinelOperationalGuard.js';
import { ZavorthSubagentLifecycleSupervisor } from '../../../shared/runtime/agents/ZavorthSubagentLifecycleSupervisor.js';
import { ZavorthProcessKillswitch } from '../../../domain/execution/infrastructure/killswitch/ZavorthProcessKillswitch.js';

export type SentinelHarnessState = 'not-started' | 'starting' | 'listening' | 'degraded' | 'stopped';

export interface SentinelHarnessStatus {
  state: SentinelHarnessState;
  socketPath: string;
  pid: number | null;
  startedAt: string | null;
  lastError: string | null;
  mode: 'in-process-supervisor' | 'out-of-process-supervisor';
}

/** Connection facts of a supervised external sentinel daemon process. */
export interface SentinelExternalDaemonBinding {
  readonly socketPath: string;
  readonly authToken: string;
  readonly daemonPid: number;
}

/** Supervisor port implemented by the out-of-process launcher adapter. */
export interface SentinelDaemonSupervisorPort {
  start(): Promise<SentinelExternalDaemonBinding>;
  stop(): Promise<void>;
}

/**
 * Sentinel harness composition point (production wiring hub).
 *
 * Owns the single process-level Sentinel daemon, the authenticated IPC client
 * and the persona bridge so every surface (CLI, channels, personas, transactions)
 * shares the same security authority instead of constructing private, silent twins.
 *
 * Production compositions supervise the daemon OUT-OF-PROCESS through the
 * SentinelDaemonSupervisorPort (spawned host, credential handshake, physical
 * pid-isolation verification), attached by the boot through `getInstance`.
 * The in-process supervisor mode remains available for hosts that cannot
 * spawn a child and for fast local unit suites that opt in explicitly.
 */
export class SentinelHarnessComposition {
  private static instance: SentinelHarnessComposition | null = null;

  private readonly daemon: ZavorthSentinelDaemon;
  private readonly externalSupervisor: SentinelDaemonSupervisorPort | null;
  private externalBinding: SentinelExternalDaemonBinding | null = null;
  private bridge: SentinelPersonaBridge;
  private readonly operationalGuard: SentinelOperationalGuard;
  private readonly subagentSupervisor: ZavorthSubagentLifecycleSupervisor;
  private readonly killswitch: ZavorthProcessKillswitch;
  private readonly violationListeners = new Set<(violation: SentinelViolationRecord) => void>();
  private ipcClient: SentinelIpcClient | null = null;
  private containment: ScopedContainmentService | null = null;
  private state: SentinelHarnessState = 'not-started';
  private startedAt: string | null = null;
  private lastError: string | null = null;
  private startInFlight: Promise<void> | null = null;

  private constructor(options?: { supervisor?: SentinelDaemonSupervisorPort }) {
    this.externalSupervisor = options?.supervisor ?? null;
    this.daemon = new ZavorthSentinelDaemon();
    this.operationalGuard = new SentinelOperationalGuard(undefined, (violation) => this.recordViolation(violation));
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

  /**
   * The shared harness, composed once per process.
   *
   * The supervisor is a property of the *process*, not of the caller: the boot
   * attaches the isolation policy when it starts, and the channels, tool
   * breaker, subagent swarm, persona runners and resident status that ask for
   * the harness afterwards all receive the same supervised authority. A
   * supervisor offered after the instance exists is therefore ignored rather
   * than applied to one caller - two answers to one question is how a security
   * plane gets a private, silent twin.
   */
  public static getInstance(options?: { supervisor?: SentinelDaemonSupervisorPort }): SentinelHarnessComposition {
    if (!SentinelHarnessComposition.instance) {
      SentinelHarnessComposition.instance = new SentinelHarnessComposition(options);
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

  /**
   * Records a violation into the live sentinel ledger, routed by mode:
   * the authenticated IPC channel when the external daemon is supervised,
   * the local daemon ledger in the in-process mode.
   *
   * Subscribers hear every violation regardless of route, so a persistent sink
   * can be attached without changing how the daemon stores it.
   */
  public async recordViolation(violation: SentinelViolationRecord): Promise<void> {
    if (this.externalSupervisor && this.ipcClient) {
      await this.ipcClient.recordViolation(violation.source, violation.reason, violation.details, violation.target);
    } else {
      this.daemon.recordViolation(violation);
    }
    this.announceViolation(violation);
  }

  /**
   * Subscribes to violations; returns the unsubscribe.
   *
   * A listener failure is logged and never propagated: a broken sink must not
   * stop the other sinks from hearing about a violation.
   */
  public onViolation(listener: (violation: SentinelViolationRecord) => void): () => void {
    this.violationListeners.add(listener);
    return () => {
      this.violationListeners.delete(listener);
    };
  }

  private announceViolation(violation: SentinelViolationRecord): void {
    for (const listener of this.violationListeners) {
      try {
        listener(violation);
      } catch (error: unknown) {
        logger.warn('[SentinelHarness] violation listener failed', {
          reason: violation.reason,
          error: error instanceof Error ? error.message : String(error),
        });
      }
    }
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

  private async startExternalDaemon(): Promise<void> {
    if (!this.externalSupervisor) {
      throw new Error('Sentinel supervisor is not configured.');
    }
    const binding = await this.externalSupervisor.start();
    const client = new SentinelIpcClient({
      socketPath: binding.socketPath,
      authToken: binding.authToken,
    });
    await client.connect();
    const pong = await client.ping();
    if (pong.pid === process.pid) {
      throw new Error(
        `Sentinel daemon PID ${pong.pid} equals the agent PID; out-of-process isolation is mandatory.`,
      );
    }
    this.externalBinding = binding;
    this.attachIpcClient(client);
    logger.info('[SentinelHarness] External daemon supervised', {
      socketPath: binding.socketPath,
      pid: binding.daemonPid,
    });
  }

  public async stop(): Promise<SentinelHarnessStatus> {
    if (this.ipcClient) {
      try {
        await this.ipcClient.disconnect();
      } catch (error) { logger.debug('Client teardown is best-effort; daemon stop is authoritative.', error); }
      this.ipcClient = null;
    }
    if (this.externalSupervisor) {
      await this.externalSupervisor.stop();
      this.externalBinding = null;
    } else {
      await this.daemon.stop();
    }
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
      socketPath: this.externalBinding?.socketPath ?? getDefaultSentinelSocketPath('default'),
      pid: this.externalBinding?.daemonPid ?? (process.pid || null),
      startedAt: this.startedAt,
      lastError: this.lastError,
      mode: this.externalBinding ? 'out-of-process-supervisor' : 'in-process-supervisor',
    };
  }

  private async performStart(): Promise<void> {
    this.state = 'starting';
    this.lastError = null;
    try {
      if (this.externalSupervisor) {
        await this.startExternalDaemon();
      } else {
        await this.daemon.start();
        const client = new SentinelIpcClient({
          socketPath: this.daemon.getSocketPath(),
          authToken: this.daemon.getAuthToken(),
        });
        await client.connect();
        this.attachIpcClient(client);
        logger.info('[SentinelHarness] Daemon listening', { socketPath: this.daemon.getSocketPath() });
      }
      this.state = 'listening';
      this.startedAt = new Date().toISOString();
    } catch (error: unknown) {
      this.state = 'degraded';
      this.lastError = error instanceof Error ? error.message : String(error);
      logger.warn('[SentinelHarness] Daemon start degraded', { error: this.lastError });
    }
  }
}


/**
 * The shared harness, composed once per process.
 *
 * Callers may offer a supervisor, but only the first caller in the process
 * decides: afterwards the supervisor is a property of the process, not of the
 * caller. Every consumer (channels, tool circuit breaker, subagent swarm,
 * persona runners, resident status) therefore shares one supervised authority.
 */
export function getSentinelHarness(options?: { supervisor?: SentinelDaemonSupervisorPort }): SentinelHarnessComposition {
  return SentinelHarnessComposition.getInstance(options);
}

/**
 * Drops the shared harness singleton.
 *
 * `getSentinelHarness` reads the class singleton, so this has to clear that
 * one: a reset that clears anything else leaves the previous harness - and its
 * already started daemon - alive in the next test.
 */
export function resetSentinelHarnessForTesting(): void {
  SentinelHarnessComposition.resetForTests();
}
