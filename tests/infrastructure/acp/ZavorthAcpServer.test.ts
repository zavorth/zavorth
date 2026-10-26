import { PassThrough } from 'stream';

import { ZavorthAcpServer } from '../../../src/infrastructure/acp/ZavorthAcpServer.js';
import { buildDefaultManifest, ZAVORTH_ACP_SERVER_CONTRACT_VERSION } from '../../../src/infrastructure/acp/AcpServerManifest.js';
import { BaseTool } from '../../../src/domain/ecosystem/tools/BaseTool.js';
import { ToolRegistry } from '../../../src/domain/ecosystem/tools/ToolRegistry.js';
import type { AgentToolSecurityDefinition } from '../../../src/domain/security/AgentSecurityPolicyEngine.js';

class DummyRegistryTool extends BaseTool {
  readonly name = 'registry_only_tool';
  readonly description = 'Registry-only tool for ACP unification.';
  readonly parameters = { type: 'object' as const, properties: { query: { type: 'string', description: 'Query.' } } };
  async execute(args: Record<string, unknown>): Promise<string> {
    return `registry:${String(args.query ?? '')}`;
  }
}

function makeSecurityDef(name: string): AgentToolSecurityDefinition {
  return {
    toolName: name,
    surface: 'native-tool',
    capabilities: ['local-observation'],
    defaultRisk: 'safe',
    requiresConfirmation: false,
    description: 'Test tool.',
  };
}

function createServerPair() {
  const stdin = new PassThrough();
  const stdout = new PassThrough();
  const stderr = new PassThrough();

  const outputLines: string[] = [];
  stdout.on('data', (chunk: Buffer) => {
    const lines = chunk.toString().split('\n').filter(Boolean);
    outputLines.push(...lines);
  });

  const server = new ZavorthAcpServer({ stdin, stdout, stderr });
  return { server, stdin, stdout, stderr, outputLines };
}

function parseResponse(line: string): Record<string, unknown> {
  return JSON.parse(line);
}

describe('ZavorthAcpServer', () => {
  describe('manifest', () => {
    it('should build default manifest', () => {
      const manifest = buildDefaultManifest();
      expect(manifest.contractVersion).toBe(ZAVORTH_ACP_SERVER_CONTRACT_VERSION);
      expect(manifest.serverName).toBe('Zavorth ACP Server');
      expect(manifest.entries).toHaveLength(1);
      expect(manifest.entries[0].tools.length).toBeGreaterThan(0);
    });

    it('should include core tools', () => {
      const manifest = buildDefaultManifest();
      const toolNames = manifest.entries[0].tools.map((t) => t.name);
      expect(toolNames).toContain('Read');
      expect(toolNames).toContain('Write');
      expect(toolNames).toContain('Bash');
      expect(toolNames).toContain('Glob');
      expect(toolNames).toContain('Grep');
    });
  });

  describe('server lifecycle', () => {
    it('should create server with default manifest', () => {
      const { server, stdin } = createServerPair();
      const snapshot = server.getSnapshot();
      expect(snapshot.status).toBe('starting');
      expect(snapshot.serverId).toBe('zavorth-acp');
      server.stop();
      stdin.destroy();
    });

    it('should report tools registered', () => {
      const { server, stdin } = createServerPair();
      const snapshot = server.getSnapshot();
      expect(snapshot.toolsRegistered).toContain('Read');
      expect(snapshot.toolsRegistered).toContain('Bash');
      server.stop();
      stdin.destroy();
    });

    it('should stop cleanly', () => {
      const { server, stdin } = createServerPair();
      server.stop();
      const snapshot = server.getSnapshot();
      expect(snapshot.status).toBe('stopped');
      stdin.destroy();
    });
  });

  describe('JSON-RPC protocol', () => {
    it('should handle initialize', async () => {      const { server, stdin, _stdout, _stderr, outputLines } = createServerPair();

      server.start();
      stdin.write(JSON.stringify({ jsonrpc: '2.0', id: 1, method: 'initialize', params: { clientInfo: { name: 'vscode' } } }) + '\n');

      await new Promise((r) => setTimeout(r, 100));
      server.stop();
      stdin.destroy();

      const initResponse = outputLines.find((line) => {
        try { return (JSON.parse(line) as Record<string, unknown>).id === 1; } catch { return false; }
      });

      expect(initResponse).toBeDefined();
      const parsed = parseResponse(initResponse!);
      const result = parsed.result as Record<string, unknown>;
      expect((result.serverInfo as Record<string, unknown>).name).toBe('Zavorth ACP Server');
    });

    it('should handle tools/list', async () => {
      const { server, stdin, outputLines } = createServerPair();

      server.start();
      stdin.write(JSON.stringify({ jsonrpc: '2.0', id: 1, method: 'tools/list' }) + '\n');

      await new Promise((r) => setTimeout(r, 100));
      server.stop();
      stdin.destroy();

      const toolsResponse = outputLines.find((line) => {
        try { return (JSON.parse(line) as Record<string, unknown>).id === 1; } catch { return false; }
      });

      expect(toolsResponse).toBeDefined();
      const parsed = parseResponse(toolsResponse!);
      const result = parsed.result as Record<string, unknown>;
      expect(Array.isArray(result.tools)).toBe(true);
      expect((result.tools as unknown[]).length).toBeGreaterThan(0);
    });

    it('should handle session/start', async () => {
      const { server, stdin, outputLines } = createServerPair();

      server.start();
      stdin.write(JSON.stringify({ jsonrpc: '2.0', id: 1, method: 'session/start', params: { sessionId: 'test-123', cwd: '/tmp' } }) + '\n');

      await new Promise((r) => setTimeout(r, 100));
      server.stop();
      stdin.destroy();

      const sessionResponse = outputLines.find((line) => {
        try { return (JSON.parse(line) as Record<string, unknown>).id === 1; } catch { return false; }
      });

      expect(sessionResponse).toBeDefined();
      const parsed = parseResponse(sessionResponse!);
      expect((parsed.result as Record<string, unknown>).sessionId).toBe('test-123');
      expect((parsed.result as Record<string, unknown>).status).toBe('started');
    });

    it('should handle ping', async () => {
      const { server, stdin, outputLines } = createServerPair();

      server.start();
      stdin.write(JSON.stringify({ jsonrpc: '2.0', id: 1, method: 'ping' }) + '\n');

      await new Promise((r) => setTimeout(r, 100));
      server.stop();
      stdin.destroy();

      const pingResponse = outputLines.find((line) => {
        try { return (JSON.parse(line) as Record<string, unknown>).id === 1; } catch { return false; }
      });

      expect(pingResponse).toBeDefined();
      expect((parseResponse(pingResponse!).result as Record<string, unknown>).pong).toBe(true);
    });

    it('should return error for unknown method', async () => {
      const { server, stdin, outputLines } = createServerPair();

      server.start();
      stdin.write(JSON.stringify({ jsonrpc: '2.0', id: 1, method: 'unknown/method' }) + '\n');

      await new Promise((r) => setTimeout(r, 100));
      server.stop();
      stdin.destroy();

      const errorResponse = outputLines.find((line) => {
        try { return (JSON.parse(line) as Record<string, unknown>).id === 1; } catch { return false; }
      });

      expect(errorResponse).toBeDefined();
      expect(parseResponse(errorResponse!).error).toBeDefined();
    });

    it('should handle message/send in active session', async () => {
      const { server, stdin, outputLines } = createServerPair();

      server.start();
      stdin.write(JSON.stringify({ jsonrpc: '2.0', id: 1, method: 'session/start', params: { sessionId: 'msg-test' } }) + '\n');
      stdin.write(JSON.stringify({ jsonrpc: '2.0', id: 2, method: 'message/send', params: { sessionId: 'msg-test', content: 'hello' } }) + '\n');

      await new Promise((r) => setTimeout(r, 200));
      server.stop();
      stdin.destroy();

      const msgResponse = outputLines.find((line) => {
        try { return (JSON.parse(line) as Record<string, unknown>).id === 2; } catch { return false; }
      });

      expect(msgResponse).toBeDefined();
      const parsed = parseResponse(msgResponse!);
      expect((parsed.result as Record<string, unknown>).status).toBe('completed');
    });

    it('should report snapshot correctly', () => {
      const { server, stdin } = createServerPair();
      const snapshot = server.getSnapshot();
      expect(snapshot.contractVersion).toBe(ZAVORTH_ACP_SERVER_CONTRACT_VERSION);
      expect(snapshot.toolsRegistered.length).toBeGreaterThan(0);
      expect(snapshot.capabilities.length).toBeGreaterThan(0);
      server.stop();
      stdin.destroy();
    });

    it('should merge ToolRegistry tools into tools/list and route them through the executor', async () => {
      const stdin = new PassThrough();
      const stdout = new PassThrough();
      const stderr = new PassThrough();
      const outputLines: string[] = [];
      stdout.on('data', (chunk: Buffer) => {
        outputLines.push(...chunk.toString().split('\n').filter(Boolean));
      });

      const registry = new ToolRegistry();
      registry.register(new DummyRegistryTool(), makeSecurityDef('registry_only_tool'));

      const executed: Array<{ name: string; args: Record<string, unknown> }> = [];
      const toolExecutor = {
        executeTool: async (name: string, args: unknown) => {
          executed.push({ name, args: args as Record<string, unknown> });
          return 'executed-via-registry';
        },
      };

      const server = new ZavorthAcpServer({ stdin, stdout, stderr, toolRegistry: registry, toolExecutor });
      server.start();

      stdin.write(JSON.stringify({ jsonrpc: '2.0', id: 1, method: 'tools/list' }) + '\n');
      stdin.write(JSON.stringify({ jsonrpc: '2.0', id: 2, method: 'session/start', params: { sessionId: 'reg-session' } }) + '\n');
      stdin.write(JSON.stringify({ jsonrpc: '2.0', id: 3, method: 'tools/call', params: { name: 'registry_only_tool', arguments: { query: 'hello' } } }) + '\n');

      await new Promise((r) => setTimeout(r, 200));
      server.stop();
      stdin.destroy();

      const listResponse = outputLines.find((line) => {
        try { return (JSON.parse(line) as Record<string, unknown>).id === 1; } catch { return false; }
      });
      expect(listResponse).toBeDefined();
      const tools = ((JSON.parse(listResponse!).result as { tools: Array<{ name: string; requiresApproval?: boolean }> }).tools);
      const names = tools.map((tool) => tool.name);
      expect(names).toContain('Read');
      expect(names).toContain('registry_only_tool');
      expect(tools.find((tool) => tool.name === 'registry_only_tool')?.requiresApproval).toBe(false);

      const callResponse = outputLines.find((line) => {
        try { return (JSON.parse(line) as Record<string, unknown>).id === 3; } catch { return false; }
      });
      expect(callResponse).toBeDefined();
      const result = (JSON.parse(callResponse!).result as { content: Array<{ text: string }> });
      expect(result.content[0].text).toBe('executed-via-registry');
      expect(executed).toEqual([{ name: 'registry_only_tool', args: { query: 'hello' } }]);

      const snapshot = server.getSnapshot();
      expect(snapshot.toolsRegistered).toContain('registry_only_tool');
    });
  });
});
