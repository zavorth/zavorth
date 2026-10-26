/**
 * Unified package catalog search behavior contracts.
 *
 * One query spans every package kind the contract exposes (capability,
 * skill, provider, channel) through a single service, so each surface
 * can share the same catalog entry point: matching is uniform and
 * case-insensitive across id, name, description and tags, counts are
 * reported per kind, an empty query is rejected up front, and one
 * unavailable catalog never takes the others down.
 */

import { PackageCatalogSearchService } from '../../../../src/domain/ecosystem/package-manifests/PackageCatalogSearchService.js';
import { handleZavorthPackageCliCommand } from '../../../../src/presentation/cli/commands/ZavorthPackageCliCommand.js';
import type { ZavorthCliFlags, CliWriter } from '../../../../src/presentation/cli/ZavorthCliContract.js';

function makeSeededService(): PackageCatalogSearchService {
  return new PackageCatalogSearchService({
    curatedMarketplace: {
      list: () => ({
        entries: [
          {
            id: 'zavorth-data-pipeline',
            name: 'Data Pipeline',
            summary: 'Streaming data capability',
            tags: ['data', 'etl'],
          },
        ],
      }),
    },
    skillCatalog: {
      list: () => ({
        entries: [
          {
            id: 'data-analysis',
            name: 'Data Analysis',
            source: 'local',
            summary: 'Analyze local datasets',
          },
        ],
      }),
    },
    providerRegistry: {
      getAll: () => [
        {
          id: 'datastack',
          name: 'DataStack',
          category: 'local',
          envKey: 'DATASTACK_API_KEY',
          protocol: 'openai_compatible',
          runtimeSupported: true,
          custom: false,
        },
      ],
    },
    channelRegistry: {
      listChannels: () => [
        {
          id: 'data-relay',
          label: 'Data Relay',
          readiness: 'ready',
          configured: true,
          transport: 'webhook',
          notes: ['Relays data events'],
          features: {
            sessionList: true,
            sessionHistory: true,
            sessionSend: true,
            sessionSpawn: false,
            attachments: false,
            threads: false,
            groupPolicy: false,
          },
        },
      ],
    },
  });
}

function makeFlags(overrides: Partial<ZavorthCliFlags> = {}): ZavorthCliFlags {
  return {
    command: null,
    repl: false,
    json: false,
    live: false,
    userId: 'test-user',
    platform: 'web',
    chatId: 'chat-1',
    sessionId: 'session-1',
    workspaceHint: null,
    commandText: null,
    headless: false,
    approvalMode: null,
    ...overrides,
  };
}

function makeWriter(): { writer: CliWriter; lines: string[] } {
  const lines: string[] = [];
  const writer: CliWriter = {
    line: (text: string) => {
      lines.push(text);
    },
    error: (text: string) => {
      lines.push(text);
    },
  };
  return { writer, lines };
}

describe('PackageCatalogSearchService', () => {
  it('returns matching rows across all four kinds with per-kind counts', () => {
    const result = makeSeededService().search('data');

    expect(result.ok).toBe(true);
    expect(result.rows).toHaveLength(4);
    expect(result.rows.map((row) => row.kind)).toEqual(['capability', 'skill', 'provider', 'channel']);
    expect(result.counts).toEqual({ capability: 1, skill: 1, provider: 1, channel: 1 });
    expect(result.rows[0].id).toBe('zavorth-data-pipeline');
    expect(result.rows[3].id).toBe('data-relay');
  });

  it('matches case-insensitively over id, name, description and tags', () => {
    const service = makeSeededService();

    const upper = service.search('DATA');
    expect(upper.rows.map((row) => row.id)).toEqual([
      'zavorth-data-pipeline',
      'data-analysis',
      'datastack',
      'data-relay',
    ]);

    const tagOnly = service.search('etl');
    expect(tagOnly.rows.map((row) => row.id)).toEqual(['zavorth-data-pipeline']);

    const none = service.search('does-not-exist');
    expect(none.ok).toBe(true);
    expect(none.rows).toEqual([]);
  });

  it('rejects an empty query before touching any catalog', () => {
    const result = makeSeededService().search('   ');

    expect(result.ok).toBe(false);
    expect(result.rows).toEqual([]);
    expect(result.findings).toEqual(['A search query is required.']);
  });

  it('keeps the remaining kinds when one catalog is unavailable', () => {
    const service = new PackageCatalogSearchService({
      curatedMarketplace: {
        list: () => {
          throw new Error('catalog read failed');
        },
      },
      skillCatalog: {
        list: () => ({
          entries: [{ id: 'skill-backup', name: 'Backup Skill', source: 'local' }],
        }),
      },
      providerRegistry: { getAll: () => [] },
      channelRegistry: { listChannels: () => [] },
    });

    const result = service.search('backup');

    expect(result.ok).toBe(true);
    expect(result.rows.map((row) => row.id)).toEqual(['skill-backup']);
    expect(result.findings).toEqual(['capability catalog unavailable: catalog read failed']);
  });

  it('runs the same search from the package CLI, grouped by kind', async () => {
    const { writer, lines } = makeWriter();

    const result = await handleZavorthPackageCliCommand({
      args: ['search', 'data'],
      flags: makeFlags(),
      writer,
      searchService: makeSeededService(),
    });

    expect(result.ok).toBe(true);
    const output = lines.join('\n');
    expect(output).toContain('zavorth-data-pipeline');
    expect(output).toContain('data-analysis');
    expect(output).toContain('datastack');
    expect(output).toContain('data-relay');
  });

  it('emits machine-readable JSON for the CLI with the json flag', async () => {
    const { writer, lines } = makeWriter();

    const result = await handleZavorthPackageCliCommand({
      args: ['search', 'data'],
      flags: makeFlags({ json: true }),
      writer,
      searchService: makeSeededService(),
    });

    expect(result.ok).toBe(true);
    const parsed = JSON.parse(lines.join('\n')) as {
      rows: Array<{ kind: string; id: string }>;
      counts: Record<string, number>;
    };
    expect(parsed.rows).toHaveLength(4);
    expect(parsed.counts.capability).toBe(1);
    expect(parsed.counts.channel).toBe(1);
  });

  it('fails the CLI call when the query is missing', async () => {
    const { writer } = makeWriter();

    const result = await handleZavorthPackageCliCommand({
      args: ['search'],
      flags: makeFlags(),
      writer,
      searchService: makeSeededService(),
    });

    expect(result.ok).toBe(false);
    expect(result.error).toBe('A search query is required.');
  });
});
