import { ZavorthProductQaLiveService } from '../../../src/application/services/ZavorthProductQaLiveService.js';

describe('ZavorthProductQaLiveService', () => {
  const now = () => new Date('2026-05-24T12:00:00.000Z');

  it('builds the final live QA matrix without claiming live provider or Telegram by default', () => {
    const service = new ZavorthProductQaLiveService({
      now,
      cwd: 'C:/workspace',
      env: {},
      exists: existingFiles(),
    });

    const snapshot = service.execute();

    expect(snapshot.contractVersion).toBe('2026-05-24.product-qa-live-phase-9');
    expect(snapshot.status).toBe('passed');
    expect(snapshot.matrix.map((row) => row.id)).toEqual([
      'fresh-install',
      'real-provider',
      'real-telegram',
      'mutation-approval',
      'receipt',
      'zavorthControl',
      'cli',
      'llm-brain-session',
      'learning-candidate',
      'long-tail-adapters',
      'rollback-sandbox',
    ]);
    expect(snapshot.summary.total).toBe(11);
    expect(snapshot.summary.needsLiveCredentials).toBe(2);
    expect(snapshot.policy.dryRunDoesNotClaimLiveProvider).toBe(true);
    expect(snapshot.policy.dryRunDoesNotClaimLiveTelegram).toBe(true);
    expect(snapshot.matrix.every((row) => row.receiptsRequired === true && row.secretValuesSerialized === false)).toBe(true);
  });

  it('marks provider and Telegram as passed when live credential signals and allowlists are present', () => {
    const service = new ZavorthProductQaLiveService({
      now,
      cwd: 'C:/workspace',
      env: {
        OPENAI_API_KEY: 'redacted-test-signal',
        TELEGRAM_BOT_TOKEN: 'redacted-test-signal',
        TELEGRAM_ALLOWED_USER_IDS: '123',
      },
      exists: existingFiles(),
    });

    const snapshot = service.execute({ requireLive: true });

    expect(snapshot.status).toBe('passed');
    expect(snapshot.matrix.find((row) => row.id === 'real-provider')?.status).toBe('passed');
    expect(snapshot.matrix.find((row) => row.id === 'real-telegram')?.status).toBe('passed');
    expect(snapshot.liveReadiness.providerConfigured).toBe(true);
    expect(snapshot.liveReadiness.telegramAllowlistConfigured).toBe(true);
  });

  it('requires live credentials when requireLive is set and provider or Telegram are missing', () => {
    const service = new ZavorthProductQaLiveService({
      now,
      cwd: 'C:/workspace',
      env: {},
      exists: existingFiles(),
    });

    const snapshot = service.execute({ requireLive: true });

    expect(snapshot.status).toBe('needs-live-credentials');
    expect(snapshot.nextSafeAction).toContain('Configure real provider and Telegram credentials');
  });

  it('requires operator action when Telegram token is present but allowlist is missing', () => {
    const service = new ZavorthProductQaLiveService({
      now,
      cwd: 'C:/workspace',
      env: {
        OPENAI_API_KEY: 'redacted-test-signal',
        TELEGRAM_BOT_TOKEN: 'redacted-test-signal',
      },
      exists: existingFiles(),
    });

    const snapshot = service.execute({ requireLive: true });

    expect(snapshot.status).toBe('needs-operator-action');
    expect(snapshot.matrix.find((row) => row.id === 'real-telegram')?.status).toBe('needs-operator-action');
  });

  it('blocks the matrix when required local proof files are missing', () => {
    const service = new ZavorthProductQaLiveService({
      now,
      cwd: 'C:/workspace',
      env: {},
      exists: () => false,
    });

    const snapshot = service.execute();

    expect(snapshot.status).toBe('blocked');
    expect(snapshot.summary.blocked).toBeGreaterThan(0);
  });
});

function existingFiles() {
  // The service only needs to know whether its proof artifacts are present.
  // Treating them as present keeps this suite focused on the status matrix;
  // the missing-artifact path is covered by the explicit `() => false` case.
  return () => true;
}
