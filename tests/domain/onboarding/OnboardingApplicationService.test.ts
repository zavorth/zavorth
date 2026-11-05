import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { OnboardingApplicationService } from '../../../src/domain/onboarding/application/services/OnboardingApplicationService.js';
import { resolveLearningRuntimePolicy } from '../../../src/domain/governance/application/ZavorthLearningRuntimePolicy.js';

describe('OnboardingApplicationService', () => {
  let tempDir: string;
  const fixedDate = new Date('2026-11-04T12:00:00.000Z');
  const mockNow = () => fixedDate;

  beforeEach(() => {
    tempDir = fs.mkdtempSync(path.join(os.tmpdir(), 'zavorth-onboard-app-'));
  });

  afterEach(() => {
    fs.rmSync(tempDir, { recursive: true, force: true });
  });

  it('orchestrates complete onboarding wizard flow', () => {
    const service = new OnboardingApplicationService({ projectRoot: tempDir, now: mockNow });

    expect(service.needsOnboarding('local-user')).toBe(true);

    const started = service.start({ userId: 'local-user', surface: 'desktop', language: 'en' });
    expect(started.status).toBe('in_progress');
    expect(started.currentStep).toBe(1);

    const profilePicked = service.selectProfile({ userId: 'local-user', profileId: 'developer' });
    expect(profilePicked.profileId).toBe('developer');
    expect(profilePicked.posture?.dailyMode).toBe('personal');
    expect(profilePicked.posture?.detailMode).toBe('advanced');
    expect(profilePicked.currentStep).toBe(2);

    const providerLinked = service.linkProvider({
      userId: 'local-user',
      provider: {
        providerId: 'ollama',
        modelId: 'llama3:8b',
        configuredAt: fixedDate.toISOString(),
        source: 'discovered_loopback',
      },
    });
    expect(providerLinked.linkedProvider?.providerId).toBe('ollama');
    expect(providerLinked.currentStep).toBe(3);

    const completed = service.complete({
      userId: 'local-user',
      surface: 'desktop',
      language: 'en',
      allowLearning: true,
    });
    expect(completed.completed).toBe(true);
    expect(completed.status).toBe('completed');
    expect(completed.currentStep).toBe(4);
    expect(service.needsOnboarding('local-user')).toBe(false);

    // Verifies learning policy was safely updated in governance
    const policy = resolveLearningRuntimePolicy({ projectRoot: tempDir, userId: 'local-user' });
    expect(policy.mode).toBe('autonomous');
  });

  it('supports 1-click skip for quick onboarding', () => {
    const service = new OnboardingApplicationService({ projectRoot: tempDir, now: mockNow });
    expect(service.needsOnboarding()).toBe(true);

    const snapshot = service.skip('local-user');
    expect(snapshot.completed).toBe(true);
    expect(snapshot.profileId).toBe('personal');
    expect(service.needsOnboarding()).toBe(false);
  });

  it('resets onboarding when requested', () => {
    const service = new OnboardingApplicationService({ projectRoot: tempDir, now: mockNow });
    service.skip('local-user');
    expect(service.needsOnboarding()).toBe(false);

    const resetSnapshot = service.reset('local-user');
    expect(resetSnapshot.status).toBe('pending');
    expect(resetSnapshot.completed).toBe(false);
    expect(service.needsOnboarding()).toBe(true);
  });
});
