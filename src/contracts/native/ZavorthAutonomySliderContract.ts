import { CONTRACTS } from '../registry.js';
import type { ZavorthExperienceProfileId } from '../ui/ZavorthExperienceProfileContract.js';
import type { ZavorthTrustPanelContract } from '../ui/ZavorthTrustPanelContract.js';

export const ZAVORTH_AUTONOMY_SLIDER_CONTRACT_VERSION = CONTRACTS.ZAVORTH_AUTONOMY_SLIDER;

export type ZavorthAutonomySliderLevel =
  | 'conservative'
  | 'balanced'
  | 'advanced'
  | 'business'
  | 'owner';

export type ZavorthAutonomySliderChangeRisk =
  | 'same'
  | 'stricter'
  | 'more_autonomous'
  | 'governed_business'
  | 'owner_takeover';

export type ZavorthAutonomySliderLevelCard = {
  id: ZavorthAutonomySliderLevel;
  label: string;
  position: 0 | 1 | 2 | 3 | 4;
  plainSummary: string;
  canDoAlone: string[];
  asksFirst: string[];
  alwaysBlocked: string[];
  bestFor: string[];
};

export type ZavorthAutonomySliderContract = {
  contractVersion: typeof ZAVORTH_AUTONOMY_SLIDER_CONTRACT_VERSION;
  schemaVersion: 1;
  surface: 'autonomy-slider';
  selectedProfile: ZavorthExperienceProfileId;
  currentLevel: ZavorthAutonomySliderLevel;
  requestedLevel: ZavorthAutonomySliderLevel;
  changeRisk: ZavorthAutonomySliderChangeRisk;
  headline: string;
  slider: {
    min: 'conservative';
    max: 'owner';
    selectedPosition: 0 | 1 | 2 | 3 | 4;
    levels: ZavorthAutonomySliderLevelCard[];
  };
  policyPreview: {
    canDoAlone: string[];
    asksFirst: string[];
    alwaysBlocked: string[];
    approvalStyle: string;
    receiptStyle: string;
  };
  applyPlan: {
    canApplyAutomatically: false;
    requiresUserConfirmation: boolean;
    requiresPolicyBroker: true;
    storesRawSecrets: false;
    reversible: true;
    commandPreview: string;
  };
  trustPanel: Pick<
    ZavorthTrustPanelContract,
    'surface' | 'selectedProfile' | 'autonomy' | 'summary' | 'advanced' | 'safety'
  >;
  naturalLanguageExamples: string[];
  invariants: string[];
};
