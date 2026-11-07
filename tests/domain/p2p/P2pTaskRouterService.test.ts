import fs from 'fs';
import path from 'path';
import os from 'os';
import { NodeCryptoP2pAdapter } from '../../../src/domain/p2p/infrastructure/crypto/NodeCryptoP2pAdapter.js';
import { FileP2pPeerStore } from '../../../src/domain/p2p/infrastructure/persistence/FileP2pPeerStore.js';
import { MemoryP2pTransportAdapter } from '../../../src/domain/p2p/infrastructure/transports/MemoryP2pTransportAdapter.js';
import { P2pTaskRouterService } from '../../../src/domain/p2p/application/services/P2pTaskRouterService.js';
import type { P2pEncryptedEnvelope } from '../../../src/domain/p2p/domain/P2pEnvelope.js';

describe('P2pTaskRouterService', () => {
  let tempDir: string;
  let crypto: NodeCryptoP2pAdapter;
  let storeAlice: FileP2pPeerStore;
  let storeBob: FileP2pPeerStore;
  let transportAlice: MemoryP2pTransportAdapter;
  let transportBob: MemoryP2pTransportAdapter;

  beforeEach(() => {
    tempDir = fs.mkdtempSync(path.join(os.tmpdir(), 'zavorth-p2p-task-'));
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

  it('dispatches task to remote peer and receives encrypted execution result', async () => {
    const aliceIdentity = crypto.generateIdentity('alice-client');
    const bobIdentity = crypto.generateIdentity('bob-worker');

    transportAlice.setLocalPeerId(aliceIdentity.peerId);
    transportBob.setLocalPeerId(bobIdentity.peerId);

    // Mutual registration
    await storeAlice.savePeer({
      peerId: bobIdentity.peerId,
      label: 'bob-worker',
      signingPublicKeyHex: bobIdentity.signingPublicKeyHex,
      exchangePublicKeyHex: bobIdentity.exchangePublicKeyHex,
      addresses: [`mem://${bobIdentity.peerId}:9999`],
      capabilities: ['code.eval', 'system.run'],
      trustTier: 'paired',
      pairedAt: new Date().toISOString(),
      lastSeenAt: null,
    });

    await storeBob.savePeer({
      peerId: aliceIdentity.peerId,
      label: 'alice-client',
      signingPublicKeyHex: aliceIdentity.signingPublicKeyHex,
      exchangePublicKeyHex: aliceIdentity.exchangePublicKeyHex,
      addresses: [`mem://${aliceIdentity.peerId}:9999`],
      capabilities: ['code.eval', 'system.run'],
      trustTier: 'paired',
      pairedAt: new Date().toISOString(),
      lastSeenAt: null,
    });

    const routerAlice = new P2pTaskRouterService({
      crypto,
      peerStore: storeAlice,
      transport: transportAlice,
    });

    const routerBob = new P2pTaskRouterService({
      crypto,
      peerStore: storeBob,
      transport: transportBob,
    });

    // Wire Bob to execute tasks
    transportBob.onEnvelope(async (envelope, replySender) => {
      if ('ivHex' in envelope) {
        const resultEnv = await routerBob.handleIncomingTask(
          envelope as P2pEncryptedEnvelope,
          bobIdentity,
          async (action, parameters) => {
            if (action === 'calculate') {
              return { result: (parameters.a as number) * (parameters.b as number) };
            }
            return { handled: true };
          },
        );
        if (replySender) {
          await replySender(resultEnv);
        } else {
          await transportBob.send(aliceIdentity.peerId, resultEnv);
        }
      }
    });

    // Wire Alice to receive results
    transportAlice.onEnvelope(async (envelope) => {
      if ('ivHex' in envelope) {
        routerAlice.handleTaskResultEnvelope(
          envelope as P2pEncryptedEnvelope,
          aliceIdentity,
          bobIdentity.signingPublicKeyHex,
          bobIdentity.exchangePublicKeyHex,
        );
      }
    });

    const result = await routerAlice.dispatchTask(
      bobIdentity.peerId,
      'calculate',
      'code.eval',
      { a: 6, b: 7 },
      aliceIdentity,
    );

    expect(result.success).toBe(true);
    expect(result.output).toEqual({ result: 42 });
    expect(result.durationMs).toBeGreaterThanOrEqual(0);
  });

  it('fails if remote peer lacks required capability', async () => {
    const aliceIdentity = crypto.generateIdentity('alice-client');
    const bobIdentity = crypto.generateIdentity('bob-worker');

    transportAlice.setLocalPeerId(aliceIdentity.peerId);
    transportBob.setLocalPeerId(bobIdentity.peerId);

    // Mutual registration, but Bob only grants 'files.read' to Alice
    await storeAlice.savePeer({
      peerId: bobIdentity.peerId,
      label: 'bob-worker',
      signingPublicKeyHex: bobIdentity.signingPublicKeyHex,
      exchangePublicKeyHex: bobIdentity.exchangePublicKeyHex,
      addresses: [`mem://${bobIdentity.peerId}:9999`],
      capabilities: ['files.read'],
      trustTier: 'paired',
      pairedAt: new Date().toISOString(),
      lastSeenAt: null,
    });

    await storeBob.savePeer({
      peerId: aliceIdentity.peerId,
      label: 'alice-client',
      signingPublicKeyHex: aliceIdentity.signingPublicKeyHex,
      exchangePublicKeyHex: aliceIdentity.exchangePublicKeyHex,
      addresses: [`mem://${aliceIdentity.peerId}:9999`],
      capabilities: ['files.read'],
      trustTier: 'paired',
      pairedAt: new Date().toISOString(),
      lastSeenAt: null,
    });

    const routerAlice = new P2pTaskRouterService({
      crypto,
      peerStore: storeAlice,
      transport: transportAlice,
    });

    const routerBob = new P2pTaskRouterService({
      crypto,
      peerStore: storeBob,
      transport: transportBob,
    });

    transportBob.onEnvelope(async (envelope, replySender) => {
      if ('ivHex' in envelope) {
        const resultEnv = await routerBob.handleIncomingTask(
          envelope as P2pEncryptedEnvelope,
          bobIdentity,
          async () => 'should not run',
        );
        if (replySender) {
          await replySender(resultEnv);
        }
      }
    });

    transportAlice.onEnvelope(async (envelope) => {
      if ('ivHex' in envelope) {
        routerAlice.handleTaskResultEnvelope(
          envelope as P2pEncryptedEnvelope,
          aliceIdentity,
          bobIdentity.signingPublicKeyHex,
          bobIdentity.exchangePublicKeyHex,
        );
      }
    });

    const result = await routerAlice.dispatchTask(
      bobIdentity.peerId,
      'privileged.action',
      'system.root',
      {},
      aliceIdentity,
    );

    expect(result.success).toBe(false);
    expect(result.error).toContain('lacks required capability');
  });
});
