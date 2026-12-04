import os from 'node:os';
import path from 'node:path';
import fs from 'node:fs';
import { SharedSurfaceBotCommandPack } from '../../../src/domain/surface/presentation/shared-surface/SharedSurfaceBotCommandPack.js';
import { PersonaRegistryService } from '../../../src/domain/execution/infrastructure/agent/roster/PersonaRegistryService.js';
import { DynamicPersonaCompilerService } from '../../../src/domain/execution/infrastructure/agent/roster/DynamicPersonaCompilerService.js';
import type { PersonaTaskRunner } from '../../../src/domain/execution/infrastructure/agent/roster/PersonaTaskRunnerContract.js';
import type { IMessageContext } from '../../../src/contracts/core/IMessageBroker.js';
import type { GatewayAgentSummary } from '../../../src/domain/gateway/application/GatewayAgentDirectoryService.js';
import { LivingPersonaEntity } from '../../../src/domain/execution/infrastructure/agent/roster/LivingPersonaEntity.js';
import { PersonaDiskMemoryProvider } from '../../../src/domain/execution/infrastructure/agent/roster/PersonaMemoryProvider.js';
import type { IMemoryProvider } from '../../../src/domain/execution/infrastructure/agent/roster/PersonaContract.js';

// Mock UniversalGatewayClient gatewayClient for tests
const mockGatewayClient = {
  agents: {
    list: jest.fn<Promise<GatewayAgentSummary[]>, []>(async () => [
      {
        id: 'executor',
        name: 'Executor',
        role: 'Practical Code Implementation Specialist',
        modelProfile: 'default',
        isolationMode: 'direct',
        mayAddress: [],
        createdAt: new Date().toISOString(),
        updatedAt: new Date().toISOString(),
      },
      {
        id: 'researcher',
        name: 'Researcher',
        role: 'Deep research and analysis specialist',
        modelProfile: 'default',
        isolationMode: 'direct',
        mayAddress: [],
        createdAt: new Date().toISOString(),
        updatedAt: new Date().toISOString(),
      },
    ]),
    create: jest.fn<Promise<GatewayAgentSummary>, [{ name: string; role: string; modelProfile?: string; isolationMode?: string; mayAddress?: string[] }]>(async (input) => ({
      id: String(input.name || 'agent').toLowerCase().replace(/\s+/g, '-'),
      name: input.name,
      role: input.role,
      modelProfile: input.modelProfile,
      isolationMode: input.isolationMode || 'direct',
      mayAddress: input.mayAddress || [],
      createdAt: new Date().toISOString(),
      updatedAt: new Date().toISOString(),
    })),
    get: jest.fn<Promise<GatewayAgentSummary | null>, [string]>(async (agentId) => {
      if (agentId === 'executor') {
        return {
          id: 'executor',
          name: 'Executor',
          role: 'Practical Code Implementation Specialist',
          modelProfile: 'default',
          isolationMode: 'direct',
          mayAddress: [],
          createdAt: new Date().toISOString(),
          updatedAt: new Date().toISOString(),
        };
      }
      if (agentId === 'researcher') {
        return {
          id: 'researcher',
          name: 'Researcher',
          role: 'Deep research and analysis specialist',
          modelProfile: 'default',
          isolationMode: 'direct',
          mayAddress: [],
          createdAt: new Date().toISOString(),
          updatedAt: new Date().toISOString(),
        };
      }
      return null;
    }),
    update: jest.fn(),
    delete: jest.fn<Promise<{ ok: boolean; agentId: string }>, [string]>(async (agentId) => ({ ok: true, agentId })),
  },
  rooms: {
    list: jest.fn(),
    create: jest.fn(),
    get: jest.fn(),
    update: jest.fn(),
    delete: jest.fn(),
    send: jest.fn(),
    history: jest.fn(),
    manage: jest.fn(),
    subscribe: jest.fn(),
  },
  session: {
    state: jest.fn(),
    patch: jest.fn(),
    list: jest.fn(),
  },
  chat: {
    send: jest.fn(),
    history: jest.fn(),
    abort: jest.fn(),
  },
  approval: {
    list: jest.fn(),
    resolve: jest.fn(),
  },
  artifact: {
    list: jest.fn(),
    diff: jest.fn(),
  },
  memory: {
    recallPreview: jest.fn(),
    sourcesList: jest.fn(),
  },
  runtime: {
    modeGet: jest.fn(),
    modeSet: jest.fn(),
    modeEscalationGet: jest.fn(),
    modeEscalationResolve: jest.fn(),
  },
  capability: {
    list: jest.fn(),
    enable: jest.fn(),
    disable: jest.fn(),
  },
  command: {
    exec: jest.fn(),
  },
  design: {
    export: jest.fn(),
    formats: jest.fn(),
    connections: jest.fn(),
    connect: jest.fn(),
    disconnect: jest.fn(),
  },
  selfmod: {
    preview: jest.fn(),
    apply: jest.fn(),
    rollback: jest.fn(),
  },
  gateway: {
    runtime: jest.fn(),
  },
  config: {
    set: jest.fn(),
  },
  cron: {
    manage: jest.fn(),
  },
  connect: jest.fn(),
  disconnect: jest.fn(),
  onConnectionChange: jest.fn(),
  getTransportType: jest.fn(() => 'mock'),
  getCapabilities: jest.fn(),
};

describe('SharedSurfaceBotCommandPack', () => {
  const testStorageDir = path.join(os.tmpdir(), `zavorth-bot-pack-test-${Date.now()}`);
  let registry: PersonaRegistryService;
  let pack: SharedSurfaceBotCommandPack;

  beforeAll(async () => {
    fs.mkdirSync(testStorageDir, { recursive: true });
    registry = new PersonaRegistryService({ storageDir: testStorageDir });
    await registry.initialize();
    pack = new SharedSurfaceBotCommandPack({
      gatewayClient: mockGatewayClient as unknown as NonNullable<Parameters<typeof SharedSurfaceBotCommandPack>[0]>['gatewayClient'],
      personaRegistryService: registry,
      dynamicCompilerService: new DynamicPersonaCompilerService(),
    });
  });

  afterAll(() => {
    try {
      fs.rmSync(testStorageDir, { recursive: true, force: true });
    } catch {
      // Ignore cleanup error
    }
  });

  function createMockMessageContext(rawText: string = '', locale?: string): IMessageContext {
    return {
      platform: 'telegram',
      userId: 'test-user-123',
      chatId: 'test-chat-456',
      messageId: 'msg-789',
      rawText,
      locale: locale || null,
      reply: jest.fn(async () => undefined),
    } as unknown as IMessageContext;
  }

  it('should ignore commands other than /bot', async () => {
    const ctx = createMockMessageContext();
    const handled = await pack.maybeHandle(ctx, '/ping', '');
    expect(handled).toBe(false);
    expect(ctx.reply).not.toHaveBeenCalled();
  });

  it('should list registered personas on /bot list', async () => {
    const ctx = createMockMessageContext();
    const handled = await pack.maybeHandle(ctx, '/bot', 'list');

    expect(handled).toBe(true);
    expect(ctx.reply).toHaveBeenCalledWith(expect.stringContaining('Zavorth Autonomous Personas Roster'));
    expect(ctx.reply).toHaveBeenCalledWith(expect.stringContaining('@executor'));
  });

  it('should dynamically create and register a persona on /bot create', async () => {
    const ctx = createMockMessageContext();
    const handled = await pack.maybeHandle(ctx, '/bot', 'create PostgreSQL database performance expert');

    expect(handled).toBe(true);
    expect(ctx.reply).toHaveBeenCalledWith(expect.stringContaining('Persona Created: @database-specialist'));
    expect(registry.hasPersona('database-specialist')).toBe(true);
  });

  it('should inspect an existing persona on /bot inspect', async () => {
    const ctx = createMockMessageContext();
    const handled = await pack.maybeHandle(ctx, '/bot', 'inspect executor');

    expect(handled).toBe(true);
    expect(ctx.reply).toHaveBeenCalledWith(expect.stringContaining('Persona Details: @executor'));
    expect(ctx.reply).toHaveBeenCalledWith(expect.stringContaining('Practical Code Implementation Specialist'));
  });

  it('should delete a persona on /bot delete', async () => {
    const ctx = createMockMessageContext();
    const handled = await pack.maybeHandle(ctx, '/bot', 'delete database-specialist');

    expect(handled).toBe(true);
    expect(ctx.reply).toHaveBeenCalledWith(expect.stringContaining('Persona @database-specialist successfully deleted'));
    expect(registry.hasPersona('database-specialist')).toBe(false);
  });

  it('should render help text on invalid sub-command', async () => {
    const ctx = createMockMessageContext();
    const handled = await pack.maybeHandle(ctx, '/bot', 'unknown_subcommand');

    expect(handled).toBe(true);
    expect(ctx.reply).toHaveBeenCalledWith(expect.stringContaining('Zavorth Bot Command Reference'));
  });

  it('should trigger dialectic deliberation on /bot review <topic>', async () => {
    const ctx = createMockMessageContext();
    const handled = await pack.maybeHandle(ctx, '/bot', 'review Refactor authentication layer');

    expect(handled).toBe(true);
    expect(ctx.reply).toHaveBeenCalledWith(expect.stringContaining('Peer Review Dialectic Deliberation'));
    expect(ctx.reply).toHaveBeenCalledWith(expect.stringContaining('Thesis'));
    expect(ctx.reply).toHaveBeenCalledWith(expect.stringContaining('Antithesis'));
  });

  it('should trigger dialectic deliberation on canonical /review <topic>', async () => {
    const ctx = createMockMessageContext();
    const handled = await pack.maybeHandle(ctx, '/review', 'Migrate to Bun runtime');

    expect(handled).toBe(true);
    expect(ctx.reply).toHaveBeenCalledWith(expect.stringContaining('Peer Review Dialectic Deliberation: "Migrate to Bun runtime"'));
  });

  it('should report honestly when no execution backend is configured for /bot chat', async () => {
    const ctx = createMockMessageContext();
    const handled = await pack.maybeHandle(ctx, '/bot', 'chat executor write tests for auth module');

    expect(handled).toBe(true);
    expect(ctx.reply).toHaveBeenCalledWith(expect.stringContaining('no execution backend is configured'));
    expect(ctx.reply).toHaveBeenCalledWith(expect.stringContaining('/bot inspect executor'));
  });

  it('should delegate /bot chat to the persona task runner when configured', async () => {
    const runner: PersonaTaskRunner = {
      runPersonaTask: jest.fn(async () => ({
        ok: true,
        output: 'Swarm launched for executor: status=running',
      })),
    };
    const runnerPack = new SharedSurfaceBotCommandPack({
      gatewayClient: mockGatewayClient as unknown as NonNullable<Parameters<typeof SharedSurfaceBotCommandPack>[0]>['gatewayClient'],
      personaRegistryService: registry,
      dynamicCompilerService: new DynamicPersonaCompilerService(),
      personaRunner: runner,
    });

    const ctx = createMockMessageContext();
    const handled = await runnerPack.maybeHandle(ctx, '/bot', 'chat executor write tests for auth module');

    expect(handled).toBe(true);
    expect(runner.runPersonaTask).toHaveBeenCalledWith(expect.objectContaining({
      prompt: 'write tests for auth module',
      persona: expect.objectContaining({ id: 'executor' }),
    }));
    expect(ctx.reply).toHaveBeenCalledWith(expect.stringContaining('@executor'));
    expect(ctx.reply).toHaveBeenCalledWith(expect.stringContaining('Swarm launched'));
  });

  it('should surface a typed failure when the persona task runner errors', async () => {
    const runner: PersonaTaskRunner = {
      runPersonaTask: jest.fn(async () => ({
        ok: false,
        output: '',
        error: 'no roles configured',
      })),
    };
    const runnerPack = new SharedSurfaceBotCommandPack({
      gatewayClient: mockGatewayClient as unknown as NonNullable<Parameters<typeof SharedSurfaceBotCommandPack>[0]>['gatewayClient'],
      personaRegistryService: registry,
      dynamicCompilerService: new DynamicPersonaCompilerService(),
      personaRunner: runner,
    });

    const ctx = createMockMessageContext();
    const handled = await runnerPack.maybeHandle(ctx, '/bot', 'chat executor run heavy migration');

    expect(handled).toBe(true);
    expect(ctx.reply).toHaveBeenCalledWith(expect.stringContaining('failed to dispatch'));
    expect(ctx.reply).toHaveBeenCalledWith(expect.stringContaining('no roles configured'));
  });

  describe('Living Persona Engine & Mention Router Subcommands (/bot posture, /bot memory, /bot pipeline)', () => {
    let livingEntity: LivingPersonaEntity;
    let mockMemory: jest.Mocked<IMemoryProvider>;

    beforeEach(() => {
      mockMemory = {
        query: jest.fn(async (_ns, _q) => ['Memory record 1', 'Memory record 2']),
        store: jest.fn(async () => undefined),
        clear: jest.fn(async () => undefined),
      };

      livingEntity = new LivingPersonaEntity(
        {
          id: 'executor',
          name: 'Practical Code Implementation Specialist',
          posture: { rigor: 0.8, speed: 0.5 },
          memoryNamespace: 'executor-mem',
          isolationMode: 'direct',
          allowedTools: ['read_file', 'write_patch'],
        },
        mockMemory,
      );

      pack.registerLivingPersona(livingEntity);
    });

    describe('/bot posture and /bot tone', () => {
      it('should update posture trait and return localized English response', async () => {
        const ctx = createMockMessageContext('', 'en');
        const handled = await pack.maybeHandle(ctx, '/bot', 'posture executor rigor 0.95');

        expect(handled).toBe(true);
        expect(ctx.reply).toHaveBeenCalledWith('Persona posture updated for executor.');
        expect(livingEntity.getPosture().rigor).toBe(0.95);
      });

      it('should update posture trait via /bot tone and return localized Portuguese response', async () => {
        const ctx = createMockMessageContext('', 'pt');
        const handled = await pack.maybeHandle(ctx, '/bot', 'tone executor speed 0.9');

        expect(handled).toBe(true);
        expect(ctx.reply).toHaveBeenCalledWith('Postura da persona executor atualizada.');
        expect(livingEntity.getPosture().speed).toBe(0.9);
      });

      it('should update posture using JSON input format', async () => {
        const ctx = createMockMessageContext('', 'en');
        const handled = await pack.maybeHandle(ctx, '/bot', 'posture executor {"rigor": 0.7, "creativity": 0.6}');

        expect(handled).toBe(true);
        expect(ctx.reply).toHaveBeenCalledWith('Persona posture updated for executor.');
        expect(livingEntity.getPosture().rigor).toBe(0.7);
        expect(livingEntity.getPosture().creativity).toBe(0.6);
      });

      it('should respond with personaNotFound when persona does not exist', async () => {
        const ctxEn = createMockMessageContext('', 'en');
        const handledEn = await pack.maybeHandle(ctxEn, '/bot', 'posture unknown_bot rigor 0.5');

        expect(handledEn).toBe(true);
        expect(ctxEn.reply).toHaveBeenCalledWith('Persona unknown_bot not found in registry.');

        const ctxPt = createMockMessageContext('', 'pt');
        const handledPt = await pack.maybeHandle(ctxPt, '/bot', 'posture unknown_bot rigor 0.5');
        expect(handledPt).toBe(true);
        expect(ctxPt.reply).toHaveBeenCalledWith('Persona unknown_bot não encontrada no registro.');
      });

      it('should return invalidSyntax when arguments are missing or invalid', async () => {
        const ctx = createMockMessageContext('', 'en');
        const handledEmpty = await pack.maybeHandle(ctx, '/bot', 'posture');
        expect(handledEmpty).toBe(true);
        expect(ctx.reply).toHaveBeenCalledWith('Invalid syntax. Expected format: /bot pipeline <bot1> -> <bot2>');

        const handledNoVal = await pack.maybeHandle(ctx, '/bot', 'posture executor rigor');
        expect(handledNoVal).toBe(true);
        expect(ctx.reply).toHaveBeenCalledWith('Invalid syntax. Expected format: /bot pipeline <bot1> -> <bot2>');

        const handledTooHigh = await pack.maybeHandle(ctx, '/bot', 'posture executor rigor 2.5');
        expect(handledTooHigh).toBe(true);
        expect(ctx.reply).toHaveBeenCalledWith('Invalid syntax. Expected format: /bot pipeline <bot1> -> <bot2>');
      });
    });

    describe('/bot memory', () => {
      it('should inspect memory graph count with localized English response', async () => {
        const ctx = createMockMessageContext('', 'en');
        const handled = await pack.maybeHandle(ctx, '/bot', 'memory executor');

        expect(handled).toBe(true);
        expect(mockMemory.query).toHaveBeenCalledWith('executor-mem', '', 10);
        expect(ctx.reply).toHaveBeenCalledWith('Memory graph for executor: 2 entries.');
      });

      it('should inspect memory graph count with localized Portuguese response', async () => {
        const ctx = createMockMessageContext('', 'pt');
        const handled = await pack.maybeHandle(ctx, '/bot', 'memory executor');

        expect(handled).toBe(true);
        expect(mockMemory.query).toHaveBeenCalledWith('executor-mem', '', 10);
        expect(ctx.reply).toHaveBeenCalledWith('Grafo de memória de executor: 2 entradas.');
      });

      it('should purge memory on /bot memory <id> clear with localized response', async () => {
        const ctxEn = createMockMessageContext('', 'en');
        const handledEn = await pack.maybeHandle(ctxEn, '/bot', 'memory executor clear');

        expect(handledEn).toBe(true);
        expect(mockMemory.clear).toHaveBeenCalledWith('executor-mem');
        expect(ctxEn.reply).toHaveBeenCalledWith('Memory purged for executor.');

        const ctxPt = createMockMessageContext('', 'pt');
        const handledPt = await pack.maybeHandle(ctxPt, '/bot', 'memory executor clear');

        expect(handledPt).toBe(true);
        expect(ctxPt.reply).toHaveBeenCalledWith('Memória da persona executor purgada.');
      });

      it('should purge memory on /bot memory-clear <id>', async () => {
        const ctx = createMockMessageContext('', 'en');
        const handled = await pack.maybeHandle(ctx, '/bot', 'memory-clear executor');

        expect(handled).toBe(true);
        expect(mockMemory.clear).toHaveBeenCalledWith('executor-mem');
        expect(ctx.reply).toHaveBeenCalledWith('Memory purged for executor.');
      });

      it('should return personaNotFound for memory command on non-existent persona', async () => {
        const ctx = createMockMessageContext('', 'en');
        const handled = await pack.maybeHandle(ctx, '/bot', 'memory non_existent');

        expect(handled).toBe(true);
        expect(ctx.reply).toHaveBeenCalledWith('Persona non_existent not found in registry.');
      });
    });

    describe('/bot pipeline', () => {
      it('should engage pipeline with valid chain and return localized English response', async () => {
        const ctx = createMockMessageContext('', 'en');
        const handled = await pack.maybeHandle(ctx, '/bot', 'pipeline executor -> executor');

        expect(handled).toBe(true);
        expect(ctx.reply).toHaveBeenCalledWith('Pipeline engaged: executor -> executor.');
      });

      it('should support Unicode arrow, em-dash and en-dash separators with Portuguese response', async () => {
        const ctx = createMockMessageContext('', 'pt');
        const handled = await pack.maybeHandle(ctx, '/bot', 'pipeline executor — executor');

        expect(handled).toBe(true);
        expect(ctx.reply).toHaveBeenCalledWith('Esteira engajada: executor -> executor.');
      });

      it('should strip leading @ mentions from personas in pipeline', async () => {
        const ctx = createMockMessageContext('', 'en');
        const handled = await pack.maybeHandle(ctx, '/bot', 'pipeline @executor -> @executor');

        expect(handled).toBe(true);
        expect(ctx.reply).toHaveBeenCalledWith('Pipeline engaged: executor -> executor.');
      });

      it('should return personaNotFound if any persona in the pipeline does not exist', async () => {
        const ctxEn = createMockMessageContext('', 'en');
        const handledEn = await pack.maybeHandle(ctxEn, '/bot', 'pipeline executor -> phantom_bot');

        expect(handledEn).toBe(true);
        expect(ctxEn.reply).toHaveBeenCalledWith('Persona phantom_bot not found in registry.');

        const ctxPt = createMockMessageContext('', 'pt');
        const handledPt = await pack.maybeHandle(ctxPt, '/bot', 'pipeline executor -> phantom_bot');

        expect(handledPt).toBe(true);
        expect(ctxPt.reply).toHaveBeenCalledWith('Persona phantom_bot não encontrada no registro.');
      });

      it('should return invalidSyntax on malformed or single-stage pipeline', async () => {
        const ctx = createMockMessageContext('', 'en');
        const handledSingle = await pack.maybeHandle(ctx, '/bot', 'pipeline executor');

        expect(handledSingle).toBe(true);
        expect(ctx.reply).toHaveBeenCalledWith('Invalid syntax. Expected format: /bot pipeline <bot1> -> <bot2>');

        const handledEmpty = await pack.maybeHandle(ctx, '/bot', 'pipeline');
        expect(handledEmpty).toBe(true);
        expect(ctx.reply).toHaveBeenCalledWith('Invalid syntax. Expected format: /bot pipeline <bot1> -> <bot2>');
      });
    });

    describe('Physical Effect Verification (Anti-Façade & Disk Proof)', () => {
      it('should physically persist posture changes to persona.json on disk', async () => {
        const ctx = createMockMessageContext('', 'en');
        const handled = await pack.maybeHandle(ctx, '/bot', 'posture executor caution 0.85');
        expect(handled).toBe(true);

        // Physical assertion: read persona.json directly from disk
        const personaJsonPath = path.join(testStorageDir, 'executor', 'persona.json');
        expect(fs.existsSync(personaJsonPath)).toBe(true);
        const diskContent = JSON.parse(fs.readFileSync(personaJsonPath, 'utf8'));
        expect(diskContent.posture).toBeDefined();
        expect(diskContent.posture.caution).toBe(0.85);
      });

      it('should physically store memory entries to memories.json and return in queries', async () => {
        const diskEntity = new LivingPersonaEntity(
          {
            id: 'disk-bot',
            name: 'Disk Bot',
            posture: { rigor: 0.8 },
            memoryNamespace: 'persona:disk-bot',
            isolationMode: 'direct',
            allowedTools: [],
          },
          new PersonaDiskMemoryProvider(testStorageDir),
        );
        pack.registerLivingPersona(diskEntity);

        const ctx = createMockMessageContext('', 'en');
        const handled = await pack.maybeHandle(ctx, '/bot', 'memory disk-bot Postgres queries must use covering indexes');
        expect(handled).toBe(true);

        // Physical assertion: verify memories.json on disk
        const memoriesJsonPath = path.join(testStorageDir, 'disk-bot', 'memories.json');
        expect(fs.existsSync(memoriesJsonPath)).toBe(true);
        const diskMemories = JSON.parse(fs.readFileSync(memoriesJsonPath, 'utf8'));
        expect(Array.isArray(diskMemories)).toBe(true);
        expect(diskMemories.some((m: { text?: string }) => m.text?.includes('covering indexes'))).toBe(true);
      });

      it('should visibly label dialectic review with deterministic framework when no LLM evaluator is active', async () => {
        const ctx = createMockMessageContext('', 'en');
        const handled = await pack.maybeHandle(ctx, '/review', 'Authentication security');
        expect(handled).toBe(true);
        expect(ctx.reply).toHaveBeenCalledWith(expect.stringContaining('[deterministic framework]'));
      });

      it('should execute pipeline stages sequentially and emit completion message', async () => {
        const mockRunner: PersonaTaskRunner = {
          runPersonaTask: jest.fn().mockImplementation(async (input) => ({
            ok: true,
            output: `Step executed for @${input.persona.id}: ${input.prompt}`,
          })),
        };
        const packWithRunner = new SharedSurfaceBotCommandPack({
          gatewayClient: mockGatewayClient as unknown as NonNullable<Parameters<typeof SharedSurfaceBotCommandPack>[0]>['gatewayClient'],
          personaRegistryService: registry,
          personaRunner: mockRunner,
        });

        const ctx = createMockMessageContext('', 'en');
        const handled = await packWithRunner.maybeHandle(ctx, '/bot', 'pipeline @executor -> @researcher audit code');
        expect(handled).toBe(true);
        expect(mockRunner.runPersonaTask).toHaveBeenCalledTimes(2);
        expect(ctx.reply).toHaveBeenCalledWith(expect.stringContaining('Pipeline Completed'));
      });

      it('should route natural ingress @persona <prompt> to the task runner and reply', async () => {
        const mockRunner: PersonaTaskRunner = {
          runPersonaTask: jest.fn().mockResolvedValue({
            ok: true,
            output: 'Executed task directly from mention',
          }),
        };
        const packWithRunner = new SharedSurfaceBotCommandPack({
          gatewayClient: mockGatewayClient as unknown as NonNullable<Parameters<typeof SharedSurfaceBotCommandPack>[0]>['gatewayClient'],
          personaRegistryService: registry,
          personaRunner: mockRunner,
        });

        const ctx = createMockMessageContext('', 'en');
        const handled = await packWithRunner.maybeHandle(ctx, '@executor', 'run migration scripts');
        expect(handled).toBe(true);
        expect(mockRunner.runPersonaTask).toHaveBeenCalledWith(
          expect.objectContaining({
            persona: expect.objectContaining({ id: 'executor' }),
            prompt: 'run migration scripts',
          }),
        );
        expect(ctx.reply).toHaveBeenCalledWith('Executed task directly from mention');
      });

      it('should route natural ingress pipeline @stage1 -> @stage2 to the pipeline executor', async () => {
        const mockRunner: PersonaTaskRunner = {
          runPersonaTask: jest.fn().mockImplementation(async (input) => ({
            ok: true,
            output: `Done by @${input.persona.id}`,
          })),
        };
        const packWithRunner = new SharedSurfaceBotCommandPack({
          gatewayClient: mockGatewayClient as unknown as NonNullable<Parameters<typeof SharedSurfaceBotCommandPack>[0]>['gatewayClient'],
          personaRegistryService: registry,
          personaRunner: mockRunner,
        });

        const ctx = createMockMessageContext('', 'en');
        const handled = await packWithRunner.maybeHandle(ctx, '@researcher', 'find bugs -> @executor fix bugs');
        expect(handled).toBe(true);
        expect(mockRunner.runPersonaTask).toHaveBeenCalledTimes(2);
        expect(ctx.reply).toHaveBeenCalledWith(expect.stringContaining('Pipeline Completed'));
      });
    });
  });
});
