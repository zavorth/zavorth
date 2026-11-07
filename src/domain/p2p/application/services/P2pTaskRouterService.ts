import * as crypto from 'node:crypto';
import type { IP2pCryptoProvider } from '../../domain/IP2pCryptoProvider.js';
import type { IP2pPeerStore } from '../../domain/IP2pPeerStore.js';
import type { IP2pTransportAdapter } from '../../domain/IP2pTransportAdapter.js';
import type {
  P2pEncryptedEnvelope,
  P2pTaskDispatchPayload,
  P2pTaskResultPayload,
} from '../../domain/P2pEnvelope.js';
import type { P2pLocalIdentity } from '../../domain/P2pPeer.js';

export type P2pTaskExecutor = (
  action: string,
  parameters: Readonly<Record<string, unknown>>,
  capabilityId: string,
) => Promise<unknown>;

export class P2pTaskRouterService {
  private readonly crypto: IP2pCryptoProvider;
  private readonly peerStore: IP2pPeerStore;
  private readonly transport: IP2pTransportAdapter;
  private readonly pendingTasks = new Map<
    string,
    {
      resolve: (result: P2pTaskResultPayload) => void;
      reject: (err: Error) => void;
      timer: NodeJS.Timeout;
    }
  >();

  constructor(deps: {
    crypto: IP2pCryptoProvider;
    peerStore: IP2pPeerStore;
    transport: IP2pTransportAdapter;
  }) {
    this.crypto = deps.crypto;
    this.peerStore = deps.peerStore;
    this.transport = deps.transport;
  }

  public async dispatchTask(
    targetPeerId: string,
    action: string,
    capabilityId: string,
    parameters: Record<string, unknown>,
    localIdentity: P2pLocalIdentity,
    options?: { timeoutMs?: number },
  ): Promise<P2pTaskResultPayload> {
    const peer = await this.peerStore.getPeer(targetPeerId);
    if (!peer) {
      throw new Error(`Target peer "${targetPeerId}" is not in peer store.`);
    }
    if (peer.trustTier === 'blocked') {
      throw new Error(`Target peer "${targetPeerId}" is blocked.`);
    }

    const taskId = `task_${Date.now()}_${crypto.randomBytes(4).toString('hex')}`;
    const timeoutMs = options?.timeoutMs ?? 15000;

    const dispatchPayload: P2pTaskDispatchPayload = {
      taskId,
      action,
      capabilityId,
      parameters,
      timeoutMs,
    };

    const sharedSecret = this.crypto.deriveSharedSecret(
      localIdentity.exchangePrivateKeyHex,
      peer.exchangePublicKeyHex,
    );

    const encrypted = this.crypto.encrypt(JSON.stringify(dispatchPayload), sharedSecret);

    const envelopeWithoutSig = {
      version: '2026-11-07.p2p-v1' as const,
      messageId: `msg_${Date.now()}_${crypto.randomBytes(4).toString('hex')}`,
      senderPeerId: localIdentity.peerId,
      recipientPeerId: targetPeerId,
      timestamp: new Date().toISOString(),
      nonce: crypto.randomBytes(8).toString('hex'),
      ivHex: encrypted.ivHex,
      authTagHex: encrypted.authTagHex,
      ciphertextHex: encrypted.ciphertextHex,
    };

    const sealed = this.crypto.sealEncryptedEnvelope(
      envelopeWithoutSig,
      localIdentity.signingPrivateKeyHex,
    );

    return new Promise<P2pTaskResultPayload>((resolve, reject) => {
      const timer = setTimeout(() => {
        this.pendingTasks.delete(taskId);
        reject(new Error(`P2P task dispatch to "${targetPeerId}" timed out after ${timeoutMs}ms`));
      }, timeoutMs);

      this.pendingTasks.set(taskId, { resolve, reject, timer });

      this.transport.send(targetPeerId, sealed).catch((err: unknown) => {
        clearTimeout(timer);
        this.pendingTasks.delete(taskId);
        reject(err instanceof Error ? err : new Error(String(err)));
      });
    });
  }

  public async handleIncomingTask(
    envelope: P2pEncryptedEnvelope,
    localIdentity: P2pLocalIdentity,
    executor: P2pTaskExecutor,
  ): Promise<P2pEncryptedEnvelope> {
    const start = Date.now();
    const peer = await this.peerStore.getPeer(envelope.senderPeerId);
    if (!peer) {
      throw new Error(`Incoming task from unknown peer: ${envelope.senderPeerId}`);
    }

    const verified = this.crypto.verifyEncryptedEnvelope(envelope, peer.signingPublicKeyHex);
    if (!verified) {
      throw new Error('Task envelope signature verification failed.');
    }

    const sharedSecret = this.crypto.deriveSharedSecret(
      localIdentity.exchangePrivateKeyHex,
      peer.exchangePublicKeyHex,
    );

    const decryptedJson = this.crypto.decrypt(
      {
        ciphertextHex: envelope.ciphertextHex,
        ivHex: envelope.ivHex,
        authTagHex: envelope.authTagHex,
      },
      sharedSecret,
    );

    const task = JSON.parse(decryptedJson) as P2pTaskDispatchPayload;

    let resultPayload: P2pTaskResultPayload;
    try {
      if (!peer.capabilities.includes(task.capabilityId) && !peer.capabilities.includes('*')) {
        throw new Error(`Peer "${peer.peerId}" lacks required capability "${task.capabilityId}".`);
      }

      const output = await executor(task.action, task.parameters, task.capabilityId);
      resultPayload = {
        taskId: task.taskId,
        success: true,
        output,
        durationMs: Date.now() - start,
      };
    } catch (err) {
      resultPayload = {
        taskId: task.taskId,
        success: false,
        error: err instanceof Error ? err.message : String(err),
        durationMs: Date.now() - start,
      };
    }

    await this.peerStore.updateLastSeen(envelope.senderPeerId);

    const encryptedResult = this.crypto.encrypt(JSON.stringify(resultPayload), sharedSecret);
    const resultEnvelopeWithoutSig = {
      version: '2026-11-07.p2p-v1' as const,
      messageId: `msg_${Date.now()}_${crypto.randomBytes(4).toString('hex')}`,
      senderPeerId: localIdentity.peerId,
      recipientPeerId: envelope.senderPeerId,
      timestamp: new Date().toISOString(),
      nonce: crypto.randomBytes(8).toString('hex'),
      ivHex: encryptedResult.ivHex,
      authTagHex: encryptedResult.authTagHex,
      ciphertextHex: encryptedResult.ciphertextHex,
    };

    return this.crypto.sealEncryptedEnvelope(
      resultEnvelopeWithoutSig,
      localIdentity.signingPrivateKeyHex,
    );
  }

  public handleTaskResultEnvelope(
    envelope: P2pEncryptedEnvelope,
    localIdentity: P2pLocalIdentity,
    remotePeerSigningKeyHex: string,
    remotePeerExchangeKeyHex: string,
  ): boolean {
    const verified = this.crypto.verifyEncryptedEnvelope(envelope, remotePeerSigningKeyHex);
    if (!verified) {
      return false;
    }

    const sharedSecret = this.crypto.deriveSharedSecret(
      localIdentity.exchangePrivateKeyHex,
      remotePeerExchangeKeyHex,
    );

    const decryptedJson = this.crypto.decrypt(
      {
        ciphertextHex: envelope.ciphertextHex,
        ivHex: envelope.ivHex,
        authTagHex: envelope.authTagHex,
      },
      sharedSecret,
    );

    const result = JSON.parse(decryptedJson) as P2pTaskResultPayload;
    const pending = this.pendingTasks.get(result.taskId);
    if (pending) {
      clearTimeout(pending.timer);
      this.pendingTasks.delete(result.taskId);
      pending.resolve(result);
      return true;
    }
    return false;
  }
}
