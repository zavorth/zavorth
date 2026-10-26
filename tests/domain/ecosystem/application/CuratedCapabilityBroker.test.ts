import { CuratedCapabilityBroker } from '../../../../src/domain/ecosystem/application/CuratedCapabilityBroker.js';
import { capabilityRuntimeRegistry } from '../../../../src/shared/runtime/capability/ZavorthCapabilityRuntimeRegistry.js';
import { ZavorthCapabilityRuntime } from '../../../../src/shared/runtime/capability/ZavorthCapabilityRuntime.js';
import { buildCapabilityTools } from '../../../../src/domain/ecosystem/tools/CapabilityToolFactory.js';

describe('CuratedCapabilityBroker (F25.5)', () => {
  it('registers a curated plugin entry as a capability provider in the global runtime', () => {
    capabilityRuntimeRegistry.set(
      new ZavorthCapabilityRuntime({ providers: {} }),
    );

    const broker = new CuratedCapabilityBroker();
    const registration = broker.registerCuratedEntry({
      id: 'github-copilot',
      name: 'GitHub Copilot',
      summary: 'GitHub control plane bridge.',
      curated: true,
      signed: true,
      source: 'bundled://github-copilot',
      version: '1.0.0',
      permissions: ['network.external'],
    });

    expect(registration.namespace).toBe('github-copilot');
    expect(registration.capabilityCount).toBeGreaterThan(10);

    const runtime = capabilityRuntimeRegistry.get();
    const capabilities = runtime.listCapabilities();
    expect(capabilities.some((descriptor) => descriptor.id.startsWith('github-copilot.'))).toBe(true);
  });

  it('exposes the whole capability namespace as governed tools on the ToolRegistry', () => {
    const broker = new CuratedCapabilityBroker();
    const registration = broker.registerCuratedEntry({
      id: 'web-search-tool',
      name: 'Web Search Tool',
      summary: 'Search the web.',
      curated: true,
      signed: true,
      source: 'bundled://web-search-tool',
      version: '1.0.0',
      permissions: ['network.external'],
    });

    expect(registration.namespace).toBe('web-search-tool');

    const runtime = capabilityRuntimeRegistry.get();
    const namespaceDescriptors = runtime.listCapabilities().filter(
      (descriptor) => descriptor.provider === 'web-search-tool',
    );
    expect(namespaceDescriptors.length).toBeGreaterThan(10);

    const runtimeShim = {
      execute: async () => ({
        ok: true,
        status: 'applied',
        error: null,
        approval: { required: true as const, approved: true, approvalId: 'approval-1' },
        preview: { previewId: 'preview-1', reason: 'preview' },
        receipt: { id: 'receipt-1' },
        result: {},
      }),
    };
    const tools = buildCapabilityTools(runtimeShim, namespaceDescriptors);
    expect(tools.length).toBe(namespaceDescriptors.length);
    for (const tool of tools) {
      expect(tool.parameters.required).toContain('connectionId');
      expect(tool.name.startsWith('cap_web_search_tool_')).toBe(true);
    }
  });
});
