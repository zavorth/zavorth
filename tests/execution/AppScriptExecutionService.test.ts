import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { AppScriptExecutionService } from '../../src/domain/execution/execution/AppScriptExecutionService.js';
import { digestAppScriptRequest } from '../../src/domain/execution/execution/AppScriptAdapter.js';

function tempRoot(): string {
  return fs.mkdtempSync(path.join(os.tmpdir(), 'zavorth-app-script-'));
}

describe('AppScriptExecutionService', () => {
  it('is agnostic: adapters are registered by capability, not app name', async () => {
    const service = new AppScriptExecutionService(undefined, { projectRoot: tempRoot() });
    const adapter = service.registerCommandAdapter({
      executable: process.execPath,
      language: 'javascript',
      targetKinds: ['application', 'cli'],
    });

    expect(adapter.id).toBe(`command:${process.execPath}`);
    expect(service.registry.list()).toHaveLength(1);
    expect(adapter.languages).toContain('javascript');
  });

  it('previews without starting a process', async () => {
    const root = tempRoot();
    const service = new AppScriptExecutionService(undefined, { projectRoot: root });
    service.registerCommandAdapter({ executable: process.execPath, language: 'javascript' });

    const result = await service.run({
      adapterId: `command:${process.execPath}`,
      script: '-e',
      args: ['process.stdout.write("should-not-run")'],
      dryRun: true,
      target: 'user-selected-runtime',
      sourceSurface: 'test',
    });

    expect(result.ok).toBe(true);
    expect(result.status).toBe('preview');
    expect(result.stdout).toBe('');
    expect(fs.existsSync(path.join(root, '.zavorth', 'receipts', 'app-script.json'))).toBe(true);
  });

  it('requires explicit approval before live execution', async () => {
    const service = new AppScriptExecutionService(undefined, { projectRoot: tempRoot() });
    service.registerCommandAdapter({ executable: process.execPath, language: 'javascript' });

    const result = await service.run({
      adapterId: `command:${process.execPath}`,
      script: '-e',
      args: ['process.stdout.write("not-yet")'],
      dryRun: false,
      approved: false,
    });

    expect(result.ok).toBe(false);
    expect(result.status).toBe('approval_required');
    expect(result.receipt.liveExecution).toBe(false);
  });

  it('executes an approved user-selected runtime and stores a receipt', async () => {
    const root = tempRoot();
    const service = new AppScriptExecutionService(undefined, { projectRoot: root });
    service.registerCommandAdapter({ executable: process.execPath, language: 'javascript' });

    const request = {
      adapterId: `command:${process.execPath}`,
      script: '-e',
      args: ['process.stdout.write("executed")'],
      dryRun: false,
      approved: true,
      target: 'operator-selected-app',
      sourceSurface: 'test',
      actorId: 'operator',
      approvalId: 'approval-test',
      authorizationDigest: '',
    };
    request.authorizationDigest = digestAppScriptRequest(request);
    const result = await service.run(request);

    expect(result.ok).toBe(true);
    expect(result.status).toBe('executed');
    expect(result.stdout).toBe('executed');
    expect(result.receipt.liveExecution).toBe(true);
    const receipts = JSON.parse(fs.readFileSync(path.join(root, '.zavorth', 'receipts', 'app-script.json'), 'utf8')) as Array<{ liveExecution: boolean; authorizationDigest: string | null }>;
    expect(receipts.some((receipt) => receipt.liveExecution)).toBe(true);
    expect(receipts.some((receipt) => receipt.authorizationDigest === request.authorizationDigest)).toBe(true);
  });

  it('rejects unknown adapters without executing anything', async () => {
    const service = new AppScriptExecutionService(undefined, { projectRoot: tempRoot() });
    const result = await service.run({
      adapterId: 'not-registered',
      script: 'anything',
      dryRun: false,
      approved: true,
    });

    expect(result.ok).toBe(false);
    expect(result.status).toBe('blocked');
  });

  it('requires a scoped digest for live execution', async () => {
    const service = new AppScriptExecutionService(undefined, { projectRoot: tempRoot() });
    service.registerCommandAdapter({ executable: process.execPath, language: 'javascript' });
    const result = await service.run({
      adapterId: `command:${process.execPath}`,
      script: '-e',
      args: ['process.stdout.write("must-not-run")'],
      dryRun: false,
      approved: true,
      approvalId: 'approval-without-digest',
    });
    expect(result.status).toBe('approval_required');
    expect(result.receipt.liveExecution).toBe(false);
  });

  it('persists command capability metadata and restores it in a new service', () => {
    const root = tempRoot();
    const first = new AppScriptExecutionService(undefined, { projectRoot: root });
    first.registerCommandAdapter({ executable: process.execPath, language: 'javascript' });

    const second = new AppScriptExecutionService(undefined, { projectRoot: root });
    expect(second.registry.get(`command:${process.execPath}`)).not.toBeNull();
    expect(fs.existsSync(path.join(root, 'data', 'runtime', 'execution', 'app-script-adapters.json'))).toBe(true);
  });
});
