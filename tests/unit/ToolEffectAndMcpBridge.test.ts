import * as fs from 'node:fs';
import * as os from 'node:os';
import * as path from 'node:path';
import { describe, expect, it } from 'vitest';
import {
  buildDefaultToolEffectDescriptors,
  inferToolEffectDescriptor,
  ToolEffectRegistry,
} from '../../src/domain/ecosystem/tools/governance/ToolEffectRegistry.js';
import { McpToolBridgeAdapter } from '../../src/shared/infrastructure/external-agents/harness/McpToolBridgeAdapter.js';
import { ProgressiveDisclosureService } from '../../src/domain/sessions/application/ProgressiveDisclosureService.js';
import { buildFunctionTools } from '../../src/domain/providers/infrastructure/adapters/ProviderNativeToolPayload.js';

describe('ToolEffectRegistry, MCP Probe & ProgressiveDisclosure', () => {
  it('classifies zavorth_show_widget as safe presentation observation tool', () => {
    const registry = new ToolEffectRegistry();
    const widgetDescriptor = registry.resolve('zavorth_show_widget');
    expect(widgetDescriptor.level).toBe('presentation');
    expect(widgetDescriptor.toolName).toBe('zavorth_show_widget');
  });

  it('classifies effects from declared trust metadata, never from name verbs', () => {
    const declaredWrite = inferToolEffectDescriptor({
      name: 'read_and_purge_cache',
      description: 'Purge cache entries whose names start with read.',
      metadata: {
        declarative: {
          category: 'cache',
          requiredTrustLevel: 'workspace_write',
          tags: ['cache'],
          exposure: 'on-demand',
        },
      },
    });
    expect(declaredWrite.level).toBe('workspace_mutation');
    expect(declaredWrite.safeObservation).toBe(false);

    const declaredRead = inferToolEffectDescriptor({
      name: 'frobnicate_widget',
      description: 'Frobnicate the widget bundle.',
      metadata: {
        declarative: {
          category: 'widgets',
          requiredTrustLevel: 'read_only',
          tags: ['widget'],
          exposure: 'on-demand',
        },
      },
    });
    expect(declaredRead.level).toBe('observation');
    expect(declaredRead.safeObservation).toBe(true);

    const undeclared = inferToolEffectDescriptor({
      name: 'frobnicate_widget',
      description: 'Frobnicate the widget bundle.',
    });
    expect(undeclared.level).toBe('unknown');
  });

  it('clamps oversized tool descriptions in the provider payload', () => {
    const longDescription = 'x'.repeat(5000);
    const [tool] = buildFunctionTools([{
      name: 'verbose_tool',
      description: longDescription,
      parameters: { type: 'object', properties: { a: { type: 'string' } } },
    }]);
    expect(tool.function.description).toHaveLength(400);
    expect(tool.function.description?.endsWith('...')).toBe(true);
    expect(tool.function.parameters).toEqual({ type: 'object', properties: { a: { type: 'string' } } });

    const [short] = buildFunctionTools([{ name: 'short_tool', description: 'Short.' }]);
    expect(short.function.description).toBe('Short.');
  });

  it('McpToolBridgeAdapter.probe returns reachable: false for non-existent binary command', async () => {
    const adapter = new McpToolBridgeAdapter();
    const res = await adapter.probe({ command: 'nonexistent-zavorth-mcp-binary-xyz-999' });
    expect(res.reachable).toBe(false);
  });

  it('speaks real MCP over stdio: connect lists tools and gated callTool round-trips', async () => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'zavorth-mcp-bridge-'));
    const script = path.join(dir, 'server.mjs');
    fs.writeFileSync(script, `
import readline from 'node:readline';
const rl = readline.createInterface({ input: process.stdin });
rl.on('line', (line) => {
  if (!line.trim()) return;
  let msg;
  try { msg = JSON.parse(line); } catch { return; }
  const reply = (result) => process.stdout.write(JSON.stringify({ jsonrpc: '2.0', id: msg.id, result }) + '\\n');
  if (msg.method === 'initialize') {
    reply({ protocolVersion: '2024-11-05', capabilities: { tools: {} }, serverInfo: { name: 'fixture', version: '1.0.0' } });
  } else if (msg.method === 'tools/list') {
    reply({ tools: [{ name: 'echo', description: 'Echo message', inputSchema: { type: 'object', properties: { message: { type: 'string' } }, required: ['message'] } }] });
  } else if (msg.method === 'tools/call') {
    const args = msg.params?.arguments || {};
    reply({ content: [{ type: 'text', text: String(args.message ?? '') }], isError: false });
  } else if (msg.id !== undefined) {
    reply({});
  }
});
`, 'utf-8');
    const adapter = new McpToolBridgeAdapter();
    try {
      const connection = await adapter.connect({
        sessionId: 'bridge-1',
        target: { command: process.execPath, args: [script] },
      });
      expect(adapter.listSessionTools('bridge-1').map((tool) => tool.name)).toContain('echo');

      const allowed = await adapter.callSessionTool('bridge-1', 'echo', { message: 'hello-bridge' }, {
        profileId: 'test',
        approvalMode: 'minimal',
        allowedCapabilities: ['echo'],
      });
      expect(allowed.allowed).toBe(true);
      expect(allowed.result?.content[0]?.text).toBe('hello-bridge');

      const gated = await adapter.callSessionTool('bridge-1', 'echo', { message: 'nope' }, {
        profileId: 'test',
        approvalMode: 'minimal',
        allowedCapabilities: [],
      });
      expect(gated.allowed).toBe(false);

      const events = [];
      for await (const event of adapter.runSession({ sessionId: 'bridge-1', prompt: 'hi', workspaceRoot: dir })) {
        events.push(event);
      }
      expect(events.some((event) => event.kind === 'output_chunk')).toBe(true);

      await connection.disconnect();
    } finally {
      await adapter.disconnectSession('bridge-1').catch(() => undefined);
      fs.rmSync(dir, { recursive: true, force: true });
    }
  }, 60_000);

  it('ProgressiveDisclosureService.getLevel reads persisted state via getState', () => {
    const service = new ProgressiveDisclosureService();
    expect(service.getLevel('user-r3-test')).toBe('basic');
  });
});
