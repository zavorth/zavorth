import type {
  SystemSupervisorRuntimeAdapter,
} from '../contracts/SystemSupervisorAdapterContract.js';
import type {
  SystemSupervisorActionRequest,
  SystemSupervisorCapabilityDecision,
} from '../contracts/SystemSupervisorContract.js';
import { SupervisedBrowserControlAdapter } from '../adapters/supervisor/SupervisedBrowserControlAdapter.js';

import { SupervisedComputerUseAdapter } from '../adapters/supervisor/SupervisedComputerUseAdapter.js';
import { SupervisedDesktopAutomationAdapter } from '../adapters/supervisor/SupervisedDesktopAutomationAdapter.js';
import { SupervisedDockerExecAdapter } from '../adapters/supervisor/SupervisedDockerExecAdapter.js';
import { SupervisedNetworkTunnelAdapter } from '../adapters/supervisor/SupervisedNetworkTunnelAdapter.js';
import { SupervisedNodeInvokeAdapter } from '../adapters/supervisor/SupervisedNodeInvokeAdapter.js';
import { SupervisedSecretsReadAdapter } from '../adapters/supervisor/SupervisedSecretsReadAdapter.js';
import { SupervisedWslExecAdapter } from '../adapters/supervisor/SupervisedWslExecAdapter.js';
import { ZavorthPublicTunnelService } from './ZavorthPublicTunnelService.js';
import { NodeInvokeService } from './NodeInvokeService.js';

export class SupervisedRuntimeAdapterRegistryService {
  private readonly adapters: SystemSupervisorRuntimeAdapter[];

  constructor(options: {
    adapters?: SystemSupervisorRuntimeAdapter[];
    computerUseAgent?: ConstructorParameters<typeof SupervisedComputerUseAdapter>[0];
    nodeInvokeService?: Pick<NodeInvokeService, 'invoke' | 'preview'>;
    publicTunnelService?: Pick<ZavorthPublicTunnelService, 'readStatus' | 'ensureStarted' | 'stop'>;
  } = {}) {
    this.adapters = options.adapters || ([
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
    ] as any);
  }

  public findAdapter(
    request: SystemSupervisorActionRequest,
    decision: SystemSupervisorCapabilityDecision,
  ): SystemSupervisorRuntimeAdapter | null {
    return this.adapters.find((adapter) => (adapter as any).canHandle(request, decision)) || null;
  }

  public listAdapters(): Array<{ id: string; label: string }> {
    return this.adapters.map((adapter) => ({
      id: adapter.id,
      label: adapter.label,
    }));
  }
}

