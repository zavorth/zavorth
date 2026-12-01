import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { OnboardingLifecycleAggregate } from '../../../src/domain/onboarding/domain/aggregates/OnboardingLifecycleAggregate.js';
import { JsonOnboardingRepository } from '../../../src/domain/onboarding/infrastructure/persistence/JsonOnboardingRepository.js';

describe('JsonOnboardingRepository', () => {
  let tempDir: string;
  const fixedDate = new Date('2026-11-04T12:00:00.000Z');
  const mockNow = () => fixedDate;

  beforeEach(() => {
    tempDir = fs.mkdtempSync(path.join(os.tmpdir(), 'zavorth-onboard-repo-'));
  });

  afterEach(() => {
    fs.rmSync(tempDir, { recursive: true, force: true });
  });

  it('loads fresh aggregate when file does not exist', () => {
    const repository = new JsonOnboardingRepository({ projectRoot: tempDir, now: mockNow });
    const aggregate = repository.loadSync('local-user');

    expect(aggregate.Id).toBe('local-user');
    expect(aggregate.Status).toBe('pending');
    expect(aggregate.isCompleted()).toBe(false);
  });

  it('persists and loads aggregate state atomically', () => {
    const repository = new JsonOnboardingRepository({ projectRoot: tempDir, now: mockNow });
    const aggregate = OnboardingLifecycleAggregate.createNew('local-user', mockNow);
    aggregate.selectProfile('developer');
    aggregate.linkProvider({
      providerId: 'ollama',
      configuredAt: fixedDate.toISOString(),
      source: 'discovered_loopback',
    });
    aggregate.complete({ surface: 'cli', language: 'en' });

    repository.saveSync(aggregate, 'local-user');

    const filePath = repository.resolvePath('local-user');
    expect(fs.existsSync(filePath)).toBe(true);

    const loaded = repository.loadSync('local-user');
    expect(loaded.isCompleted()).toBe(true);
    expect(loaded.Profile?.Id).toBe('developer');
    expect(loaded.Posture?.DailyMode).toBe('personal');
    expect(loaded.Posture?.DetailMode).toBe('advanced');
    expect(loaded.LinkedProvider?.providerId).toBe('ollama');
    expect(loaded.Surface).toBe('cli');
  });

  it('transparently normalizes legacy first-run-human.json files', () => {
    const legacyPath = path.join(tempDir, 'data', 'runtime', 'first-run-human.json');
    fs.mkdirSync(path.dirname(legacyPath), { recursive: true });

    // Legacy format without status, profileId, or posture
    const legacyJson = {
      version: 1,
      completed: true,
      step: 4,
      language: 'pt-BR',
      surface: 'telegram',
      allowLearning: true,
      completedAt: '2026-11-01T10:00:00.000Z',
      updatedAt: '2026-11-01T10:00:00.000Z',
      startedAt: '2026-11-01T09:00:00.000Z',
    };
    fs.writeFileSync(legacyPath, JSON.stringify(legacyJson), 'utf8');

    const repository = new JsonOnboardingRepository({ projectRoot: tempDir, now: mockNow });
    const loaded = repository.loadSync('local-user');

    expect(loaded.isCompleted()).toBe(true);
    expect(loaded.Status).toBe('completed');
    expect(loaded.Step).toBe(4);
    expect(loaded.Profile).toBeNull();
    expect(loaded.Posture).toBeNull();
    expect(loaded.Language).toBe('pt-BR');
    expect(loaded.Surface).toBe('telegram');
    expect(loaded.AllowLearning).toBe(true);
    expect(loaded.UnifiedJourney.startedAt).toBe('2026-11-01T09:00:00.000Z');
    expect(loaded.UnifiedJourney.locale).toBe('pt');
    expect(loaded.UnifiedJourney.surface).toBe('telegram');
  });

  it('isolates state paths across different users', () => {
    const repository = new JsonOnboardingRepository({ projectRoot: tempDir, now: mockNow });
    const aggUserA = OnboardingLifecycleAggregate.createNew('user-a', mockNow);
    aggUserA.selectProfile('creator');
    aggUserA.complete();

    const aggUserB = OnboardingLifecycleAggregate.createNew('user-b', mockNow);
    aggUserB.selectProfile('business');

    repository.saveSync(aggUserA, 'user-a');
    repository.saveSync(aggUserB, 'user-b');

    const loadedA = repository.loadSync('user-a');
    const loadedB = repository.loadSync('user-b');

    expect(loadedA.Profile?.Id).toBe('creator');
    expect(loadedA.isCompleted()).toBe(true);

    expect(loadedB.Profile?.Id).toBe('business');
    expect(loadedB.isCompleted()).toBe(false);
  });

  it('refuses to replace corrupted JSON with a fresh aggregate', () => {
    const targetPath = path.join(tempDir, 'data', 'runtime', 'first-run-human.json');
    fs.mkdirSync(path.dirname(targetPath), { recursive: true });
    const corruptContent = 'INVALID_JSON_CORRUPTED{}[[[';
    fs.writeFileSync(targetPath, corruptContent, 'utf8');

    const repository = new JsonOnboardingRepository({ projectRoot: tempDir, now: mockNow });

    expect(() => repository.loadSync('local-user')).toThrow(/Cannot parse onboarding state/);
    expect(fs.readFileSync(targetPath, 'utf8')).toBe(corruptContent);
  });

  it('deletes persisted file when requested', () => {
    const repository = new JsonOnboardingRepository({ projectRoot: tempDir, now: mockNow });
    const aggregate = OnboardingLifecycleAggregate.createNew('local-user', mockNow);
    repository.saveSync(aggregate, 'local-user');
    expect(repository.exists('local-user')).toBe(true);

    repository.deleteSync('local-user');
    expect(repository.exists('local-user')).toBe(false);
  });
});
