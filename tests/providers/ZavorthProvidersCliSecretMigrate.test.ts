import { describe, expect, it, jest, beforeEach } from '@jest/globals';
import type { CliWriter, ZavorthCliFlags } from '../../src/presentation/cli/ZavorthCliContract.js';
import type { ProviderSecretMigrationReport } from '../../src/domain/providers/infrastructure/migration/ProviderSecretMigrationService.js';

const migrateMock = jest.fn<
  (options: { projectRoot?: string; dryRun?: boolean }) => Promise<ProviderSecretMigrationReport>
>();

jest.mock('../../src/domain/providers/infrastructure/migration/ProviderSecretMigrationService', () => ({
  ProviderSecretMigrationService: class {
    migrate = migrateMock;
  },
}));

import { handleZavorthProvidersCliCommand } from '../../src/presentation/cli/commands/ZavorthProvidersCliCommand.js';

function makeReport(overrides: Partial<ProviderSecretMigrationReport> = {}): ProviderSecretMigrationReport {
  return {
    dryRun: true,
    entries: [
      {
        providerId: 'my-api',
        kind: 'apiKey',
        secretRef: null,
        keySuffix: '9f3a',
        keyFingerprint: 'fp-1',
      },
    ],
    plaintextCredentialCount: 1,
    skippedProviders: [],
    backupPath: null,
    yamlPath: '/tmp/zavorth.yml',
    applied: false,
    ...overrides,
  };
}

describe('zavorth providers secret migrate (CLI wiring)', () => {
  const dummyFlags = {
    command: null,
    repl: false,
    json: false,
    live: false,
    userId: 'test',
    chatId: 'test',
    sessionId: 'test',
    workspaceHint: null,
    commandText: null,
    headless: true,
    approvalMode: null,
    quiet: true,
  } as unknown as ZavorthCliFlags;

  const createMockWriter = () => {
    const lines: string[] = [];
    const writer: CliWriter = {
      write: (text: string) => lines.push(text),
      line: (text: string) => lines.push(text),
      error: (text: string) => lines.push(text),
    };
    return { writer, lines };
  };

  beforeEach(() => {
    migrateMock.mockReset();
  });

  it('forwards --dry-run and renders the dry-run plan without applying', async () => {
    migrateMock.mockResolvedValue(makeReport());
    const { writer, lines } = createMockWriter();

    const res = await handleZavorthProvidersCliCommand({
      args: ['secret', 'migrate', '--dry-run'],
      flags: dummyFlags,
      writer,
    });

    expect(res.ok).toBe(true);
    expect(migrateMock).toHaveBeenCalledWith({ dryRun: true });
    const out = lines.join('\n');
    expect(out).toContain('DRY RUN');
    expect(out).toContain('my-api');
    expect(out).toContain('••••9f3a');
    expect(out).toContain('Dry run only');
  });

  it('applies the migration when --dry-run is absent and reports the backup path', async () => {
    migrateMock.mockResolvedValue(
      makeReport({
        dryRun: false,
        applied: true,
        secretRef: undefined,
        entries: [
          {
            providerId: 'my-api',
            kind: 'apiKey',
            secretRef: 'ref-1',
            keySuffix: '9f3a',
            keyFingerprint: 'fp-1',
          },
        ],
        backupPath: '/tmp/zavorth.yml.bak-2026',
      }),
    );
    const { writer, lines } = createMockWriter();

    const res = await handleZavorthProvidersCliCommand({
      args: ['secret', 'migrate'],
      flags: dummyFlags,
      writer,
    });

    expect(res.ok).toBe(true);
    expect(migrateMock).toHaveBeenCalledWith({ dryRun: false });
    const out = lines.join('\n');
    expect(out).toContain('ref-1');
    expect(out).toContain('/tmp/zavorth.yml.bak-2026');
    expect(out).not.toContain('Dry run only');
  });

  it('renders the nothing-to-migrate happy path as success', async () => {
    migrateMock.mockResolvedValue(
      makeReport({
        entries: [],
        plaintextCredentialCount: 0,
        skippedProviders: ['my-api'],
      }),
    );
    const { writer, lines } = createMockWriter();

    const res = await handleZavorthProvidersCliCommand({
      args: ['secret', 'migrate', '--dry-run'],
      flags: dummyFlags,
      writer,
    });

    expect(res.ok).toBe(true);
    expect(lines.join('\n')).toContain('No plaintext provider credentials found');
  });

  it('rejects unknown secret actions', async () => {
    const { writer, lines } = createMockWriter();

    const res = await handleZavorthProvidersCliCommand({
      args: ['secret', 'rotate'],
      flags: dummyFlags,
      writer,
    });

    expect(res.ok).toBe(false);
    expect(lines.join('\n')).toContain('Unknown secret action');
  });

  it('emits machine-readable JSON with --json', async () => {
    migrateMock.mockResolvedValue(makeReport());
    const { writer, lines } = createMockWriter();

    const res = await handleZavorthProvidersCliCommand({
      args: ['secret', 'migrate', '--dry-run'],
      flags: { ...dummyFlags, json: true },
      writer,
    });

    expect(res.ok).toBe(true);
    const parsed = JSON.parse(lines[0]) as ProviderSecretMigrationReport;
    expect(parsed.dryRun).toBe(true);
    expect(parsed.entries[0].providerId).toBe('my-api');
  });
});
