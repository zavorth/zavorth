import { handleZavorthCliRegistryOpsCommand } from '../../src/presentation/cli/ZavorthCliRegistryOps.js';
import {
  buildCapabilityAutopilotCliSnapshot,
  formatCapabilityAutopilotSnapshot,
  resolveCapabilityAutopilotCliText,
} from '../../src/presentation/cli/ZavorthCliCapabilityAutopilotRenderer.js';

type AnyAsPartial = {
  /** Wraps a structural mock that satisfies a subset of a service contract. */
  <T>(input: unknown): T;
};
const asPartial = ((input: unknown) => input) as AnyAsPartial;


function createFlags(json: boolean) {
  return {
    command: null,
    repl: false,
    json,
    live: false,
    userId: 'grey',
    platform: 'web' as const,
    chatId: 'web:grey',
    sessionId: 'session-cli-personal-ops',
    workspaceHint: null,
    commandText: null,
  };
}

describe('Zavorth CLI Personal Ops Autopilot', () => {
  it('parses personal-ops text after subcommands', () => {
    expect(resolveCapabilityAutopilotCliText('preview "provider e budget"')).toBe('provider e budget');
  });

  it('renders capability autopilot JSON through the registry command', async () => {
    const writes: string[] = [];

    const result = await handleZavorthCliRegistryOpsCommand({
      runtime: asPartial({}),
      effectiveFlags: createFlags(true),
      commandName: 'capabilities',
      normalized: 'capabilities',
      args: 'preview "provider e budget"',
      writer: {
        line: (text) => writes.push(text),
        error: (text) => writes.push(text),
      },
    });

    expect(result).toEqual(expect.objectContaining({
      ok: true,
      handled: true,
    }));
    const payload = JSON.parse(writes[0] || '{}');
    expect(payload).toEqual(expect.objectContaining({
      contractVersion: '2026-05-03.capability',
      source: 'CapabilityAutopilotService',
      summary: expect.objectContaining({
        suggestionCount: expect.any(Number),
        approvalRequiredCount: expect.any(Number),
      }),
      policy: expect.objectContaining({
        noMutableActionExecuted: true,
        noAutorepairStarted: true,
        approvalsRequiredForMutation: true,
        previewBeforeAutorepair: true,
      }),
    }));
    expect(payload.surface.cliCommand).toContain('zavorth capability run');
  });

  it('formats a compact human summary', () => {
    const snapshot = buildCapabilityAutopilotCliSnapshot({
      text: 'diagnostique provider',
      userId: 'grey',
      sessionId: 'session-cli-personal-ops-human',
    });

    const text = formatCapabilityAutopilotSnapshot(snapshot);

    expect(text).toContain('Personal Ops Autopilot - Personal Ops Autopilot');
    expect(text).toContain('Suggestions');
    expect(text).toContain('no mutable action was executed');
    expect(text).toContain('ZavorthControl: /zavorthControl...sector=overview');
  });
});
