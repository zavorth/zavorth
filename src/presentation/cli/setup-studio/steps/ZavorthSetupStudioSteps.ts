import { setupStudioCopy } from '../ZavorthSetupStudioCopy.js';
import type { ZavorthSetupStudioPlan } from '../../ZavorthSetupStudioService.js';
import type {
  ZavorthSetupStudioControlUiReadiness,
  ZavorthSetupStudioExistingConfig,
  ZavorthSetupStudioGatewayReadiness,
  ZavorthSetupStudioHooksReadiness,
  ZavorthSetupStudioSkillReadiness,
  ZavorthSetupStudioStep,
  ZavorthSetupStudioWebSearchReadiness,
} from '../ZavorthSetupStudioSchema.js';

export function buildZavorthSetupStudioSteps(input: {
  existingConfig: ZavorthSetupStudioExistingConfig;
  plan: ZavorthSetupStudioPlan;
  dryRun: boolean;
  webSearch?: ZavorthSetupStudioWebSearchReadiness;
  skills?: ZavorthSetupStudioSkillReadiness;
  hooks?: ZavorthSetupStudioHooksReadiness;
  gateway?: ZavorthSetupStudioGatewayReadiness;
  controlUi?: ZavorthSetupStudioControlUiReadiness;
}): ZavorthSetupStudioStep[] {
  const { existingConfig, plan, dryRun, webSearch, skills, hooks, gateway, controlUi } = input;
  return [
    {
      id: 'security',
      title: setupStudioCopy('setupStudio.wizard.steps.security.title'),
      status: 'ready',
      detail: setupStudioCopy('setupStudio.wizard.steps.security.detail'),
    },
    {
      id: 'existing-config',
      title: setupStudioCopy('setupStudio.wizard.steps.existingConfig.title'),
      status: existingConfig.envExists || existingConfig.profileExists ? 'ready' : 'waiting',
      detail: existingConfig.envExists || existingConfig.profileExists
        ? setupStudioCopy('setupStudio.wizard.steps.existingConfig.detailDetected')
        : setupStudioCopy('setupStudio.wizard.steps.existingConfig.detailFresh'),
    },
    {
      id: 'setup-mode',
      title: setupStudioCopy('setupStudio.wizard.steps.setupMode.title'),
      status: dryRun ? 'waiting' : 'running',
      detail: dryRun
        ? setupStudioCopy('setupStudio.wizard.steps.setupMode.detailPreview')
        : setupStudioCopy('setupStudio.wizard.steps.setupMode.detailInteractive'),
    },
    {
      id: 'provider',
      title: setupStudioCopy('setupStudio.wizard.steps.provider.title'),
      status: plan.provider.id === 'deferred' ? 'waiting' : plan.provider.secretStored || !plan.provider.secretEnvKey ? 'ready' : 'warning',
      detail: `${plan.provider.id}/${plan.provider.modelId}`,
    },
    {
      id: 'channels',
      title: setupStudioCopy('setupStudio.wizard.steps.channels.title'),
      status: plan.channels.telegram === 'skip' ? 'waiting' : 'ready',
      detail: `telegram: ${plan.channels.telegram}`,
    },
    {
      id: 'web-search',
      title: setupStudioCopy('setupStudio.wizard.steps.webSearch.title'),
      status: webSearch?.status === 'ready' ? 'ready' : 'waiting',
      detail: webSearch ? `${webSearch.provider} (${webSearch.status})`
        : setupStudioCopy('setupStudio.wizard.steps.webSearch.detailNotInspected'),
    },
    {
      id: 'skills',
      title: setupStudioCopy('setupStudio.wizard.steps.skills.title'),
      status: skills && skills.missingRequirements === 0 ? 'ready' : 'warning',
      detail: skills
        ? setupStudioCopy('setupStudio.wizard.steps.skills.detail', {
          eligible: skills.eligible,
          missing: skills.missingRequirements,
        })
        : setupStudioCopy('setupStudio.wizard.steps.skills.detailNotInspected'),
    },
    {
      id: 'hooks',
      title: setupStudioCopy('setupStudio.wizard.steps.hooks.title'),
      status: hooks?.configured ? 'ready' : 'waiting',
      detail: hooks?.configured
        ? setupStudioCopy('setupStudio.wizard.steps.hooks.detailConfigured')
        : setupStudioCopy('setupStudio.wizard.steps.hooks.detailLater'),
    },
    {
      id: 'gateway',
      title: setupStudioCopy('setupStudio.wizard.steps.gateway.title'),
      status: gateway?.installed ? 'ready' : 'warning',
      detail: gateway?.recommendedRuntime || 'node',
    },
    {
      id: 'control-ui',
      title: setupStudioCopy('setupStudio.wizard.steps.controlUi.title'),
      status: controlUi?.tokenStatus === 'missing' ? 'warning' : 'ready',
      detail: controlUi?.url || setupStudioCopy('setupStudio.wizard.steps.controlUi.detailNotInspected'),
    },
    {
      id: 'memory',
      title: setupStudioCopy('setupStudio.wizard.steps.memory.title'),
      status: plan.memory.vaultScope === 'whole-pc' ? 'warning' : 'ready',
      detail: `${plan.memory.mode}/${plan.memory.vaultScope}`,
    },
    {
      id: 'trust',
      title: setupStudioCopy('setupStudio.wizard.steps.trust.title'),
      status: plan.safety.warnings.length > 0 ? 'warning' : 'ready',
      detail: plan.safety.warnings.length > 0
        ? setupStudioCopy('setupStudio.wizard.steps.trust.detailWarnings', {
          count: plan.safety.warnings.length,
        })
        : setupStudioCopy('setupStudio.wizard.steps.trust.detailGoverned'),
    },
    {
      id: 'doctor',
      title: setupStudioCopy('setupStudio.wizard.steps.doctor.title'),
      status: 'waiting',
      detail: setupStudioCopy('setupStudio.wizard.steps.doctor.detail'),
    },
    {
      id: 'hatch',
      title: setupStudioCopy('setupStudio.wizard.steps.hatch.title'),
      status: 'waiting',
      detail: setupStudioCopy('setupStudio.wizard.steps.hatch.detail'),
    },
  ];
}
