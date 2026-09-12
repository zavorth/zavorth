import type { LiveChannelGatewayContract, PlatformKey } from '../../contracts/core/PlatformContract.js';
import type { CentralChannelRuntimeContract } from './CentralChannelRuntimeContract.js';

/**
 * Unified channel gateway adapter contract.
 * Every external channel (Telegram, Discord, WhatsApp, Slack, etc.) implements this
 * interface to participate in the agnostic central runtime loop.
 */
export interface IChannelGatewayAdapter extends LiveChannelGatewayContract {
  readonly platform: PlatformKey;
  start?(): Promise<void> | void;
  stop?(): Promise<void> | void;
  isStarted?(): boolean;
  attachCentralChannelRuntime?(runtime: CentralChannelRuntimeContract): void;
  getCentralChannelRuntime?(): CentralChannelRuntimeContract | null;
}
