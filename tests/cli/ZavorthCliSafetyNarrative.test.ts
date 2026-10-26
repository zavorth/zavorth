import { handleZavorthCliRegistryOpsCommand } from '../../src/presentation/cli/ZavorthCliRegistryOps.js';
import {
  buildSafetyNarrativeCliSnapshot,
  formatSafetyNarrativeSnapshot,
  resolveSafetyNarrativeCliText,
} from '../../src/presentation/cli/ZavorthCliSafetyNarrativeRenderer.js';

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
    sessionId: 'session-cli-safety',
    workspaceHint: null,
    commandText: null,
  };
}

describe('Zavorth CLI Safety Narrative', () => {
  it('parses quoted safety input', () => {
    expect(resolveSafetyNarrativeCliText('"explique por que bloqueou"')).toBe('explique por que bloqueou');
  });

  it('renders safety JSON through the registry command', async () => {
    const writes: string[] = [];

    const result = await handleZavorthCliRegistryOpsCommand({
      runtime: asPartial({}),
      effectiveFlags: createFlags(true),
      commandName: 'safety',
      normalized: 'safety',
      args: 'write_file and shell.exec',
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
      contractVersion: '2026-05-03.safety-narrative',
      highRiskBlockPresent: true,
      policy: expect.objectContaining({
        alternativesDoNotExecute: true,
        naturalLanguageDoesNotBypassPolicy: true,
      }),
    }));
    expect(payload.alternatives.length).toBeGreaterThan(0);
  });

  it('formats a compact human summary', () => {
    const snapshot = buildSafetyNarrativeCliSnapshot({
      text: 'write_file and shell.exec',
      userId: 'grey',
      sessionId: 'session-cli-safety-human',
    });

    const text = formatSafetyNarrativeSnapshot(snapshot);

    expect(text).toContain('Safety Narrative - Safety Narrative');
    expect(text).toContain('Safe alternatives');
    expect(text).toContain('ZavorthControl: /zavorthControl...sector=overview');
  });
});
