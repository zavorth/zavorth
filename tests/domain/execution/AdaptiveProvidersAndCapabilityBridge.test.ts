import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { jest } from '@jest/globals';
import {
  resolveEffectiveModelProfile,
  planTurnTokenEconomy,
  composeBudgetedSystemPrompt,
} from '../../../src/domain/execution/infrastructure/agent/flows/TurnTokenEconomy.js';
import { OllamaAdapter } from '../../../src/domain/providers/infrastructure/adapters/OllamaAdapter.js';
import {
  sanitizeSpillText,
  truncateAndSpillToolOutput,
  cleanupExpiredSpills,
} from '../../../src/domain/execution/infrastructure/tools/ToolOutputSpillService.js';
import { ToolManifestCatalog } from '../../../src/domain/ecosystem/tools/ToolManifestCatalog.js';
import {
  deduplicateTurn1Tools,
  createCapabilityBridgeTools,
  validateArgumentsAgainstSchema,
} from '../../../src/domain/ecosystem/tools/CapabilityBridgeToolset.js';
import { SandboxedExecuteCodeTool } from '../../../src/domain/execution/infrastructure/tools/SandboxedExecuteCodeTool.js';
import { LocalExecutionEnvironment } from '../../../src/domain/execution/infrastructure/environment/LocalExecutionEnvironment.js';
import type { ToolDefinition } from '../../../src/domain/providers/domain/ports/ILanguageModelProvider.js';

describe('Adaptive providers, token economy, spill service, capability bridge, and execute_code', () => {
  const tempDirs: string[] = [];

  afterAll(() => {
    for (const dir of tempDirs) {
      fs.rmSync(dir, { recursive: true, force: true });
    }
  });

  function makeTempDir(prefix: string): string {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), prefix));
    tempDirs.push(dir);
    return dir;
  }

  describe('TurnTokenEconomy adaptive profiles & inviolable prompt sections', () => {
    test('resolves standard (>= 32K) and compact_local (<= 16K) budgets accurately', () => {
      const standard = resolveEffectiveModelProfile({ contextWindowTokens: 128_000 });
      expect(standard.tier).toBe('standard');
      expect(standard.maxPromptTokens).toBe(2_500);
      expect(standard.maxToolSchemaTokens).toBe(4_000);
      expect(standard.maxTurn1InputTokens).toBe(7_500);

      const compact = resolveEffectiveModelProfile({ contextWindowTokens: 8_192 });
      expect(compact.tier).toBe('compact_local');
      expect(compact.maxPromptTokens).toBe(900);
      expect(compact.maxToolSchemaTokens).toBe(1_600);
      expect(compact.maxTurn1InputTokens).toBe(2_800);

      const plan = planTurnTokenEconomy({
        modelProfile: compact,
      });
      expect(plan.promptContextChars).toBe(900 * 4);
      expect(plan.toolSchemaChars).toBe(1_600 * 4);
    });

    test('never prunes inviolable system prompt sections while pruning optional filler', () => {
      const compact = resolveEffectiveModelProfile({ contextWindowTokens: 8_192 });
      const composed = composeBudgetedSystemPrompt(
        [
          { id: 'identity_core', content: 'CORE_IDENTITY_BLOCK' },
          { id: 'execution_mode', content: 'MODE_WORKSPACE_AUTO' },
          { id: 'untrusted_firewall', content: 'UNTRUSTED_FIREWALL_RULE' },
          { id: 'bridge_contract', content: 'BRIDGE_CONTRACT_RULES' },
          { id: 'memory_snapshot', content: 'MEMORY_SNAPSHOT_DATA' },
          { id: 'prism_grammar', content: 'X'.repeat(12_000) },
        ],
        compact,
      );

      expect(composed.prompt).toContain('CORE_IDENTITY_BLOCK');
      expect(composed.prompt).toContain('MODE_WORKSPACE_AUTO');
      expect(composed.prompt).toContain('UNTRUSTED_FIREWALL_RULE');
      expect(composed.prompt).toContain('BRIDGE_CONTRACT_RULES');
      expect(composed.prompt).toContain('MEMORY_SNAPSHOT_DATA');
      expect(composed.droppedIds).toContain('prism_grammar');
      expect(composed.estimatedTokens).toBeLessThanOrEqual(compact.maxPromptTokens);
    });
  });

  describe('OllamaAdapter wire payload correctness', () => {
    test('maps options.num_predict, options.num_ctx, images, tool_calls, and think: true without max_num_predictions', async () => {
      const capturedBodies: Array<Record<string, unknown>> = [];
      const originalFetch = globalThis.fetch;
      const mockFetch = jest.fn(async (_url: unknown, init?: { body?: string }) => {
        if (init?.body) {
          capturedBodies.push(JSON.parse(init.body) as Record<string, unknown>);
        }
        return {
          ok: true,
          status: 200,
          json: async () => ({
            message: { role: 'assistant', content: 'OK' },
            eval_count: 5,
            prompt_eval_count: 10,
          }),
        } as unknown as Response;
      });
      globalThis.fetch = mockFetch as unknown as typeof fetch;

      const prevAllowPrivate = process.env.ALLOW_PRIVATE_EGRESS_TARGETS;
      process.env.ALLOW_PRIVATE_EGRESS_TARGETS = 'true';
      try {
        const adapter = new OllamaAdapter();

        await adapter.chat(
          {
            providerId: 'ollama',
            baseUrl: 'http://127.0.0.1:11434',
            defaultModel: 'qwen3:8b',
            extra: { num_ctx: 16_384 },
          },
          [
            {
              role: 'user',
              content: 'Inspect this image',
              inlineData: [{ data: 'BASE64_IMG_DATA', mimeType: 'image/png' }],
            } as unknown as import('../../../src/domain/providers/domain/ports/ILanguageModelProvider.js').ChatMessage,
            {
              role: 'assistant',
              content: '',
              toolCalls: [{ function: { name: 'workspace.read', arguments: { path: 'README.md' } } }],
            } as unknown as import('../../../src/domain/providers/domain/ports/ILanguageModelProvider.js').ChatMessage,
          ],
          undefined,
          {
            temperature: 0.2,
            maxTokens: 512,
            reasoningEffort: 'high',
          } as unknown as import('../../../src/domain/providers/domain/ports/ILanguageModelProvider.js').ProviderChatOptions,
        );

        expect(capturedBodies).toHaveLength(1);
        const body = capturedBodies[0]!;
        expect(body.max_num_predictions).toBeUndefined();
        expect(body.think).toBe(true);

        const options = body.options as Record<string, unknown>;
        expect(options.num_predict).toBe(512);
        expect(options.num_ctx).toBe(16_384);
        expect(options.temperature).toBe(0.2);

        const messages = body.messages as Array<Record<string, unknown>>;
        expect(messages[0]?.images).toEqual(['BASE64_IMG_DATA']);
        expect(messages[1]?.tool_calls).toEqual([
          { function: { name: 'workspace.read', arguments: { path: 'README.md' } } },
        ]);
      } finally {
        globalThis.fetch = originalFetch;
        if (prevAllowPrivate === undefined) {
          delete process.env.ALLOW_PRIVATE_EGRESS_TARGETS;
        } else {
          process.env.ALLOW_PRIVATE_EGRESS_TARGETS = prevAllowPrivate;
        }
      }
    });
  });

  describe('ToolOutputSpillService truncation, redaction & TTL cleanup', () => {
    test('redacts ANSI and secrets, truncates 40%/60%, writes spill file, and cleans up expired spills', () => {
      const spillDir = makeTempDir('zavorth-spill-');
      const secretSample = '\u001b[31mError\u001b[0m Bearer secret_token_1234567890 sk-abcdefghijklmnopqrstuvwx';
      const cleaned = sanitizeSpillText(secretSample);
      expect(cleaned).not.toContain('\u001b[');
      expect(cleaned).not.toContain('secret_token_1234567890');
      expect(cleaned).not.toContain('sk-abcdefghijklmnopqrstuvwx');
      expect(cleaned).toContain('[REDACTED_SECRET]');

      const huge = `HEAD_MARKER_${'A'.repeat(4_000)}_MID_sk-123456789012345678901234_${'Z'.repeat(4_000)}_TAIL_MARKER`;
      const result = truncateAndSpillToolOutput(huge, { maxBytes: 1_000, spillDir });
      expect(result.truncated).toBe(true);
      expect(result.spillPath).toBeDefined();
      expect(result.content).toContain('HEAD_MARKER_');
      expect(result.content).toContain('_TAIL_MARKER');
      expect(result.content).toContain('stdout_spill_path:');

      const spilledContent = fs.readFileSync(result.spillPath!, 'utf8');
      expect(spilledContent).not.toContain('sk-123456789012345678901234');
      expect(spilledContent).toContain('[REDACTED_SECRET]');

      const oldTime = new Date(Date.now() - 48 * 60 * 60 * 1000);
      fs.utimesSync(result.spillPath!, oldTime, oldTime);
      const removed = cleanupExpiredSpills(spillDir, 24 * 60 * 60 * 1000);
      expect(removed).toBe(1);
      expect(fs.existsSync(result.spillPath!)).toBe(false);
    });
  });

  describe('CapabilityBridgeToolset deduplication, BM25 discovery, and schema-validated dispatch', () => {
    const sampleTools: ToolDefinition[] = [
      { name: 'workspace.read', description: 'Read file', parameters: { type: 'object', properties: {} } },
      { name: 'read_file', description: 'Legacy read', parameters: { type: 'object', properties: {} } },
      { name: 'workspace.write', description: 'Write file', parameters: { type: 'object', properties: {} } },
      { name: 'create_file', description: 'Legacy create', parameters: { type: 'object', properties: {} } },
      { name: 'zavorth_show_widget', description: 'Show widget', parameters: { type: 'object', properties: {} } },
      { name: 'avatar_set', description: 'Avatar', parameters: { type: 'object', properties: {} } },
    ];

    test('deduplicates canonical aliases and hides CLI UI tools on cli/headless surfaces', () => {
      const cliTools = deduplicateTurn1Tools(sampleTools, 'cli').map((t) => t.name);
      expect(cliTools).toEqual(['workspace.read', 'workspace.write']);

      const desktopTools = deduplicateTurn1Tools(sampleTools, 'desktop').map((t) => t.name);
      expect(desktopTools).toEqual(['workspace.read', 'workspace.write', 'zavorth_show_widget', 'avatar_set']);
    });

    test('validates JSON schema with nullable: true and fail-open on external $ref', () => {
      const schema: ToolDefinition['parameters'] = {
        type: 'object',
        properties: {
          title: { type: 'string' },
          count: { type: 'integer', nullable: true },
          mode: { type: 'string', enum: ['fast', 'deep'] },
          externalSpec: { $ref: 'https://example.com/schema.json#/defs/Spec' } as unknown as {
            type: string;
          },
        },
        required: ['title'],
      };

      expect(
        validateArgumentsAgainstSchema(schema, {
          title: 'Report',
          count: null,
          mode: 'fast',
          externalSpec: { arbitrary: 123 },
        }),
      ).toEqual([]);

      const badIssues = validateArgumentsAgainstSchema(schema, {
        count: 'not-an-int',
        mode: 'invalid',
      });
      expect(badIssues.map((i) => i.field)).toEqual(['title', 'count', 'mode']);
    });

    test('supports search (positive + negative queries), describe, invoke allowlist, and max 2 schema retries', async () => {
      const catalog = new ToolManifestCatalog();
      catalog.registerManifest({
        name: 'pdf_extract',
        description: 'Extract text and tables from PDF documents',
        category: 'documents',
        tags: ['pdf', 'document', 'extract', 'table'],
        effectClass: 'read_local',
        parameters: {
          type: 'object',
          properties: {
            path: { type: 'string', description: 'PDF file path' },
          },
          required: ['path'],
        },
      });
      catalog.registerManifest({
        name: 'calendar_create_event',
        description: 'Create a calendar meeting event with attendees',
        category: 'calendar',
        tags: ['calendar', 'schedule', 'event'],
        effectClass: 'network_egress',
        parameters: {
          type: 'object',
          properties: {
            title: { type: 'string' },
          },
          required: ['title'],
        },
      });

      const dispatched: Array<{ name: string; args: Record<string, unknown> }> = [];
      const [searchTool, describeTool, invokeTool] = createCapabilityBridgeTools({
        catalog,
        allowedTools: ['pdf_extract'],
        dispatchInnerTool: async (name, args) => {
          dispatched.push({ name, args });
          return JSON.stringify({ ok: true, extracted: args.path });
        },
      });

      const posResult = JSON.parse(await searchTool!.execute({ query: 'extract pdf document' })) as {
        matches: Array<{ name: string }>;
      };
      expect(posResult.matches[0]?.name).toBe('pdf_extract');

      const negResult = JSON.parse(
        await searchTool!.execute({ query: 'quantum blockchain teleportation' }),
      ) as { matches: unknown[] };
      expect(negResult.matches).toEqual([]);

      const descResult = JSON.parse(await describeTool!.execute({ name: 'pdf_extract' })) as {
        ok: boolean;
        parameters: { required: string[] };
      };
      expect(descResult.ok).toBe(true);
      expect(descResult.parameters.required).toEqual(['path']);

      const denied = JSON.parse(
        await invokeTool!.execute({ name: 'calendar_create_event', arguments: { title: 'Sync' } }),
      ) as { ok: boolean; code: string };
      expect(denied.ok).toBe(false);
      expect(denied.code).toBe('PERSONA_CAPABILITY_DENIED');

      const err1 = JSON.parse(await invokeTool!.execute({ name: 'pdf_extract', arguments: {} })) as {
        code: string;
        attempt: number;
      };
      expect(err1.code).toBe('SCHEMA_VALIDATION_ERROR');
      expect(err1.attempt).toBe(1);

      const err2 = JSON.parse(await invokeTool!.execute({ name: 'pdf_extract', arguments: {} })) as {
        code: string;
        attempt: number;
      };
      expect(err2.code).toBe('SCHEMA_VALIDATION_ERROR');
      expect(err2.attempt).toBe(2);

      const err3 = JSON.parse(await invokeTool!.execute({ name: 'pdf_extract', arguments: {} })) as {
        code: string;
      };
      expect(err3.code).toBe('SCHEMA_RETRY_LIMIT_EXCEEDED');

      // Reset via a fresh invoke instance and verify happy-path dispatch
      const [, , freshInvoke] = createCapabilityBridgeTools({
        catalog,
        allowedTools: ['pdf_extract'],
        dispatchInnerTool: async (name, args) => {
          dispatched.push({ name, args });
          return JSON.stringify({ ok: true, extracted: args.path });
        },
      });
      const ok = JSON.parse(
        await freshInvoke!.execute({ name: 'pdf_extract', arguments: { path: 'invoice.pdf' } }),
      ) as { ok: boolean; extracted: string };
      expect(ok).toEqual({ ok: true, extracted: 'invoice.pdf' });
      expect(dispatched).toHaveLength(1);
    });
  });

  describe('SandboxedExecuteCodeTool', () => {
    test('executes isolated JavaScript via IExecutionEnvironment.process.execArgv and redacts secrets', async () => {
      const workspace = makeTempDir('zavorth-exec-ws-');
      const spillDir = makeTempDir('zavorth-exec-spill-');
      const env = new LocalExecutionEnvironment(workspace);
      const tool = new SandboxedExecuteCodeTool({ environment: env, spillDir });

      const raw = await tool.execute({
        language: 'javascript',
        code: 'process.stdout.write(JSON.stringify({ sum: 21 + 21, secret: "sk-123456789012345678901234" }));',
      });
      const parsed = JSON.parse(raw) as {
        ok: boolean;
        exitCode: number;
        stdout: string;
      };

      expect(parsed.ok).toBe(true);
      expect(parsed.exitCode).toBe(0);
      expect(parsed.stdout).toContain('"sum":42');
      expect(parsed.stdout).toContain('[REDACTED_SECRET]');
      expect(parsed.stdout).not.toContain('sk-123456789012345678901234');
    });
  });
});
