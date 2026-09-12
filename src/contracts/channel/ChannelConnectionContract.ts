export interface ChannelConnectionInstance {
  readonly connectionId: string;
  readonly channelId: string;
  readonly connectorProvider: string;
  readonly credentialRef?: string | null;
  readonly enabled: boolean;
  readonly accountLabel?: string | null;
  readonly metadata?: Readonly<Record<string, unknown>>;
}

export type ChannelConnectionStatus = 'connected' | 'disconnected' | 'error' | 'unconfigured';

export interface ChannelConnectionState {
  readonly connection: ChannelConnectionInstance;
  readonly status: ChannelConnectionStatus;
  readonly lastConnectedAt?: string | null;
  readonly lastError?: string | null;
  readonly updatedAt: string;
}

export interface ChannelConnectionStoreContract {
  saveConnection(connection: ChannelConnectionInstance): void;
  getConnection(connectionId: string): ChannelConnectionInstance | null;
  listConnections(channelId?: string): ChannelConnectionInstance[];
  deleteConnection(connectionId: string): boolean;
}
