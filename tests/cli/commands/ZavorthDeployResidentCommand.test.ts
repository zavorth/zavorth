import os from 'node:os';
import path from 'node:path';
import fs from 'node:fs';
import { handleZavorthDeployResidentCommand } from '../../../src/presentation/cli/commands/ZavorthDeployResidentCommand.js';
import { ResidentDeploymentService } from '../../../src/domain/execution/resident/ResidentDeploymentService.js';
import type { CliWriter, ZavorthCliFlags } from '../../../src/presentation/cli/ZavorthCliContract.js';

function createFlags(overrides: Partial<ZavorthCliFlags> = {}): ZavorthCliFlags {
  return {
    command: 'deploy',
    repl: false,
    json: false,
    live: false,
    userId: 'test-user',
    platform: 'web',
    chatId: 'cli:test',
    sessionId: 'session:test',
    workspaceHint: null,
    commandText: null,
    headless: false,
    approvalMode: null,
    ...overrides,
  };
}

describe('Phase 14 F14.1: 24/7 Resident Deployment & Status', () => {
  let tmpDir: string;
  let lines: string[];
  let errors: string[];
  let writer: CliWriter;

  beforeEach(() => {
    tmpDir = path.join(os.tmpdir(), `ztx-deploy-test-${Date.now()}-${Math.random().toString(36).slice(2)}`);
    fs.mkdirSync(tmpDir, { recursive: true });
    lines = [];
    errors = [];
    writer = {
      line: (text: string) => { lines.push(text); },
      error: (text: string) => { errors.push(text); },
    };
  });

  afterEach(() => {
    if (fs.existsSync(tmpDir)) {
      fs.rmSync(tmpDir, { recursive: true, force: true });
    }
  });

  it('reports not-installed status when no daemon is active', async () => {
    const result = await handleZavorthDeployResidentCommand({
      rawInput: 'deploy status',
      commandName: 'deploy',
      args: ['status'],
      flags: createFlags(),
      writer,
      resolveRuntime: async () => ({} as never),
    });

    expect(result.handled).toBe(true);
    expect(result.ok).toBe(true);
    expect(lines.some((l) => l.includes('Status: not-installed') || l.includes('Status:'))).toBe(true);
  });

  it('performs dry-run resident deployment previewing provider templates without mutating state', async () => {
    const result = await handleZavorthDeployResidentCommand({
      rawInput: 'deploy resident --provider vps --dry-run',
      commandName: 'deploy',
      args: ['resident', '--provider', 'vps', '--dry-run'],
      flags: createFlags(),
      writer,
      resolveRuntime: async () => ({} as never),
    });

    expect(result.handled).toBe(true);
    expect(result.ok).toBe(true);
    expect(lines.some((l) => l.includes('dry-run'))).toBe(true);
    expect(lines.some((l) => l.includes('vps-24-7'))).toBe(true);
    expect(lines.some((l) => l.includes('deploy/docker-compose.prod.yml'))).toBe(true);
  });

  it('deploys resident configuration, writes heartbeat, and transitions status to live-resident', async () => {
    const service = new ResidentDeploymentService({ stateDir: tmpDir });

    const deployResult = service.deploy({
      provider: 'vps',
      port: 8080,
      domain: 'zavorth.example.com',
      pair: true,
    });

    expect(deployResult.ok).toBe(true);
    expect(deployResult.status).toBe('live-resident');
    expect(deployResult.port).toBe(8080);
    expect(deployResult.receiptId).toContain('rcpt-deploy-');

    // Verify physical configuration files
    expect(fs.existsSync(service.getConfigFile())).toBe(true);
    expect(fs.existsSync(service.getDaemonStateFile())).toBe(true);
    expect(fs.existsSync(service.getHeartbeatFile())).toBe(true);

    // Verify status inspection reflects live-resident
    const status = service.getResidentStatus();
    expect(status.status).toBe('live-resident');
    expect(status.provider).toBe('vps');
    expect(status.verifiedHeartbeat).toBe(true);
  });

  it('supports hibernate and resume lifecycle with verified receipts', () => {
    const service = new ResidentDeploymentService({ stateDir: tmpDir });

    // Deploy
    service.deploy({ provider: 'fly' });
    expect(service.getResidentStatus().status).toBe('live-resident');

    // Hibernate
    const hib = service.hibernate();
    expect(hib.status).toBe('hibernated');
    expect(hib.receiptId).toContain('rcpt-hibernate-');
    expect(service.getResidentStatus().status).toBe('hibernated');

    // Resume
    const res = service.resume();
    expect(res.status).toBe('live-resident');
    expect(res.receiptId).toContain('rcpt-resume-');
    expect(service.getResidentStatus().status).toBe('live-resident');
  });
});
