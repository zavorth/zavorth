import { setupStudioCopy } from './ZavorthSetupStudioCopy.js';
import type { ZavorthSetupStudioSnapshot } from './ZavorthSetupStudioSchema.js';
import {
  renderZavorthOnboardingBrandLine,
  renderZavorthOnboardingPrelude,
  renderZavorthOnboardingWordmark,
} from './ZavorthSetupStudioFlow.js';
import { PROVIDER_IDS } from '../../../domain/providers/catalog/ProviderIdentifiers.js';

export function renderExistingConfigPanel(snapshot: ZavorthSetupStudioSnapshot): string {
  return [
    setupStudioCopy('setupStudio.wizard.panel.existingConfig.workspace', { value: snapshot.projectRoot }),
    setupStudioCopy('setupStudio.wizard.panel.existingConfig.home', {
      root: snapshot.home.root,
      source: snapshot.home.source,
      mode: snapshot.home.isolated
        ? setupStudioCopy('setupStudio.snapshot.isolatedMode')
        : setupStudioCopy('setupStudio.snapshot.compatMode'),
    }),
    setupStudioCopy('setupStudio.wizard.panel.existingConfig.gateway', {
      state: snapshot.gateway.installed
        ? setupStudioCopy('setupStudio.wizard.panel.existingConfig.localDetected')
        : setupStudioCopy('setupStudio.wizard.panel.existingConfig.notInstalled'),
    }),
    setupStudioCopy('setupStudio.wizard.panel.existingConfig.profile', {
      state: snapshot.existingConfig.profileExists
        ? setupStudioCopy('setupStudio.snapshot.detected')
        : setupStudioCopy('setupStudio.snapshot.notFound'),
    }),
    setupStudioCopy('setupStudio.wizard.panel.existingConfig.env', {
      file: '.env',
      state: snapshot.existingConfig.envExists
        ? setupStudioCopy('setupStudio.snapshot.detected')
        : setupStudioCopy('setupStudio.snapshot.notFound'),
    }),
    setupStudioCopy('setupStudio.wizard.panel.existingConfig.provider', {
      value: snapshot.existingConfig.configuredProvider || setupStudioCopy('setupStudio.snapshot.notConfigured'),
    }),
    setupStudioCopy('setupStudio.wizard.panel.existingConfig.channels', {
      value: snapshot.existingConfig.configuredChannels.join(', ') || setupStudioCopy('setupStudio.snapshot.none'),
    }),
  ].join('\n');
}

export function renderHomeSelectionPanel(home: string | null, previousSource: string): string {
  return [
    home
      ? setupStudioCopy('setupStudio.wizard.panel.homeSelection.selected', { home })
      : setupStudioCopy('setupStudio.wizard.panel.homeSelection.keeping', { source: previousSource }),
    setupStudioCopy('setupStudio.wizard.panel.homeSelection.write'),
    setupStudioCopy('setupStudio.wizard.panel.homeSelection.switch'),
  ].join('\n');
}

export function renderSkillGovernanceIntroPanel(): string {
  return [
    setupStudioCopy('setupStudio.wizard.panel.governanceIntro.casual'),
    setupStudioCopy('setupStudio.wizard.panel.governanceIntro.governed'),
    setupStudioCopy('setupStudio.wizard.panel.governanceIntro.both'),
    setupStudioCopy('setupStudio.wizard.panel.governanceIntro.switch'),
  ].join('\n');
}

export function renderSkillGovernanceSelectionPanel(mode: string): string {
  return mode === 'governed'
    ? [
        setupStudioCopy('setupStudio.wizard.panel.governanceSelection.governed'),
        setupStudioCopy('setupStudio.wizard.panel.governanceSelection.governedDetail'),
      ].join('\n')
    : [
        setupStudioCopy('setupStudio.wizard.panel.governanceSelection.casual'),
        setupStudioCopy('setupStudio.wizard.panel.governanceSelection.casualDetail'),
      ].join('\n');
}

export function resolveSetupHomeChoice(projectRoot: string, choice: string, customHome: string, currentHome: string): string | null {
  if (choice === '__custom__') {
    return customHome.trim() || currentHome;
  }
  if (choice === '__default__') {
    return `${projectRoot.replace(/[\\/]$/u, '')}${projectRoot.includes('\\') ? '\\' : '/'}${'.zavorth-home'}`;
  }
  return null;
}

export function renderModelCheckPanel(providerId: string, needsSecret: boolean, secretKey: string | null, secretProvided: boolean): string {
  if (providerId === 'deferred') {
    return [
      setupStudioCopy('setupStudio.wizard.panel.modelCheck.noneSelected'),
      setupStudioCopy('setupStudio.wizard.panel.modelCheck.needsProvider'),
      setupStudioCopy('setupStudio.wizard.panel.modelCheck.runProviders'),
    ].join('\n');
  }
  if (!needsSecret || secretProvided) {
    return [
      setupStudioCopy('setupStudio.wizard.panel.modelCheck.configured', { provider: providerId }),
      setupStudioCopy('setupStudio.wizard.panel.modelCheck.consent'),
    ].join('\n');
  }
  return [
    setupStudioCopy('setupStudio.wizard.panel.modelCheck.noAuth', { provider: providerId }),
    setupStudioCopy('setupStudio.wizard.panel.modelCheck.mayFail', {
      key: secretKey || setupStudioCopy('setupStudio.wizard.panel.modelCheck.providerKey'),
    }),
    setupStudioCopy('setupStudio.wizard.panel.modelCheck.runProvidersOrRepeat'),
  ].join('\n');
}

export function renderHowChannelsWorkPanel(): string {
  return [
    setupStudioCopy('setupStudio.wizard.panel.channels.pairing'),
    setupStudioCopy('setupStudio.wizard.panel.channels.policy'),
    setupStudioCopy('setupStudio.wizard.panel.channels.boundaries'),
    '',
    setupStudioCopy('setupStudio.wizard.panel.channels.common'),
    setupStudioCopy('setupStudio.wizard.panel.channels.telegram'),
    setupStudioCopy('setupStudio.wizard.panel.channels.discord'),
    setupStudioCopy('setupStudio.wizard.panel.channels.slack'),
    setupStudioCopy('setupStudio.wizard.panel.channels.others'),
    setupStudioCopy('setupStudio.wizard.panel.channels.control'),
  ].join('\n');
}

export function renderWebSearchIntroPanel(): string {
  return [
    setupStudioCopy('setupStudio.wizard.panel.webSearch.intro'),
    setupStudioCopy('setupStudio.wizard.panel.webSearch.apiKey'),
    setupStudioCopy('setupStudio.wizard.panel.webSearch.verifiable'),
  ].join('\n');
}

export function renderWebSearchProviderPanel(provider: string, secretProvided: boolean): string {
  if (provider === 'skip') {
    return [
      setupStudioCopy('setupStudio.wizard.panel.webSearchProvider.skipped'),
      setupStudioCopy('setupStudio.wizard.panel.webSearchProvider.modelOnly'),
    ].join('\n');
  }
  if (provider === 'local') {
    return [
      setupStudioCopy('setupStudio.wizard.panel.webSearchProvider.local'),
      setupStudioCopy('setupStudio.wizard.panel.webSearchProvider.localDetail'),
    ].join('\n');
  }
  return [
    setupStudioCopy('setupStudio.wizard.panel.webSearchProvider.selected', { provider }),
    secretProvided ? setupStudioCopy('setupStudio.wizard.panel.webSearchProvider.keyCaptured')
      : setupStudioCopy('setupStudio.wizard.panel.webSearchProvider.noKey'),
  ].join('\n');
}

export function renderSkillsStatusPanel(snapshot: ZavorthSetupStudioSnapshot): string {
  return [
    setupStudioCopy('setupStudio.wizard.panel.skills.eligible', { count: snapshot.skills.eligible }),
    setupStudioCopy('setupStudio.wizard.panel.skills.missing', { count: snapshot.skills.missingRequirements }),
    setupStudioCopy('setupStudio.wizard.panel.skills.unsupported', { count: snapshot.skills.unsupportedOnThisOs }),
    setupStudioCopy('setupStudio.wizard.panel.skills.blocked', { count: snapshot.skills.blockedByPolicy }),
    '',
    ...snapshot.skills.highlights.map((item) => `- ${item}`),
  ].join('\n');
}

export function renderAutomationHooksPanel(enabled: boolean): string {
  return [
    enabled
      ? setupStudioCopy('setupStudio.wizard.panel.automation.willPrepare')
      : setupStudioCopy('setupStudio.wizard.panel.automation.disabled'),
    setupStudioCopy('setupStudio.wizard.panel.automation.review'),
    setupStudioCopy('setupStudio.wizard.panel.automation.can'),
    setupStudioCopy('setupStudio.wizard.panel.automation.never'),
    setupStudioCopy('setupStudio.wizard.panel.automation.setupLater'),
  ].join('\n');
}

export function renderGatewayPanel(snapshot: ZavorthSetupStudioSnapshot): string {
  return [
    setupStudioCopy('setupStudio.wizard.panel.gateway.runtime', { runtime: snapshot.gateway.recommendedRuntime }),
    setupStudioCopy('setupStudio.wizard.panel.gateway.state', {
      state: snapshot.gateway.installed
        ? setupStudioCopy('setupStudio.snapshot.detected')
        : setupStudioCopy('setupStudio.wizard.panel.gateway.notDetected'),
    }),
    setupStudioCopy('setupStudio.wizard.panel.gateway.start', { command: snapshot.gateway.startCommand }),
    setupStudioCopy('setupStudio.wizard.panel.gateway.control', { url: snapshot.controlUi.url }),
    setupStudioCopy('setupStudio.wizard.panel.controlUi.token', { status: snapshot.controlUi.tokenStatus }),
    '',
    snapshot.gateway.detail,
  ].join('\n');
}

export function renderControlUiPanel(snapshot: ZavorthSetupStudioSnapshot): string {
  return [
    setupStudioCopy('setupStudio.wizard.panel.controlUi.url', { url: snapshot.controlUi.url }),
    `Token: ${snapshot.controlUi.tokenStatus}`,
    setupStudioCopy('setupStudio.wizard.panel.controlUi.open', { command: snapshot.controlUi.openCommand }),
    setupStudioCopy('setupStudio.wizard.panel.controlUi.docs', { command: snapshot.controlUi.docsCommand }),
  ].join('\n');
}

export function renderHatchPanel(snapshot: ZavorthSetupStudioSnapshot): string {
  return [
    'Your workspace is ready for a first terminal chat once a provider is configured.',
    `Recommended mode: ${snapshot.hatch.recommendedMode}`,
    `First prompt: ${snapshot.hatch.bootstrapPrompt}`,
    '',
    ...snapshot.hatch.commands.map((command) => `- ${command}`),
  ].join('\n');
}

export function providerHint(providerId: string, defaultModel: string): string {
  if (providerId === PROVIDER_IDS.openai) return 'ChatGPT/Codex API key';
  if (providerId === PROVIDER_IDS.anthropic) return 'Claude API key';
  if (providerId === PROVIDER_IDS.gemini) return 'Gemini API key';
  if (providerId === 'openrouter') return 'multi-provider gateway';
  if (providerId === 'local') return 'no key; local-first';
  return defaultModel;
}

export function searchSecretEnvLabel(provider: string): string | null {
  switch (provider) {
    case 'brave':
      return 'BRAVE_SEARCH_API_KEY';
    case 'google':
      return 'GEMINI_API_KEY or GOOGLE_API_KEY';
    case 'grok':
      return 'XAI_API_KEY';
    case 'kimi':
      return 'KIMI_API_KEY or MOONSHOT_API_KEY';
    case 'minimax':
      return 'MINIMAX_CODE_PLAN_KEY, MINIMAX_CODING_API_KEY or MINIMAX_API_KEY';
    case 'perplexity':
      return 'PERPLEXITY_API_KEY';
    case 'tavily':
      return 'TAVILY_API_KEY';
    case 'firecrawl':
      return 'FIRECRAWL_API_KEY';
    default:
      return null;
  }
}

export async function renderSetupStudioHero(): Promise<string> {
  return [
    renderZavorthOnboardingPrelude(),
    '',
    renderZavorthOnboardingWordmark(),
    renderZavorthOnboardingBrandLine(),
    '',
    '',
  ].join('\n');
}

export const DEFAULT_SETUP_STUDIO_PROVIDER_ID = PROVIDER_IDS.openai;
export const POPULAR_SETUP_STUDIO_PROVIDER_IDS: readonly string[] = [
  PROVIDER_IDS.openai,
  PROVIDER_IDS.anthropic,
  PROVIDER_IDS.gemini,
  'openrouter',
  'local',
] as const;

