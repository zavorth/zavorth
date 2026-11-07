import fs from 'fs';
import path from 'path';
import os from 'os';
import { NodeCryptoP2pAdapter } from '../../../src/domain/p2p/infrastructure/crypto/NodeCryptoP2pAdapter.js';
import { FileP2pPeerStore } from '../../../src/domain/p2p/infrastructure/persistence/FileP2pPeerStore.js';
import { MemoryP2pTransportAdapter } from '../../../src/domain/p2p/infrastructure/transports/MemoryP2pTransportAdapter.js';
import { P2pPairingService } from '../../../src/domain/p2p/application/services/P2pPairingService.js';

describe('P2pPairingService', () => {
  let tempDir: string;
  let crypto: NodeCryptoP2pAdapter;
  let storeAlice: FileP2pPeerStore;
  let storeBob: FileP2pPeerStore;
  let transportAlice: MemoryP2pTransportAdapter;
  let transportBob: MemoryP2pTransportAdapter;

  beforeEach(() => {
    tempDir = fs.mkdtempSync(path.join(os.tmpdir(), 'zavorth-p2p-pairing-'));
    crypto = new NodeCryptoP2pAdapter();
    MemoryP2pTransportAdapter.resetBus();

    storeAlice = new FileP2pPeerStore(path.join(tempDir, 'alice'));
    storeBob = new FileP2pPeerStore(path.join(tempDir, 'bob'));

    transportAlice = new MemoryP2pTransportAdapter();
    transportBob = new MemoryP2pTransportAdapter();
  });

  afterEach(() => {
    fs.rmSync(tempDir, { recursive: true, force: true });
  });

  it('generates a pairing ticket with 6-digit pin and expiration', () => {
    const aliceIdentity = crypto.generateIdentity('alice-host');
    const service = new P2pPairingService({ crypto, peerStore: storeAlice });

    const ticket = service.createTicket({
      identity: aliceIdentity,
      rendezvousAddresses: ['ws://127.0.0.1:4200'],
      ttlMs: 60000,
    });

    expect(ticket.ticketId).toMatch(/^ticket_/);
    expect(ticket.pin).toMatch(/^\d{6}$/);
    expect(ticket.initiatorPeerId).toBe(aliceIdentity.peerId);
    expect(ticket.rawToken).toBeDefined();
  });

  it('successfully pairs when ticket and pin are valid', async () => {
    const aliceIdentity = crypto.generateIdentity('alice-host');
    const bobIdentity = crypto.generateIdentity('bob-companion');

    transportAlice.setLocalPeerId(aliceIdentity.peerId);
    transportBob.setLocalPeerId(bobIdentity.peerId);

    const aliceService = new P2pPairingService({
      crypto,
      peerStore: storeAlice,
      transport: transportAlice,
    });
    const bobService = new P2pPairingService({
      crypto,
      peerStore: storeBob,
      transport: transportBob,
    });

    const ticket = aliceService.createTicket({
      identity: aliceIdentity,
      rendezvousAddresses: [`mem://${aliceIdentity.peerId}:9999`],
    });

    const pairedPeer = await bobService.consumeTicket({
      ticketTokenOrJson: ticket.rawToken,
      providedPin: ticket.pin,
      responderIdentity: bobIdentity,
    });

    expect(pairedPeer.peerId).toBe(aliceIdentity.peerId);
    expect(pairedPeer.trustTier).toBe('paired');

    const storedInBob = await storeBob.getPeer(aliceIdentity.peerId);
    expect(storedInBob).toBeDefined();
    expect(storedInBob?.label).toBe('alice-host');
  });

  it('rejects pairing when PIN is incorrect', async () => {
    const aliceIdentity = crypto.generateIdentity('alice-host');
    const bobIdentity = crypto.generateIdentity('bob-companion');

    const aliceService = new P2pPairingService({ crypto, peerStore: storeAlice });
    const bobService = new P2pPairingService({ crypto, peerStore: storeBob });

    const ticket = aliceService.createTicket({
      identity: aliceIdentity,
      rendezvousAddresses: ['ws://127.0.0.1:4200'],
    });

    await expect(
      bobService.consumeTicket({
        ticketTokenOrJson: ticket.rawToken,
        providedPin: '000000',
        responderIdentity: bobIdentity,
      }),
    ).rejects.toThrow('Pairing PIN verification failed.');
  });

  it('rejects pairing when ticket has expired', async () => {
    const aliceIdentity = crypto.generateIdentity('alice-host');
    const bobIdentity = crypto.generateIdentity('bob-companion');

    const aliceService = new P2pPairingService({ crypto, peerStore: storeAlice });
    const bobService = new P2pPairingService({ crypto, peerStore: storeBob });

    const ticket = aliceService.createTicket({
      identity: aliceIdentity,
      rendezvousAddresses: ['ws://127.0.0.1:4200'],
      ttlMs: -1000, // already expired
    });

    await expect(
      bobService.consumeTicket({
        ticketTokenOrJson: ticket.rawToken,
        providedPin: ticket.pin,
        responderIdentity: bobIdentity,
      }),
    ).rejects.toThrow('Pairing ticket has expired.');
  });
});
