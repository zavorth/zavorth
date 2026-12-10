import * as crypto from 'node:crypto';
import type { IP2pCryptoProvider } from '../../domain/IP2pCryptoProvider.js';
import type { IP2pPeerStore } from '../../domain/IP2pPeerStore.js';
import type { IP2pTransportAdapter } from '../../domain/IP2pTransportAdapter.js';
import type { P2pEnvelope } from '../../domain/P2pEnvelope.js';
import type { P2pLocalIdentity, P2pPeerDescriptor } from '../../domain/P2pPeer.js';
import { logger } from '../../../../logger.js';

export interface P2pPairingTicket {
  readonly ticketId: string;
  readonly initiatorPeerId: string;
  readonly initiatorLabel: string;
  readonly signingPublicKeyHex: string;
  readonly exchangePublicKeyHex: string;
  readonly rendezvousAddresses: readonly string[];
  readonly pin: string;
  readonly expiresAt: string;
  readonly rawToken: string;
}

export interface PairingTicketPayload {
  readonly id: string;
  readonly peerId: string;
  readonly label: string;
  readonly signingKey: string;
  readonly exchangeKey: string;
  readonly addresses: string[];
  readonly pin: string;
  readonly exp: string;
}

export class P2pPairingService {
  private readonly crypto: IP2pCryptoProvider;
  private readonly peerStore: IP2pPeerStore;
  private readonly transport?: IP2pTransportAdapter;
  private readonly activeTickets: Map<string, P2pPairingTicket> = new Map();

  constructor(deps: {
    crypto: IP2pCryptoProvider;
    peerStore: IP2pPeerStore;
    transport?: IP2pTransportAdapter;
  }) {
    this.crypto = deps.crypto;
    this.peerStore = deps.peerStore;
    this.transport = deps.transport;
  }

  public createTicket(options: {
    identity: P2pLocalIdentity;
    rendezvousAddresses: string[];
    ttlMs?: number;
    customPin?: string;
  }): P2pPairingTicket {
    const ticketId = `ticket_${Date.now()}_${crypto.randomBytes(4).toString('hex')}`;
    const pin = options.customPin || Math.floor(100000 + Math.random() * 900000).toString();
    const expiresAt = new Date(Date.now() + (options.ttlMs ?? 15 * 60 * 1000)).toISOString();

    const payload: PairingTicketPayload = {
      id: ticketId,
      peerId: options.identity.peerId,
      label: options.identity.label,
      signingKey: options.identity.signingPublicKeyHex,
      exchangeKey: options.identity.exchangePublicKeyHex,
      addresses: options.rendezvousAddresses,
      pin,
      exp: expiresAt,
    };

    const rawToken = Buffer.from(JSON.stringify(payload)).toString('base64url');

    const ticket: P2pPairingTicket = {
      ticketId,
      initiatorPeerId: options.identity.peerId,
      initiatorLabel: options.identity.label,
      signingPublicKeyHex: options.identity.signingPublicKeyHex,
      exchangePublicKeyHex: options.identity.exchangePublicKeyHex,
      rendezvousAddresses: options.rendezvousAddresses,
      pin,
      expiresAt,
      rawToken,
    };

    this.activeTickets.set(ticketId, ticket);
    return ticket;
  }

  public async consumeTicket(input: {
    ticketTokenOrJson: string;
    providedPin: string;
    responderIdentity: P2pLocalIdentity;
    capabilities?: string[];
  }): Promise<P2pPeerDescriptor> {
    let payload: PairingTicketPayload;
    try {
      const decoded = Buffer.from(input.ticketTokenOrJson.trim(), 'base64url').toString('utf8');
      payload = JSON.parse(decoded) as PairingTicketPayload;
    } catch {
      payload = JSON.parse(input.ticketTokenOrJson.trim()) as PairingTicketPayload;
    }

    if (!payload.id || !payload.peerId || !payload.pin || !payload.exp) {
      throw new Error('Invalid pairing ticket format.');
    }

    if (new Date(payload.exp).getTime() < Date.now()) {
      throw new Error('Pairing ticket has expired.');
    }

    if (payload.pin.trim() !== input.providedPin.trim()) {
      throw new Error('Pairing PIN verification failed.');
    }

    if (payload.peerId === input.responderIdentity.peerId) {
      throw new Error('Cannot pair node with itself.');
    }

    const initiatorPeer: P2pPeerDescriptor = {
      peerId: payload.peerId,
      label: payload.label || 'peer',
      signingPublicKeyHex: payload.signingKey,
      exchangePublicKeyHex: payload.exchangeKey,
      addresses: payload.addresses || [],
      capabilities: input.capabilities || ['task.delegate', 'memory.sync'],
      trustTier: 'paired',
      pairedAt: new Date().toISOString(),
      lastSeenAt: new Date().toISOString(),
    };

    await this.peerStore.savePeer(initiatorPeer);

    if (this.transport && initiatorPeer.addresses.length > 0) {
      for (const addr of initiatorPeer.addresses) {
        try {
          await this.transport.connect(addr, { timeoutMs: 3000 });
          break;
        } catch (error) { logger.debug('Continue attempting other addresses', error); }
      }

      // Send pairing acknowledgment envelope
      const ackEnvelopeWithoutSig = {
        version: '2026-11-07.p2p-v1' as const,
        messageId: `msg_${Date.now()}_${crypto.randomBytes(4).toString('hex')}`,
        senderPeerId: input.responderIdentity.peerId,
        recipientPeerId: initiatorPeer.peerId,
        kind: 'pairing_accept' as const,
        timestamp: new Date().toISOString(),
        nonce: crypto.randomBytes(8).toString('hex'),
        payload: {
          responderLabel: input.responderIdentity.label,
          responderSigningKey: input.responderIdentity.signingPublicKeyHex,
          responderExchangeKey: input.responderIdentity.exchangePublicKeyHex,
        },
      };

      const signedEnvelope = this.crypto.sealEnvelope(
        ackEnvelopeWithoutSig,
        input.responderIdentity.signingPrivateKeyHex,
      );

      try {
        await this.transport.send(initiatorPeer.peerId, signedEnvelope);
      } catch (error) { logger.debug('Transport might establish asynchronously', error); }
    }

    return initiatorPeer;
  }

  public async handlePairingAccept(
    envelope: P2pEnvelope<{
      responderLabel: string;
      responderSigningKey: string;
      responderExchangeKey: string;
    }>,
  ): Promise<P2pPeerDescriptor> {
    const verified = this.crypto.verifyEnvelope(
      envelope,
      envelope.payload.responderSigningKey,
    );
    if (!verified) {
      throw new Error('Pairing accept signature verification failed.');
    }

    const derivedPeerId = this.crypto.derivePeerId(envelope.payload.responderSigningKey);
    if (derivedPeerId !== envelope.senderPeerId) {
      throw new Error('Responder peer ID does not match public key fingerprint.');
    }

    const peer: P2pPeerDescriptor = {
      peerId: envelope.senderPeerId,
      label: envelope.payload.responderLabel || 'peer',
      signingPublicKeyHex: envelope.payload.responderSigningKey,
      exchangePublicKeyHex: envelope.payload.responderExchangeKey,
      addresses: [],
      capabilities: ['task.delegate', 'memory.sync'],
      trustTier: 'paired',
      pairedAt: new Date().toISOString(),
      lastSeenAt: new Date().toISOString(),
    };

    await this.peerStore.savePeer(peer);
    return peer;
  }
}
