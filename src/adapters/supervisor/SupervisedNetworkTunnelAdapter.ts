import type {
  SystemSupervisorAdapterResult,
  SystemSupervisorRuntimeAdapter,
} from '../../contracts/SystemSupervisorAdapterContract.js';
import type {
  SystemSupervisorActionRecord,
  SystemSupervisorActionRequest,
  SystemSupervisorCapabilityDecision,
} from '../../contracts/SystemSupervisorContract.js';
import {
  readStructuredInput,
  stringField,
} from './SupervisedAdapterInput.js';
import {
  ZavorthPublicTunnelService,
  type ZavorthPublicTunnelStatus,
} from '../../services/ZavorthPublicTunnelService.js';


type TunnelAction = 'inspect' | 'start' | 'stop' | 'restart';
type TunnelService = Pick<
  ZavorthPublicTunnelService,
  'readStatus' | 'ensureStarted' | 'stop'
>;

export class SupervisedNetworkTunnelAdapter implements SystemSupervisorRuntimeAdapter {
  public readonly id = 'network-tunnel-supervised';
  public readonly label = 'Network Tunnel Supervision Adapter';
  private readonly tunnelService: TunnelService;

  constructor(options: { tunnelService?: TunnelService } = {}) {
    this.tunnelService = options.tunnelService || new ZavorthPublicTunnelService();
  }

  public canHandle(
    request: SystemSupervisorActionRequest,
    decision: SystemSupervisorCapabilityDecision,
  ): boolean {
    return request.capability === 'network.tunnel' && decision.runtimeTarget === 'host';
  }

  public async execute(
    request: SystemSupervisorActionRequest,
    decision: SystemSupervisorCapabilityDecision,
  ): Promise<SystemSupervisorAdapterResult> {
    const input = readStructuredInput(request.command, request.metadata || null);
    const action = this.resolveAction(input);
    const targetUrl = stringField(input, 'targetUrl', 'url');

    if (!action) {
      return {
        ok: false,
        errorCode: 'network_tunnel_action_rejected',
        errorMessage: 'Invalid tunnel action. Use inspect, start, stop, or restart.',
      };
    }

    let status: (ZavorthPublicTunnelStatus & { started?: boolean }) | null = null;
    if (action === 'inspect') {
      status = this.tunnelService.readStatus();
    } else if (action === 'start') {
      status = await this.tunnelService.ensureStarted({
        targetUrl: targetUrl || undefined,
      });
    } else if (action === 'restart') {
      await this.tunnelService.stop();
      status = await this.tunnelService.ensureStarted({
        targetUrl: targetUrl || undefined,
      });
    } else if (action === 'stop') {
      status = await this.tunnelService.stop();
    }

    const normalizedStatus = status || this.tunnelService.readStatus();
    return {
      ok: true,
      stdout: JSON.stringify({
        action,
        status: normalizedStatus,
      }, null, 2),
      rollbackAvailable: action === 'start' || action === 'restart',
      metadata: {
        adapterId: this.id,
        action,
        runtimeTarget: decision.runtimeTarget,
        enabled: normalizedStatus.enabled,
        running: normalizedStatus.running,
        ready: normalizedStatus.ready,
        started: 'started' in normalizedStatus ? normalizedStatus.started === true : false,
        publicUrl: normalizedStatus.publicUrl,
        targetUrl: normalizedStatus.targetUrl,
        message: normalizedStatus.message,
      },
    };
  }

  private resolveAction(input: Record<string, unknown>): TunnelAction | null {
    const direct = stringField(input, 'action', 'tunnelAction').toLowerCase();
    if (direct === 'inspect' || direct === 'start' || direct === 'stop' || direct === 'restart') {
      return direct;
    }
    const rawCommand = stringField(input, 'rawCommand').toLowerCase();
    if (rawCommand === 'inspect' || rawCommand === 'start' || rawCommand === 'stop' || rawCommand === 'restart') {
      return rawCommand;
    }
    return direct ? null : 'inspect';
  }

  public async rollback(
    action: SystemSupervisorActionRecord,
    reason?: string | null,
  ): Promise<SystemSupervisorAdapterResult> {
    const actionType = String(action?.metadata?.action || '').trim().toLowerCase();
    if (actionType !== 'start' && actionType !== 'restart') {
      return {
        ok: false,
        errorCode: 'network_tunnel_rollback_unavailable',
        errorMessage: 'Supervised tunnel rollback is only available for start/restart actions.',
      };
    }
    const status = await this.tunnelService.stop();
    return {
      ok: true,
      stdout: JSON.stringify({
        action: 'rollback-stop',
        status,
      }, null, 2),
      rollbackAvailable: false,
      metadata: {
        adapterId: this.id,
        action: 'rollback-stop',
        reason: String(reason || '').trim() || null,
        running: status.running,
        ready: status.ready,
        publicUrl: status.publicUrl,
        targetUrl: status.targetUrl,
        message: status.message,
      },
    };
  }
}
