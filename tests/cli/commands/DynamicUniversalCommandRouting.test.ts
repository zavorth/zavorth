import { describe, it, expect, beforeEach, jest } from '@jest/globals';
import { executeZavorthCliCommand } from '../../../src/presentation/cli/ZavorthCliRegistry.js';
import { globalCommandRegistry } from '../../../src/domain/execution/infrastructure/commands/UniversalCommandRegistry.js';
import { initializeBuiltinCommands } from '../../../src/domain/execution/infrastructure/commands/index.js';
import { type UniversalCommandDescriptor } from '../../../src/domain/execution/infrastructure/commands/application/contracts/UniversalCommandContract.js';
import {
  dispatchSharedSurfaceBuiltinCommand,
  dispatchSharedSurfaceCommandPacks,
} from '../../../src/domain/surface/presentation/shared-surface/SharedSurfaceCommandDispatch.js';
import type { CliWriter, ZavorthCliFlags, ZavorthCliRuntime } from '../../../src/presentation/cli/ZavorthCliContract.js';
import type { IMessageContext } from '../../../src/contracts/core/IMessageBroker.js';

type AnyAsPartial = {
  /** Wraps a structural mock that satisfies a subset of a service contract. */
  <T>(input: unknown): T;
};
const asPartial = ((input: unknown) => input) as AnyAsPartial;

describe('Dynamic Universal Command Routing (Omnichannel 3-in-1)', () => {
  const dummyFlags: ZavorthCliFlags = {
    command: null,
    repl: false,
    json: false,
    live: false,
    userId: 'test-operator',
    platform: 'terminal',
    chatId: 'cli:test-operator',
    sessionId: 'session-test-operator',
    workspaceHint: process.cwd(),
    commandText: null,
    headless: false,
    approvalMode: null,
  };

  const dummyRuntime = async (): Promise<ZavorthCliRuntime> => ({
    runtimeContext: {} as any,
    experienceCoreService: null as any,
    agentGateway: null as any,
    commandService: null as any,
  });

  beforeEach(() => {
    initializeBuiltinCommands();
  });

  it('routes "posture --json" dynamically from CLI without hardcoded registry checks', async () => {
    const lines: string[] = [];
    const errors: string[] = [];
    const writer: CliWriter = {
      line: (text: string) => lines.push(text),
      error: (text: string) => errors.push(text),
    };

    const result = await executeZavorthCliCommand({
      rawInput: 'posture --json',
      flags: { ...dummyFlags, json: true },
      resolveRuntime: dummyRuntime,
      writer,
    });

    expect(result.ok).toBe(true);
    expect(result.handled).toBe(true);
    expect(lines.length).toBeGreaterThan(0);
    const parsed = JSON.parse(lines[0]);
    expect(parsed.activeProfile).toBe('personal');
    expect(Array.isArray(parsed.postures)).toBe(true);
  });

  it('routes "agent discover --json" dynamically from CLI through UniversalCommandRegistry', async () => {
    const lines: string[] = [];
    const errors: string[] = [];
    const writer: CliWriter = {
      line: (text: string) => lines.push(text),
      error: (text: string) => errors.push(text),
    };

    const result = await executeZavorthCliCommand({
      rawInput: 'agent discover --json',
      flags: { ...dummyFlags, json: true },
      resolveRuntime: dummyRuntime,
      writer,
    });

    expect(result.ok).toBe(true);
    expect(result.handled).toBe(true);
    expect(lines.length).toBeGreaterThan(0);
    const parsed = JSON.parse(lines[0]);
    expect(parsed.ok).toBe(true);
    expect(Array.isArray(parsed.candidates)).toBe(true);
  });

  it('allows dynamic registration of custom commands that instantly work in CLI with zero router code changes', async () => {
    const dynamicDescriptor: UniversalCommandDescriptor<{ message?: string }> = {
      id: 'custom.dynamic.echo',
      name: 'Dynamic Echo Command',
      description: 'Echoes back messages dynamically.',
      toolName: 'custom_dynamic_echo',
      slashAliases: ['/dynamicecho', 'dynamicecho'],
      group: 'general',
      riskLevel: 'read_only',
      requiresApproval: false,
      execute: async (args) => ({
        success: true,
        message: `Echo: ${args.message || 'empty'}`,
        formattedOutput: `[DYNAMIC_ECHO] ${args.message || 'empty'}`,
      }),
    };

    globalCommandRegistry.register(dynamicDescriptor);

    const lines: string[] = [];
    const writer: CliWriter = {
      line: (text: string) => lines.push(text),
      error: () => {},
    };

    const result = await executeZavorthCliCommand({
      rawInput: 'dynamicecho message="hello world"',
      flags: dummyFlags,
      resolveRuntime: dummyRuntime,
      writer,
    });

    expect(result.ok).toBe(true);
    expect(result.handled).toBe(true);
    expect(lines).toContain('[DYNAMIC_ECHO] hello world');
  });

  it('dispatches registry slash commands on any shared surface channel (e.g. Telegram / Discord / Desktop)', async () => {
    const replies: string[] = [];
    const mockContext: IMessageContext = {
      platform: 'telegram',
      userId: 'tg-user-42',
      chatId: 'tg-chat-99',
      isGroup: false,
      rawText: '/posture --json',
      transport: 'slash_command',
      locale: 'en',
      reply: async (text: string) => {
        replies.push(text);
      },
      editMessage: async () => undefined,
    };

    const mockPacksContext = {
      ctx: mockContext,
      command: {
        command_type: '/posture',
        command_args: '--json',
        raw_text: '/posture --json',
      },
      controlPlaneCommandPack: { maybeHandle: async () => false },
      accessCommandPack: { maybeHandle: async () => false },
      ecosystemCommandPack: { maybeHandle: async () => false },
      integrationHubCommandPack: { maybeHandle: async () => false },
      integrationCommandPack: { maybeHandle: async () => false },
      learningCommandPack: { maybeHandle: async () => false },
      memoryCommandPack: { maybeHandle: async () => false },
      operationsCommandPack: { maybeHandle: async () => false },
      runtimeMaintenanceCommandPack: { maybeHandle: async () => false },
      watchModeCommandPack: { maybeHandle: async () => false },
      sessionNodeCommandPack: { maybeHandle: async () => false },
      workflowGovernanceCommandPack: { maybeHandleCommand: async () => false },
    };

    // Pack dispatch does not own registry aliases. The builtin dispatch stage
    // runs right after the packs in SharedSurfaceCommandService and reaches
    // the universal registry, so dynamic commands work on every surface.
    const packed = await dispatchSharedSurfaceCommandPacks(mockPacksContext);
    expect(packed).toBe(false);

    const handled = await dispatchSharedSurfaceBuiltinCommand(asPartial({
      ctx: mockContext,
      command: mockPacksContext.command,
      runtimeDiagnostics: { writeSnapshot: () => ({}) },
      presentationCommandPack: {
        renderHelp: () => '',
        handleCommandCatalog: async () => undefined,
        handleStatus: async () => undefined,
        formatSecurityMeshReply: async () => '',
      },
      desktopCommandPack: {
        handleDoctor: jest.fn(),
        handleProductMode: jest.fn(),
        handleCompanion: jest.fn(),
        handleWorkspace: jest.fn(),
        handleProject: jest.fn(),
      },
      gatewayToolingCommandPack: {
        handleModels: jest.fn(),
        handleAIGateway: jest.fn(),
        handleGateway: jest.fn(),
        handleTools: jest.fn(),
        handleHooks: jest.fn(),
      },
      codexRemoteCommandPack: { handle: jest.fn() },
      zavorthBridgeMobileCommandPack: { handle: jest.fn() },
      tenantGovernanceCommandPack: { handleTeams: jest.fn(), handleTenants: jest.fn() },
      capabilityCommandPack: {
        buildCapabilitiesReply: jest.fn(),
        handleEnable: jest.fn(),
        handleDisable: jest.fn(),
      },
      taskControlCommandPack: {
        handleTaskApprovalCommand: jest.fn(),
        handleTaskRejectionCommand: jest.fn(),
        handleTaskUndoCommand: jest.fn(),
      },
    }));

    expect(handled).toBe(true);
    expect(replies.length).toBeGreaterThan(0);
    expect(replies[0]).toContain('activeProfile');
  });
});
