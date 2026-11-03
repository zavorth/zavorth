import type {
  SystemOverlordRuntimeAdapter,
} from '../../../contracts/core/SystemSupervisorAdapterContract.js';
import type {
  SystemOverlordActionRequest,
  SystemOverlordCapabilityDecision,
} from '../../../contracts/core/SystemSupervisorContract.js';
import { SupervisedBrowserControlAdapter } from '../infrastructure/adapters/SupervisedBrowserControlAdapter.js';

import { SupervisedComputerUseAdapter } from '../infrastructure/adapters/SupervisedComputerUseAdapter.js';
import { SupervisedDesktopAutomationAdapter } from '../infrastructure/adapters/SupervisedDesktopAutomationAdapter.js';
import { SupervisedDockerExecAdapter } from '../infrastructure/adapters/SupervisedDockerExecAdapter.js';
import { SupervisedNetworkTunnelAdapter } from '../infrastructure/adapters/SupervisedNetworkTunnelAdapter.js';
import { SupervisedNodeInvokeAdapter } from '../infrastructure/adapters/SupervisedNodeInvokeAdapter.js';
import { SupervisedSecretsReadAdapter } from '../infrastructure/adapters/SupervisedSecretsReadAdapter.js';
import { SupervisedWslExecAdapter } from '../infrastructure/adapters/SupervisedWslExecAdapter.js';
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
