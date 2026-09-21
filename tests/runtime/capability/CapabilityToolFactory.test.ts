import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

import { McpPluginToolsServer } from '../../../src/mcp/McpPluginToolsServer.js';
import { ToolRegistry } from '../../../src/tools/ToolRegistry.js';
import {
  buildPersonalOpsTools,
  PersonalOpsCapabilityTool,
  personalOpsToolName,
  personalOpsToolSecurityDefinition,
  registerPersonalOpsCapabilityTools,
} from '../../../src/tools/PersonalOpsToolFactory.js';
import { ZavorthPersonalOpsRuntimeService } from '../../../src/services/ZavorthPersonalOpsRuntimeService.js';
import { ZavorthRuntimeSecureIntegrationService } from '../../../src/services/ZavorthRuntimeSecureIntegrationService.js';
import { ZavorthRuntimeStateBusService } from '../../../src/services/ZavorthRuntimeStateBusService.js';

class MemorySecureStorage {
  public readonly secrets = new Map<string, string>();

  public writeSecret(name: string, value: string | null | undefined): boolean {
    if (!value) return false;
    this.secrets.set(name, String(value));
    return true;
  }

  public readSecret(name: string): string | null {
    return this.secrets.get(name) || null;
  }
}

class RecordingAdapter {
  public readonly sends: Array<Record<string, unknown>> = [];

  public async sendEmail(input: { payload: Record<string, unknown> }) {
    this.sends.push(input.payload);
    return { messageId: 'sent-from-factory-tool' };
  }
}

function makeRuntimeWithAdapter() {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'zavorth-personal-ops-tool-factory-'));
  const now = () => new Date('2026-06-10T15:00:00.000Z');
  const bus = new ZavorthRuntimeStateBusService({
    stateFilePath: path.join(root, 'runtime-state.json'),
    now,
  });
  const secureStorage = new MemorySecureStorage();
  const secureIntegration = new ZavorthRuntimeSecureIntegrationService({
    runtimeStateBus: bus,
    secureStorage,
    now,
  });
  const adapter = new RecordingAdapter();
  const runtime = new ZavorthPersonalOpsRuntimeService({
    runtimeStateBus: bus,
    secureIntegration,
    adapters: { google: adapter },
    now,
  });
  return { runtime, bus, adapter };
}

describe('PersonalOpsToolFactory', () => {
  it('generates one governed tool per catalog capability', () => {
    const { runtime } = makeRuntimeWithAdapter();
    const tools = buildPersonalOpsTools(() => runtime);

    expect(tools).toHaveLength(20);
    expect(tools.map((tool) => tool.name)).toEqual([
      'personalops_email_read',
      'personalops_email_move',
      'personalops_email_delete',
      'personalops_email_mark_read',
      'personalops_email_mark_unread',
      'personalops_email_flag',
      'personalops_email_unflag',
      'personalops_email_list_folders',
      'personalops_email_create_folder',
      'personalops_email_draft',
      'personalops_email_send',
      'personalops_calendar_read',
      'personalops_calendar_create_event',
      'personalops_calendar_update_event',
      'personalops_calendar_delete_event',
      'personalops_calendar_get_event',
      'personalops_calendar_list_calendars',
      'personalops_task_read',
      'personalops_task_create',
      'personalops_task_update',
    ]);
    for (const tool of tools) {
      expect(tool).toBeInstanceOf(PersonalOpsCapabilityTool);
      expect(tool.parameters.required).toContain('connectorId');
    }
  });

  it('translates capability parameter metadata to tool JSON schema', () => {
    const { runtime } = makeRuntimeWithAdapter();
    const tools = buildPersonalOpsTools(() => runtime);
    const sendTool = tools.find((tool) => tool.name === 'personalops_email_send');

    expect(sendTool).toBeDefined();
    const properties = sendTool!.parameters.properties;
    expect(properties.to).toMatchObject({ type: 'array', items: { type: 'string' } });
    expect(properties.body).toMatchObject({ type: 'string' });
    expect(properties.approved).toMatchObject({ type: 'boolean' });
    expect(sendTool!.parameters.required).toEqual(expect.arrayContaining(['to', 'connectorId']));
    expect(personalOpsToolName('email.send')).toBe('personalops_email_send');
  });

  it('maps capability risk class into a security definition', () => {
    const { runtime } = makeRuntimeWithAdapter();
    const readCap = runtime.listCapabilities().find((capability) => capability.operation === 'email.read')!;
    const sendCap = runtime.listCapabilities().find((capability) => capability.operation === 'email.send')!;
    const draftCap = runtime.listCapabilities().find((capability) => capability.operation === 'email.draft')!;

    expect(personalOpsToolSecurityDefinition(readCap)).toMatchObject({
      defaultRisk: 'review',
      requiresConfirmation: false,
      surface: 'native-tool',
      canExfiltrateData: false,
    });
    expect(personalOpsToolSecurityDefinition(draftCap)).toMatchObject({
      defaultRisk: 'review',
      requiresConfirmation: true,
    });
    expect(personalOpsToolSecurityDefinition(sendCap)).toMatchObject({
      defaultRisk: 'dangerous',
      requiresConfirmation: true,
      canExfiltrateData: true,
      capabilities: expect.arrayContaining(['external-send']),
    });
  });

  it('registers tools with explicit security definitions into a ToolRegistry', () => {
    const { runtime } = makeRuntimeWithAdapter();
    const registry = new ToolRegistry();

    const registered = registerPersonalOpsCapabilityTools(registry, () => runtime);

    expect(registered).toHaveLength(20);
    expect(registry.getTool('personalops_email_send')).toBeDefined();
    const generationBefore = registry.generation;
    registerPersonalOpsCapabilityTools(registry, () => runtime);
    expect(registry.generation).toBeGreaterThan(generationBefore);
    expect(registry.size).toBe(20);
  });

  it('exposes registered personal ops tools through the MCP plugin tools server', async () => {
    const { runtime } = makeRuntimeWithAdapter();
    const registry = new ToolRegistry();
    registerPersonalOpsCapabilityTools(registry, () => runtime);
    const server = new McpPluginToolsServer(registry);

    const listResponse = await server.handleRequest({
      jsonrpc: '2.0',
      id: 1,
      method: 'tools/list',
    });
    const listed = ((listResponse.result as { tools: Array<{ name: string }> }).tools).map(
      (tool) => tool.name,
    );
    expect(listed).toContain('personalops_email_read');
    expect(listed).toContain('personalops_email_send');
    expect(listed).toContain('personalops_calendar_create_event');
    expect(listed).toContain('personalops_task_update');

    const callResponse = await server.handleRequest({
      jsonrpc: '2.0',
      id: 2,
      method: 'tools/call',
      params: {
        name: 'personalops_email_send',
        arguments: { connectorId: 'email:ana-example-com', to: ['bob@example.com'] },
      },
    });
    expect(callResponse.error).toBeUndefined();
  });

  it('executes through the governed runtime flow with preview, approval, and receipt', async () => {
    const { runtime, bus, adapter } = makeRuntimeWithAdapter();
    runtime.connectAccount({
      kind: 'email',
      provider: 'google',
      accountEmail: 'ana@example.com',
      accessToken: 'factory-token',
      approved: true,
      profile: 'personal',
    });

    const [sendTool] = buildPersonalOpsTools(() => runtime).filter(
      (tool) => tool.name === 'personalops_email_send',
    );

    const pendingOutput = JSON.parse(await sendTool.execute({
      connectorId: 'email:ana-example-com',
      to: ['bob@example.com'],
      subject: 'Factory hello',
      body: 'corpo privado do envio',
    }));
    expect(pendingOutput.status).toBe('pending-approval');
    expect(pendingOutput.ok).toBe(false);
    expect(pendingOutput.error).toBe('approval_required');
    expect(adapter.sends).toHaveLength(0);
    expect(JSON.stringify(pendingOutput)).not.toContain('corpo privado do envio');

    const approval = bus.dispatch({
      type: 'sync-command',
      approved: true,
      source: 'personal-ops-tool-factory-test',
      payload: {
        metadata: {
          approvalScope: 'personal-ops',
          operation: 'email.send',
          connectorId: 'email:ana-example-com',
        },
      },
    });

    const appliedOutput = JSON.parse(await sendTool.execute({
      connectorId: 'email:ana-example-com',
      to: ['bob@example.com'],
      subject: 'Factory hello',
      body: 'corpo privado do envio',
      approved: true,
      approvalId: approval.receipt.id,
    }));
    expect(appliedOutput.status).toBe('applied');
    expect(appliedOutput.ok).toBe(true);
    expect(appliedOutput.result).toMatchObject({ messageId: 'sent-from-factory-tool' });
    expect(appliedOutput.approval.approved).toBe(true);
    expect(appliedOutput.receipt.operation).toBe('email.send');
    expect(adapter.sends).toHaveLength(1);
    expect(JSON.stringify(appliedOutput)).not.toContain('corpo privado do envio');
    expect(JSON.stringify(appliedOutput)).not.toContain('factory-token');
  });
});
