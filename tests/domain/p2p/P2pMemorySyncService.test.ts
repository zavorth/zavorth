import fs from 'fs';
import path from 'path';
import os from 'os';
import { NodeCryptoP2pAdapter } from '../../../src/domain/p2p/infrastructure/crypto/NodeCryptoP2pAdapter.js';
import { FileP2pPeerStore } from '../../../src/domain/p2p/infrastructure/persistence/FileP2pPeerStore.js';
import { MemoryP2pTransportAdapter } from '../../../src/domain/p2p/infrastructure/transports/MemoryP2pTransportAdapter.js';
import {
  InMemoryMemoryProviderPort,
  P2pMemorySyncService,
} from '../../../src/domain/p2p/application/services/P2pMemorySyncService.js';
import type { P2pEncryptedEnvelope } from '../../../src/domain/p2p/domain/P2pEnvelope.js';

describe('P2pMemorySyncService', () => {
  let tempDir: string;
  let crypto: NodeCryptoP2pAdapter;
  let storeAlice: FileP2pPeerStore;
  let storeBob: FileP2pPeerStore;
  let transportAlice: MemoryP2pTransportAdapter;
  let transportBob: MemoryP2pTransportAdapter;
  let memAlice: InMemoryMemoryProviderPort;
  let memBob: InMemoryMemoryProviderPort;

  beforeEach(() => {
    tempDir = fs.mkdtempSync(path.join(os.tmpdir(), 'zavorth-p2p-sync-'));
    crypto = new NodeCryptoP2pAdapter();
    MemoryP2pTransportAdapter.resetBus();

    storeAlice = new FileP2pPeerStore(path.join(tempDir, 'alice'));
    storeBob = new FileP2pPeerStore(path.join(tempDir, 'bob'));

    transportAlice = new MemoryP2pTransportAdapter();
    transportBob = new MemoryP2pTransportAdapter();

    memAlice = new InMemoryMemoryProviderPort();
    memBob = new InMemoryMemoryProviderPort();
  });

  afterEach(() => {
    fs.rmSync(tempDir, { recursive: true, force: true });
  });

  it('synchronizes memory delta between paired peers with end-to-end encryption', async () => {
    const aliceIdentity = crypto.generateIdentity('alice');
    const bobIdentity = crypto.generateIdentity('bob');

    transportAlice.setLocalPeerId(aliceIdentity.peerId);
    transportBob.setLocalPeerId(bobIdentity.peerId);

    // Save mutual peers
    await storeAlice.savePeer({
      peerId: bobIdentity.peerId,
      label: 'bob',
      signingPublicKeyHex: bobIdentity.signingPublicKeyHex,
      exchangePublicKeyHex: bobIdentity.exchangePublicKeyHex,
      addresses: [`mem://${bobIdentity.peerId}:9999`],
      capabilities: ['memory.sync'],
      trustTier: 'paired',
      pairedAt: new Date().toISOString(),
      lastSeenAt: null,
    });

    await storeBob.savePeer({
      peerId: aliceIdentity.peerId,
      label: 'alice',
      signingPublicKeyHex: aliceIdentity.signingPublicKeyHex,
      exchangePublicKeyHex: aliceIdentity.exchangePublicKeyHex,
      addresses: [`mem://${aliceIdentity.peerId}:9999`],
      capabilities: ['memory.sync'],
      trustTier: 'paired',
      pairedAt: new Date().toISOString(),
      lastSeenAt: null,
    });

    const syncAlice = new P2pMemorySyncService({
      crypto,
      peerStore: storeAlice,
      memoryProvider: memAlice,
      transport: transportAlice,
    });

    const syncBob = new P2pMemorySyncService({
      crypto,
      peerStore: storeBob,
      memoryProvider: memBob,
      transport: transportBob,
    });

    // Populate Alice's memory
    memAlice.set('user.language', 'pt-BR', 'preference');
    memAlice.set('project.name', 'Zavorth Sovereign Mesh', 'fact');

    // Wire Bob's transport to handle incoming sync
    transportBob.onEnvelope(async (envelope) => {
      if ('ivHex' in envelope) {
        await syncBob.handleIncomingSync(envelope as P2pEncryptedEnvelope, bobIdentity);
      }
    });

    const result = await syncAlice.pushSync(bobIdentity.peerId, aliceIdentity);
    expect(result.recordCount).toBe(2);
    expect(result.syncId).toBeDefined();

    // Verify Bob received and decrypted the records
    const bobLang = memBob.get('user.language');
    const bobProject = memBob.get('project.name');

    expect(bobLang).toBeDefined();
    expect(bobLang?.value).toBe('pt-BR');
    expect(bobProject).toBeDefined();
    expect(bobProject?.value).toBe('Zavorth Sovereign Mesh');
  });

  it('rejects sync to an untrusted or blocked peer', async () => {
    const aliceIdentity = crypto.generateIdentity('alice');
    const eveIdentity = crypto.generateIdentity('eve');

    await storeAlice.savePeer({
      peerId: eveIdentity.peerId,
      label: 'eve',
      signingPublicKeyHex: eveIdentity.signingPublicKeyHex,
      exchangePublicKeyHex: eveIdentity.exchangePublicKeyHex,
      addresses: [],
      capabilities: ['memory.sync'],
      trustTier: 'blocked',
      pairedAt: new Date().toISOString(),
      lastSeenAt: null,
    });

    const syncAlice = new P2pMemorySyncService({
      crypto,
      peerStore: storeAlice,
      memoryProvider: memAlice,
      transport: transportAlice,
    });

    await expect(syncAlice.pushSync(eveIdentity.peerId, aliceIdentity)).rejects.toThrow(
      'is not authorized for memory sync',
    );
  });
});
