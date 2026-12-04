import os from 'node:os';
import path from 'node:path';
import fs from 'node:fs';
import { handleZavorthBotCliCommand } from '../../../src/presentation/cli/commands/ZavorthBotCliCommand.js';
import { GatewayAgentDirectoryService } from '../../../src/domain/gateway/application/GatewayAgentDirectoryService.js';
import { PersonaRegistryService } from '../../../src/domain/execution/infrastructure/agent/roster/PersonaRegistryService.js';
import type { CreatePersonaInput } from '../../../src/domain/execution/infrastructure/agent/roster/PersonaContract.js';
import type { LivingPersonaEntity } from '../../../src/domain/execution/infrastructure/agent/roster/LivingPersonaEntity.js';
import type { PersonaTaskRunner } from '../../../src/domain/execution/infrastructure/agent/roster/PersonaTaskRunnerContract.js';
import type { UniversalGatewayClient } from '../../../src/domain/surface/presentation/shared-surface/UniversalGatewayClient.js';
import type { DynamicPersonaCompilerService } from '../../../src/domain/execution/infrastructure/agent/roster/DynamicPersonaCompilerService.js';
import type { CliWriter, ZavorthCliFlags } from '../../../src/presentation/cli/ZavorthCliContract.js';

function createFlags(overrides: Partial<ZavorthCliFlags> = {}): ZavorthCliFlags {
  return {
    command: null,
    repl: false,
    json: false,
    live: false,
    userId: 'bot-cli-test',
    platform: 'web',
    chatId: 'cli:bot-cli-test',
    sessionId: 'session-bot-cli-test',
    workspaceHint: null,
    commandText: null,
    headless: false,
    approvalMode: null,
    ...overrides,
  };
}

const createdStorageDirs: string[] = [];

const compiledFixture: CreatePersonaInput = {
  id: 'sql-guru',
  name: 'SQL Performance Guru',
  role: 'Database Optimization Specialist',
  avatar: 'database',
  systemPrompt: 'You are the SQL Guru. Optimize every query to use index scans.',
  allowedTools: ['database_query', 'read_file'],
  isolationMode: 'direct',
  passiveInspectionEnabled: false,
  scheduleRoutines: [],
};

const auditorFixture: CreatePersonaInput = {
  id: 'auditor',
  name: 'Auditor',
  role: 'Security Reviewer',
  systemPrompt: 'You review security boundaries.',
  isolationMode: 'docker',
  passiveInspectionEnabled: true,
};

/**
 * The bot CLI talks to the host's gateway persona directory, so the tests use
 * the same real directory service over a temporary registry.
 */
async function makeGateway(seed: CreatePersonaInput[] = []): Promise<{
  storageDir: string;
  registry: PersonaRegistryService;
  gatewayClient: UniversalGatewayClient;
}> {
  const storageDir = path.join(os.tmpdir(), `zavorth-bot-cli-test-${Date.now()}-${Math.random().toString(36).slice(2)}`);
  createdStorageDirs.push(storageDir);
  const registry = new PersonaRegistryService({ storageDir, autoSeedDefaults: false });
  await registry.initialize();
  for (const persona of seed) {
    await registry.registerPersona(persona);
  }
  const agents = new GatewayAgentDirectoryService({ registry });
  return {
    storageDir,
    registry,
    gatewayClient: { agents } as unknown as UniversalGatewayClient,
  };
}

function createLivingEntity(): LivingPersonaEntity {
  let posture = { caution: 0.5, directness: 0.8 };
  const memories: string[] = [];
  return {
    getPosture: () => posture,
    updatePosture: jest.fn((delta: Record<string, number>) => {
      posture = { ...posture, ...delta };
    }),
    storeMemory: jest.fn(async (text: string) => {
      memories.push(text);
    }),
    queryMemories: jest.fn(async (term: string) =>
      term
        ? memories.filter((memory) => memory.toLowerCase().includes(term.toLowerCase()))
        : [...memories],
    ),
    clearMemories: jest.fn(async () => {
      memories.length = 0;
    }),
  } as unknown as LivingPersonaEntity;
}

describe('ZavorthBotCliCommand', () => {
  let lines: string[];
  let errors: string[];
  let writer: CliWriter;

  beforeEach(() => {
    lines = [];
    errors = [];
    writer = {
      line: (text: string) => {
        lines.push(text);
      },
      error: (text: string) => {
        errors.push(text);
      },
    };
  });

  afterEach(() => {
    for (const dir of createdStorageDirs) {
      try {
        fs.rmSync(dir, { recursive: true, force: true });
      } catch {
        // Ignore cleanup error
      }
    }
    createdStorageDirs.length = 0;
  });

  it('ignores commands that are not bot', async () => {
    const result = await handleZavorthBotCliCommand({
      commandName: 'skills',
      args: 'list',
      flags: createFlags(),
      writer,
    });
    expect(result).toBeNull();
    expect(lines).toHaveLength(0);
  });

  it('fails closed when the gateway client is missing', async () => {
    await expect(
      handleZavorthBotCliCommand({
        commandName: 'bot',
        args: 'list',
        flags: createFlags(),
        writer,
      }),
    ).rejects.toThrow('ZavorthBotCliCommand requires gatewayClient in deps');
  });

  it('lists the roster with id, name, role, isolation mode and passive flag', async () => {
    const { gatewayClient } = await makeGateway([compiledFixture, auditorFixture]);

    const result = await handleZavorthBotCliCommand({
      commandName: 'bot',
      args: 'list',
      flags: createFlags(),
      writer,
      deps: { gatewayClient },
    });

    expect(result).toEqual(expect.objectContaining({ ok: true, handled: true }));
    const body = lines.join('\n');
    expect(body).toContain('Zavorth Autonomous Personas Roster');
    expect(body).toContain('@sql-guru (SQL Performance Guru)');
    expect(body).toContain('Database Optimization Specialist');
    expect(body).toContain('Mode: direct | task');
    expect(body).toContain('@auditor (Auditor)');
    expect(body).toContain('Security Reviewer');
    expect(body).toContain('Mode: docker | task');
  });

  it('reports an empty roster', async () => {
    const { gatewayClient } = await makeGateway();
    const result = await handleZavorthBotCliCommand({
      commandName: 'bot',
      args: 'list',
      flags: createFlags(),
      writer,
      deps: { gatewayClient },
    });

    expect(result).toEqual(expect.objectContaining({ ok: true, handled: true }));
    expect(lines.join('\n')).toContain('No personas currently registered.');
  });

  it('creates a persona from intent through the compiler and registers it', async () => {
    const { gatewayClient, registry } = await makeGateway();
    const compileFromIntent = jest.fn().mockResolvedValue(compiledFixture);
    const compiler = { compileFromIntent } as unknown as DynamicPersonaCompilerService;

    const result = await handleZavorthBotCliCommand({
      commandName: 'bot',
      args: 'create SQL database optimizer for slow postgres queries',
      flags: createFlags(),
      writer,
      deps: { gatewayClient, dynamicCompilerService: compiler },
    });

    expect(result).toEqual(expect.objectContaining({ ok: true, handled: true }));
    expect(compileFromIntent).toHaveBeenCalledWith({
      userIntent: 'SQL database optimizer for slow postgres queries',
    });
    const createdId = 'sql-performance-guru';
    expect(registry.hasPersona(createdId)).toBe(true);
    const body = lines.join('\n');
    expect(body).toContain(`Persona Created: @${createdId}`);
    expect(body).toContain('- Name: SQL Performance Guru');
    expect(body).toContain('- Role: Database Optimization Specialist');
    expect(body).toContain('- Isolation Mode: direct');
    expect(body).toContain('- Model: default');
  });

  it('prints usage when create is missing the intent', async () => {
    const { gatewayClient } = await makeGateway();
    const result = await handleZavorthBotCliCommand({
      commandName: 'bot',
      args: 'create',
      flags: createFlags(),
      writer,
      deps: { gatewayClient },
    });

    expect(result).toEqual(expect.objectContaining({ ok: false, handled: true }));
    expect(errors.join('\n')).toContain('Usage: zavorth bot create <intent>');
  });

  it('reports a typed error when persona creation fails', async () => {
    const { gatewayClient } = await makeGateway();
    const compiler = {
      compileFromIntent: jest.fn().mockRejectedValue(new Error('compiler exploded')),
    } as unknown as DynamicPersonaCompilerService;

    const result = await handleZavorthBotCliCommand({
      commandName: 'bot',
      args: 'create some intent',
      flags: createFlags(),
      writer,
      deps: { gatewayClient, dynamicCompilerService: compiler },
    });

    expect(result).toEqual(expect.objectContaining({ ok: false, handled: true }));
    expect(errors.join('\n')).toContain('Failed to create persona: compiler exploded');
  });

  it('inspects a persona with the same fields as the shared surface', async () => {
    const { gatewayClient } = await makeGateway([compiledFixture]);

    const result = await handleZavorthBotCliCommand({
      commandName: 'bot',
      args: 'inspect sql-guru',
      flags: createFlags(),
      writer,
      deps: { gatewayClient },
    });

    expect(result).toEqual(expect.objectContaining({ ok: true, handled: true }));
    const body = lines.join('\n');
    expect(body).toContain('Persona Details: @sql-guru');
    expect(body).toContain('- Name: SQL Performance Guru');
    expect(body).toContain('- Role: Database Optimization Specialist');
    expect(body).toContain('- Isolation Mode: direct');
    expect(body).toContain('- Model Profile: default');
    expect(body).toContain('You are SQL Performance Guru. Database Optimization Specialist');
  });

  it('reports an unknown persona on inspect', async () => {
    const { gatewayClient } = await makeGateway();
    const result = await handleZavorthBotCliCommand({
      commandName: 'bot',
      args: 'inspect nope',
      flags: createFlags(),
      writer,
      deps: { gatewayClient },
    });

    expect(result).toEqual(expect.objectContaining({ ok: false, handled: true }));
    expect(errors.join('\n')).toContain('Persona @nope not found in the roster.');
  });

  it('prints usage when inspect is missing the id', async () => {
    const { gatewayClient } = await makeGateway();
    const result = await handleZavorthBotCliCommand({
      commandName: 'bot',
      args: 'inspect',
      flags: createFlags(),
      writer,
      deps: { gatewayClient },
    });

    expect(result).toEqual(expect.objectContaining({ ok: false, handled: true }));
    expect(errors.join('\n')).toContain('Usage: zavorth bot inspect <id>');
  });

  it('chats with a persona through the runner on success', async () => {
    const { gatewayClient } = await makeGateway([compiledFixture]);
    const runPersonaTask = jest.fn().mockResolvedValue({ ok: true, output: 'Index scan applied.', error: null });
    const runner = { runPersonaTask } as unknown as PersonaTaskRunner;

    const result = await handleZavorthBotCliCommand({
      commandName: 'bot',
      args: 'chat sql-guru optimize the users join',
      flags: createFlags(),
      writer,
      deps: { gatewayClient, personaRunner: runner },
    });

    expect(result).toEqual(expect.objectContaining({ ok: true, handled: true }));
    expect(runPersonaTask).toHaveBeenCalledWith({
      persona: expect.objectContaining({ id: 'sql-guru' }),
      prompt: 'optimize the users join',
      sessionId: 'session-bot-cli-test',
    });
    const body = lines.join('\n');
    expect(body).toContain('[Persona: @sql-guru (Database Optimization Specialist)]');
    expect(body).toContain('Index scan applied.');
  });

  it('reports the typed error when the runner fails', async () => {
    const { gatewayClient } = await makeGateway([compiledFixture]);
    const runner = {
      runPersonaTask: jest.fn().mockResolvedValue({ ok: false, output: '', error: 'ensemble offline' }),
    } as unknown as PersonaTaskRunner;

    const result = await handleZavorthBotCliCommand({
      commandName: 'bot',
      args: 'chat sql-guru run the query',
      flags: createFlags(),
      writer,
      deps: { gatewayClient, personaRunner: runner },
    });

    expect(result).toEqual(expect.objectContaining({ ok: false, handled: true }));
    expect(errors.join('\n')).toContain('Persona @sql-guru failed to dispatch: ensemble offline');
  });

  it('reports the typed error when the runner throws', async () => {
    const { gatewayClient } = await makeGateway([compiledFixture]);
    const runner = {
      runPersonaTask: jest.fn().mockRejectedValue(new Error('runner crashed')),
    } as unknown as PersonaTaskRunner;

    const result = await handleZavorthBotCliCommand({
      commandName: 'bot',
      args: 'chat sql-guru run the query',
      flags: createFlags(),
      writer,
      deps: { gatewayClient, personaRunner: runner },
    });

    expect(result).toEqual(expect.objectContaining({ ok: false, handled: true }));
    expect(errors.join('\n')).toContain('Persona @sql-guru failed to dispatch: runner crashed');
  });

  it('reports an unknown persona on chat', async () => {
    const { gatewayClient } = await makeGateway();
    const runner = { runPersonaTask: jest.fn() } as unknown as PersonaTaskRunner;

    const result = await handleZavorthBotCliCommand({
      commandName: 'bot',
      args: 'chat nope do something',
      flags: createFlags(),
      writer,
      deps: { gatewayClient, personaRunner: runner },
    });

    expect(result).toEqual(expect.objectContaining({ ok: false, handled: true }));
    expect(errors.join('\n')).toContain('Persona @nope not found.');
    expect(runner.runPersonaTask).not.toHaveBeenCalled();
  });

  it('prints usage when chat is missing the id or prompt', async () => {
    const { gatewayClient } = await makeGateway();
    const result = await handleZavorthBotCliCommand({
      commandName: 'bot',
      args: 'chat sql-guru',
      flags: createFlags(),
      writer,
      deps: { gatewayClient },
    });

    expect(result).toEqual(expect.objectContaining({ ok: false, handled: true }));
    expect(errors.join('\n')).toContain('Usage: zavorth bot chat <id> <prompt>');
  });

  it('prints the reference for unknown subcommands', async () => {
    const { gatewayClient } = await makeGateway();
    const result = await handleZavorthBotCliCommand({
      commandName: 'bot',
      args: 'frobnicate',
      flags: createFlags(),
      writer,
      deps: { gatewayClient },
    });

    expect(result).toEqual(expect.objectContaining({ ok: true, handled: true }));
    const body = lines.join('\n');
    expect(body).toContain('Zavorth Bot Command Reference');
    expect(body).toContain('zavorth bot list');
    expect(body).toContain('zavorth bot create <intent>');
    expect(body).toContain('zavorth bot inspect <id>');
    expect(body).toContain('zavorth bot delete <id>');
    expect(body).toContain('zavorth bot chat <id> <prompt>');
    expect(body).toContain('zavorth bot review <topic>');
    expect(body).toContain('zavorth bot posture <id>');
    expect(body).toContain('zavorth bot memory <id>');
    expect(body).toContain('zavorth bot pipeline <bot1> -> <bot2>');
  });

  describe('delete subcommand', () => {
    it('deletes a persona from the roster and purges its folder on disk', async () => {
      const { gatewayClient, registry, storageDir } = await makeGateway([compiledFixture]);
      const personaDir = path.join(storageDir, compiledFixture.id);
      expect(fs.existsSync(personaDir)).toBe(true);

      const result = await handleZavorthBotCliCommand({
        commandName: 'bot',
        args: 'delete sql-guru',
        flags: createFlags(),
        writer,
        deps: { gatewayClient },
      });

      expect(result).toEqual(expect.objectContaining({ ok: true, handled: true }));
      expect(lines.join('\n')).toContain('Persona @sql-guru successfully deleted.');
      expect(registry.hasPersona('sql-guru')).toBe(false);
      expect(fs.existsSync(personaDir)).toBe(false);
    });

    it('supports delete with --json output', async () => {
      const { gatewayClient } = await makeGateway([compiledFixture]);

      const result = await handleZavorthBotCliCommand({
        commandName: 'bot',
        args: 'delete sql-guru',
        flags: createFlags({ json: true }),
        writer,
        deps: { gatewayClient },
      });

      expect(result).toEqual(expect.objectContaining({ ok: true, handled: true }));
      const parsed = JSON.parse(lines.join('\n'));
      expect(parsed).toEqual(expect.objectContaining({ ok: true, deleted: true, id: 'sql-guru' }));
    });
  });

  describe('review subcommand', () => {
    it('conducts a peer review deliberation with deterministic framework label when offline', async () => {
      const { gatewayClient } = await makeGateway();
      const result = await handleZavorthBotCliCommand({
        commandName: 'bot',
        args: 'review Migrate session storage to Redis cluster',
        flags: createFlags(),
        writer,
        deps: { gatewayClient },
      });

      expect(result).toEqual(expect.objectContaining({ ok: true, handled: true }));
      const body = lines.join('\n');
      expect(body).toContain('Peer Review Dialectic Deliberation: "Migrate session storage to Redis cluster"');
      expect(body).toContain('Thesis');
      expect(body).toContain('Antithesis');
      expect(body).toContain('Council Synthesis & Recommendation');
      expect(body).toContain('Actionable Recommendation:');
      expect(body).toContain('[deterministic framework]');
    });

    it('supports review with --json output', async () => {
      const { gatewayClient } = await makeGateway();
      const result = await handleZavorthBotCliCommand({
        commandName: 'bot',
        args: 'review Migrate session storage to Redis cluster',
        flags: createFlags({ json: true }),
        writer,
        deps: { gatewayClient },
      });

      expect(result).toEqual(expect.objectContaining({ ok: true, handled: true }));
      const parsed = JSON.parse(lines.join('\n'));
      expect(parsed).toHaveProperty('topic', 'Migrate session storage to Redis cluster');
      expect(parsed).toHaveProperty('thesis');
      expect(parsed).toHaveProperty('antithesis');
      expect(parsed).toHaveProperty('synthesis');
    });
  });

  describe('posture subcommand', () => {
    it('updates persona posture and persists the change through the gateway directory', async () => {
      const { gatewayClient, storageDir } = await makeGateway([compiledFixture]);
      const entity = createLivingEntity();

      const result = await handleZavorthBotCliCommand({
        commandName: 'bot',
        args: 'posture sql-guru caution 0.95',
        flags: createFlags(),
        writer,
        deps: {
          gatewayClient,
          livingPersonaEntities: new Map([['sql-guru', entity]]),
        },
      });

      expect(result).toEqual(expect.objectContaining({ ok: true, handled: true }));
      expect(lines.join('\n')).toContain('Updated posture for @sql-guru: caution=0.95');
      expect(entity.getPosture().caution).toBe(0.95);

      const parsedOnDisk = JSON.parse(
        fs.readFileSync(path.join(storageDir, 'sql-guru', 'persona.json'), 'utf8'),
      );
      expect(parsedOnDisk.posture.caution).toBe(0.95);
    });

    it('supports posture inspect and update with --json output', async () => {
      const { gatewayClient } = await makeGateway([compiledFixture]);
      const entity = createLivingEntity();

      const result = await handleZavorthBotCliCommand({
        commandName: 'bot',
        args: 'posture sql-guru directness 0.88',
        flags: createFlags({ json: true }),
        writer,
        deps: {
          gatewayClient,
          livingPersonaEntities: new Map([['sql-guru', entity]]),
        },
      });

      expect(result).toEqual(expect.objectContaining({ ok: true, handled: true }));
      const parsed = JSON.parse(lines.join('\n'));
      expect(parsed).toEqual(expect.objectContaining({
        ok: true,
        personaId: 'sql-guru',
        posture: expect.objectContaining({ directness: 0.88 }),
      }));
    });
  });

  describe('memory subcommand', () => {
    it('stores, queries, and clears memories for a persona through the living entity', async () => {
      const { gatewayClient } = await makeGateway([compiledFixture]);
      const entity = createLivingEntity();

      const storeResult = await handleZavorthBotCliCommand({
        commandName: 'bot',
        args: 'memory sql-guru B-tree indexes are mandatory for high selectivity filters',
        flags: createFlags(),
        writer,
        deps: {
          gatewayClient,
          livingPersonaEntities: new Map([['sql-guru', entity]]),
        },
      });
      expect(storeResult).toEqual(expect.objectContaining({ ok: true, handled: true }));
      expect(lines.join('\n')).toContain('Stored memory for persona @sql-guru');
      expect(entity.storeMemory).toHaveBeenCalled();

      lines.length = 0;

      const queryResult = await handleZavorthBotCliCommand({
        commandName: 'bot',
        args: 'memory sql-guru query selectivity',
        flags: createFlags(),
        writer,
        deps: {
          gatewayClient,
          livingPersonaEntities: new Map([['sql-guru', entity]]),
        },
      });
      expect(queryResult).toEqual(expect.objectContaining({ ok: true, handled: true }));
      expect(lines.join('\n')).toContain('Persona @sql-guru retrieved 1 relevant memory item');

      lines.length = 0;

      const clearResult = await handleZavorthBotCliCommand({
        commandName: 'bot',
        args: 'memory sql-guru clear',
        flags: createFlags(),
        writer,
        deps: {
          gatewayClient,
          livingPersonaEntities: new Map([['sql-guru', entity]]),
        },
      });
      expect(clearResult).toEqual(expect.objectContaining({ ok: true, handled: true }));
      expect(lines.join('\n')).toContain('Memories cleared for persona @sql-guru');
      expect(entity.clearMemories).toHaveBeenCalled();
    });

    it('supports memory operations with --json output', async () => {
      const { gatewayClient } = await makeGateway([compiledFixture]);
      const entity = createLivingEntity();

      const result = await handleZavorthBotCliCommand({
        commandName: 'bot',
        args: 'memory sql-guru list',
        flags: createFlags({ json: true }),
        writer,
        deps: {
          gatewayClient,
          livingPersonaEntities: new Map([['sql-guru', entity]]),
        },
      });

      expect(result).toEqual(expect.objectContaining({ ok: true, handled: true }));
      const parsed = JSON.parse(lines.join('\n'));
      expect(parsed).toEqual(expect.objectContaining({
        ok: true,
        personaId: 'sql-guru',
        count: 0,
      }));
    });
  });

  describe('pipeline subcommand', () => {
    it('executes a chained multi-stage persona pipeline with receipts', async () => {
      const { gatewayClient } = await makeGateway([compiledFixture, auditorFixture]);

      const mockPipelineExecutor = {
        executePipeline: jest.fn().mockResolvedValue({
          ok: true,
          finalOutput: 'Query plan optimized and audited for SQL injection vulnerability.',
          stageReceipts: [
            { stageIndex: 0, personaId: 'sql-guru', output: 'Indexed applied', durationMs: 12 },
            { stageIndex: 1, personaId: 'auditor', output: 'Audit clean', durationMs: 15 },
          ],
        }),
      } as any;

      const result = await handleZavorthBotCliCommand({
        commandName: 'bot',
        args: 'pipeline @sql-guru optimize query -> @auditor verify security',
        flags: createFlags(),
        writer,
        deps: { gatewayClient, pipelineExecutor: mockPipelineExecutor },
      });

      expect(result).toEqual(expect.objectContaining({ ok: true, handled: true }));
      expect(mockPipelineExecutor.executePipeline).toHaveBeenCalled();
      const body = lines.join('\n');
      expect(body).toContain('Pipeline started: @sql-guru -> @auditor');
      expect(body).toContain('Pipeline Completed (@sql-guru -> @auditor)');
      expect(body).toContain('Query plan optimized and audited');
    });

    it('supports pipeline with --json output', async () => {
      const { gatewayClient } = await makeGateway([compiledFixture, auditorFixture]);

      const mockPipelineExecutor = {
        executePipeline: jest.fn().mockResolvedValue({
          ok: true,
          finalOutput: 'Success',
          stageReceipts: [],
        }),
      } as any;

      const result = await handleZavorthBotCliCommand({
        commandName: 'bot',
        args: 'pipeline @sql-guru -> @auditor',
        flags: createFlags({ json: true }),
        writer,
        deps: { gatewayClient, pipelineExecutor: mockPipelineExecutor },
      });

      expect(result).toEqual(expect.objectContaining({ ok: true, handled: true }));
      const parsed = JSON.parse(lines.filter((l) => l.startsWith('{')).join('\n'));
      expect(parsed).toEqual(expect.objectContaining({ ok: true, finalOutput: 'Success' }));
    });
  });

  describe('--json flag across subcommands', () => {
    it('outputs list as structured JSON array', async () => {
      const { gatewayClient } = await makeGateway([compiledFixture]);

      const result = await handleZavorthBotCliCommand({
        commandName: 'bot',
        args: 'list',
        flags: createFlags({ json: true }),
        writer,
        deps: { gatewayClient },
      });

      expect(result).toEqual(expect.objectContaining({ ok: true, handled: true }));
      const parsed = JSON.parse(lines.join('\n'));
      expect(Array.isArray(parsed)).toBe(true);
      expect(parsed[0]?.id).toBe('sql-guru');
    });

    it('outputs inspect as structured JSON object', async () => {
      const { gatewayClient } = await makeGateway([compiledFixture]);

      const result = await handleZavorthBotCliCommand({
        commandName: 'bot',
        args: 'inspect sql-guru',
        flags: createFlags({ json: true }),
        writer,
        deps: { gatewayClient },
      });

      expect(result).toEqual(expect.objectContaining({ ok: true, handled: true }));
      const parsed = JSON.parse(lines.join('\n'));
      expect(parsed.id).toBe('sql-guru');
      expect(parsed.name).toBe('SQL Performance Guru');
    });
  });
});
