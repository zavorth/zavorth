import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { ExecutionGateway } from '../../src/domain/execution/infrastructure/gateway/ExecutionGateway.js';
import { OperationalMode } from '../../src/domain/security/OperationalMode.js';
import { LogRepository } from '../../src/shared/infrastructure/storage/LogRepository.js';

describe('ExecutionGateway Mode Persistence', () => {
  let tempDir: string;
  let persistenceFile: string;
  let logRepo: LogRepository;

  beforeEach(() => {
    tempDir = fs.mkdtempSync(path.join(os.tmpdir(), 'zavorth-mode-persist-'));
    persistenceFile = path.join(tempDir, 'operational-mode.json');
    logRepo = new LogRepository();
  });

  afterEach(() => {
    if (fs.existsSync(tempDir)) {
      fs.rmSync(tempDir, { recursive: true, force: true });
    }
  });

  it('persists mode change to disk and restores it on a new instance even when initialMode is passed', () => {
    const firstGateway = new ExecutionGateway(
      logRepo,
      OperationalMode.WORKSPACE,
      persistenceFile,
    );

    expect(firstGateway.getModeManager().getMode()).toBe(OperationalMode.WORKSPACE);

    firstGateway.getModeManager().setMode(OperationalMode.BUILD);
    expect(firstGateway.getModeManager().getMode()).toBe(OperationalMode.BUILD);
    expect(fs.existsSync(persistenceFile)).toBe(true);

    const secondGateway = new ExecutionGateway(
      logRepo,
      OperationalMode.WORKSPACE,
      persistenceFile,
    );

    expect(secondGateway.getModeManager().getMode()).toBe(OperationalMode.BUILD);
  });

  it('preserves PRIVILEGED mode across simulated restarts', () => {
    const gateway = new ExecutionGateway(
      logRepo,
      OperationalMode.READ_ONLY,
      persistenceFile,
    );

    gateway.getModeManager().setMode(OperationalMode.PRIVILEGED);
    expect(gateway.getModeManager().getMode()).toBe(OperationalMode.PRIVILEGED);

    const restartedGateway = new ExecutionGateway(
      logRepo,
      OperationalMode.WORKSPACE,
      persistenceFile,
    );

    expect(restartedGateway.getModeManager().getMode()).toBe(OperationalMode.PRIVILEGED);
    expect(restartedGateway.getModeManager().getPermissions().canUseSudo).toBe(true);
  });

  it('falls back to initialMode when no persisted state exists', () => {
    const gateway = new ExecutionGateway(
      logRepo,
      OperationalMode.BUILD,
      persistenceFile,
    );

    expect(gateway.getModeManager().getMode()).toBe(OperationalMode.BUILD);
  });
});
