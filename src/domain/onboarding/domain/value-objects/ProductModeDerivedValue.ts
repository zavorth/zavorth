import type {
  OnboardingAutonomyLevel,
  OnboardingDailyMode,
  OnboardingDerivedPosture,
  OnboardingDetailMode,
  OnboardingExplanationLevel,
} from '../../contracts/OnboardingContracts.js';

export class ProductModeDerivedValue {
  private readonly dailyMode: OnboardingDailyMode;
  private readonly detailMode: OnboardingDetailMode;
  private readonly autonomy: OnboardingAutonomyLevel;
  private readonly explanation: OnboardingExplanationLevel;

  constructor(posture: OnboardingDerivedPosture) {
    this.dailyMode = posture.dailyMode;
    this.detailMode = posture.detailMode;
    this.autonomy = posture.autonomy;
    this.explanation = posture.explanation;
  }

  public get DailyMode(): OnboardingDailyMode {
    return this.dailyMode;
  }

  public get DetailMode(): OnboardingDetailMode {
    return this.detailMode;
  }

  public get Autonomy(): OnboardingAutonomyLevel {
    return this.autonomy;
  }

  public get Explanation(): OnboardingExplanationLevel {
    return this.explanation;
  }

  public toSnapshot(): OnboardingDerivedPosture {
    return {
      dailyMode: this.dailyMode,
      detailMode: this.detailMode,
      autonomy: this.autonomy,
      explanation: this.explanation,
    };
  }

  public equals(other: ProductModeDerivedValue | null | undefined): boolean {
    if (!other) return false;
    return (
      this.dailyMode === other.dailyMode &&
      this.detailMode === other.detailMode &&
      this.autonomy === other.autonomy &&
      this.explanation === other.explanation
    );
  }
}
