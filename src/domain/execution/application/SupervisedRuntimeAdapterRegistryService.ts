import type {
  SystemOverlordRuntimeAdapter,
} from '../../../contracts/core/SystemSupervisorAdapterContract.js';
import type {
  SystemOverlordActionRequest,
  SystemOverlordCapabilityDecision,
} from '../../../contracts/core/SystemSupervisorContract.js';
import { SupervisedBrowserControlAdapter } from '../../../adapters/supervisor/SupervisedBrowserControlAdapter.js';

import { SupervisedComputerUseAdapter } from '../../../adapters/supervisor/SupervisedComputerUseAdapter.js';
import { SupervisedDesktopAutomationAdapter } from '../../../adapters/supervisor/SupervisedDesktopAutomationAdapter.js';
import { SupervisedDockerExecAdapter } from '../../../adapters/supervisor/SupervisedDockerExecAdapter.js';
import { SupervisedNetworkTunnelAdapter } from '../../../adapters/supervisor/SupervisedNetworkTunnelAdapter.js';
import { SupervisedNodeInvokeAdapter } from '../../../adapters/supervisor/SupervisedNodeInvokeAdapter.js';
import { SupervisedSecretsReadAdapter } from '../../../adapters/supervisor/SupervisedSecretsReadAdapter.js';
import { SupervisedWslExecAdapter } from '../../../adapters/supervisor/SupervisedWslExecAdapter.js';
import { ZavorthPublicTunnelService } from '../../../application/services/ZavorthPublicTunnelService.js';
import { NodeInvokeService } from '../../../application/services/NodeInvokeService.js';

export class SupervisedRuntimeAdapterRegistryService {
  private readonly adapters: SystemOverlordRuntimeAdapter[];

  constructor(options: {
    adapters?: SystemOverlordRuntimeAdapter[];
    computerUseAgent?: ConstructorParameters<typeof SupervisedComputerUseAdapter>[0];
    nodeInvokeService?: Pick<NodeInvokeService, 'invoke' | 'preview'>;
    publicTunnelService?: Pick<ZavorthPublicTunnelService, 'readStatus' | 'ensureStarted' | 'stop'>;
  } = {}) {
    this.adapters = options.adapters || [
      new SupervisedDockerExecAdapter(),
      new SupervisedWslExecAdapter(),
      new SupervisedNetworkTunnelAdapter({
        tunnelService: options.publicTunnelService,
      }),
      new SupervisedNodeInvokeAdapter({
        nodeInvokeService: options.nodeInvokeService,
      }),
      new SupervisedSecretsReadAdapter(),
      new SupervisedBrowserControlAdapter(),
      new SupervisedDesktopAutomationAdapter(),
      new SupervisedComputerUseAdapter(options.computerUseAgent || null),
    ];
  }

  public findAdapter(
    request: SystemOverlordActionRequest,
    decision: SystemOverlordCapabilityDecision,
  ): SystemOverlordRuntimeAdapter | null {
    return this.adapters.find((adapter) => adapter.canHandle(request, decision)) || null;
  }

  public listAdapters(): Array<{ id: string; label: string }> {
    return this.adapters.map((adapter) => ({
      id: adapter.id,
      label: adapter.label,
    }));
  }
}
