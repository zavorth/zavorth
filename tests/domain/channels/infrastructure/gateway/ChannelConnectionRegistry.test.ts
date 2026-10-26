import { ChannelGatewayRegistry } from '../../../../../src/domain/channels/infrastructure/gateway/ChannelGatewayRegistry';
import { SqliteChannelConnectionStore } from '../../../../../src/shared/infrastructure/storage/sqlite/SqliteChannelConnectionStore.js';
import { WhatsAppGateway } from '../../../../../src/domain/channels/infrastructure/plugins/whatsapp/WhatsAppGateway.js';
import type { ChannelConnectionInstance } from '../../../../../src/contracts/channel/ChannelConnectionContract.js';

describe('ChannelConnectionRegistry and Sqlite Store', () => {
  describe('ChannelGatewayRegistry Connection Management', () => {
    it('registers, resolves, and lists connections across channels', () => {
      const registry = new ChannelGatewayRegistry();

      const tgConn1: ChannelConnectionInstance = {
        connectionId: 'telegram-main',
        channelId: 'telegram',
        connectorProvider: 'bot-api',
        enabled: true,
        accountLabel: 'Primary Bot',
      };

      const tgConn2: ChannelConnectionInstance = {
        connectionId: 'telegram-alerts',
        channelId: 'telegram',
        connectorProvider: 'bot-api',
        enabled: true,
        accountLabel: 'Alerts Channel',
      };

      const discordConn: ChannelConnectionInstance = {
        connectionId: 'discord-community',
        channelId: 'discord',
        connectorProvider: 'bot-gateway',
        enabled: true,
        accountLabel: 'Community Server',
      };

      registry.registerConnection(tgConn1);
      registry.registerConnection(tgConn2);
      registry.registerConnection(discordConn);

      expect(registry.connectionCount).toBe(3);
      expect(registry.hasConnection('telegram-main')).toBe(true);
      expect(registry.resolveConnection('TELEGRAM-MAIN')?.accountLabel).toBe('Primary Bot');

      const telegramConnections = registry.listConnections('telegram');
      expect(telegramConnections).toHaveLength(2);
      expect(telegramConnections.map((c) => c.connectionId)).toEqual(['telegram-main', 'telegram-alerts']);

      const discordConnections = registry.listConnections('discord');
      expect(discordConnections).toHaveLength(1);

      expect(registry.removeConnection('telegram-alerts')).toBe(true);
      expect(registry.connectionCount).toBe(2);
      expect(registry.resolveConnection('telegram-alerts')).toBeNull();
    });
  });

  describe('SqliteChannelConnectionStore', () => {
    let store: SqliteChannelConnectionStore;

    beforeEach(() => {
      store = new SqliteChannelConnectionStore(':memory:');
    });

    afterEach(() => {
      store.close();
    });

    it('persists, queries, upserts, and deletes connection instances in SQLite', () => {
      const conn: ChannelConnectionInstance = {
        connectionId: 'wa-business-1',
        channelId: 'whatsapp',
        connectorProvider: 'cloud-api',
        credentialRef: 'vault:secret-123',
        enabled: true,
        accountLabel: 'WhatsApp Business Support',
        metadata: { phoneNumberId: 'phone_9988' },
      };

      store.saveConnection(conn);

      const retrieved = store.getConnection('wa-business-1');
      expect(retrieved).not.toBeNull();
      expect(retrieved?.connectionId).toBe('wa-business-1');
      expect(retrieved?.channelId).toBe('whatsapp');
      expect(retrieved?.connectorProvider).toBe('cloud-api');
      expect(retrieved?.credentialRef).toBe('vault:secret-123');
      expect(retrieved?.enabled).toBe(true);
      expect(retrieved?.metadata).toEqual({ phoneNumberId: 'phone_9988' });

      // Upsert update
      store.saveConnection({
        ...conn,
        enabled: false,
        accountLabel: 'WhatsApp Business Support (Paused)',
      });

      const updated = store.getConnection('wa-business-1');
      expect(updated?.enabled).toBe(false);
      expect(updated?.accountLabel).toBe('WhatsApp Business Support (Paused)');

      // Listing
      const list = store.listConnections('whatsapp');
      expect(list).toHaveLength(1);

      // Deletion
      expect(store.deleteConnection('wa-business-1')).toBe(true);
      expect(store.getConnection('wa-business-1')).toBeNull();
    });
  });

  describe('WhatsAppGateway First-Class Connection Exposure', () => {
    it('exposes the 3 internal providers as declared connection instances', () => {
      const gateway = new WhatsAppGateway();
      const connections = gateway.listAvailableConnections();

      expect(connections).toHaveLength(3);
      expect(connections.map((c) => c.connectorProvider).sort()).toEqual(['baileys', 'cloud-api', 'local'].sort());

      const active = gateway.getActiveConnection();
      expect(active).toBeDefined();
      expect(active.channelId).toBe('whatsapp');
    });
  });
});
