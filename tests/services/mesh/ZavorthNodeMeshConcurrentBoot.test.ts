import { describe, expect, it } from '@jest/globals';
import { ZavorthNodeMeshService } from '../../../src/application/services/ZavorthNodeMeshService.js';
import type { NodeRegistryService } from '../../../src/application/services/NodeRegistryService.js';
import type { NodeMeshRegistryEntry } from '../../../src/contracts/core/NodeMeshContract.js';

function createMockEntry(overrides: Partial<NodeMeshRegistryEntry> = {}): NodeMeshRegistryEntry {
  return {
    id: overrides.id || 'node-test-1',
    label: overrides.label || 'Test Headless Node',
    kind: overrides.kind || 'headless',
    transport: overrides.transport || 'local',
    status: overrides.status || 'online',
    pairingStatus: overrides.pairingStatus || 'paired',
    paired: overrides.paired !== undefined ? overrides.paired : true,
    createdAt: new Date().toISOString(),
    updatedAt: new Date().toISOString(),
    pairedAt: new Date().toISOString(),
    lastSeenAt: new Date().toISOString(),
    requestedBy: 'operator',
    capabilityIds: overrides.capabilityIds || ['system.run', 'files.read'],
    hostHints: {
      hostname: 'test-host',
      platform: 'linux',
      workspace: '/workspace',
      surface: 'cli',
    },
    notes: [],
    operatorSummary: null,
  };
}

describe('ZavorthNodeMeshService - Concurrent Fleet Boot Certification', () => {
  it('certifies a healthy online node with verifiable receipt and latency', async () => {
    const mockEntry = createMockEntry({ id: 'worker-alpha', status: 'online', paired: true });
    const mockRegistry = {
      listNodes: () => [mockEntry],
      getNode: (id: string | null | undefined) => (id === 'worker-alpha' ? mockEntry : null),
    } as unknown as NodeRegistryService;

    const meshService = new ZavorthNodeMeshService({ registryService: mockRegistry });
    const receipt = await meshService.certifyNode('worker-alpha');

    expect(receipt.receiptArtifactKind).toBe('node.certification.receipt');
    expect(receipt.nodeId).toBe('worker-alpha');
    expect(receipt.certified).toBe(true);
    expect(receipt.status).toBe('online');
    expect(receipt.issues).toHaveLength(0);
    expect(typeof receipt.latencyMs).toBe('number');
  });

  it('rejects uncertified nodes (offline, unshared capabilities, or not paired) with actionable issues', async () => {
    const offlineEntry = createMockEntry({ id: 'worker-offline', status: 'offline', paired: true });
    const unassignedEntry = createMockEntry({ id: 'worker-nocap', status: 'online', capabilityIds: [] });
    const pendingEntry = createMockEntry({ id: 'worker-pending', pairingStatus: 'pending', paired: false });

    const entries = [offlineEntry, unassignedEntry, pendingEntry];
    const mockRegistry = {
      listNodes: () => entries,
      getNode: (id: string | null | undefined) => entries.find((e) => e.id === id) || null,
    } as unknown as NodeRegistryService;

    const meshService = new ZavorthNodeMeshService({ registryService: mockRegistry });

    const offlineReceipt = await meshService.certifyNode('worker-offline');
    expect(offlineReceipt.certified).toBe(false);
    expect(offlineReceipt.issues[0]).toContain('offline or heartbeat is stale');

    const noCapReceipt = await meshService.certifyNode('worker-nocap');
    expect(noCapReceipt.certified).toBe(false);
    expect(noCapReceipt.issues[0]).toContain('declared zero capabilities');

    const pendingReceipt = await meshService.certifyNode('worker-pending');
    expect(pendingReceipt.certified).toBe(false);
    expect(pendingReceipt.issues[0]).toContain('is not in paired status');

    const unknownReceipt = await meshService.certifyNode('non-existent');
    expect(unknownReceipt.certified).toBe(false);
    expect(unknownReceipt.issues[0]).toContain('not found in Node Mesh registry');
  });

  it('certifies fleet concurrently with bounded concurrency limit and records fleet receipt', async () => {
    const nodes: NodeMeshRegistryEntry[] = [
      createMockEntry({ id: 'node-1', label: 'Node 1', status: 'online' }),
      createMockEntry({ id: 'node-2', label: 'Node 2', status: 'online' }),
      createMockEntry({ id: 'node-3', label: 'Node 3', status: 'offline' }),
      createMockEntry({ id: 'node-4', label: 'Node 4', status: 'online' }),
      createMockEntry({ id: 'node-5', label: 'Node 5', status: 'online' }),
    ];

    const mockRegistry = {
      listNodes: () => nodes,
      getNode: (id: string | null | undefined) => nodes.find((e) => e.id === id) || null,
    } as unknown as NodeRegistryService;

    const meshService = new ZavorthNodeMeshService({ registryService: mockRegistry });
    const fleetReceipt = await meshService.certifyFleetConcurrent({ concurrencyLimit: 2 });

    expect(fleetReceipt.receiptArtifactKind).toBe('fleet.certification.receipt');
    expect(fleetReceipt.fleetSize).toBe(5);
    expect(fleetReceipt.certifiedCount).toBe(4);
    expect(fleetReceipt.failedCount).toBe(1);
    expect(fleetReceipt.concurrencyLimit).toBe(2);
    expect(fleetReceipt.nodeReceipts).toHaveLength(5);
    expect(typeof fleetReceipt.durationMs).toBe('number');

    const certifiedNodes = fleetReceipt.nodeReceipts.filter((r) => r.certified);
    expect(certifiedNodes.map((n) => n.nodeId)).toEqual(['node-1', 'node-2', 'node-4', 'node-5']);
  });
});
