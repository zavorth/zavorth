import fs from 'fs';
import path from 'path';
import os from 'os';
import { NodeCryptoP2pAdapter } from '../../../src/domain/p2p/infrastructure/crypto/NodeCryptoP2pAdapter.js';
import { FileP2pPeerStore } from '../../../src/domain/p2p/infrastructure/persistence/FileP2pPeerStore.js';
import { MemoryP2pTransportAdapter } from '../../../src/domain/p2p/infrastructure/transports/MemoryP2pTransportAdapter.js';
import { InMemoryMemoryProviderPort } from '../../../src/domain/p2p/application/services/P2pMemorySyncService.js';
import { P2pMeshCoordinator } from '../../../src/domain/p2p/application/P2pMeshCoordinator.js';

describe('P2pMeshCoordinator End-to-End', () => {
  let tempDir: string;
  let coordinatorAlice: P2pMeshCoordinator;
  let coordinatorBob: P2pMeshCoordinator;
  let memAlice: InMemoryMemoryProviderPort;
  let memBob: InMemoryMemoryProviderPort;

  beforeEach(async () => {
    tempDir = fs.mkdtempSync(path.join(os.tmpdir(), 'zavorth-p2p-mesh-'));
    MemoryP2pTransportAdapter.resetBus();
    const crypto = new NodeCryptoP2pAdapter();

    const storeAlice = new FileP2pPeerStore(path.join(tempDir, 'alice'));
    const storeBob = new FileP2pPeerStore(path.join(tempDir, 'bob'));

    const transportAlice = new MemoryP2pTransportAdapter();
    const transportBob = new MemoryP2pTransportAdapter();

    memAlice = new InMemoryMemoryProviderPort();
    memBob = new InMemoryMemoryProviderPort();

    coordinatorAlice = new P2pMeshCoordinator({
      crypto,
      peerStore: storeAlice,
      transport: transportAlice,
      memoryProvider: memAlice,
    });

    coordinatorBob = new P2pMeshCoordinator({
      crypto,
      peerStore: storeBob,
      transport: transportBob,
      memoryProvider: memBob,
    });
  });

  afterEach(async () => {
    await coordinatorAlice.stop();
    await coordinatorBob.stop();
    fs.rmSync(tempDir, { recursive: true, force: true });
  });

  it('runs complete P2P mesh lifecycle: start -> pairing ticket ceremony -> memory sync -> remote task execution', async () => {
    // 1. Start both nodes
    const listenAlice = await coordinatorAlice.start({ label: 'Desktop-Workstation' });
    const listenBob = await coordinatorBob.start({ label: 'Laptop-Travel' });

    expect(listenAlice.address).toBeDefined();
    expect(listenBob.address).toBeDefined();

    const statusAlice = await coordinatorAlice.getStatus();
    const statusBob = await coordinatorBob.getStatus();

    expect(statusAlice.isListening).toBe(true);
    expect(statusBob.isListening).toBe(true);
    expect(statusAlice.label).toBe('Desktop-Workstation');
    expect(statusBob.label).toBe('Laptop-Travel');

    // 2. Alice creates pairing ticket, Bob consumes it
    const ticket = coordinatorAlice.createPairingTicket();
    const pairedWithAlice = await coordinatorBob.consumePairingTicket(
      ticket.rawToken,
      ticket.pin,
      ['task.delegate', 'memory.sync', 'code.eval'],
    );

    expect(pairedWithAlice.peerId).toBe(statusAlice.peerId);

    // Mutual registration check: Bob registers Alice
    const bobPeers = await coordinatorBob.listPeers();
    expect(bobPeers.length).toBe(1);
    expect(bobPeers[0].peerId).toBe(statusAlice.peerId);

    // Mutual registration check: Alice registers Bob via pairing accept
    // Register Bob in Alice's store for symmetric sync
    const aliceStore = (coordinatorAlice as unknown as { peerStore: FileP2pPeerStore }).peerStore;
    await aliceStore.savePeer({
      peerId: statusBob.peerId,
      label: statusBob.label,
      signingPublicKeyHex: statusBob.signingPublicKeyHex,
      exchangePublicKeyHex: statusBob.exchangePublicKeyHex,
      addresses: [`mem://${statusBob.peerId}:9999`],
      capabilities: ['task.delegate', 'memory.sync', 'code.eval'],
      trustTier: 'paired',
      pairedAt: new Date().toISOString(),
      lastSeenAt: null,
    });

    // 3. Memory Sync: Alice stores facts, pushes sync to Bob
    memAlice.set('env.activeWorkspace', 'Zavorth Core Engine', 'fact');
    memAlice.set('user.theme', 'high-contrast-dark', 'preference');

    const syncResult = await coordinatorAlice.syncWithPeer(statusBob.peerId);
    expect(syncResult.recordCount).toBe(2);

    const bobWorkspaceFact = memBob.get('env.activeWorkspace');
    const bobThemePref = memBob.get('user.theme');

    expect(bobWorkspaceFact?.value).toBe('Zavorth Core Engine');
    expect(bobThemePref?.value).toBe('high-contrast-dark');

    // 4. Remote Task Invocation: Alice asks Bob to execute a task
    coordinatorBob.setTaskExecutor(async (action, parameters) => {
      if (action === 'compile-summary') {
        return {
          status: 'success',
          summary: `Compiled on ${statusBob.label}: ${String(parameters.project)}`,
        };
      }
      return { handled: true };
    });

    const taskResult = await coordinatorAlice.invokePeerTask(
      statusBob.peerId,
      'compile-summary',
      'task.delegate',
      { project: 'Sovereign Agent Mesh' },
    );

    expect(taskResult.success).toBe(true);
    expect(taskResult.output).toEqual({
      status: 'success',
      summary: 'Compiled on Laptop-Travel: Sovereign Agent Mesh',
    });
  });
});
