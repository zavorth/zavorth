import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { ExecutionGateway } from '../../src/execution/ExecutionGateway.js';
import { SecurityTier } from '../../src/domain/modes/SecurityTier.js';
import { LogRepository } from '../../src/storage/LogRepository.js';

describe('ExecutionGateway tier persistence', () => {
  let tempDir: string;
  let persistenceFile: string;
  let logRepo: LogRepository;

  beforeEach(() => {
    tempDir = fs.mkdtempSync(path.join(os.tmpdir(), 'zavorth-tier-persist-'));
    persistenceFile = path.join(tempDir, 'operational-mode.json');
    logRepo = new LogRepository();
  });

  afterEach(() => {
    if (fs.existsSync(tempDir)) {
      fs.rmSync(tempDir, { recursive: true, force: true });
    }
  });

  it('persists the tier to disk and restores it on a new instance even when initialTier is passed', () => {
    const firstGateway = new ExecutionGateway(
      logRepo,
      SecurityTier.Workspace,
      persistenceFile,
    );

    expect(firstGateway.getTierState().get()).toBe(SecurityTier.Workspace);

    firstGateway.getTierState().set(SecurityTier.Execute);
    expect(firstGateway.getTierState().get()).toBe(SecurityTier.Execute);
    expect(fs.existsSync(persistenceFile)).toBe(true);

    const secondGateway = new ExecutionGateway(
      logRepo,
      SecurityTier.Workspace,
      persistenceFile,
    );

    // Fail-closed boot: the persisted tier wins over the constructor tier.
    expect(secondGateway.getTierState().get()).toBe(SecurityTier.Execute);
  });

  it('preserves the privileged tier across simulated restarts', () => {
    const gateway = new ExecutionGateway(
      logRepo,
      SecurityTier.ReadOnly,
      persistenceFile,
    );

    gateway.getTierState().set(SecurityTier.Privileged);
    expect(gateway.getTierState().get()).toBe(SecurityTier.Privileged);

    const restartedGateway = new ExecutionGateway(
      logRepo,
      SecurityTier.Workspace,
      persistenceFile,
    );

    expect(restartedGateway.getTierState().get()).toBe(SecurityTier.Privileged);
    // Privileged grants the destructive operations (the old canUseSudo check).
    expect(restartedGateway.getActiveGuard().getOperationBlockReason('sudo')).toBeNull();
  });

  it('falls back to initialTier when no persisted state exists', () => {
    const gateway = new ExecutionGateway(
      logRepo,
      SecurityTier.Execute,
      persistenceFile,
    );

    expect(gateway.getTierState().get()).toBe(SecurityTier.Execute);
  });
});
