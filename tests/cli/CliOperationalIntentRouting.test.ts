import { executeCliUniversalAgentRuntime } from '../../src/presentation/cli/ZavorthCliFlowHelpers';
import { ZavorthAgentGateway } from '../../src/runtime/agent';

type AnyAsPartial = {
  /** Wraps a structural mock that satisfies a subset of a service contract. */
  <T>(input: unknown): T;
};
const asPartial = ((input: unknown) => input) as AnyAsPartial;


function createFlags(command: string | null = null): unknown {
  return {
    command,
    repl: true,
    json: false,
    live: false,
    userId: 'cli-user',
    platform: 'web',
    chatId: 'cli-chat',
    sessionId: 'cli-session',
    workspaceHint: null,
    commandText: null,
  };
}

describe('CLI operational intent routing', () => {
  it('routes low-signal CLI chat through the universal agent run path without a canned greeting shortcut', async () => {
    const agentGateway = new ZavorthAgentGateway({
      now: () => new Date('2026-04-26T18:00:00.000Z'),
      idFactory: (prefix) => `${prefix}-cli-intent`,
      executor: async ({ request }) => {
        const text = request.text || '';
        return {
          ok: true,
          status: 'completed',
          summary: `Received: "${text}"`,
          replies: [{ text: `Received: "${text}"` }],
        };
      },
    });
    const unifiedGateway = {
      handleEvent: jest.fn(async (event: unknown) => {
        await event.reply('Ola pelo CLI legado.');
        return {
          responseText: 'Ola pelo CLI legado.',
          surface: event.surface,
          intentCategory: 'conversation',
        };
      }),
    };
    const output: string[] = [];
    const writer = {
      line: jest.fn((text: string) => output.push(text)),
      error: jest.fn(),
    };

    const result = await executeCliUniversalAgentRuntime(
      asPartial({ agentGateway, legacyUnifiedGateway: unifiedGateway }),
      'ola',
      createFlags(null),
      writer,
    );

    expect(result.ok).toBe(true);
    expect(unifiedGateway.handleEvent).not.toHaveBeenCalled();
    expect(agentGateway.buildSnapshot({ activeSessionId: 'cli-session' }).activeRun).toEqual(expect.objectContaining({
      channel: 'cli',
      input: 'ola',
      metadata: expect.objectContaining({
        responseDecision: expect.objectContaining({
          responsePath: 'fast-chat',
          shouldShowArtifactInChat: false,
        }),
        legacyUnifiedGatewayAvailable: true,
        legacyUnifiedGatewayBypassed: true,
      }),
    }));
    const rendered = output.join('\n');
    expect(rendered).toContain('Received: "ola"');
    expect(rendered).not.toContain('Oi. Estou aqui, pronto para continuar pelo Zavorth.');
  });

  it('honors explicit CLI task execution', async () => {
    const agentGateway = new ZavorthAgentGateway({
      now: () => new Date('2026-04-26T18:10:00.000Z'),
      idFactory: (prefix) => `${prefix}-cli-task`,
    });
    const unifiedGateway = {
      handleEvent: jest.fn(async (event: unknown) => {
        await event.reply('Executado pelo gateway legado.');
        return {
          responseText: 'Executado pelo gateway legado.',
          surface: event.surface,
          intentCategory: 'delegated',
        };
      }),
    };
    const writer = { line: jest.fn(), error: jest.fn() };

    const result = await executeCliUniversalAgentRuntime(
      asPartial({ agentGateway, legacyUnifiedGateway: unifiedGateway }),
      'ola',
      createFlags('task'),
      writer,
    );

    expect(result.ok).toBe(true);
    expect(unifiedGateway.handleEvent).not.toHaveBeenCalled();
    expect(agentGateway.buildSnapshot({ activeSessionId: 'cli-session' }).activeRun).toEqual(expect.objectContaining({
      channel: 'cli',
      input: expect.stringContaining('ola'),
      metadata: expect.objectContaining({
        responseDecision: expect.objectContaining({
          responsePath: 'agent-runtime',
        }),
      }),
    }));
  });

  it('routes English light greetings through the same agent path instead of a canned hello', async () => {
    const agentGateway = new ZavorthAgentGateway({
      now: () => new Date('2026-04-26T18:05:00.000Z'),
      idFactory: (prefix) => `${prefix}-cli-english-greeting`,
      executor: async ({ request }) => {
        const text = request.text || '';
        return {
          ok: true,
          status: 'completed',
          summary: `Received: "${text}"`,
          replies: [{ text: `Received: "${text}"` }],
        };
      },
    });
    const unifiedGateway = {
      handleEvent: jest.fn(async (event: unknown) => {
        await event.reply('Legacy hello.');
        return {
          responseText: 'Legacy hello.',
          surface: event.surface,
          intentCategory: 'conversation',
        };
      }),
    };
    const output: string[] = [];
    const writer = {
      line: jest.fn((text: string) => output.push(text)),
      error: jest.fn(),
    };

    const result = await executeCliUniversalAgentRuntime(
      asPartial({ agentGateway, legacyUnifiedGateway: unifiedGateway }),
      'hello',
      createFlags(null),
      writer,
    );

    expect(result.ok).toBe(true);
    expect(unifiedGateway.handleEvent).not.toHaveBeenCalled();
    const rendered = output.join('\n');
    expect(rendered).toContain('Received: "hello"');
    expect(rendered).not.toContain('Hi. I am here and ready to continue with Zavorth.');
  });
});
