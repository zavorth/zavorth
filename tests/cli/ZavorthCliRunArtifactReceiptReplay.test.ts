import { handleZavorthCliRegistryOpsCommand } from '../../src/presentation/cli/ZavorthCliRegistryOps.js';
import {
  buildRunArtifactReceiptReplayCliSnapshot,
  formatRunArtifactReceiptReplaySnapshot,
  resolveRunArtifactReceiptReplayCliText,
} from '../../src/presentation/cli/ZavorthCliRunArtifactReceiptReplayRenderer.js';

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
    sessionId: 'session-cli-replay-hardening',
    workspaceHint: null,
    commandText: null,
  };
}

describe('Zavorth CLI run/artifact/receipt replay hardening', () => {
  it('parses replay text after aliases', () => {
    expect(resolveRunArtifactReceiptReplayCliText('replay "auditar run"')).toBe('auditar run');
    expect(resolveRunArtifactReceiptReplayCliText('receipt-replay latest')).toBe('');
  });

  it('renders replay hardening JSON through the registry command', async () => {
    const writes: string[] = [];

    const result = await handleZavorthCliRegistryOpsCommand({
      runtime: asPartial({}),
      effectiveFlags: createFlags(true),
      commandName: 'replay',
      normalized: 'replay',
      args: 'replay "auditar artifacts"',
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
      contractVersion: '2026-05-04.receipt-replay',
      source: 'RunArtifactReceiptReplayService',
      summary: expect.objectContaining({
        frameCount: expect.any(Number),
        artifactLinkCount: 1,
        replayable: true,
      }),
      policy: expect.objectContaining({
        replayUsesReceiptsOnly: true,
        noFilesystemReadPerformed: true,
        secretsSerialized: false,
      }),
    }));
    expect(payload.surface.cliCommand).toContain('zavorth replay');
  });

  it('formats a compact human summary', () => {
    const snapshot = buildRunArtifactReceiptReplayCliSnapshot({
      text: 'auditar artifact',
      userId: 'grey',
      sessionId: 'session-cli-replay-hardening-human',
    });

    const text = formatRunArtifactReceiptReplaySnapshot(snapshot);

    expect(text).toContain('Run / Artifact / Receipt Replay Hardening - Channel mesh5');
    expect(text).toMatch(/replay|tools|Artifact|Receipt/i);
    expect(text).toContain('artifact content was not invented');
    expect(text).toContain('ZavorthControl: /zavorthControl...runId=');
  });
});
