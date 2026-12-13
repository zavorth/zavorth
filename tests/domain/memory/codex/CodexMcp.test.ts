/**
 * MNEMOS Codex Phase 4 Test Suite: Native MCP Server, NotebookLM Adapter & Agent Meta-Tools
 */

import fs from 'node:fs';
import path from 'node:path';
import os from 'node:os';
import { CodexFacade } from '../../../../src/domain/memory/codex/CodexFacade.js';
import { MnemosMcpServer } from '../../../../src/domain/ecosystem/mcp/native/MnemosMcpServer.js';
import {
  NotebookLmMcpAdapter,
  type INotebookLmRemoteClient,
} from '../../../../src/domain/ecosystem/mcp/notebooklm/NotebookLmMcpAdapter.js';
import {
  CodexQueryTool,
  CodexIngestTool,
  CodexVerifyClaimTool,
  CodexSynthesizeArtifactTool,
  CodexRenderAudioTool,
  registerCodexTools,
} from '../../../../src/domain/memory/codex/tools/index.js';
import { ToolRegistry } from '../../../../src/domain/ecosystem/tools/ToolRegistry.js';
import {
  encodeWavPcm16Mono,
  type IPodcastAudioEngine,
} from '../../../../src/domain/memory/codex/domain/PodcastAudioSynthesizer.js';
import type { PodcastVoiceProfile } from '../../../../src/contracts/codex/CodexStudioContracts.js';

class MockPodcastAudioEngine implements IPodcastAudioEngine {
  public readonly providerId = 'mock_piper_tts';

  public async synthesizeSpeakerLine(text: string, speaker: PodcastVoiceProfile): Promise<Buffer> {
    // The synthesizer validates real container headers and mixes decoded PCM,
    // so the mock satisfies the same contract as a production TTS engine.
    const seed = `${speaker.voiceId}:${text}`;
    const samples = new Int16Array(2205); // 100 ms at 22.05 kHz
    for (let i = 0; i < samples.length; i += 1) {
      const code = seed.charCodeAt(i % seed.length) || 1;
      samples[i] = Math.round(Math.sin((i + code) * 0.05) * 8000);
    }
    return encodeWavPcm16Mono(samples, 22050);
  }
}

describe('MNEMOS Codex Phase 4: MCP Ecosystem & Agent Meta-Tools', () => {
  let tempDir: string;
  let facade: CodexFacade;
  let mcpServer: MnemosMcpServer;

  beforeEach(() => {
    tempDir = fs.mkdtempSync(path.join(os.tmpdir(), 'codex-mcp-phase4-test-'));
    facade = new CodexFacade({
      storageDir: tempDir,
      dbPath: ':memory:',
      audioEngine: new MockPodcastAudioEngine(),
    });
    mcpServer = new MnemosMcpServer(facade);
  });

  afterEach(() => {
    try {
      facade.close();
    } catch {
      // ignore
    }
    try {
      fs.rmSync(tempDir, { recursive: true, force: true });
    } catch {
      // Windows file lock resilience
    }
  });

  describe('MnemosMcpServer (Native JSON-RPC 2.0)', () => {
    it('exposes standard tool definitions for all Codex operations', () => {
      const defs = mcpServer.getToolDefinitions();
      const toolNames = defs.map((d) => d.name);

      expect(toolNames).toContain('codex_list');
      expect(toolNames).toContain('codex_create');
      expect(toolNames).toContain('codex_ingest');
      expect(toolNames).toContain('codex_search');
      expect(toolNames).toContain('codex_verify_claim');
      expect(toolNames).toContain('codex_synthesize');
      expect(defs.length).toBe(6);
    });

    it('creates codex and lists it with source and artifact counts', async () => {
      const createRes = await mcpServer.executeTool('codex_create', {
        title: 'Project Antigravity Vault',
        description: 'Autonomous agent knowledge base',
        scopeMode: 'strict_sources',
        tags: ['agentic', 'mcp'],
      });

      expect(createRes.isError).toBeFalsy();
      const created = JSON.parse(createRes.content[0].text);
      expect(created.id).toBeDefined();
      expect(created.title).toBe('Project Antigravity Vault');

      // Ingest a document
      const ingestRes = await mcpServer.executeTool('codex_ingest', {
        codexId: created.id,
        title: 'Architecture Manifesto',
        content: '# Architecture\n\nZavorth utilizes MNEMOS Codex as its core memory vault.',
      });
      expect(ingestRes.isError).toBeFalsy();

      // List codices
      const listRes = await mcpServer.executeTool('codex_list', {});
      const listData = JSON.parse(listRes.content[0].text);
      expect(listData.count).toBe(1);
      expect(listData.codices[0].id).toBe(created.id);
      expect(listData.codices[0].sourceCount).toBe(1);
    });

    it('executes search, claim verification, and synthesis via tool endpoints', async () => {
      const codex = facade.createCodex({ title: 'Quantum Computing' });
      await facade.ingestDocument({
        codexId: codex.id,
        title: 'Qubits 101',
        content:
          'Quantum computers use qubits. Qubits can exist in superposition. Superposition enables parallel state evaluation.',
      });

      // Search
      const searchRes = await mcpServer.executeTool('codex_search', {
        codexId: codex.id,
        query: 'qubits superposition',
      });
      expect(searchRes.isError).toBeFalsy();
      const searchData = JSON.parse(searchRes.content[0].text);
      expect(searchData.totalMatches).toBeGreaterThan(0);

      // Verify claim
      const verifyRes = await mcpServer.executeTool('codex_verify_claim', {
        codexId: codex.id,
        claimText: 'Qubits can exist in superposition.',
      });
      expect(verifyRes.isError).toBeFalsy();
      const verifyData = JSON.parse(verifyRes.content[0].text);
      expect(verifyData.isGrounded).toBe(true);

      // Synthesize artifact
      const synthRes = await mcpServer.executeTool('codex_synthesize', {
        codexId: codex.id,
        artifactType: 'report',
        title: 'Executive Brief',
      });
      expect(synthRes.isError).toBeFalsy();
      const synthData = JSON.parse(synthRes.content[0].text);
      expect(synthData.title).toBe('Executive Brief');
      expect(synthData.artifactId).toBeDefined();
    });

    it('handles standard JSON-RPC 2.0 requests (tools/list and tools/call)', async () => {
      // tools/list
      const listRpc = await mcpServer.handleJsonRpc({
        jsonrpc: '2.0',
        id: 1,
        method: 'tools/list',
      });
      expect(listRpc.error).toBeUndefined();
      const tools = (listRpc.result as { tools: unknown[] }).tools;
      expect(tools.length).toBe(6);

      // tools/call
      const callRpc = await mcpServer.handleJsonRpc({
        jsonrpc: '2.0',
        id: 2,
        method: 'tools/call',
        params: {
          name: 'codex_list',
          arguments: {},
        },
      });
      expect(callRpc.error).toBeUndefined();
      const content = (callRpc.result as { content: Array<{ text: string }> }).content;
      expect(content[0].text).toContain('"count": 0');

      // Invalid method
      const invalidRpc = await mcpServer.handleJsonRpc({
        jsonrpc: '2.0',
        id: 3,
        method: 'unknown/method',
      });
      expect(invalidRpc.error?.code).toBe(-32601);

      // Invalid protocol version
      const badVersionRpc = await mcpServer.handleJsonRpc({
        jsonrpc: '1.0' as '2.0',
        id: 4,
        method: 'tools/list',
      });
      expect(badVersionRpc.error?.code).toBe(-32600);
    });
  });

  describe('NotebookLmMcpAdapter (Circuit Breaker & Fallback)', () => {
    it('delegates to remote client when configured and operational', async () => {
      const mockRemoteClient: INotebookLmRemoteClient = {
        isConfigured: () => true,
        executeTool: jest.fn().mockResolvedValue({
          content: [{ type: 'text', text: 'Remote Google NotebookLM Response' }],
        }),
      };

      const adapter = new NotebookLmMcpAdapter({
        localServer: mcpServer,
        remoteClient: mockRemoteClient,
      });

      const result = await adapter.executeTool('codex_list', {});
      expect(mockRemoteClient.executeTool).toHaveBeenCalledWith('codex_list', {});
      expect(result.content[0].text).toBe('Remote Google NotebookLM Response');

      const metrics = adapter.getMetrics();
      expect(metrics.remoteRequests).toBe(1);
      expect(metrics.fallbackRequests).toBe(0);
      expect(metrics.circuitState).toBe('CLOSED');
    });

    it('trips circuit breaker after consecutive failures and fails-safe to local MNEMOS Codex', async () => {
      const mockRemoteClient: INotebookLmRemoteClient = {
        isConfigured: () => true,
        executeTool: jest.fn().mockRejectedValue(new Error('Remote Network Timeout (504)')),
      };

      const adapter = new NotebookLmMcpAdapter({
        localServer: mcpServer,
        remoteClient: mockRemoteClient,
        failureThreshold: 2,
        resetTimeoutMs: 500,
        fallbackToLocal: true,
      });

      // 1st failure: falls back to local
      const res1 = await adapter.executeTool('codex_list', {});
      expect(res1.content.some((c) => c.text.includes('fallback'))).toBe(true);

      // 2nd failure: trips circuit
      await adapter.executeTool('codex_list', {});
      expect(adapter.getMetrics().circuitState).toBe('OPEN');
      expect(adapter.getMetrics().consecutiveFailures).toBe(2);

      // 3rd call: circuit is OPEN, directly falls back without calling remote client
      (mockRemoteClient.executeTool as jest.Mock).mockClear();
      const res3 = await adapter.executeTool('codex_list', {});
      expect(mockRemoteClient.executeTool).not.toHaveBeenCalled();
      expect(res3.content.some((c) => c.text.includes('codices'))).toBe(true);

      // Manual circuit reset
      adapter.resetCircuit();
      expect(adapter.getMetrics().circuitState).toBe('CLOSED');
    });
  });

  describe('Agent Meta-Tools', () => {
    let codexId: string;

    beforeEach(async () => {
      const codex = facade.createCodex({ title: 'AI Engineering' });
      codexId = codex.id;
      await facade.ingestDocument({
        codexId,
        title: 'Core Rules',
        content:
          'Zavorth requires 100% English codebases. It enforces strict typing with zero any. All adapters must be pluggable.',
      });
    });

    it('CodexQueryTool searches and returns formatted results', async () => {
      const tool = new CodexQueryTool(facade);
      expect(tool.name).toBe('codex_query');

      const output = await tool.execute({
        codexId,
        query: 'English codebases strict typing',
      });
      const parsed = JSON.parse(output);
      expect(parsed.totalMatches).toBeGreaterThan(0);
      expect(parsed.results[0].snippet).toContain('English');
    });

    it('CodexIngestTool ingests new documents into the vault', async () => {
      const tool = new CodexIngestTool(facade);
      expect(tool.name).toBe('codex_ingest');

      const output = await tool.execute({
        codexId,
        title: 'New Chapter',
        content: 'This is an additional document added via agent meta-tool.',
      });
      const parsed = JSON.parse(output);
      expect(parsed.success).toBe(true);
      expect(parsed.sourceId).toBeDefined();

      const sources = facade.listSources(codexId);
      expect(sources.length).toBe(2);
    });

    it('CodexVerifyClaimTool validates statements against grounded sources', async () => {
      const tool = new CodexVerifyClaimTool(facade);
      expect(tool.name).toBe('codex_verify_claim');

      const validOutput = await tool.execute({
        codexId,
        claimText: 'Zavorth requires 100% English codebases.',
      });
      const validParsed = JSON.parse(validOutput);
      expect(validParsed.isGrounded).toBe(true);
      expect(validParsed.supportedClaimsCount).toBeGreaterThan(0);
    });

    it('CodexSynthesizeArtifactTool generates knowledge artifacts', async () => {
      const tool = new CodexSynthesizeArtifactTool(facade);
      expect(tool.name).toBe('codex_synthesize_artifact');

      const output = await tool.execute({
        codexId,
        artifactType: 'slide_deck',
        title: 'Engineering Guidelines Presentation',
      });
      const parsed = JSON.parse(output);
      expect(parsed.success).toBe(true);
      expect(parsed.artifactType).toBe('slide_deck');
      expect(parsed.content).toContain('marp: true');
    });

    it('CodexRenderAudioTool generates podcast audio overview', async () => {
      const tool = new CodexRenderAudioTool(facade);
      expect(tool.name).toBe('codex_render_audio');

      const output = await tool.execute({
        codexId,
        title: 'Engineering Deep Dive',
      });
      const parsed = JSON.parse(output);
      expect(parsed.success).toBe(true);
      expect(parsed.turnCount).toBeGreaterThan(0);
      expect(parsed.waveformPointsCount).toBe(100);
    });

    it('registerCodexTools registers all 5 meta-tools into ToolRegistry', () => {
      const registry = new ToolRegistry();
      registerCodexTools(registry, facade);

      expect(registry.getTool('codex_query')).toBeDefined();
      expect(registry.getTool('codex_ingest')).toBeDefined();
      expect(registry.getTool('codex_verify_claim')).toBeDefined();
      expect(registry.getTool('codex_synthesize_artifact')).toBeDefined();
      expect(registry.getTool('codex_render_audio')).toBeDefined();
    });
  });
});
