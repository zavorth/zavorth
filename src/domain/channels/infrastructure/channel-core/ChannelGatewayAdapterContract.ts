import type { LiveChannelGatewayContract, MessageChannel } from '../../../../contracts/core/PlatformContract.js';
import type { CentralChannelRuntimeContract } from './CentralChannelRuntimeContract.js';

/**
 * Unified channel gateway adapter contract.
 * Every external channel (Telegram, Discord, WhatsApp, Slack, CLI, etc.) implements this
 * interface to participate in the agnostic central runtime loop.
 */
export interface IChannelGatewayAdapter extends LiveChannelGatewayContract {
  readonly platform: MessageChannel;
  start?(): Promise<void> | void;
  stop?(): Promise<void> | void;
  isStarted?(): boolean;
  attachCentralChannelRuntime?(runtime: CentralChannelRuntimeContract): void;
  getCentralChannelRuntime?(): CentralChannelRuntimeContract | null;
}
