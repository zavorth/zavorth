import {
  handleZavorthCliCapabilityCommand,
  resetSharedTelemetryAuditor,
} from '../../../src/presentation/cli/capability/ZavorthCliCapabilityNamespace.js';
import { executeZavorthCliCommand } from '../../../src/presentation/cli/ZavorthCliRegistry.js';
import { PantheonTelemetryAuditor } from '../../../src/domain/ecosystem/catalog/PantheonTelemetryAuditor.js';
import type {
  CliWriter,
  ZavorthCliFlags,
  ZavorthCliRuntime,
} from '../../../src/presentation/cli/ZavorthCliContract.js';
import type { ZavorthCatalogEntry } from '../../../src/contracts/catalog/ZavorthCatalogManifestContract.js';
import { computeContentHash } from '../../../src/contracts/catalog/ZavorthCatalogManifestContract.js';

describe('ZavorthCliCapabilityNamespace', () => {
  let lines: string[];
  let errors: string[];
  let mockWriter: CliWriter;
  let auditor: PantheonTelemetryAuditor;

  const sampleEntry: ZavorthCatalogEntry = {
    id: 'tool-postgres-backup',
    name: 'Postgres Backup Tool',
    description: 'Creates automated snapshot backups of Postgres databases',
    source: 'bundled',
    kind: 'skill',
    version: '1.0.0',
    contentHash: computeContentHash('backup-code'),
    permissions: ['fs_write', 'network_outbound'],
    secrets: ['env:DB_PASS'],
    blastRadius: ['fs_write', 'network_outbound'],
    compat: ['zavorth>=1.0'],
    effects: [{ kind: 'backup', inverse: 'restore' }],
    lane: 'stable',
    tier: 'probation',
    tags: ['database', 'postgres', 'backup'],
  };

  beforeEach(() => {
    resetSharedTelemetryAuditor();
    lines = [];
    errors = [];
    mockWriter = {
      line: (text: string) => {
        lines.push(text);
      },
      error: (text: string) => {
        errors.push(text);
      },
    };
    auditor = new PantheonTelemetryAuditor();
    auditor.federation.registerLocalCapability(sampleEntry);
  });

  it('ignores unrelated commands and returns null', async () => {
    const result = await handleZavorthCliCapabilityCommand({
      runtime: {} as ZavorthCliRuntime,
      effectiveFlags: {} as ZavorthCliFlags,
      commandName: 'unrelated',
      args: '',
      writer: mockWriter,
      auditor,
    });
    expect(result).toBeNull();
  });

  it('handles "capability connect" to add a new federation source', async () => {
    const result = await handleZavorthCliCapabilityCommand({
      runtime: {} as ZavorthCliRuntime,
      effectiveFlags: {} as ZavorthCliFlags,
      commandName: 'capability',
      args: 'connect https://peer.enterprise.internal/catalog.json --id enterprise-mesh --trust 0.95',
      writer: mockWriter,
      auditor,
    });

    expect(result?.ok).toBe(true);
    expect(lines.some((l) => l.includes('Connected catalog source "enterprise-mesh"'))).toBe(true);
    expect(auditor.federation.listSources().some((s) => s.id === 'enterprise-mesh')).toBe(true);
  });

  it('handles "capability install" without consent by returning staging preview', async () => {
    const result = await handleZavorthCliCapabilityCommand({
      runtime: {} as ZavorthCliRuntime,
      effectiveFlags: {} as ZavorthCliFlags,
      commandName: 'capability',
      args: 'install tool-postgres-backup',
      writer: mockWriter,
      auditor,
    });

    expect(result?.ok).toBe(true);
    expect(lines.some((l) => l.includes('[STAGING PREVIEW]'))).toBe(true);
    expect(lines.some((l) => l.includes('--consent'))).toBe(true);
  });

  it('handles "capability install" with --consent to activate probation', async () => {
    const result = await handleZavorthCliCapabilityCommand({
      runtime: {} as ZavorthCliRuntime,
      effectiveFlags: {} as ZavorthCliFlags,
      commandName: 'capability',
      args: 'install tool-postgres-backup --consent',
      writer: mockWriter,
      auditor,
    });

    expect(result?.ok).toBe(true);
    expect(lines.some((l) => l.includes('[INSTALLED] tool-postgres-backup'))).toBe(true);
    expect(auditor.profile.getNode('cap:pinned:tool-postgres-backup')).toBeDefined();
  });

  it('handles "capability why" to explain provenance, trust, and tier', async () => {
    const result = await handleZavorthCliCapabilityCommand({
      runtime: {} as ZavorthCliRuntime,
      effectiveFlags: {} as ZavorthCliFlags,
      commandName: 'capability',
      args: 'why tool-postgres-backup',
      writer: mockWriter,
      auditor,
    });

    expect(result?.ok).toBe(true);
    expect(lines.some((l) => l.includes('Capability: Postgres Backup Tool'))).toBe(true);
    expect(lines.some((l) => l.includes('Content Address: sha256:'))).toBe(true);
  });

  it('supports canonical top-level "why" verb shortcut', async () => {
    const result = await handleZavorthCliCapabilityCommand({
      runtime: {} as ZavorthCliRuntime,
      effectiveFlags: {} as ZavorthCliFlags,
      commandName: 'why',
      args: 'tool-postgres-backup',
      writer: mockWriter,
      auditor,
    });

    expect(result?.ok).toBe(true);
    expect(lines.some((l) => l.includes('Postgres Backup Tool'))).toBe(true);
  });

  it('handles "capability audit" to list pinned capabilities and telemetry', async () => {
    // Install with consent first
    await auditor.install('tool-postgres-backup', { consent: true });

    const result = await handleZavorthCliCapabilityCommand({
      runtime: {} as ZavorthCliRuntime,
      effectiveFlags: {} as ZavorthCliFlags,
      commandName: 'capability',
      args: 'audit',
      writer: mockWriter,
      auditor,
    });

    expect(result?.ok).toBe(true);
    expect(lines.some((l) => l.includes('Capability Telemetry Audit'))).toBe(true);
    expect(lines.some((l) => l.includes('tool-postgres-backup'))).toBe(true);
  });

  it('integrates cleanly with executeZavorthCliCommand registry dispatcher', async () => {
    const runtimeMock = {
      experienceCoreService: undefined,
      commandService: undefined,
    } as unknown as ZavorthCliRuntime;

    const result = await executeZavorthCliCommand({
      rawInput: 'capability list',
      flags: {} as ZavorthCliFlags,
      resolveRuntime: async () => runtimeMock,
      writer: mockWriter,
    });

    expect(result.handled).toBe(true);
    expect(result.ok).toBe(true);
    expect(lines.some((l) => l.includes('Federation Sources'))).toBe(true);
  });
});
