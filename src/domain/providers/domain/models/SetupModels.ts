/**
 * Setup Domain Models
 *
 * Strictly-typed domain models for interactive onboarding,
 * environment templating, and provider configuration planning.
 */

export interface SetupOptionItem {
  readonly providerId: string;
  readonly label: string;
  readonly category: string;
  readonly envKey: string;
  readonly recommendedModel: string;
  readonly description: string;
}

export interface SetupPlan {
  readonly unconfiguredProviders: readonly SetupOptionItem[];
  readonly recommendedProviders: readonly SetupOptionItem[];
  readonly targetEnvPath: string;
  readonly stateDir: string;
  readonly templateGenerated: boolean;
}

export interface SetupApplyResult {
  readonly success: boolean;
  readonly writtenKeys: readonly string[];
  readonly envPath: string;
  readonly message: string;
}

export interface SetupTokenStatus {
  readonly configured: boolean;
  readonly localPath: string | null;
  readonly hasLocalToken: boolean;
  readonly tokenPrefix?: string;
}
