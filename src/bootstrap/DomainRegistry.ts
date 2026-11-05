import { ArtifactsFacade, type ArtifactsDomainSnapshot } from '../domain/execution/ArtifactsFacade.js';
import { ChannelsFacade, type ChannelsDomainSnapshot } from '../domain/channels/ChannelsFacade.js';
import { ExecutionFacade, type ExecutionDomainSnapshot } from '../domain/execution/ExecutionFacade.js';
import { GatewayFacade, type GatewayDomainSnapshot } from '../domain/channels/GatewayFacade.js';
import { MemoryFacade, type MemoryDomainSnapshot } from '../domain/memory/MemoryFacade.js';
import { NodesFacade, type NodesDomainSnapshot } from '../domain/nodes/NodesFacade.js';
import { OpsFacade, type OpsDomainSnapshot } from '../domain/execution/infrastructure/ops/OpsFacade.js';
import { PlatformFacade, type PlatformDomainSnapshot } from '../domain/ecosystem/PlatformFacade.js';
import { ProvidersFacade, type ProvidersDomainSnapshot } from '../domain/providers/ProvidersFacade.js';
import { SecurityFacade, type SecurityDomainSnapshot } from '../domain/security/SecurityFacade.js';
import { SessionsFacade, type SessionsDomainSnapshot } from '../domain/execution/SessionsFacade.js';
import { TransportsFacade, type TransportsDomainSnapshot } from '../domain/channels/TransportsFacade.js';
import type { DomainSnapshot } from '../shared/kernel/DomainFacadeBase.js';

type DomainRegistryRuntime = {
  now?: () => Date;
  gatewayFacade?: GatewayFacade;
  executionFacade?: ExecutionFacade;
  sessionsFacade?: SessionsFacade;
  memoryFacade?: MemoryFacade;
  artifactsFacade?: ArtifactsFacade;
  platformFacade?: PlatformFacade;
  channelsFacade?: ChannelsFacade;
  nodesFacade?: NodesFacade;
  transportsFacade?: TransportsFacade;
  securityFacade?: SecurityFacade;
  opsFacade?: OpsFacade;
  providersFacade?: ProvidersFacade;
};

export type DomainRegistrySnapshot = {
  generatedAt: string;
  summary: {
    total: number;
    initialized: number;
    pending: number;
  };
  domains: {
    gateway: GatewayDomainSnapshot;
    execution: ExecutionDomainSnapshot;
    sessions: SessionsDomainSnapshot;
    memory: MemoryDomainSnapshot;
    artifacts: ArtifactsDomainSnapshot;
    platform: PlatformDomainSnapshot;
    channels: ChannelsDomainSnapshot;
    nodes: NodesDomainSnapshot;
    transports: TransportsDomainSnapshot;
    security: SecurityDomainSnapshot;
    ops: OpsDomainSnapshot;
    providers: ProvidersDomainSnapshot;
  };
};

export type DomainRegistrySummarySnapshot = {
  generatedAt: string;
  summary: DomainRegistrySnapshot['summary'];
  domains: Array<{
    id: string;
    label: string;
    initialized: boolean;
    initializedAt: string | null;
  }>;
};

export class DomainRegistry {
  private readonly now: () => Date;
  public readonly gateway: GatewayFacade;
  public readonly execution: ExecutionFacade;
  public readonly sessions: SessionsFacade;
  public readonly memory: MemoryFacade;
  public readonly artifacts: ArtifactsFacade;
  public readonly platform: PlatformFacade;
  public readonly channels: ChannelsFacade;
  public readonly nodes: NodesFacade;
  public readonly transports: TransportsFacade;
  public readonly security: SecurityFacade;
  public readonly ops: OpsFacade;
  public readonly providers: ProvidersFacade;

  constructor(runtime: DomainRegistryRuntime = {}) {
    this.now = runtime.now || (() => new Date());
    this.gateway = runtime.gatewayFacade || new GatewayFacade({ now: this.now });
    this.execution = runtime.executionFacade || new ExecutionFacade({ now: this.now });
    this.sessions = runtime.sessionsFacade || new SessionsFacade({ now: this.now });
    this.memory = runtime.memoryFacade || new MemoryFacade({ now: this.now });
    this.artifacts = runtime.artifactsFacade || new ArtifactsFacade({ now: this.now });
    this.platform = runtime.platformFacade || new PlatformFacade({ now: this.now });
    this.channels = runtime.channelsFacade || new ChannelsFacade({ now: this.now });
    this.nodes = runtime.nodesFacade || new NodesFacade({ now: this.now });
    this.transports = runtime.transportsFacade || new TransportsFacade({ now: this.now });
    this.security = runtime.securityFacade || new SecurityFacade({ now: this.now });
    this.ops = runtime.opsFacade || new OpsFacade({ now: this.now });
    this.providers = runtime.providersFacade || new ProvidersFacade({ now: this.now });
  }

  public async initializeAll(): Promise<void> {
    for (const domain of this.listFacades()) {
      await domain.initialize();
    }
  }

  public primeAll(): void {
    for (const domain of this.listFacades()) {
      domain.initializeSync();
    }
  }

  public async buildSnapshot(): Promise<DomainRegistrySnapshot> {
    // Facades may build synchronously or asynchronously; `Promise.all` resolves
    // both shapes uniformly and keeps the facade order independent of position.
    const [gateway, execution, sessions, memory, artifacts, platform, channels, nodes, transports, security, ops, providers] =
      await Promise.all([
        this.gateway.buildSnapshot(),
        this.execution.buildSnapshot(),
        this.sessions.buildSnapshot(),
        this.memory.buildSnapshot(),
        this.artifacts.buildSnapshot(),
        this.platform.buildSnapshot(),
        this.channels.buildSnapshot(),
        this.nodes.buildSnapshot(),
        this.transports.buildSnapshot(),
        this.security.buildSnapshot(),
        this.ops.buildSnapshot(),
        this.providers.buildSnapshot(),
      ]);
    const domains = {
      gateway,
      execution,
      sessions,
      memory,
      artifacts,
      platform,
      channels,
      nodes,
      transports,
      security,
      ops,
      providers,
    };
    const states = Object.values(domains).map((domain) => domain.initialized);

    return {
      generatedAt: this.now().toISOString(),
      summary: {
        total: states.length,
        initialized: states.filter(Boolean).length,
        pending: states.filter((state) => !state).length,
      },
      domains,
    };
  }

  public buildSummarySnapshot(): DomainRegistrySummarySnapshot {
    const domains = this.listFacades().map((domain) => domain.getInitializationState());
    const states = domains.map((domain) => domain.initialized);

    return {
      generatedAt: this.now().toISOString(),
      summary: {
        total: states.length,
        initialized: states.filter(Boolean).length,
        pending: states.filter((state) => !state).length,
      },
      domains,
    };
  }

  private listFacades(): Array<{
    initializeSync: () => void;
    initialize: () => Promise<void>;
    buildSnapshot: () => DomainSnapshot | Promise<DomainSnapshot>;
    getInitializationState: () => {
      id: string;
      label: string;
      initialized: boolean;
      initializedAt: string | null;
    };
  }> {
    return [
      this.gateway,
      this.execution,
      this.sessions,
      this.memory,
      this.artifacts,
      this.platform,
      this.channels,
      this.nodes,
      this.transports,
      this.security,
      this.ops,
      this.providers,
    ];
  }
}

export const Domains = new DomainRegistry();
