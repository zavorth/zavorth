import type { IMessageContext } from '../../../../contracts/core/IMessageBroker.js';
import type { P2pMeshCoordinator } from '../../../p2p/application/P2pMeshCoordinator.js';

export interface SharedSurfaceP2pCommandPackOptions {
  readonly coordinator: P2pMeshCoordinator;
}

export class SharedSurfaceP2pCommandPack {
  private readonly coordinator: P2pMeshCoordinator;

  constructor(options: SharedSurfaceP2pCommandPackOptions) {
    this.coordinator = options.coordinator;
  }

  public async maybeHandle(
    ctx: IMessageContext,
    commandType: string,
    rawArgs: string,
  ): Promise<boolean> {
    const norm = commandType.startsWith('/') ? commandType.slice(1).toLowerCase() : commandType.toLowerCase();
    if (norm !== 'p2p') {
      return false;
    }
    await this.handleCommand(ctx, rawArgs);
    return true;
  }

  public async handleCommand(ctx: IMessageContext, rawArgs: string): Promise<void> {
    const parts = rawArgs.trim().split(/\s+/).filter(Boolean);
    const subCommand = parts[0]?.toLowerCase() || 'status';

    switch (subCommand) {
      case 'status': {
        const status = await this.coordinator.getStatus();
        const lines = [
          '🌐 P2P Mesh Node Status',
          `• Peer ID: ${status.peerId}`,
          `• Label: ${status.label}`,
          `• Transport: ${status.transportName}`,
          `• Listening: ${status.isListening ? status.listeningAddress || 'Active' : 'Offline'}`,
          `• Paired Peers: ${status.pairedPeersCount}`,
          `• Connected Peers: ${status.connectedPeers.length > 0 ? status.connectedPeers.join(', ') : 'None'}`,
        ];
        await ctx.reply(lines.join('\n'));
        return;
      }

      case 'pair': {
        const action = parts[1]?.toLowerCase();
        if (action === 'create') {
          const pin = parts[2];
          const ticket = this.coordinator.createPairingTicket({ customPin: pin });
          const lines = [
            '🔑 P2P Pairing Ticket Created',
            `• Ticket ID: ${ticket.ticketId}`,
            `• PIN: ${ticket.pin}`,
            `• Expires: ${ticket.expiresAt}`,
            `• Token (share with remote peer):`,
            ticket.rawToken,
          ];
          await ctx.reply(lines.join('\n'));
          return;
        }

        if (action === 'join') {
          const ticketToken = parts[2];
          const pin = parts[3];
          if (!ticketToken || !pin) {
            await ctx.reply('⚠️ Usage: /p2p pair join <ticket-token> <pin>');
            return;
          }
          try {
            const peer = await this.coordinator.consumePairingTicket(ticketToken, pin);
            await ctx.reply(`✅ Successfully paired with peer: ${peer.peerId} (${peer.label})`);
          } catch (err) {
            await ctx.reply(`❌ Pairing failed: ${err instanceof Error ? err.message : String(err)}`);
          }
          return;
        }

        await ctx.reply('⚠️ Usage:\n• /p2p pair create [optional-pin]\n• /p2p pair join <ticket-token> <pin>');
        return;
      }

      case 'peers': {
        const peers = await this.coordinator.listPeers();
        if (peers.length === 0) {
          await ctx.reply('📭 No paired peers registered.');
          return;
        }
        const lines = ['👥 Paired P2P Peers:'];
        for (const peer of peers) {
          lines.push(
            `• ${peer.label} (${peer.peerId}) — Trust: ${peer.trustTier} | Last seen: ${peer.lastSeenAt || 'never'}`,
          );
        }
        await ctx.reply(lines.join('\n'));
        return;
      }

      case 'sync': {
        const targetPeerId = parts[1];
        if (!targetPeerId) {
          await ctx.reply('⚠️ Usage: /p2p sync <peerId>');
          return;
        }
        try {
          const result = await this.coordinator.syncWithPeer(targetPeerId);
          await ctx.reply(
            `✅ Memory sync complete: ${result.recordCount} records synced in ${result.durationMs}ms (ID: ${result.syncId})`,
          );
        } catch (err) {
          await ctx.reply(`❌ Sync failed: ${err instanceof Error ? err.message : String(err)}`);
        }
        return;
      }

      case 'invoke': {
        const targetPeerId = parts[1];
        const action = parts[2];
        const capabilityId = parts[3] || 'task.delegate';
        const paramsRaw = parts.slice(4).join(' ');

        if (!targetPeerId || !action) {
          await ctx.reply('⚠️ Usage: /p2p invoke <peerId> <action> [capabilityId] [payload-json]');
          return;
        }

        let params: Record<string, unknown> = {};
        if (paramsRaw) {
          try {
            params = JSON.parse(paramsRaw) as Record<string, unknown>;
          } catch {
            params = { input: paramsRaw };
          }
        }

        try {
          const result = await this.coordinator.invokePeerTask(
            targetPeerId,
            action,
            capabilityId,
            params,
          );
          if (result.success) {
            await ctx.reply(
              `✅ Task executed on peer in ${result.durationMs}ms:\n${JSON.stringify(result.output, null, 2)}`,
            );
          } else {
            await ctx.reply(`❌ Peer execution error: ${result.error}`);
          }
        } catch (err) {
          await ctx.reply(`❌ Task invocation failed: ${err instanceof Error ? err.message : String(err)}`);
        }
        return;
      }

      default: {
        await ctx.reply(
          'ℹ️ P2P Commands:\n• /p2p status\n• /p2p pair create [pin]\n• /p2p pair join <ticket> <pin>\n• /p2p peers\n• /p2p sync <peerId>\n• /p2p invoke <peerId> <action> [capabilityId] [json]',
        );
      }
    }
  }
}
