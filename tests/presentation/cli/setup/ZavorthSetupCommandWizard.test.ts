import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { runZavorthSetupCommand } from '../../../../src/presentation/cli/setup/ZavorthSetupCommand';
import { OnboardingApplicationService } from '../../../../src/domain/onboarding/application/services/OnboardingApplicationService';
import { JsonOnboardingRepository } from '../../../../src/domain/onboarding/infrastructure/persistence/JsonOnboardingRepository';

function createTempRoot(): string {
  return fs.mkdtempSync(path.join(os.tmpdir(), 'zavorth-cli-setup-wizard-'));
}

describe('ZavorthSetupCommand - Wizard and Multi-Surface Onboarding', () => {
  let tempRoot: string;
  let onboardingService: OnboardingApplicationService;
  let stdoutWriteSpy: jest.SpyInstance;

  beforeEach(() => {
    tempRoot = createTempRoot();
    const repository = new JsonOnboardingRepository({ projectRoot: tempRoot });
    onboardingService = new OnboardingApplicationService({
      projectRoot: tempRoot,
      repository,
    });
    stdoutWriteSpy = jest.spyOn(process.stdout, 'write').mockImplementation(() => true);
  });

  afterEach(() => {
    stdoutWriteSpy.mockRestore();
    try {
      fs.rmSync(tempRoot, { recursive: true, force: true });
    } catch {
      // ignore temp dir cleanup errors
    }
  });

  it('runs quick setup with default profile in non-interactive mode', async () => {
    const exitCode = await runZavorthSetupCommand(
      ['wizard', '--quick'],
      undefined,
      onboardingService,
    );

    expect(exitCode).toBe(0);
    const output = stdoutWriteSpy.mock.calls.map((c) => c[0]).join('');
    expect(output).toContain('Zavorth Day-Zero Setup Complete');
    expect(output).toContain('developer');
    expect(output).toContain('personal');

    const snapshot = onboardingService.getSnapshot('local-user');
    expect(snapshot.completed).toBe(true);
    expect(snapshot.profileId).toBe('developer');
    expect(snapshot.surface).toBe('cli');
  });

  it('supports specifying a custom profile via --profile flag', async () => {
    const exitCode = await runZavorthSetupCommand(
      ['wizard', '--quick', '--profile', 'business'],
      undefined,
      onboardingService,
    );

    expect(exitCode).toBe(0);
    const snapshot = onboardingService.getSnapshot('local-user');
    expect(snapshot.completed).toBe(true);
    expect(snapshot.profileId).toBe('business');
    expect(snapshot.posture.dailyMode).toBe('governed');
    expect(snapshot.posture.autonomy).toBe('business');
  });

  it('supports specifying a specific provider via --provider flag', async () => {
    const exitCode = await runZavorthSetupCommand(
      ['wizard', '--quick', '--profile', 'creator', '--provider', 'anthropic'],
      undefined,
      onboardingService,
    );

    expect(exitCode).toBe(0);
    const snapshot = onboardingService.getSnapshot('local-user');
    expect(snapshot.completed).toBe(true);
    expect(snapshot.profileId).toBe('creator');
    expect(snapshot.linkedProvider?.providerId).toBe('anthropic');
  });

  it('outputs clean JSON when --json flag is provided', async () => {
    const exitCode = await runZavorthSetupCommand(
      ['wizard', '--quick', '--profile', 'power', '--json'],
      undefined,
      onboardingService,
    );

    expect(exitCode).toBe(0);
    const output = stdoutWriteSpy.mock.calls.map((c) => c[0]).join('');
    const parsed = JSON.parse(output.trim());
    expect(parsed.success).toBe(true);
    expect(parsed.snapshot.profileId).toBe('power');
    expect(parsed.snapshot.completed).toBe(true);
    expect(parsed.discovery).toBeDefined();
  });

  it('resets onboarding state when reset subcommand is issued', async () => {
    onboardingService.selectProfile({ userId: 'local-user', profileId: 'developer' });
    onboardingService.complete({ userId: 'local-user', profileId: 'developer' });
    expect(onboardingService.getSnapshot('local-user').completed).toBe(true);

    const exitCode = await runZavorthSetupCommand(
      ['reset'],
      undefined,
      onboardingService,
    );

    expect(exitCode).toBe(0);
    const snapshot = onboardingService.getSnapshot('local-user');
    expect(snapshot.completed).toBe(false);
    expect(snapshot.profileId).toBeNull();
  });
});
