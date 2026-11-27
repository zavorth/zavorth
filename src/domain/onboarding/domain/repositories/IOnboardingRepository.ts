import type {
  OnboardingActionReceipt,
  OnboardingScope,
  OnboardingUnifiedActionName,
} from '../../contracts/OnboardingJourneyContracts.js';
import type { OnboardingLifecycleAggregate } from '../aggregates/OnboardingLifecycleAggregate.js';

export type OnboardingMutationApplication = {
  evidenceRefs: string[];
};

export type OnboardingRepositoryMutationInput = {
  scope: OnboardingScope;
  expectedRevision: number;
  actionId: string;
  action: OnboardingUnifiedActionName;
  requestHash: string;
  apply(
    aggregate: OnboardingLifecycleAggregate,
  ): OnboardingMutationApplication | Promise<OnboardingMutationApplication>;
};

export type OnboardingRepositoryMutationResult = {
  aggregate: OnboardingLifecycleAggregate;
  receipt: OnboardingActionReceipt;
  replayed: boolean;
};

export type OnboardingRepositoryStateMutationInput = {
  scope: OnboardingScope;
  apply(aggregate: OnboardingLifecycleAggregate): void;
};

export interface IOnboardingRepository {
  load(userId?: string, workspaceId?: string): Promise<OnboardingLifecycleAggregate>;
  save(aggregate: OnboardingLifecycleAggregate, userId?: string, workspaceId?: string): Promise<void>;
  loadSync(userId?: string, workspaceId?: string): OnboardingLifecycleAggregate;
  saveSync(aggregate: OnboardingLifecycleAggregate, userId?: string, workspaceId?: string): void;
  mutateSync(input: OnboardingRepositoryStateMutationInput): OnboardingLifecycleAggregate;
  executeSync(input: OnboardingRepositoryMutationInput): OnboardingRepositoryMutationResult;
  execute(input: OnboardingRepositoryMutationInput): Promise<OnboardingRepositoryMutationResult>;
  exists(userId?: string, workspaceId?: string): boolean;
  deleteSync(userId?: string, workspaceId?: string): void;
}
