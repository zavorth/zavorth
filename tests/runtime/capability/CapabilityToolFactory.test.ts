import { ToolRegistry } from '../../../src/domain/ecosystem/tools/ToolRegistry.js';
import { McpPluginToolsServer } from '../../../src/domain/ecosystem/mcp/McpPluginToolsServer.js';
import {
  buildCapabilityTools,
  CapabilityGatewayTool,
  capabilityToolName,
  capabilityToolSecurityDefinition,
  registerCapabilityTools,
} from '../../../src/domain/ecosystem/tools/CapabilityToolFactory.js';
import { buildNamespacedCapabilities } from '../../../src/shared/runtime/capability/ZavorthCapabilityContract.js';

describe('CapabilityToolFactory', () => {
  it('generates one governed tool per capability descriptor', () => {
    const descriptors = buildNamespacedCapabilities('google-mail');
    const runtime = {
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
    const tools = buildCapabilityTools(runtime, descriptors);

    expect(tools).toHaveLength(descriptors.length);
    expect(tools.map((tool) => tool.name)).toContain('cap_google_mail_send');
    expect(tools.map((tool) => tool.name)).toContain('cap_google_mail_read');
    for (const tool of tools) {
      expect(tool).toBeInstanceOf(CapabilityGatewayTool);
      expect(tool.parameters.required).toContain('connectionId');
    }
  });

  it('maps risk classes into security definitions', () => {
    const descriptors = buildNamespacedCapabilities('google-mail');
    const byName = new Map(descriptors.map((descriptor) => [descriptor.adapterMethod, descriptor]));
    const readCap = byName.get('readEmail');
    const sendCap = byName.get('sendEmail');
    expect(readCap).toBeDefined();
    expect(sendCap).toBeDefined();
    expect(capabilityToolSecurityDefinition(readCap!)).toMatchObject({
      defaultRisk: 'review',
      requiresConfirmation: false,
      surface: 'native-tool',
      canExfiltrateData: false,
    });
    expect(capabilityToolSecurityDefinition(sendCap!)).toMatchObject({
      defaultRisk: 'dangerous',
      requiresConfirmation: true,
      canExfiltrateData: true,
    });
  });

  it('registers tools with explicit security definitions into a ToolRegistry', () => {
    const registry = new ToolRegistry();
    const runtime = {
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
    const registered = registerCapabilityTools(registry, runtime, buildNamespacedCapabilities('google-mail'));

    expect(registered).toHaveLength(20);
    expect(registry.getTool('cap_google_mail_send')).toBeDefined();
    expect(registry.size).toBe(20);
  });

  it('exposes registered capability tools through the MCP plugin tools server', async () => {
    const registry = new ToolRegistry();
    const runtime = {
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
    const descriptors = buildNamespacedCapabilities('google-mail');
    registerCapabilityTools(registry, runtime, descriptors);
    const server = new McpPluginToolsServer(registry);

    const listResponse = await server.handleRequest({
      jsonrpc: '2.0',
      id: 1,
      method: 'tools/list',
    });

    const tools = (listResponse.result as { tools: Array<{ name: string }> }).tools;
    const names = tools.map((tool) => tool.name);
    expect(names).toContain('cap_google_mail_send');
    expect(names).toContain('cap_google_mail_read');
    expect(names).toContain('cap_google_mail_create_event');
  });

  it('routes execution through the capability runtime contract', async () => {
    const runtime = {
      execute: jest.fn(async (input: { capabilityId: string; connectionId: string }) => ({
        ok: true,
        status: 'applied',
        error: null,
        approval: { required: true as const, approved: true, approvalId: 'approval-1' },
        preview: { previewId: 'preview-1', reason: 'preview' },
        receipt: { id: 'receipt-1', capabilityId: input.capabilityId },
        result: { messageId: 'msg-1' },
      })),
    };
    const [tool] = buildCapabilityTools(runtime, buildNamespacedCapabilities('google-mail').filter((cap) => cap.adapterMethod === 'sendEmail'));

    const output = JSON.parse(await tool.execute({
      connectionId: 'google-mail:ana-example-com',
      to: ['bob@example.com'],
      subject: 'Hello',
      approved: true,
      approvalId: 'approval-1',
    }));

    expect(runtime.execute).toHaveBeenCalledWith(
      expect.objectContaining({
        capabilityId: 'google-mail.send',
        connectionId: 'google-mail:ana-example-com',
      }),
    );
    expect(output.capabilityId).toBe('google-mail.send');
    expect(output.ok).toBe(true);
  });
});
