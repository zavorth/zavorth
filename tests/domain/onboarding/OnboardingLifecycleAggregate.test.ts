import { OnboardingLifecycleAggregate } from '../../../src/domain/onboarding/domain/aggregates/OnboardingLifecycleAggregate.js';
import { ExperienceProfileValue } from '../../../src/domain/onboarding/domain/value-objects/ExperienceProfileValue.js';

describe('OnboardingLifecycleAggregate', () => {
  const fixedDate = new Date('2026-11-04T12:00:00.000Z');
  const mockNow = () => fixedDate;

  it('initializes with pending status and step 1', () => {
    const aggregate = OnboardingLifecycleAggregate.createNew('test-user', mockNow);

    expect(aggregate.Id).toBe('test-user');
    expect(aggregate.Status).toBe('pending');
    expect(aggregate.Step).toBe(1);
    expect(aggregate.Profile).toBeNull();
    expect(aggregate.Posture).toBeNull();
    expect(aggregate.LinkedProvider).toBeNull();
    expect(aggregate.Language).toBe('en');
    expect(aggregate.Surface).toBe('desktop');
    expect(aggregate.AllowLearning).toBe(true);
    expect(aggregate.isCompleted()).toBe(false);
  });

  it('records OnboardingStartedDomainEvent upon start', () => {
    const aggregate = OnboardingLifecycleAggregate.createNew('test-user', mockNow);
    aggregate.start('telegram', 'pt-BR');

    expect(aggregate.Status).toBe('in_progress');
    expect(aggregate.Surface).toBe('telegram');
    expect(aggregate.Language).toBe('pt-br');

    const events = aggregate.pullDomainEvents();
    expect(events).toHaveLength(1);
    expect(events[0].eventName).toBe('OnboardingStartedDomainEvent');
    expect(aggregate.pullDomainEvents()).toHaveLength(0);
  });

  it('selects valid profile and derives expected product posture', () => {
    const aggregate = OnboardingLifecycleAggregate.createNew('test-user', mockNow);
    aggregate.selectProfile('developer');

    expect(aggregate.Profile?.Id).toBe('developer');
    expect(aggregate.Posture?.DailyMode).toBe('personal');
    expect(aggregate.Posture?.DetailMode).toBe('advanced');
    expect(aggregate.Posture?.Autonomy).toBe('advanced');
    expect(aggregate.Posture?.Explanation).toBe('technical');
    expect(aggregate.Step).toBe(2);

    const events = aggregate.pullDomainEvents();
    expect(events).toHaveLength(1);
    expect(events[0].eventName).toBe('ProfileSelectedDomainEvent');
  });

  it('rejects invalid profile with explicit error', () => {
    const aggregate = OnboardingLifecycleAggregate.createNew('test-user', mockNow);
    expect(() => aggregate.selectProfile('invalid_profile')).toThrow(/Invalid onboarding profile ID/);
  });

  it('links provider and advances to step 3', () => {
    const aggregate = OnboardingLifecycleAggregate.createNew('test-user', mockNow);
    aggregate.selectProfile('personal');
    aggregate.linkProvider({
      providerId: 'ollama',
      modelId: 'llama3:8b',
      configuredAt: fixedDate.toISOString(),
      source: 'discovered_loopback',
    });

    expect(aggregate.LinkedProvider?.providerId).toBe('ollama');
    expect(aggregate.LinkedProvider?.source).toBe('discovered_loopback');
    expect(aggregate.Step).toBe(3);

    const events = aggregate.pullDomainEvents();
    const providerEvent = events.find((e) => e.eventName === 'ProviderLinkedDomainEvent');
    expect(providerEvent).toBeDefined();
  });

  it('completes onboarding and enforces invariants', () => {
    const aggregate = OnboardingLifecycleAggregate.createNew('test-user', mockNow);
    aggregate.selectProfile('business');
    aggregate.complete({
      surface: 'web',
      language: 'en-US',
      allowLearning: false,
    });

    expect(aggregate.isCompleted()).toBe(true);
    expect(aggregate.Status).toBe('completed');
    expect(aggregate.Step).toBe(4);
    expect(aggregate.Surface).toBe('web');
    expect(aggregate.AllowLearning).toBe(false);

    const snapshot = aggregate.toSnapshot();
    expect(snapshot.completed).toBe(true);
    expect(snapshot.canAdvance).toBe(false);

    // Cannot modify completed aggregate
    expect(() => aggregate.selectProfile('developer')).toThrow(/already completed/);
    expect(() => aggregate.linkProvider({
      providerId: 'openrouter',
      configuredAt: fixedDate.toISOString(),
      source: 'user_selected',
    })).toThrow(/already completed/);
  });

  it('supports skip with automatic defaults', () => {
    const aggregate = OnboardingLifecycleAggregate.createNew('test-user', mockNow);
    aggregate.skip();

    expect(aggregate.isCompleted()).toBe(true);
    expect(aggregate.Profile?.Id).toBe('personal');
    expect(aggregate.Posture?.DailyMode).toBe('personal');
    expect(aggregate.Posture?.DetailMode).toBe('simple');
    expect(aggregate.Step).toBe(4);
  });

  it('resets lifecycle cleanly back to step 1', () => {
    const aggregate = OnboardingLifecycleAggregate.createNew('test-user', mockNow);
    aggregate.selectProfile('creator');
    aggregate.complete();
    expect(aggregate.isCompleted()).toBe(true);

    aggregate.reset();
    expect(aggregate.Status).toBe('pending');
    expect(aggregate.Step).toBe(1);
    expect(aggregate.Profile).toBeNull();
    expect(aggregate.Posture).toBeNull();
    expect(aggregate.isCompleted()).toBe(false);

    const events = aggregate.pullDomainEvents();
    expect(events.some((e) => e.eventName === 'OnboardingResetDomainEvent')).toBe(true);
  });

  it('serializes to persisted state and restores perfectly', () => {
    const aggregate = OnboardingLifecycleAggregate.createNew('user-persist', mockNow);
    aggregate.selectProfile('power');
    aggregate.linkProvider({
      providerId: 'fireworks',
      modelId: 'accounts/fireworks/models/deepseek-r1',
      configuredAt: fixedDate.toISOString(),
      source: 'discovered_env',
    });
    aggregate.complete();

    const persisted = aggregate.toPersistedState();
    const restored = OnboardingLifecycleAggregate.restore(persisted, 'user-persist', mockNow);

    expect(restored.Id).toBe('user-persist');
    expect(restored.Status).toBe('completed');
    expect(restored.Profile?.Id).toBe('power');
    expect(restored.Posture?.DailyMode).toBe('governed');
    expect(restored.Posture?.DetailMode).toBe('advanced');
    expect(restored.LinkedProvider?.providerId).toBe('fireworks');
    expect(restored.isCompleted()).toBe(true);
  });

  it('lists all 5 canonical profiles with complete definitions', () => {
    const list = ExperienceProfileValue.listAll();
    expect(list).toHaveLength(5);
    const ids = list.map((item) => item.id);
    expect(ids).toEqual(['personal', 'creator', 'developer', 'business', 'power']);

    for (const def of list) {
      expect(def.label).toBeTruthy();
      expect(def.summary).toBeTruthy();
      expect(def.audience).toBeTruthy();
      expect(def.posture).toBeDefined();
      expect(def.firstMissionIds.length).toBeGreaterThan(0);
      expect(def.suggestedChannels.length).toBeGreaterThan(0);
    }
  });
});
