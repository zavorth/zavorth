import { handleZavorthCliRegistryOpsCommand } from '../../src/presentation/cli/ZavorthCliRegistryOps.js';
import {
  buildProductEntryRuntimeCliSnapshot,
  formatProductEntryRuntimeSnapshot,
  resolveProductEntryRuntimeCliText,
} from '../../src/presentation/cli/ZavorthCliProductEntryRuntimeRenderer.js';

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
    sessionId: 'session-cli-product-entry',
    workspaceHint: null,
    commandText: null,
  };
}

describe('Zavorth CLI Product Entry Runtime Channel mesh7', () => {
  it('parses product-entry text after aliases', () => {
    expect(resolveProductEntryRuntimeCliText('product-entry "first use"')).toBe('first use');
    expect(resolveProductEntryRuntimeCliText('first-run-runtime latest')).toBe('');
  });

  it('renders product entry JSON through the registry command', async () => {
    const writes: string[] = [];

    const result = await handleZavorthCliRegistryOpsCommand({
      runtime: asPartial({}),
      effectiveFlags: createFlags(true),
      commandName: 'product-entry',
      normalized: 'product-entry',
      args: 'product-entry "primeiro uso"',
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
      contractVersion: '2026-05-04.product-entry',
      source: 'ProductEntryRuntimeService',
      status: 'handoff_to_agent_runtime',
      firstRun: expect.objectContaining({
        profileConfigured: true,
        personalizationPending: false,
      }),
      readiness: expect.objectContaining({
        productizationEvidenceLinked: true,
        firstRunRequired: false,
        handoffToAgentRuntime: true,
      }),
      policy: expect.objectContaining({
        noProfileWritePerformed: true,
        noRuntimePersistentStart: true,
        firstRunStateSharedAcrossSurfaces: true,
        secretsSerialized: false,
      }),
    }));
    expect(payload.surface.cliCommand).toContain('zavorth product-entry');
  });

  it('formats a compact human summary', () => {
    const snapshot = buildProductEntryRuntimeCliSnapshot({
      text: 'primeiro uso',
      userId: 'grey',
      sessionId: 'session-cli-product-entry-human',
    });

    const text = formatProductEntryRuntimeSnapshot(snapshot);

    expect(text).toContain('Product Entry Runtime / First Run - Channel mesh7');
    expect(text).toMatch(/snapshot|profile|Product Entry|First Run/i);
    expect(text).toContain('first-run and state are shared across surfaces');
    expect(text).toContain('ZavorthControl: /zavorthControl...runId=');
  });
});
