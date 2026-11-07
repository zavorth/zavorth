import { logger } from '../../../logger.js';
import type { IP2pCryptoProvider } from '../domain/IP2pCryptoProvider.js';
import type { IP2pPeerStore } from '../domain/IP2pPeerStore.js';
import type {
  IP2pTransportAdapter,
  P2pListenResult,
} from '../domain/IP2pTransportAdapter.js';
import type {
  P2pEncryptedEnvelope,
  P2pEnvelope,
  P2pTaskResultPayload,
} from '../domain/P2pEnvelope.js';
import type { P2pLocalIdentity, P2pPeerDescriptor } from '../domain/P2pPeer.js';
import {
  P2pMemorySyncService,
  type IP2pMemoryProviderPort,
} from './services/P2pMemorySyncService.js';
import {
  P2pPairingService,
  type P2pPairingTicket,
} from './services/P2pPairingService.js';
import {
  P2pTaskRouterService,
  type P2pTaskExecutor,
} from './services/P2pTaskRouterService.js';

export interface P2pMeshCoordinatorStatus {
  readonly peerId: string;
  readonly label: string;
  readonly signingPublicKeyHex: string;
  readonly exchangePublicKeyHex: string;
  readonly transportName: string;
  readonly listeningAddress: string | null;
  readonly connectedPeers: readonly string[];
  readonly pairedPeersCount: number;
  readonly isListening: boolean;
}

export class P2pMeshCoordinator {
  private readonly crypto: IP2pCryptoProvider;
  private readonly peerStore: IP2pPeerStore;
  private readonly transport: IP2pTransportAdapter;
  private readonly memoryProvider: IP2pMemoryProviderPort;
  private readonly pairingService: P2pPairingService;
  private readonly memorySyncService: P2pMemorySyncService;
  private readonly taskRouter: P2pTaskRouterService;

  private localIdentity: P2pLocalIdentity | null = null;
  private listeningAddress: string | null = null;
  private isListening = false;
  private unsubscribeTransport?: () => void;
  private taskExecutor: P2pTaskExecutor = async (action) => ({
    echo: action,
    timestamp: new Date().toISOString(),
  });

  constructor(deps: {
    crypto: IP2pCryptoProvider;
    peerStore: IP2pPeerStore;
    transport: IP2pTransportAdapter;
    memoryProvider: IP2pMemoryProviderPort;
  }) {
    this.crypto = deps.crypto;
    this.peerStore = deps.peerStore;
    this.transport = deps.transport;
    this.memoryProvider = deps.memoryProvider;

    this.pairingService = new P2pPairingService({
      crypto: this.crypto,
      peerStore: this.peerStore,
      transport: this.transport,
    });

    this.memorySyncService = new P2pMemorySyncService({
      crypto: this.crypto,
      peerStore: this.peerStore,
      memoryProvider: this.memoryProvider,
      transport: this.transport,
    });

    this.taskRouter = new P2pTaskRouterService({
      crypto: this.crypto,
      peerStore: this.peerStore,
      transport: this.transport,
    });
  }

  public setTaskExecutor(executor: P2pTaskExecutor): void {
    this.taskExecutor = executor;
  }

  public async start(options?: {
    host?: string;
    port?: number;
    label?: string;
  }): Promise<P2pListenResult> {
    let identity = await this.peerStore.getLocalIdentity();
    if (!identity) {
      identity = this.crypto.generateIdentity(options?.label || 'zavorth-mesh-node');
      await this.peerStore.saveLocalIdentity(identity);
      logger.info(`[P2pCoordinator] Generated local P2P identity: ${identity.peerId}`);
    }
    this.localIdentity = identity;

    if ('setLocalPeerId' in this.transport) {
      (this.transport as { setLocalPeerId: (id: string) => void }).setLocalPeerId(identity.peerId);
    }

    this.unsubscribeTransport = this.transport.onEnvelope(async (envelope, replySender) => {
      await this.handleIncomingEnvelope(envelope, replySender);
    });

    const listenResult = await this.transport.listen({
      host: options?.host,
      port: options?.port,
    });

    this.listeningAddress = listenResult.address;
    this.isListening = true;
    logger.info(`[P2pCoordinator] P2P node online at ${listenResult.address} (Peer: ${identity.peerId})`);

    return listenResult;
  }

  public async stop(): Promise<void> {
    if (this.unsubscribeTransport) {
      this.unsubscribeTransport();
      this.unsubscribeTransport = undefined;
    }
    await this.transport.close();
    this.isListening = false;
    this.listeningAddress = null;
    logger.info('[P2pCoordinator] P2P node stopped cleanly.');
  }

  public async getStatus(): Promise<P2pMeshCoordinatorStatus> {
    if (!this.localIdentity) {
      let identity = await this.peerStore.getLocalIdentity();
      if (!identity) {
        identity = this.crypto.generateIdentity('zavorth-mesh-node');
        await this.peerStore.saveLocalIdentity(identity);
      }
      this.localIdentity = identity;
    }

    const peers = await this.peerStore.listPeers();
    const connectedPeers = this.transport.listConnectedPeerIds();

    return {
      peerId: this.localIdentity.peerId,
      label: this.localIdentity.label,
      signingPublicKeyHex: this.localIdentity.signingPublicKeyHex,
      exchangePublicKeyHex: this.localIdentity.exchangePublicKeyHex,
      transportName: this.transport.transportName,
      listeningAddress: this.listeningAddress,
      connectedPeers,
      pairedPeersCount: peers.length,
      isListening: this.isListening,
    };
  }

  public createPairingTicket(options?: { ttlMs?: number; customPin?: string }): P2pPairingTicket {
    if (!this.localIdentity) {
      throw new Error('P2P Coordinator not started: local identity unavailable.');
    }
    const rendezvous = this.listeningAddress ? [this.listeningAddress] : [];
    return this.pairingService.createTicket({
      identity: this.localIdentity,
      rendezvousAddresses: rendezvous,
      ttlMs: options?.ttlMs,
      customPin: options?.customPin,
    });
  }

  public async consumePairingTicket(
    ticketTokenOrJson: string,
    providedPin: string,
    capabilities?: string[],
  ): Promise<P2pPeerDescriptor> {
    if (!this.localIdentity) {
      throw new Error('P2P Coordinator not started: local identity unavailable.');
    }
    return this.pairingService.consumeTicket({
      ticketTokenOrJson,
      providedPin,
      responderIdentity: this.localIdentity,
      capabilities,
    });
  }

  public async listPeers(): Promise<P2pPeerDescriptor[]> {
    return this.peerStore.listPeers();
  }

  public async getPeer(peerId: string): Promise<P2pPeerDescriptor | null> {
    return this.peerStore.getPeer(peerId);
  }

  public async syncWithPeer(
    targetPeerId: string,
    sinceTimestamp?: string,
  ): Promise<{ syncId: string; recordCount: number; durationMs: number }> {
    if (!this.localIdentity) {
      throw new Error('P2P Coordinator not started: local identity unavailable.');
    }
    return this.memorySyncService.pushSync(targetPeerId, this.localIdentity, sinceTimestamp);
  }

  public async invokePeerTask(
    targetPeerId: string,
    action: string,
    capabilityId: string,
    parameters: Record<string, unknown> = {},
    options?: { timeoutMs?: number },
  ): Promise<P2pTaskResultPayload> {
    if (!this.localIdentity) {
      throw new Error('P2P Coordinator not started: local identity unavailable.');
    }
    return this.taskRouter.dispatchTask(
      targetPeerId,
      action,
      capabilityId,
      parameters,
      this.localIdentity,
      options,
    );
  }

  private async handleIncomingEnvelope(
    envelope: P2pEncryptedEnvelope | P2pEnvelope,
    replySender?: (response: P2pEncryptedEnvelope | P2pEnvelope) => Promise<void>,
  ): Promise<void> {
    if (!this.localIdentity) {
      return;
    }

    if ('kind' in envelope && envelope.kind === 'pairing_accept') {
      try {
        await this.pairingService.handlePairingAccept(
          envelope as P2pEnvelope<{
            responderLabel: string;
            responderSigningKey: string;
            responderExchangeKey: string;
          }>,
        );
        logger.info(`[P2pCoordinator] Successfully paired with peer: ${envelope.senderPeerId}`);
      } catch (err) {
        logger.warn(`[P2pCoordinator] Pairing accept failed: ${err instanceof Error ? err.message : String(err)}`);
      }
      return;
    }

    if ('ivHex' in envelope) {
      const encryptedEnv = envelope as P2pEncryptedEnvelope;
      const peer = await this.peerStore.getPeer(encryptedEnv.senderPeerId);
      if (!peer) {
        logger.warn(`[P2pCoordinator] Ignored encrypted envelope from unknown peer: ${encryptedEnv.senderPeerId}`);
        return;
      }

      // Check if it's a task result
      const handledAsResult = this.taskRouter.handleTaskResultEnvelope(
        encryptedEnv,
        this.localIdentity,
        peer.signingPublicKeyHex,
        peer.exchangePublicKeyHex,
      );
      if (handledAsResult) {
        return;
      }

      // Decrypt to peek payload type
      try {
        const sharedSecret = this.crypto.deriveSharedSecret(
          this.localIdentity.exchangePrivateKeyHex,
          peer.exchangePublicKeyHex,
        );
        const json = this.crypto.decrypt(
          {
            ciphertextHex: encryptedEnv.ciphertextHex,
            ivHex: encryptedEnv.ivHex,
            authTagHex: encryptedEnv.authTagHex,
          },
          sharedSecret,
        );
        const parsed = JSON.parse(json) as Record<string, unknown>;

        if (parsed.syncId && Array.isArray(parsed.records)) {
          const ack = await this.memorySyncService.handleIncomingSync(
            encryptedEnv,
            this.localIdentity,
          );
          if (replySender) {
            await replySender(ack);
          } else {
            await this.transport.send(encryptedEnv.senderPeerId, ack);
          }
          return;
        }

        if (parsed.taskId && parsed.action) {
          const resultEnv = await this.taskRouter.handleIncomingTask(
            encryptedEnv,
            this.localIdentity,
            this.taskExecutor,
          );
          if (replySender) {
            await replySender(resultEnv);
          } else {
            await this.transport.send(encryptedEnv.senderPeerId, resultEnv);
          }
          return;
        }
      } catch (err) {
        logger.warn(`[P2pCoordinator] Error handling encrypted envelope: ${err instanceof Error ? err.message : String(err)}`);
      }
    }
  }
}
