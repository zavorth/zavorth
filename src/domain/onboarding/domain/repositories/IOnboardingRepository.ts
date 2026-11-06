import type { OnboardingLifecycleAggregate } from '../aggregates/OnboardingLifecycleAggregate.js';

export interface IOnboardingRepository {
  load(userId?: string): Promise<OnboardingLifecycleAggregate>;
  save(aggregate: OnboardingLifecycleAggregate, userId?: string): Promise<void>;
  loadSync(userId?: string): OnboardingLifecycleAggregate;
  saveSync(aggregate: OnboardingLifecycleAggregate, userId?: string): void;
  exists(userId?: string): boolean;
  deleteSync(userId?: string): void;
}
