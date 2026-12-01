import type {
  OnboardingFirstMissionReceipt,
  OnboardingScope,
  OnboardingUnifiedAction,
} from '../../contracts/OnboardingJourneyContracts.js';

export type OnboardingOperationalAction = Extract<
  OnboardingUnifiedAction,
  { action: 'apply_step' | 'execute_first_mission' | 'record_first_mission' }
>;

export type OnboardingOperationContext = {
  scope: OnboardingScope;
  actionId: string;
  now: () => Date;
};

export type OnboardingOperationApplication = {
  evidenceRefs: string[];
  firstMissionReceipt?: Pick<OnboardingFirstMissionReceipt, 'missionId' | 'receiptId'>;
};

/** Real side effects stay behind this port; no credential reaches persisted state. */
export interface OnboardingOperationsPort {
  execute(
    command: OnboardingOperationalAction,
    context: OnboardingOperationContext,
  ): Promise<OnboardingOperationApplication>;
}

export function isOnboardingOperationalAction(
  command: OnboardingUnifiedAction,
): command is OnboardingOperationalAction {
  return command.action === 'apply_step'
    || command.action === 'execute_first_mission'
    || command.action === 'record_first_mission';
}
