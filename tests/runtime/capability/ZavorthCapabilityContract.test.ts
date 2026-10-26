import {
  buildNamespacedCapabilities,
  providerSupportsCapability,
  type ZavorthCapabilityDescriptor,
} from '../../../src/shared/runtime/capability/ZavorthCapabilityContract.js';

describe('ZavorthCapabilityContract', () => {
  it('describes the universal capability surface with namespaced ids', () => {
    const descriptors = buildNamespacedCapabilities('google-mail');
    const ids = descriptors.map((descriptor) => descriptor.id);
    expect(ids).toContain('google-mail.read');
    expect(ids).toContain('google-mail.send');
    expect(ids).toContain('google-mail.create_event');
    expect(ids).toContain('google-mail.read_tasks');
    expect(ids).toContain('google-mail.delete_event');
    for (const descriptor of descriptors) {
      expect(descriptor.provider).toBe('google-mail');
      expect(descriptor.previewPolicy).toBe('redacted-summary');
    }
  });

  it('gates capability execution by provider declaration and method', () => {
    const capability: ZavorthCapabilityDescriptor = buildNamespacedCapabilities('demo')[0];
    const host = { [capability.adapterMethod]: async () => ({}) };
    expect(providerSupportsCapability(host, capability)).toBe(true);

    const declaredEmpty = {
      [capability.adapterMethod]: async () => ({}),
      capabilities: () => [] as readonly ZavorthCapabilityDescriptor[],
    };
    expect(providerSupportsCapability(declaredEmpty, capability)).toBe(false);

    const declaring = {
      [capability.adapterMethod]: async () => ({}),
      capabilities: () => [capability],
    };
    expect(providerSupportsCapability(declaring, capability)).toBe(true);

    const missingMethod = { capabilities: () => [capability] };
    expect(providerSupportsCapability(missingMethod, capability)).toBe(false);
  });

  it('uses provider-namespaced deterministic ids for the same operation across providers', () => {
    const gmailIds = buildNamespacedCapabilities('google-mail').map((d) => d.id);
    const graphIds = buildNamespacedCapabilities('ms-graph').map((d) => d.id);
    expect(gmailIds).not.toEqual(graphIds);
    expect(gmailIds.map((id) => id.split('.')[1])).toEqual(graphIds.map((id) => id.split('.')[1]));
  });
});
