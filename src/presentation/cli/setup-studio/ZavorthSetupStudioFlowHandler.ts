import { setupStudioCopy } from './ZavorthSetupStudioCopy.js';
import {
  resolveSetupStudioProvider,
  ZAVORTH_SETUP_STUDIO_PROVIDER_OPTIONS,
} from '../ZavorthSetupStudioService.js';
import {
  DEFAULT_SETUP_STUDIO_PROVIDER_ID,
  POPULAR_SETUP_STUDIO_PROVIDER_IDS,
} from './ZavorthSetupStudioPanels.js';
import { POPULAR_SETUP_STUDIO_CHANNEL_IDS } from './ZavorthSetupStudioWizardContract.js';
import { buildZavorthSetupStudioSnapshot } from './ZavorthSetupStudioState.js';
import {
  providerHint,
  renderAutomationHooksPanel,
  renderControlUiPanel,
  renderExistingConfigPanel,
  renderGatewayPanel,
  renderHatchPanel,
  renderHomeSelectionPanel,
  renderHowChannelsWorkPanel,
  renderModelCheckPanel,
  renderSetupStudioHero,
  renderSkillGovernanceIntroPanel,
  renderSkillGovernanceSelectionPanel,
  renderSkillsStatusPanel,
  renderWebSearchIntroPanel,
  renderWebSearchProviderPanel,
  resolveSetupHomeChoice,
  searchSecretEnvLabel,
} from './ZavorthSetupStudioPanels.js';
import { renderZavorthSetupSecurityNotice } from './ZavorthSetupStudioFlow.js';
import { orange } from './ZavorthSetupStudioCommandUtils.js';
import {
  defaultAnswers,
  normalizeConfigHandling,
  normalizeMemoryMode,
  normalizeSearchProvider,
  normalizeSetupMode,
  normalizeSkillsGovernanceMode,
  normalizeVaultScope,
  normalizeWakeDetectorMode,
  resolveSetupModeDefaults,
  type SetupStudioCliAnswers,
} from './ZavorthSetupStudioConfigHandler.js';

export class SetupStudioCancelled extends Error {
  constructor() {
    super('First Light cancelled. Nothing was changed.');
  }
}

export function renderZavorthSetupCancelledMessage(): string {
  return ['First Light cancelled.', 'Nothing was changed.', 'Resume anytime: zavorth setup'].join('\n');
}

export async function collectInteractiveAnswers(projectRoot: string): Promise<SetupStudioCliAnswers> {
  const p = await import('@clack/prompts');

  console.clear();
  console.log(await renderSetupStudioHero());
  p.intro(`${orange(setupStudioCopy('setupStudio.wizard.panelTitle.zavorth'))} First Light`);
  p.note(renderZavorthSetupSecurityNotice(), orange(setupStudioCopy('setupStudio.wizard.panelTitle.security')));

  const accepted = await p.confirm({
    message: setupStudioCopy('setupStudio.wizard.prompt.accepted'),
    initialValue: true,
  });
  if (p.isCancel(accepted) || accepted !== true) {
    p.cancel(setupStudioCopy('setupStudio.wizard.cancelled'));
    throw new SetupStudioCancelled();
  }

  const baselineSnapshot = buildZavorthSetupStudioSnapshot({
    projectRoot,
    ...defaultAnswers(),
    dryRun: true,
  });
  p.note(renderExistingConfigPanel(baselineSnapshot), orange(setupStudioCopy('setupStudio.wizard.panelTitle.current-config')));

  const homeChoice = await p.select({
    message: setupStudioCopy('setupStudio.wizard.prompt.homeChoice'),
    options: [
      {
        value: '__current__',
        label: baselineSnapshot.home.isolated ? 'Keep current ZAVORTH_HOME' : 'Compat mode in this project',
        hint: baselineSnapshot.home.source,
      },
      { value: '__default__', label: setupStudioCopy('setupStudio.wizard.option.homeChoice.default.label'), hint: setupStudioCopy('setupStudio.wizard.option.homeChoice.default.hint') },
      { value: '__custom__', label: setupStudioCopy('setupStudio.wizard.option.homeChoice.custom.label') },
    ],
    initialValue: baselineSnapshot.home.isolated ? '__current__' : '__default__',
  });
  if (p.isCancel(homeChoice)) {
    p.cancel(setupStudioCopy('setupStudio.wizard.cancelled'));
    throw new SetupStudioCancelled();
  }
  const customHome = homeChoice === '__custom__' ? await p.text({ message: 'ZAVORTH_HOME path', initialValue: baselineSnapshot.home.root }) : '';
  if (p.isCancel(customHome)) {
    p.cancel(setupStudioCopy('setupStudio.wizard.cancelled'));
    throw new SetupStudioCancelled();
  }
  const zavorthHome = resolveSetupHomeChoice(projectRoot, String(homeChoice), String(customHome || ''), baselineSnapshot.home.root);
  p.note(renderHomeSelectionPanel(zavorthHome, baselineSnapshot.home.source), orange(setupStudioCopy('setupStudio.wizard.panelTitle.zavorth-home')));

  const setupMode = await p.select({
    message: setupStudioCopy('setupStudio.wizard.prompt.setupMode'),
    options: [
      { value: 'quickstart', label: setupStudioCopy('setupStudio.wizard.option.setupMode.quickstart.label'), hint: setupStudioCopy('setupStudio.wizard.option.setupMode.quickstart.hint') },
      { value: 'safe', label: setupStudioCopy('setupStudio.wizard.option.setupMode.safe.label'), hint: setupStudioCopy('setupStudio.wizard.option.setupMode.safe.hint') },
      { value: 'advanced', label: setupStudioCopy('setupStudio.wizard.option.setupMode.advanced.label'), hint: setupStudioCopy('setupStudio.wizard.option.setupMode.advanced.hint') },
      { value: 'blank-slate', label: setupStudioCopy('setupStudio.wizard.option.setupMode.blank-slate.label'), hint: setupStudioCopy('setupStudio.wizard.option.setupMode.blank-slate.hint') },
    ],
    initialValue: 'quickstart',
  });
  if (p.isCancel(setupMode)) {
    p.cancel(setupStudioCopy('setupStudio.wizard.cancelled'));
    throw new SetupStudioCancelled();
  }
  const normalizedSetupMode = normalizeSetupMode(String(setupMode));
  const modeDefaults = resolveSetupModeDefaults(normalizedSetupMode);

  const configHandling = await p.select({
    message: setupStudioCopy('setupStudio.wizard.prompt.configHandling'),
    options: [
      { value: 'keep', label: setupStudioCopy('setupStudio.wizard.option.configHandling.keep.label'), hint: setupStudioCopy('setupStudio.wizard.option.configHandling.keep.hint') },
      { value: 'review', label: setupStudioCopy('setupStudio.wizard.option.configHandling.review.label') },
      { value: 'reset', label: setupStudioCopy('setupStudio.wizard.option.configHandling.reset.label'), hint: setupStudioCopy('setupStudio.wizard.option.configHandling.reset.hint') },
    ],
    initialValue: baselineSnapshot.configHandling,
  });
  if (p.isCancel(configHandling)) {
    p.cancel(setupStudioCopy('setupStudio.wizard.cancelled'));
    throw new SetupStudioCancelled();
  }
  const normalizedConfigHandling = normalizeConfigHandling(String(configHandling), baselineSnapshot.configHandling);

  p.note(renderSkillGovernanceIntroPanel(), orange(setupStudioCopy('setupStudio.wizard.panelTitle.skill-governance')));
  const skillsGovernanceMode = await p.select({
    message: setupStudioCopy('setupStudio.wizard.prompt.skillsGovernanceMode'),
    options: [
      { value: 'casual', label: setupStudioCopy('setupStudio.wizard.option.skillsGovernanceMode.casual.label'), hint: setupStudioCopy('setupStudio.wizard.option.skillsGovernanceMode.casual.hint') },
      { value: 'governed', label: setupStudioCopy('setupStudio.wizard.option.skillsGovernanceMode.governed.label'), hint: setupStudioCopy('setupStudio.wizard.option.skillsGovernanceMode.governed.hint') },
    ],
    initialValue: modeDefaults.skillGovernanceMode,
  });
  if (p.isCancel(skillsGovernanceMode)) {
    p.cancel(setupStudioCopy('setupStudio.wizard.cancelled'));
    throw new SetupStudioCancelled();
  }
  p.note(renderSkillGovernanceSelectionPanel(String(skillsGovernanceMode)), orange(setupStudioCopy('setupStudio.wizard.panelTitle.skill-governance')));

  const wakeDetectorMode = await p.select({
    message: setupStudioCopy('setupStudio.wizard.prompt.wakeDetectorMode'),
    options: [
      { value: 'default-local', label: setupStudioCopy('setupStudio.wizard.option.wakeDetectorMode.default-local.label'), hint: setupStudioCopy('setupStudio.wizard.option.wakeDetectorMode.default-local.hint') },
      { value: 'custom-command', label: setupStudioCopy('setupStudio.wizard.option.wakeDetectorMode.custom-command.label'), hint: setupStudioCopy('setupStudio.wizard.option.wakeDetectorMode.custom-command.hint') },
      { value: 'disabled', label: setupStudioCopy('setupStudio.wizard.option.wakeDetectorMode.disabled.label'), hint: setupStudioCopy('setupStudio.wizard.option.wakeDetectorMode.disabled.hint') },
    ],
    initialValue: modeDefaults.wakeDetectorMode,
  });
  if (p.isCancel(wakeDetectorMode)) {
    p.cancel(setupStudioCopy('setupStudio.wizard.cancelled'));
    throw new SetupStudioCancelled();
  }
  const wakeCommand = wakeDetectorMode === 'custom-command' ? await p.text({ message: 'Wake detector command', placeholder: 'local-wake-detector' }) : '';
  if (p.isCancel(wakeCommand)) {
    p.cancel(setupStudioCopy('setupStudio.wizard.cancelled'));
    throw new SetupStudioCancelled();
  }
  const wakeArgs = wakeDetectorMode === 'custom-command' ? await p.text({ message: 'Wake detector args', placeholder: '--model local' }) : '';
  if (p.isCancel(wakeArgs)) {
    p.cancel(setupStudioCopy('setupStudio.wizard.cancelled'));
    throw new SetupStudioCancelled();
  }

  const providerIdRaw = await selectSetupProvider(p, modeDefaults.providerId);
  if (p.isCancel(providerIdRaw)) {
    p.cancel(setupStudioCopy('setupStudio.wizard.cancelled'));
    throw new SetupStudioCancelled();
  }
  if (typeof providerIdRaw !== 'string') {
    throw new SetupStudioCancelled();
  }
  const providerId = providerIdRaw;
  const provider = resolveSetupStudioProvider(providerId);
  const modelChoice = await p.select({
    message: setupStudioCopy('setupStudio.wizard.prompt.modelChoice'),
    options: [
      { value: '__current__', label: `Keep current/default (${provider.defaultModel})` },
      { value: '__manual__', label: setupStudioCopy('setupStudio.wizard.option.modelChoice.manual.label') },
    ],
    initialValue: '__current__',
  });
  if (p.isCancel(modelChoice)) {
    p.cancel(setupStudioCopy('setupStudio.wizard.cancelled'));
    throw new SetupStudioCancelled();
  }
  const modelId =
    modelChoice === '__manual__'
      ? await p.text({
          message: 'Model ID',
          initialValue: provider.defaultModel,
        })
      : provider.defaultModel;
  if (p.isCancel(modelId)) {
    p.cancel(setupStudioCopy('setupStudio.wizard.cancelled'));
    throw new SetupStudioCancelled();
  }
  const providerSecret = provider.needsSecret
    ? await p.password({
        message: `Paste ${provider.secretEnvKeys[0]} now, or leave empty to configure later`,
      })
    : '';
  if (p.isCancel(providerSecret)) {
    p.cancel(setupStudioCopy('setupStudio.wizard.cancelled'));
    throw new SetupStudioCancelled();
  }
  p.note(renderModelCheckPanel(provider.id, provider.needsSecret, provider.secretEnvKeys[0] || null, Boolean(providerSecret)), orange(setupStudioCopy('setupStudio.wizard.panelTitle.model-check')));

  p.note(renderHowChannelsWorkPanel(), orange(setupStudioCopy('setupStudio.wizard.panelTitle.communication-surfaces')));

  const selectedRemoteChannels = await selectSetupChannels(p, projectRoot, modeDefaults.channelBrowseInitial);
  if (p.isCancel(selectedRemoteChannels)) {
    p.cancel(setupStudioCopy('setupStudio.wizard.cancelled'));
    throw new SetupStudioCancelled();
  }
  const selectedChannelSet = new Set((selectedRemoteChannels as string[]).map((channel) => channel.toLowerCase()));
  const [chTelegram, chDiscord, chSlack, chEmail] = POPULAR_SETUP_STUDIO_CHANNEL_IDS;
  const telegramBotToken = selectedChannelSet.has(chTelegram) ? await p.password({ message: 'Telegram bot token' }) : '';
  if (p.isCancel(telegramBotToken)) {
    p.cancel(setupStudioCopy('setupStudio.wizard.cancelled'));
    throw new SetupStudioCancelled();
  }
  const telegramAllowedUserIds = selectedChannelSet.has(chTelegram) ? await p.text({ message: 'Telegram allowed user IDs, comma-separated', initialValue: '' }) : '';
  if (p.isCancel(telegramAllowedUserIds)) {
    p.cancel(setupStudioCopy('setupStudio.wizard.cancelled'));
    throw new SetupStudioCancelled();
  }
  const discordBotToken = selectedChannelSet.has(chDiscord) ? await p.password({ message: 'Discord bot token, or leave empty to configure later' }) : '';
  if (p.isCancel(discordBotToken)) {
    p.cancel(setupStudioCopy('setupStudio.wizard.cancelled'));
    throw new SetupStudioCancelled();
  }
  const slackBotToken = selectedChannelSet.has(chSlack) ? await p.password({ message: 'Slack bot token, or leave empty to configure later' }) : '';
  if (p.isCancel(slackBotToken)) {
    p.cancel(setupStudioCopy('setupStudio.wizard.cancelled'));
    throw new SetupStudioCancelled();
  }
  const emailSmtpUrl = selectedChannelSet.has(chEmail) ? await p.password({ message: 'Email SMTP URL, or leave empty to configure later' }) : '';
  if (p.isCancel(emailSmtpUrl)) {
    p.cancel(setupStudioCopy('setupStudio.wizard.cancelled'));
    throw new SetupStudioCancelled();
  }

  p.note(renderWebSearchIntroPanel(), orange(setupStudioCopy('setupStudio.wizard.panelTitle.web-search')));
  const searchProvider = await selectSetupSearchProvider(p, modeDefaults.searchProvider);
  if (p.isCancel(searchProvider)) {
    p.cancel(setupStudioCopy('setupStudio.wizard.cancelled'));
    throw new SetupStudioCancelled();
  }
  const normalizedSearchProvider = normalizeSearchProvider(String(searchProvider));
  const searchSecretLabel = searchSecretEnvLabel(normalizedSearchProvider);
  const searchSecret = searchSecretLabel
    ? await p.password({
        message: `Paste ${searchSecretLabel} now, or leave empty to configure later`,
      })
    : '';
  if (p.isCancel(searchSecret)) {
    p.cancel(setupStudioCopy('setupStudio.wizard.cancelled'));
    throw new SetupStudioCancelled();
  }
  p.note(renderWebSearchProviderPanel(normalizedSearchProvider, Boolean(searchSecret)), orange(setupStudioCopy('setupStudio.wizard.panelTitle.web-search')));

  const skillsSnapshot = buildZavorthSetupStudioSnapshot({
    projectRoot,
    mode: normalizedSetupMode,
    configHandling: normalizedConfigHandling,
    providerId,
    zavorthHome,
    modelId: String(modelId || provider.defaultModel),
    providerSecret: String(providerSecret || ''),
    searchProvider: normalizedSearchProvider,
    searchSecret: String(searchSecret || ''),
    dryRun: true,
  });
  p.note(renderSkillsStatusPanel(skillsSnapshot), orange(setupStudioCopy('setupStudio.wizard.panelTitle.ability-readiness')));
  const configureSkills = await p.confirm({
    message: setupStudioCopy('setupStudio.wizard.prompt.configureSkills'),
    initialValue: true,
  });
  if (p.isCancel(configureSkills)) {
    p.cancel(setupStudioCopy('setupStudio.wizard.cancelled'));
    throw new SetupStudioCancelled();
  }
  if (configureSkills === true) {
    const skillChoices = await p.multiselect({
      message: 'Prepare optional tool helpers',
      options: [
        { value: 'skip', label: 'Skip for now', hint: 'continue without installing dependencies' },
        { value: 'onepassword', label: '1password' },
        { value: 'playwright', label: 'playwright' },
        { value: 'ffmpeg', label: 'ffmpeg' },
        { value: 'imagemagick', label: 'imagemagick' },
        { value: 'openai-whisper', label: 'openai-whisper' },
        { value: 'signal-cli', label: 'signal-cli' },
        { value: 'yt-dlp', label: 'yt-dlp' },
      ],
      initialValues: ['skip'],
      required: false,
    });
    if (p.isCancel(skillChoices)) {
      p.cancel(setupStudioCopy('setupStudio.wizard.cancelled'));
      throw new SetupStudioCancelled();
    }
    for (const prompt of ['Set GOOGLE_PLACES_API_KEY for location tools...', 'Set OPENAI_API_KEY for speech tools...', 'Set ELEVENLABS_API_KEY for voice output...']) {
      const answer = await p.confirm({ message: prompt, initialValue: false });
      if (p.isCancel(answer)) {
        p.cancel(setupStudioCopy('setupStudio.wizard.cancelled'));
        throw new SetupStudioCancelled();
      }
    }
  }

  const memoryMode = await p.select({
    message: setupStudioCopy('setupStudio.wizard.prompt.memoryMode'),
    options: [
      {
        value: 'local-metadata',
        label: setupStudioCopy('setupStudio.wizard.option.memoryMode.local-metadata.label'),
        hint: setupStudioCopy('setupStudio.wizard.option.memoryMode.local-metadata.hint'),
      },
      { value: 'local-summary', label: setupStudioCopy('setupStudio.wizard.option.memoryMode.local-summary.label'), hint: setupStudioCopy('setupStudio.wizard.option.memoryMode.local-summary.hint') },
      { value: 'off', label: setupStudioCopy('setupStudio.wizard.option.memoryMode.off.label'), hint: setupStudioCopy('setupStudio.wizard.option.memoryMode.off.hint') },
    ],
    initialValue: modeDefaults.memoryMode,
  });
  if (p.isCancel(memoryMode)) {
    p.cancel(setupStudioCopy('setupStudio.wizard.cancelled'));
    throw new SetupStudioCancelled();
  }

  const vaultScope = await p.select({
    message: setupStudioCopy('setupStudio.wizard.prompt.vaultScope'),
    options: [
      { value: 'skip', label: setupStudioCopy('setupStudio.wizard.option.vaultScope.skip.label'), hint: setupStudioCopy('setupStudio.wizard.option.vaultScope.skip.hint') },
      { value: 'documents', label: setupStudioCopy('setupStudio.wizard.option.vaultScope.documents.label') },
      { value: 'downloads', label: setupStudioCopy('setupStudio.wizard.option.vaultScope.downloads.label') },
      { value: 'custom', label: setupStudioCopy('setupStudio.wizard.option.vaultScope.custom.label') },
      { value: 'whole-pc', label: setupStudioCopy('setupStudio.wizard.option.vaultScope.whole-pc.label'), hint: setupStudioCopy('setupStudio.wizard.option.vaultScope.whole-pc.hint') },
    ],
    initialValue: modeDefaults.vaultScope,
  });
  if (p.isCancel(vaultScope)) {
    p.cancel(setupStudioCopy('setupStudio.wizard.cancelled'));
    throw new SetupStudioCancelled();
  }
  const customScanDir = vaultScope === 'custom' ? await p.text({ message: 'Custom scan path', initialValue: projectRoot }) : '';
  if (p.isCancel(customScanDir)) {
    p.cancel(setupStudioCopy('setupStudio.wizard.cancelled'));
    throw new SetupStudioCancelled();
  }
  const enableHooks = await p.confirm({
    message: setupStudioCopy('setupStudio.wizard.prompt.enableHooks'),
    initialValue: modeDefaults.enableHooks,
  });
  if (p.isCancel(enableHooks)) {
    p.cancel(setupStudioCopy('setupStudio.wizard.cancelled'));
    throw new SetupStudioCancelled();
  }
  p.note(renderAutomationHooksPanel(enableHooks === true), orange(enableHooks === true ? 'Automation templates' : 'Automation templates skipped'));
  p.note(renderGatewayPanel(baselineSnapshot), orange(setupStudioCopy('setupStudio.wizard.panelTitle.runtime-service')));
  const gatewayAction = await p.select({
    message: baselineSnapshot.gateway.installed ? 'Runtime service already installed' : 'Runtime service',
    options: [
      {
        value: 'restart',
        label: baselineSnapshot.gateway.installed ? 'Show restart command' : 'Show start command',
        hint: setupStudioCopy('setupStudio.wizard.option.gatewayAction.restart.hint'),
      },
      {
        value: 'install',
        label: baselineSnapshot.gateway.installed ? 'Show reinstall command' : 'Show service preparation command',
      },
      { value: 'skip', label: setupStudioCopy('setupStudio.wizard.option.gatewayAction.skip.label') },
    ],
    initialValue: baselineSnapshot.gateway.installed ? 'restart' : 'skip',
  });
  if (p.isCancel(gatewayAction)) {
    p.cancel(setupStudioCopy('setupStudio.wizard.cancelled'));
    throw new SetupStudioCancelled();
  }
  p.note(renderControlUiPanel(baselineSnapshot), orange(setupStudioCopy('setupStudio.wizard.panelTitle.zavorthcontrol')));
  p.note(renderHatchPanel(baselineSnapshot), orange(setupStudioCopy('setupStudio.wizard.panelTitle.start-the-agent')));
  const hatchMode = await p.select({
    message: setupStudioCopy('setupStudio.wizard.prompt.hatchMode'),
    options: [
      { value: 'terminal', label: setupStudioCopy('setupStudio.wizard.option.hatchMode.terminal.label'), hint: setupStudioCopy('setupStudio.wizard.option.hatchMode.terminal.hint') },
      { value: 'browser', label: setupStudioCopy('setupStudio.wizard.option.hatchMode.browser.label') },
      { value: 'later', label: setupStudioCopy('setupStudio.wizard.option.hatchMode.later.label') },
    ],
    initialValue: 'terminal',
  });
  if (p.isCancel(hatchMode)) {
    p.cancel(setupStudioCopy('setupStudio.wizard.cancelled'));
    throw new SetupStudioCancelled();
  }

  return {
    mode: normalizedSetupMode,
    configHandling: normalizedConfigHandling,
    setupSection: 'all',
    zavorthHome,
    skillsGovernanceMode: normalizeSkillsGovernanceMode(String(skillsGovernanceMode)),
    wakeDetectorMode: normalizeWakeDetectorMode(String(wakeDetectorMode)),
    wakeCommand: String(wakeCommand || ''),
    wakeArgs: String(wakeArgs || ''),
    providerId,
    modelId: String(modelId || provider.defaultModel),
    providerSecret: String(providerSecret || ''),
    telegramBotToken: String(telegramBotToken || ''),
    telegramAllowedUserIds: String(telegramAllowedUserIds || ''),
    discordBotToken: String(discordBotToken || ''),
    slackBotToken: String(slackBotToken || ''),
    emailSmtpUrl: String(emailSmtpUrl || ''),
    searchProvider: normalizedSearchProvider,
    searchSecret: String(searchSecret || ''),
    enableHooks: enableHooks === true,
    memoryMode: normalizeMemoryMode(String(memoryMode)),
    vaultScope: normalizeVaultScope(String(vaultScope)),
    scanDirs: customScanDir ? [String(customScanDir)] : [],
  };
}

/**
 * Asks the operator to pick a model provider.
 *
 * The annotation is deliberate: a bare string literal in a default position
 * widens to `string`, and the catalog constant carries the narrower literal
 * type. The annotation keeps the parameter as wide as it was before the
 * catalog existed.
 */
export async function selectSetupProvider(p: typeof import('@clack/prompts'), initialProviderId: string = DEFAULT_SETUP_STUDIO_PROVIDER_ID): Promise<string | symbol> {
  const popularIds = [...POPULAR_SETUP_STUDIO_PROVIDER_IDS];
  const popularOptions = popularIds
    .map((providerId) => resolveSetupStudioProvider(providerId))
    .map((provider) => ({
      value: provider.id,
      label: provider.label,
      hint: providerHint(provider.id, provider.defaultModel),
    }));

  const selected = await p.select({
    message: setupStudioCopy('setupStudio.wizard.prompt.selectedModelProvider'),
    options: [
      ...popularOptions,
      {
        value: '__more_providers__',
        label: setupStudioCopy('setupStudio.wizard.option.selectedModelProvider.more-providers.label'),
        hint: `${ZAVORTH_SETUP_STUDIO_PROVIDER_OPTIONS.length - popularOptions.length} additional native routes`,
      },
    ],
    initialValue: popularIds.includes(initialProviderId) ? initialProviderId : DEFAULT_SETUP_STUDIO_PROVIDER_ID,
  });
  if (p.isCancel(selected) || selected !== '__more_providers__') {
    return selected;
  }

  return p.select({
    message: 'All native provider routes',
    options: ZAVORTH_SETUP_STUDIO_PROVIDER_OPTIONS.map((provider) => ({
      value: provider.id,
      label: provider.label,
      hint: providerHint(provider.id, provider.defaultModel),
    })),
    initialValue: initialProviderId,
  });
}

export async function selectSetupChannels(p: typeof import('@clack/prompts'), projectRoot: string, channelBrowseInitial: 'all' | 'none' = 'all'): Promise<string[] | symbol> {
  const snapshot = buildZavorthSetupStudioSnapshot({
    projectRoot,
    ...defaultAnswers(),
    dryRun: true,
  });
  const channelById = new Map(snapshot.channelGuide.map((channel) => [channel.id, channel]));
  const popularIds = [...POPULAR_SETUP_STUDIO_CHANNEL_IDS];
  const popularOptions = popularIds
    .map((channelId) => channelById.get(channelId))
    .filter((channel): channel is NonNullable<typeof channel> => Boolean(channel))
    .map((channel) => ({
      value: channel.id,
      label: channel.label,
      hint: channel.detail,
    }));
  const selectedPopular = await p.multiselect({
    message: 'Communication surfaces',
    options: popularOptions,
    required: false,
  });
  if (p.isCancel(selectedPopular)) {
    return selectedPopular;
  }

  const selectedBase = new Set(selectedPopular as string[]);
  const browseAll = await p.select({
    message: setupStudioCopy('setupStudio.wizard.prompt.browseAll'),
    options: [
      {
        value: 'continue',
        label: setupStudioCopy('setupStudio.wizard.option.browseAll.continue.label'),
        hint: selectedBase.size > 0 ? `${selectedBase.size} selected` : 'none selected',
      },
      {
        value: 'all',
        label: setupStudioCopy('setupStudio.wizard.option.browseAll.all.label'),
        hint: `${Math.max(0, snapshot.channelGuide.length - popularOptions.length - 2)} additional native routes`,
      },
      {
        value: 'none',
        label: setupStudioCopy('setupStudio.wizard.option.browseAll.none.label'),
        hint: setupStudioCopy('setupStudio.wizard.option.browseAll.none.hint'),
      },
    ],
    initialValue: selectedBase.size > 0 ? 'continue' : channelBrowseInitial,
  });
  if (p.isCancel(browseAll)) {
    return browseAll;
  }
  if (browseAll === 'none') {
    return [];
  }
  if (browseAll !== 'all') {
    return Array.from(selectedBase);
  }

  const allSelected = await p.multiselect({
    message: 'All native communication surfaces',
    options: snapshot.channelGuide
      .filter((channel) => channel.id !== 'terminal' && channel.id !== 'control')
      .map((channel) => ({
        value: channel.id,
        label: channel.label,
        hint: `${channel.status}; ${channel.setupCommand}`,
      })),
    initialValues: Array.from(selectedBase),
    required: false,
  });
  if (p.isCancel(allSelected)) {
    return allSelected;
  }
  return Array.from(new Set([...selectedBase.values(), ...(allSelected as string[])]));
}

export async function selectSetupSearchProvider(p: typeof import('@clack/prompts'), initialProvider: SetupStudioCliAnswers['searchProvider'] = 'local'): Promise<string | symbol> {
  const selected = await p.select({
    message: setupStudioCopy('setupStudio.wizard.prompt.selectedSearchProvider'),
    options: [
      { value: 'local', label: setupStudioCopy('setupStudio.wizard.option.selectedSearchProvider.local.label'), hint: setupStudioCopy('setupStudio.wizard.option.selectedSearchProvider.local.hint') },
      { value: 'brave', label: setupStudioCopy('setupStudio.wizard.option.selectedSearchProvider.brave.label'), hint: setupStudioCopy('setupStudio.wizard.option.selectedSearchProvider.brave.hint') },
      { value: 'google', label: setupStudioCopy('setupStudio.wizard.option.selectedSearchProvider.google.label'), hint: setupStudioCopy('setupStudio.wizard.option.selectedSearchProvider.google.hint') },
      { value: 'grok', label: setupStudioCopy('setupStudio.wizard.option.selectedSearchProvider.grok.label'), hint: setupStudioCopy('setupStudio.wizard.option.selectedSearchProvider.grok.hint') },
      {
        value: '__more_search__',
        label: setupStudioCopy('setupStudio.wizard.option.selectedSearchProvider.more-search.label'),
        hint: setupStudioCopy('setupStudio.wizard.option.selectedSearchProvider.more-search.hint'),
      },
      { value: 'skip', label: setupStudioCopy('setupStudio.wizard.option.selectedSearchProvider.skip.label'), hint: setupStudioCopy('setupStudio.wizard.option.selectedSearchProvider.skip.hint') },
    ],
    initialValue: initialProvider,
  });
  if (p.isCancel(selected) || selected !== '__more_search__') {
    return selected;
  }

  return p.select({
    message: 'All web/search providers',
    options: [
      { value: 'local', label: 'local/model context', hint: 'no external web' },
      { value: 'ollama-web', label: 'Ollama Web Search', hint: 'local Ollama route; key-free when available' },
      { value: 'brave', label: 'Brave Search', hint: 'BRAVE_SEARCH_API_KEY' },
      { value: 'google', label: 'Google Search', hint: 'GOOGLE_SEARCH_API_KEY' },
      { value: 'grok', label: 'Grok', hint: 'XAI_API_KEY' },
      { value: 'kimi', label: 'Kimi', hint: 'KIMI_API_KEY or MOONSHOT_API_KEY' },
      { value: 'minimax', label: 'MiniMax Search', hint: 'MiniMax token/API key' },
      { value: 'perplexity', label: 'Perplexity', hint: 'PERPLEXITY_API_KEY' },
      { value: 'tavily', label: 'Tavily', hint: 'TAVILY_API_KEY' },
      { value: 'firecrawl', label: 'Firecrawl', hint: 'FIRECRAWL_API_KEY' },
      { value: 'skip', label: 'Skip for now', hint: 'keeps the agent local-first' },
    ],
    initialValue: 'brave',
  });
}
