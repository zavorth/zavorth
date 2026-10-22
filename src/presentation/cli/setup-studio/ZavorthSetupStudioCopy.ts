/**
 * Setup studio copy resolution.
 *
 * The setup studio is a presentation surface, so it resolves its copy
 * directly through the localization catalogs. Every key is typed against the
 * catalog contract, so a renamed or removed string fails the build instead
 * of silently rendering an empty line.
 *
 * The catalogs carry native translations for every supported locale; a locale
 * without a curated entry falls back to English through the catalog chain.
 */
import { getI18nService } from '../../../i18n/ZavorthI18nService.js';
import type { LegacySetupStudioTranslations } from '../../../services/localization/contracts/localeServicesContracts.js';

type WizardStepKey = keyof LegacySetupStudioTranslations['wizard']['steps'];

/** Every valid path of one wizard step (the step shapes differ). */
type SetupStudioWizardStepKey = {
  [K in WizardStepKey]: `setupStudio.wizard.steps.${K}.${Extract<keyof LegacySetupStudioTranslations['wizard']['steps'][K], string>}`;
}[WizardStepKey];

export type SetupStudioCopyKey =
  | 'setupStudio.firstLight'
  | 'setupStudio.skillVerification'
  | `setupStudio.prompt.${keyof LegacySetupStudioTranslations['prompt']}`
  | `setupStudio.review.${keyof LegacySetupStudioTranslations['review']}`
  | `setupStudio.snapshot.${keyof LegacySetupStudioTranslations['snapshot']}`
  | `setupStudio.nextActions.${keyof LegacySetupStudioTranslations['nextActions']}`
  | `setupStudio.warnings.${keyof LegacySetupStudioTranslations['warnings']}`
  | `setupStudio.sections.${keyof LegacySetupStudioTranslations['sections']}`
  | `setupStudio.applied.${keyof LegacySetupStudioTranslations['applied']}`
  | `setupStudio.security.${keyof LegacySetupStudioTranslations['security']}`
  | `setupStudio.hatch.${keyof LegacySetupStudioTranslations['hatch']}`
  | SetupStudioWizardStepKey
  | `setupStudio.wizard.pageTitle.${keyof LegacySetupStudioTranslations['wizard']['pageTitle']}`
  | `setupStudio.wizard.pageIntent.${keyof LegacySetupStudioTranslations['wizard']['pageIntent']}`
  | `setupStudio.wizard.secretLabel.${keyof LegacySetupStudioTranslations['wizard']['secretLabel']}`
  | `setupStudio.wizard.panelTitle.${string}`
  | `setupStudio.wizard.prompt.${string}`
  | 'setupStudio.wizard.cancelled'
  | `setupStudio.wizard.panel.${string}.${string}`
  | `setupStudio.wizard.option.${string}.${string}.label`
  | `setupStudio.wizard.option.${string}.${string}.hint`;

/** Resolves one setup-studio string in the active locale. */
export function setupStudioCopy(
  key: SetupStudioCopyKey,
  vars?: Record<string, string | number>,
): string {
  return getI18nService().t(key, vars ? { vars } : {});
}
