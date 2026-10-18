import {
  PrismStateService,
  type PrismStateServiceOptions,
  type PrismRuntimeStateBusDispatcher,
} from './PrismStateService.js';
import type {
  IWidgetStateBridgeService,
  PrismInboundMessage,
  PrismMessageSender,
  PrismPostMessageResult,
  PrismOutboundMessage,
} from '../contracts/IPrismStateBridge.js';
import type {
  WidgetStateRecord,
  SetWidgetStateInput,
  PatchWidgetStateInput,
} from '../../widgets/SurfaceWidgetStore.js';

export type WidgetStateBridgeServiceOptions = PrismStateServiceOptions;

/**
 * Host-side state store and RPC bridge managing partitioned, multi-tenant
 * widget state tied to active sessions with TTL pruning and 64KB quota enforcement.
 */
export class WidgetStateBridgeService extends PrismStateService implements IWidgetStateBridgeService {
  private static bridgeInstance: WidgetStateBridgeService | null = null;

  public static override getInstance(options?: WidgetStateBridgeServiceOptions): WidgetStateBridgeService {
    if (!WidgetStateBridgeService.bridgeInstance) {
      WidgetStateBridgeService.bridgeInstance = new WidgetStateBridgeService(options);
    }
    return WidgetStateBridgeService.bridgeInstance;
  }

  public static override resetInstance(): void {
    if (WidgetStateBridgeService.bridgeInstance) {
      WidgetStateBridgeService.bridgeInstance.dispose();
      WidgetStateBridgeService.bridgeInstance = null;
    }
    super.resetInstance();
  }
}

export type {
  IWidgetStateBridgeService,
  PrismStateServiceOptions,
  PrismRuntimeStateBusDispatcher,
  PrismInboundMessage,
  PrismMessageSender,
  PrismPostMessageResult,
  PrismOutboundMessage,
  WidgetStateRecord,
  SetWidgetStateInput,
  PatchWidgetStateInput,
};
