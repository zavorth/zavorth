import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterEach, describe, expect, test } from '@jest/globals';
import { ToolRegistry } from '../../src/domain/ecosystem/tools/ToolRegistry.js';
import {
  SystemTelemetryTool,
  ProviderLatencyTool,
  SystemBackupTool,
  MemoryLifecycleTool,
  SystemAuditTool,
} from '../../src/domain/ecosystem/tools/OperationalChatTools.js';
import {
  NodeSystemHealthAdapter,
  RadarProviderLatencyAdapter,
  UnifiedBackupAdapter,
  DomainMemoryLifecycleAdapter,
  JournalSystemAuditAdapter,
  RepositoryLogReaderAdapter,
} from '../../src/infrastructure/ecosystem/OperationalToolAdapters.js';
import { ECOSYSTEM_AGENT_TOOL_SECURITY_DEFINITIONS } from '../../src/domain/security/definitions/AgentToolSecurity.EcosystemDefinitions.js';
import { registerOperationalChatTools } from '../../src/bootstrap/operationalToolsWiring.js';

const tempDirs: string[] = [];

function createTempDir(prefix: string): string {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), prefix));
  tempDirs.push(dir);
  return dir;
}

afterEach(() => {
  while (tempDirs.length > 0) {
    const dir = tempDirs.pop()!;
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

describe('Phase 1 Operational Chat Tools (Real Adapters + Boundary Validation)', () => {
  test('SystemTelemetryTool returns real OS hardware and operational health without fake metrics', async () => {
    const adapter = new NodeSystemHealthAdapter();
    const tool = new SystemTelemetryTool(adapter);

    const parsed = JSON.parse(await tool.execute({ action: 'snapshot' })) as {
      ok: boolean;
      hardware: { cpuCores: number; memoryTotalBytes: number; processRssBytes: number };
      operational: { status: string };
    };

    expect(parsed.ok).toBe(true);
    expect(parsed.hardware.cpuCores).toBeGreaterThan(0);
    expect(parsed.hardware.memoryTotalBytes).toBeGreaterThan(0);
    expect(parsed.hardware.processRssBytes).toBeGreaterThan(0);
    expect(['healthy', 'degraded', 'unavailable']).toContain(parsed.operational.status);

    const invalid = JSON.parse(await tool.execute({ action: 'fabricated' })) as { ok: boolean };
    expect(invalid.ok).toBe(false);
  });

  test('ProviderLatencyTool lists real known endpoints and validates probe inputs', async () => {
    const adapter = new RadarProviderLatencyAdapter();
    const tool = new ProviderLatencyTool(adapter);

    const known = JSON.parse(await tool.execute({ action: 'list_known' })) as {
      ok: boolean;
      providers: Array<{ providerId: string; url: string }>;
    };
    expect(known.ok).toBe(true);
    expect(known.providers.length).toBeGreaterThan(0);

    const missingId = JSON.parse(await tool.execute({ action: 'probe' })) as { ok: boolean; error: string };
    expect(missingId.ok).toBe(false);
    expect(missingId.error.toLowerCase()).toContain('providerid');
  });

  test('SystemBackupTool performs real workspace create, list, restore, and delete on disk', async () => {
    const sandbox = createTempDir('zavorth-backup-test-');
    const storageDir = path.join(sandbox, 'backups');
    const sourceDir = path.join(sandbox, 'workspace');
    const restoreDir = path.join(sandbox, 'restored');
    fs.mkdirSync(sourceDir, { recursive: true });
    fs.writeFileSync(path.join(sourceDir, 'config.json'), JSON.stringify({ mode: 'production' }), 'utf8');

    const adapter = new UnifiedBackupAdapter({ workspaceStorageDir: storageDir });
    const tool = new SystemBackupTool(adapter);

    const created = JSON.parse(
      await tool.execute({
        action: 'create',
        scope: 'workspace',
        name: 'phase1-check',
        sourcePath: sourceDir,
        backupType: 'config',
      }),
    ) as { ok: boolean; backups: Array<{ id: string; scope: string }> };

    expect(created.ok).toBe(true);
    expect(created.backups.length).toBe(1);
    const backupId = created.backups[0]!.id;

    const listed = JSON.parse(await tool.execute({ action: 'list', scope: 'workspace' })) as {
      ok: boolean;
      backups: Array<{ id: string }>;
    };
    expect(listed.ok).toBe(true);
    expect(listed.backups.some((entry) => entry.id === backupId)).toBe(true);

    const restored = JSON.parse(
      await tool.execute({
        action: 'restore',
        scope: 'workspace',
        backupId,
        targetPath: restoreDir,
      }),
    ) as { ok: boolean; backupId: string };
    expect(restored.ok).toBe(true);
    expect(fs.existsSync(path.join(restoreDir, 'config.json'))).toBe(true);

    const deleted = JSON.parse(
      await tool.execute({ action: 'delete', scope: 'workspace', backupId }),
    ) as { ok: boolean; deletedId: string };
    expect(deleted.ok).toBe(true);
    expect(deleted.deletedId).toBe(backupId);
  });

  test('MemoryLifecycleTool runs real UserModel import and dream phase check on temp storage', async () => {
    const sandbox = createTempDir('zavorth-memory-test-');
    fs.writeFileSync(path.join(sandbox, 'USER.md'), '# User Profile\n- Language: Prefers TypeScript strict mode.\n', 'utf8');

    const adapter = new DomainMemoryLifecycleAdapter({ projectRoot: sandbox, homeRoot: sandbox });
    const tool = new MemoryLifecycleTool(adapter);

    const imported = JSON.parse(await tool.execute({ action: 'import_user_model' })) as {
      ok: boolean;
      result: { migrated: boolean; factsCount: number };
    };
    expect(imported.ok).toBe(true);
    expect(imported.result.migrated).toBe(true);
    expect(imported.result.factsCount).toBeGreaterThanOrEqual(1);

    const phase = JSON.parse(await tool.execute({ action: 'dream_phase_status', phase: 'rem' })) as {
      ok: boolean;
      status: { phase: string };
    };
    expect(phase.ok).toBe(true);
    expect(phase.status.phase).toBe('rem');
  });

  test('SystemAuditTool records real config changes and redacts secrets in logs', async () => {
    const sandbox = createTempDir('zavorth-audit-test-');
    const auditAdapter = new JournalSystemAuditAdapter({ projectRoot: sandbox });
    await auditAdapter.recordConfigChange({
      source: 'config',
      category: 'providers',
      summary: 'Updated search provider endpoint',
      actor: 'operator',
      paths: ['providers.search'],
    });

    const logAdapter = new RepositoryLogReaderAdapter({
      readLogs: () => [
        {
          id: 1,
          timestamp: new Date().toISOString(),
          level: 'error',
          category: 'gateway',
          message: 'Auth failed with Bearer super_secret_token_12345 and sk-abcdefghijklmnop123456',
        },
      ],
    });

    const tool = new SystemAuditTool(auditAdapter, logAdapter);
    const changes = JSON.parse(await tool.execute({ action: 'recent_changes', limit: 10 })) as {
      ok: boolean;
      changes: Array<{ summary: string }>;
    };
    expect(changes.ok).toBe(true);
    expect(changes.changes.some((item) => item.summary.includes('Updated search provider endpoint'))).toBe(true);

    const logs = JSON.parse(await tool.execute({ action: 'recent_logs', level: 'error', limit: 10 })) as {
      ok: boolean;
      logs: Array<{ message: string }>;
    };
    expect(logs.ok).toBe(true);
    expect(logs.logs.length).toBe(1);
    expect(logs.logs[0]!.message).not.toContain('super_secret_token_12345');
    expect(logs.logs[0]!.message).not.toContain('sk-abcdefghijklmnop123456');
    expect(logs.logs[0]!.message).toContain('[REDACTED]');
  });

  test('All 5 Phase 1 operational tools register cleanly with explicit security definitions', () => {
    const registry = new ToolRegistry();
    registerOperationalChatTools(registry, { projectRoot: createTempDir('zavorth-wire-test-') });
    expect(() => registry.assertNoFallbackSecurityDefinitions()).not.toThrow();

    const registeredNames = registry.getToolDefinitions().map((def) => def.name);
    for (const expectedName of [
      'system_telemetry',
      'provider_latency',
      'system_backup',
      'memory_lifecycle',
      'system_audit',
    ]) {
      expect(registeredNames).toContain(expectedName);
      expect(
        ECOSYSTEM_AGENT_TOOL_SECURITY_DEFINITIONS.some((def) => def.toolName === expectedName),
      ).toBe(true);
    }
  });
});
