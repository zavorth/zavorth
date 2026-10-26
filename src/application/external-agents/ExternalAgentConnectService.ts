/**
 * One-command external agent onboarding: negotiate every transport for a
 * candidate agent, build the ordered chain, and register the profile in a
 * single governed step.
 *
 * Safety gates (fail closed):
 * - Probes execute the candidate binary (--help): negotiation requires
 *   explicit operator consent before any process spawn.
 * - Without registration approval the result is a preview only; nothing is
 *   persisted.
 * - A negotiation with zero reachable transports fails without registering.
 */

import { ZavorthExternalAgentGatewayService } from '../../domain/execution/application/ZavorthExternalAgentGatewayService.js';
import type { ZavorthExternalAgentGatewayReceipt } from '../../contracts/external/ZavorthExternalAgentGatewayContract.js';
import { TransportNegotiationService } from './TransportNegotiationService.js';
import { TransportProbeService } from './TransportProbeService.js';
import { CliTransportProbe } from '../../shared/infrastructure/external-agents/CliTransportProbe.js';
import { HttpTransportProbe } from '../../shared/infrastructure/external-agents/HttpTransportProbe.js';
import { McpTransportProbe } from '../../shared/infrastructure/external-agents/McpTransportProbe.js';
import { AcpTransportProbe } from '../../shared/infrastructure/external-agents/AcpTransportProbe.js';
import type { TransportChain } from '../../domain/ecosystem/domain/external-agents/TransportChain.js';
import type { TransportProbeDetail } from '../../domain/ecosystem/domain/external-agents/TransportProbeResult.js';

export type ExternalAgentConnectInput = {
  id: string;
  label?: string | null;
  command?: string | null;
  args?: string[] | null;
  endpoint?: string | null;
  root?: string | null;
  promptMode?: 'stdin' | 'arg' | 'json' | null;
  isolation?: 'local-supervised' | 'wsl' | 'docker' | null;
  dockerImage?: string | null;
  wslDistro?: string | null;
  allowRemoteNetwork?: boolean;
  requireStrongIsolation?: boolean;
  timeoutMs?: number;
  consent: boolean;
  approvalGranted: boolean;
  enableLive: boolean;
};

export type ExternalAgentConnectResult = {
  status: 'consent-required' | 'registered' | 'preview' | 'failed';
  chain: TransportChain | null;
  accepted: TransportProbeDetail[];
  rejected: TransportProbeDetail[];
  receipt: ZavorthExternalAgentGatewayReceipt | null;
  error: string | null;
};

export type ExternalAgentConnectServiceRuntime = {
  now?: () => Date;
  projectRoot?: string;
  registryFile?: string;
  probeService?: TransportProbeService;
  negotiationService?: TransportNegotiationService;
  gateway?: ZavorthExternalAgentGatewayService;
};

function normalizeId(value: string): string {
  return String(value ?? '').trim().toLowerCase().replace(/[^a-z0-9-_.]+/g, '-');
}

export class ExternalAgentConnectService {
  private readonly negotiation: TransportNegotiationService;
  private readonly gateway: ZavorthExternalAgentGatewayService;
  constructor(runtime: ExternalAgentConnectServiceRuntime = {}) {
    const now = runtime.now ?? (() => new Date());
    const probeService = runtime.probeService ?? new TransportProbeService({
      probes: {
        acp: new AcpTransportProbe(),
        mcp: new McpTransportProbe(),
        http: new HttpTransportProbe(),
        cli: new CliTransportProbe(),
      },
    });
    this.negotiation = runtime.negotiationService ?? new TransportNegotiationService({
      probeService,
      now,
    });
    this.gateway = runtime.gateway ?? new ZavorthExternalAgentGatewayService({
      projectRoot: runtime.projectRoot,
      registryFile: runtime.registryFile,
      now,
    });
  }

  public async connect(input: ExternalAgentConnectInput): Promise<ExternalAgentConnectResult> {
    if (!input.consent) {
      return {
        status: 'consent-required',
        chain: null,
        accepted: [],
        rejected: [],
        receipt: null,
        error: 'Connect probes the candidate binary (help invocation) and network endpoints. Re-run with --consent to allow live transport probing.',
      };
    }

    const negotiation = await this.negotiation.negotiate({
      command: input.command ?? null,
      args: input.args ?? null,
      endpoint: input.endpoint ?? null,
      cwd: input.root ?? null,
      promptMode: input.promptMode ?? 'stdin',
      timeoutMs: input.timeoutMs,
    });

    if (!negotiation.chain) {
      const reasons = negotiation.rejected
        .map((detail) => `${detail.kind}: ${detail.error ?? detail.status}`)
        .join('; ');
      return {
        status: 'failed',
        chain: null,
        accepted: negotiation.accepted,
        rejected: negotiation.rejected,
        receipt: null,
        error: `No reachable transport for "${input.id}". ${reasons}`,
      };
    }

    if (!input.approvalGranted) {
      return {
        status: 'preview',
        chain: negotiation.chain,
        accepted: negotiation.accepted,
        rejected: negotiation.rejected,
        receipt: null,
        error: null,
      };
    }

    const primaryKind = negotiation.chain.transports[0].kind;
    const receipt = this.gateway.registerProfile({
      id: normalizeId(input.id),
      label: input.label || input.id,
      adapter: primaryKind,
      transports: negotiation.chain.transports,
      command: input.command ?? null,
      args: input.args ?? [],
      endpoint: input.endpoint ?? null,
      root: input.root ?? null,
      promptMode: input.promptMode ?? 'stdin',
      isolation: input.isolation ?? null,
      dockerImage: input.dockerImage ?? null,
      wslDistro: input.wslDistro ?? null,
      allowRemoteNetwork: input.allowRemoteNetwork === true,
      requireStrongIsolation: input.requireStrongIsolation === true,
      approvalGranted: true,
      enableLive: input.enableLive === true,
      source: 'manual',
    });

    return {
      status: 'registered',
      chain: negotiation.chain,
      accepted: negotiation.accepted,
      rejected: negotiation.rejected,
      receipt,
      error: null,
    };
  }
}
