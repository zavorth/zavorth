import { describe, it, expect } from '@jest/globals';
import { AdapterFabricRegistry } from '../../../src/domain/providers/infrastructure/fabric/AdapterFabricRegistry.js';
import type {
  FabricAdapterDescriptor,
  FabricDelivery,
  FabricInputKind,
  FabricModality,
} from '../../../src/domain/providers/infrastructure/fabric/AdapterFabricContract.js';
import type { ProviderJobAdapter } from '../../../src/domain/providers/infrastructure/fabric/ProviderJobLifecycle.js';

const jobAdapter: ProviderJobAdapter = {
  providerId: 'acme',
  submitJob: async () => ({ jobId: 'job-1' }),
  pollStatus: async () => ({ state: 'succeeded' }),
  cancelJob: async () => {},
};

function makeDescriptor(overrides: Partial<FabricAdapterDescriptor> = {}): FabricAdapterDescriptor {
  return {
    adapterId: 'image:acme',
    providerId: 'acme',
    modality: 'image',
    delivery: 'sync',
    inputs: ['text'],
    adapter: { sentinel: 'adapter-instance' },
    ...overrides,
  };
}

describe('AdapterFabricRegistry', () => {
  it('registers a descriptor and resolves it by modality', () => {
    const fabric = new AdapterFabricRegistry();
    fabric.register(makeDescriptor());

    const resolved = fabric.resolve({ modality: 'image' });
    expect(resolved).toHaveLength(1);
    expect(resolved[0]?.adapterId).toBe('image:acme');
    expect(resolved[0]?.providerId).toBe('acme');
    expect(resolved[0]?.adapter).toEqual({ sentinel: 'adapter-instance' });
    expect(fabric.resolve({ modality: 'video' })).toHaveLength(0);
  });

  it('normalizes ids to lowercase on registration and lookup', () => {
    const fabric = new AdapterFabricRegistry();
    fabric.register(makeDescriptor({ adapterId: 'Image:Acme', providerId: '  ACME  ' }));

    expect(fabric.get('ACME', 'image:acme')).not.toBeNull();
    expect(fabric.resolve({ modality: 'image', providerId: 'AcMe' })).toHaveLength(1);
  });

  it('replaces an existing registration under the same key', () => {
    const fabric = new AdapterFabricRegistry();
    fabric.register(makeDescriptor({ adapter: 'first' }));
    fabric.register(makeDescriptor({ adapter: 'second' }));

    expect(fabric.list()).toHaveLength(1);
    expect(fabric.get('acme', 'image:acme')?.adapter).toBe('second');
  });

  it('filters by provider, delivery and accepted input kinds', () => {
    const fabric = new AdapterFabricRegistry();
    fabric.register(makeDescriptor({ adapterId: 'a', inputs: ['text', 'image'] }));
    fabric.register(makeDescriptor({ adapterId: 'b', providerId: 'other', delivery: 'job', job: jobAdapter }));

    expect(fabric.resolve({ modality: 'image', providerId: 'acme' })).toHaveLength(1);
    expect(fabric.resolve({ modality: 'image', delivery: 'job' })[0]?.providerId).toBe('other');
    expect(fabric.resolve({ modality: 'image', accepts: ['text', 'image'] })).toHaveLength(1);
    expect(fabric.resolve({ modality: 'image', accepts: ['audio'] })).toHaveLength(0);
    expect(fabric.resolveFirst({ modality: 'image', providerId: 'other' })?.adapterId).toBe('b');
  });

  it('registers batches and reports a per-modality summary', () => {
    const fabric = new AdapterFabricRegistry();
    fabric.registerMany([
      makeDescriptor({ adapterId: 'a' }),
      makeDescriptor({ adapterId: 'b', modality: 'speech' }),
      makeDescriptor({ adapterId: 'c', modality: 'transcription' }),
    ]);

    const summary = fabric.summarize();
    expect(summary.image).toBe(1);
    expect(summary.speech).toBe(1);
    expect(summary.transcription).toBe(1);
    expect(summary.chat).toBe(0);
    expect(summary.video).toBe(0);
    expect(summary.embedding).toBe(0);
    expect(fabric.list('speech')).toHaveLength(1);
    expect(fabric.list()).toHaveLength(3);
  });

  it('unregisters single adapters, whole providers and clears everything', () => {
    const fabric = new AdapterFabricRegistry();
    fabric.register(makeDescriptor({ adapterId: 'a' }));
    fabric.register(makeDescriptor({ adapterId: 'b' }));
    fabric.register(makeDescriptor({ adapterId: 'c', providerId: 'other' }));

    expect(fabric.unregister('acme', 'a')).toBe(true);
    expect(fabric.unregister('acme', 'a')).toBe(false);
    expect(fabric.unregisterProvider('ACME')).toBe(1);
    expect(fabric.list()).toHaveLength(1);

    fabric.clear();
    expect(fabric.list()).toHaveLength(0);
  });

  it('rejects descriptors with missing identity fields', () => {
    const fabric = new AdapterFabricRegistry();
    expect(() => fabric.register(makeDescriptor({ adapterId: '  ' }))).toThrow(/non-empty adapterId/);
    expect(() => fabric.register(makeDescriptor({ providerId: '' }))).toThrow(/non-empty providerId/);
    expect(() => fabric.register(makeDescriptor({ adapter: null }))).toThrow(/requires an adapter instance/);
  });

  it('rejects unknown modalities, deliveries and input kinds', () => {
    const fabric = new AdapterFabricRegistry();
    expect(() =>
      fabric.register(makeDescriptor({ modality: 'voice' as unknown as FabricModality })),
    ).toThrow(/unknown modality/);
    expect(() =>
      fabric.register(makeDescriptor({ delivery: 'whenever' as unknown as FabricDelivery })),
    ).toThrow(/unknown delivery/);
    expect(() =>
      fabric.register(makeDescriptor({ inputs: ['hologram' as unknown as FabricInputKind] })),
    ).toThrow(/unknown input kind/);
  });

  it('rejects empty or duplicated input kinds', () => {
    const fabric = new AdapterFabricRegistry();
    expect(() => fabric.register(makeDescriptor({ inputs: [] }))).toThrow(/at least one input kind/);
    expect(() => fabric.register(makeDescriptor({ inputs: ['text', 'text'] }))).toThrow(/duplicate input kinds/);
  });

  it('requires a job adapter whenever delivery is job', () => {
    const fabric = new AdapterFabricRegistry();
    expect(() =>
      fabric.register(makeDescriptor({ delivery: 'job', job: null })),
    ).toThrow(/provides no job adapter/);

    fabric.register(makeDescriptor({ delivery: 'job', job: jobAdapter }));
    expect(fabric.resolve({ modality: 'image', delivery: 'job' })).toHaveLength(1);
  });
});
