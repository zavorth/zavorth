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
  p.intro(`${orange('ZAVORTH')} First Light`);
  p.note(renderZavorthSetupSecurityNotice(), orange('Security'));

  const accepted = await p.confirm({
    message: 'I understand Zavorth should run with explicit trust boundaries. Continue...',
    initialValue: true,
  });
  if (p.isCancel(accepted) || accepted !== true) {
    p.cancel('First Light cancelled. Nothing was changed.');
    throw new SetupStudioCancelled();
  }

  const baselineSnapshot = buildZavorthSetupStudioSnapshot({
    projectRoot,
    ...defaultAnswers(),
    dryRun: true,
  });
  p.note(renderExistingConfigPanel(baselineSnapshot), orange('Current config'));

  const homeChoice = await p.select({
    message: 'Where should Zavorth store this instance home...',
    options: [
      {
        value: '__current__',
        label: baselineSnapshot.home.isolated ? 'Keep current ZAVORTH_HOME' : 'Compat mode in this project',
        hint: baselineSnapshot.home.source,
      },
      { value: '__default__', label: 'Use isolated home beside this project', hint: '.zavorth-home' },
      { value: '__custom__', label: 'Choose a custom home path' },
    ],
    initialValue: baselineSnapshot.home.isolated ? '__current__' : '__default__',
  });
  if (p.isCancel(homeChoice)) {
    p.cancel('First Light cancelled. Nothing was changed.');
    throw new SetupStudioCancelled();
  }
  const customHome = homeChoice === '__custom__' ? await p.text({ message: 'ZAVORTH_HOME path', initialValue: baselineSnapshot.home.root }) : '';
  if (p.isCancel(customHome)) {
    p.cancel('First Light cancelled. Nothing was changed.');
    throw new SetupStudioCancelled();
  }
  const zavorthHome = resolveSetupHomeChoice(projectRoot, String(homeChoice), String(customHome || ''), baselineSnapshot.home.root);
  p.note(renderHomeSelectionPanel(zavorthHome, baselineSnapshot.home.source), orange('Zavorth Home'));

  const setupMode = await p.select({
    message: 'Setup mode',
    options: [
      { value: 'quickstart', label: 'QuickStart', hint: 'recommended' },
      { value: 'safe', label: 'Safe', hint: 'stricter approvals' },
      { value: 'advanced', label: 'Advanced', hint: 'show more controls later' },
      { value: 'blank-slate', label: 'Blank Slate', hint: 'minimal agent; opt in to each capability' },
    ],
    initialValue: 'quickstart',
  });
  if (p.isCancel(setupMode)) {
    p.cancel('First Light cancelled. Nothing was changed.');
    throw new SetupStudioCancelled();
  }
  const normalizedSetupMode = normalizeSetupMode(String(setupMode));
  const modeDefaults = resolveSetupModeDefaults(normalizedSetupMode);

  const configHandling = await p.select({
    message: 'How should First Light handle existing config...',
    options: [
      { value: 'keep', label: 'Keep current values', hint: 'recommended' },
      { value: 'review', label: 'Review and update' },
      { value: 'reset', label: 'Reset before setup', hint: 'preview until apply' },
    ],
    initialValue: baselineSnapshot.configHandling,
  });
  if (p.isCancel(configHandling)) {
    p.cancel('First Light cancelled. Nothing was changed.');
    throw new SetupStudioCancelled();
  }
  const normalizedConfigHandling = normalizeConfigHandling(String(configHandling), baselineSnapshot.configHandling);

  p.note(renderSkillGovernanceIntroPanel(), orange('Skill governance'));
  const skillsGovernanceMode = await p.select({
    message: 'How should Zavorth handle imported skills...',
    options: [
      { value: 'casual', label: 'Casual', hint: 'recommended for personal use; fast imports, hard blockers remain' },
      { value: 'governed', label: 'Governed', hint: 'stricter enterprise review for risk, license and audit' },
    ],
    initialValue: modeDefaults.skillGovernanceMode,
  });
  if (p.isCancel(skillsGovernanceMode)) {
    p.cancel('First Light cancelled. Nothing was changed.');
    throw new SetupStudioCancelled();
  }
  p.note(renderSkillGovernanceSelectionPanel(String(skillsGovernanceMode)), orange('Skill governance'));

  const wakeDetectorMode = await p.select({
    message: 'Enable Echo wake word setup...',
    options: [
      { value: 'default-local', label: 'Default local detector', hint: 'opt-in per session; local first; recommended' },
      { value: 'custom-command', label: 'Custom detector command', hint: 'use your own local/API bridge process' },
      { value: 'disabled', label: 'Keep off', hint: 'configure later with zavorth echo wake setup' },
    ],
    initialValue: modeDefaults.wakeDetectorMode,
  });
  if (p.isCancel(wakeDetectorMode)) {
    p.cancel('First Light cancelled. Nothing was changed.');
    throw new SetupStudioCancelled();
  }
  const wakeCommand = wakeDetectorMode === 'custom-command' ? await p.text({ message: 'Wake detector command', placeholder: 'local-wake-detector' }) : '';
  if (p.isCancel(wakeCommand)) {
    p.cancel('First Light cancelled. Nothing was changed.');
    throw new SetupStudioCancelled();
  }
  const wakeArgs = wakeDetectorMode === 'custom-command' ? await p.text({ message: 'Wake detector args', placeholder: '--model local' }) : '';
  if (p.isCancel(wakeArgs)) {
    p.cancel('First Light cancelled. Nothing was changed.');
    throw new SetupStudioCancelled();
  }

  const providerIdRaw = await selectSetupProvider(p, modeDefaults.providerId);
  if (p.isCancel(providerIdRaw)) {
    p.cancel('First Light cancelled. Nothing was changed.');
    throw new SetupStudioCancelled();
  }
  if (typeof providerIdRaw !== 'string') {
    throw new SetupStudioCancelled();
  }
  const providerId = providerIdRaw;
  const provider = resolveSetupStudioProvider(providerId);
  const modelChoice = await p.select({
    message: 'Default model',
    options: [
      { value: '__current__', label: `Keep current/default (${provider.defaultModel})` },
      { value: '__manual__', label: 'Enter model manually' },
    ],
    initialValue: '__current__',
  });
  if (p.isCancel(modelChoice)) {
    p.cancel('First Light cancelled. Nothing was changed.');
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
    p.cancel('First Light cancelled. Nothing was changed.');
    throw new SetupStudioCancelled();
  }
  const providerSecret = provider.needsSecret
    ? await p.password({
        message: `Paste ${provider.secretEnvKeys[0]} now, or leave empty to configure later`,
      })
    : '';
  if (p.isCancel(providerSecret)) {
    p.cancel('First Light cancelled. Nothing was changed.');
    throw new SetupStudioCancelled();
  }
  p.note(renderModelCheckPanel(provider.id, provider.needsSecret, provider.secretEnvKeys[0] || null, Boolean(providerSecret)), orange('Model check'));

  p.note(renderHowChannelsWorkPanel(), orange('Communication surfaces'));

  const selectedRemoteChannels = await selectSetupChannels(p, projectRoot, modeDefaults.channelBrowseInitial);
  if (p.isCancel(selectedRemoteChannels)) {
    p.cancel('First Light cancelled. Nothing was changed.');
    throw new SetupStudioCancelled();
  }
  const selectedChannelSet = new Set((selectedRemoteChannels as string[]).map((channel) => channel.toLowerCase()));
  const [chTelegram, chDiscord, chSlack, chEmail] = POPULAR_SETUP_STUDIO_CHANNEL_IDS;
  const telegramBotToken = selectedChannelSet.has(chTelegram) ? await p.password({ message: 'Telegram bot token' }) : '';
  if (p.isCancel(telegramBotToken)) {
    p.cancel('First Light cancelled. Nothing was changed.');
    throw new SetupStudioCancelled();
  }
  const telegramAllowedUserIds = selectedChannelSet.has(chTelegram) ? await p.text({ message: 'Telegram allowed user IDs, comma-separated', initialValue: '' }) : '';
  if (p.isCancel(telegramAllowedUserIds)) {
    p.cancel('First Light cancelled. Nothing was changed.');
    throw new SetupStudioCancelled();
  }
  const discordBotToken = selectedChannelSet.has(chDiscord) ? await p.password({ message: 'Discord bot token, or leave empty to configure later' }) : '';
  if (p.isCancel(discordBotToken)) {
    p.cancel('First Light cancelled. Nothing was changed.');
    throw new SetupStudioCancelled();
  }
  const slackBotToken = selectedChannelSet.has(chSlack) ? await p.password({ message: 'Slack bot token, or leave empty to configure later' }) : '';
  if (p.isCancel(slackBotToken)) {
    p.cancel('First Light cancelled. Nothing was changed.');
    throw new SetupStudioCancelled();
  }
  const emailSmtpUrl = selectedChannelSet.has(chEmail) ? await p.password({ message: 'Email SMTP URL, or leave empty to configure later' }) : '';
  if (p.isCancel(emailSmtpUrl)) {
    p.cancel('First Light cancelled. Nothing was changed.');
    throw new SetupStudioCancelled();
  }

  p.note(renderWebSearchIntroPanel(), orange('Web search'));
  const searchProvider = await selectSetupSearchProvider(p, modeDefaults.searchProvider);
  if (p.isCancel(searchProvider)) {
    p.cancel('First Light cancelled. Nothing was changed.');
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
    p.cancel('First Light cancelled. Nothing was changed.');
    throw new SetupStudioCancelled();
  }
  p.note(renderWebSearchProviderPanel(normalizedSearchProvider, Boolean(searchSecret)), orange('Web search'));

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
  p.note(renderSkillsStatusPanel(skillsSnapshot), orange('Ability readiness'));
  const configureSkills = await p.confirm({
    message: 'Review optional tool helpers now...',
    initialValue: true,
  });
  if (p.isCancel(configureSkills)) {
    p.cancel('First Light cancelled. Nothing was changed.');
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
      p.cancel('First Light cancelled. Nothing was changed.');
      throw new SetupStudioCancelled();
    }
    for (const prompt of ['Set GOOGLE_PLACES_API_KEY for location tools...', 'Set OPENAI_API_KEY for speech tools...', 'Set ELEVENLABS_API_KEY for voice output...']) {
      const answer = await p.confirm({ message: prompt, initialValue: false });
      if (p.isCancel(answer)) {
        p.cancel('First Light cancelled. Nothing was changed.');
        throw new SetupStudioCancelled();
      }
    }
  }

  const memoryMode = await p.select({
    message: 'Memory mode',
    options: [
      {
        value: 'local-metadata',
        label: 'local metadata (preferences, approvals and usage signals)',
        hint: 'recommended',
      },
      { value: 'local-summary', label: 'local summaries (short project/context summaries)', hint: 'more context' },
      { value: 'off', label: 'Off (do not use Mnemos during setup)', hint: 'no memory setup now' },
    ],
    initialValue: modeDefaults.memoryMode,
  });
  if (p.isCancel(memoryMode)) {
    p.cancel('First Light cancelled. Nothing was changed.');
    throw new SetupStudioCancelled();
  }

  const vaultScope = await p.select({
    message: 'Memory scan scope',
    options: [
      { value: 'skip', label: 'Skip for now (do not scan files during setup)', hint: 'safest' },
      { value: 'documents', label: 'Documents (scan user documents for local context)' },
      { value: 'downloads', label: 'Downloads (scan downloaded files for local context)' },
      { value: 'custom', label: 'Custom path (choose one folder manually)' },
      { value: 'whole-pc', label: 'Whole PC (broad scan; sensitive)', hint: 'not recommended' },
    ],
    initialValue: modeDefaults.vaultScope,
  });
  if (p.isCancel(vaultScope)) {
    p.cancel('First Light cancelled. Nothing was changed.');
    throw new SetupStudioCancelled();
  }
  const customScanDir = vaultScope === 'custom' ? await p.text({ message: 'Custom scan path', initialValue: projectRoot }) : '';
  if (p.isCancel(customScanDir)) {
    p.cancel('First Light cancelled. Nothing was changed.');
    throw new SetupStudioCancelled();
  }
  const enableHooks = await p.confirm({
    message: 'Prepare automation templates... (disabled until you review and enable them)',
    initialValue: modeDefaults.enableHooks,
  });
  if (p.isCancel(enableHooks)) {
    p.cancel('First Light cancelled. Nothing was changed.');
    throw new SetupStudioCancelled();
  }
  p.note(renderAutomationHooksPanel(enableHooks === true), orange(enableHooks === true ? 'Automation templates' : 'Automation templates skipped'));
  p.note(renderGatewayPanel(baselineSnapshot), orange('Runtime service'));
  const gatewayAction = await p.select({
    message: baselineSnapshot.gateway.installed ? 'Runtime service already installed' : 'Runtime service',
    options: [
      {
        value: 'restart',
        label: baselineSnapshot.gateway.installed ? 'Show restart command' : 'Show start command',
        hint: 'setup will not start persistent processes',
      },
      {
        value: 'install',
        label: baselineSnapshot.gateway.installed ? 'Show reinstall command' : 'Show service preparation command',
      },
      { value: 'skip', label: 'Skip for now' },
    ],
    initialValue: baselineSnapshot.gateway.installed ? 'restart' : 'skip',
  });
  if (p.isCancel(gatewayAction)) {
    p.cancel('First Light cancelled. Nothing was changed.');
    throw new SetupStudioCancelled();
  }
  p.note(renderControlUiPanel(baselineSnapshot), orange('ZavorthControl'));
  p.note(renderHatchPanel(baselineSnapshot), orange('Start the agent'));
  const hatchMode = await p.select({
    message: 'How do you want to start your agent after setup...',
    options: [
      { value: 'terminal', label: 'Hatch in Terminal', hint: 'recommended' },
      { value: 'browser', label: 'Hatch in ZavorthControl' },
      { value: 'later', label: 'Hatch later' },
    ],
    initialValue: 'terminal',
  });
  if (p.isCancel(hatchMode)) {
    p.cancel('First Light cancelled. Nothing was changed.');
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

export async function selectSetupProvider(p: typeof import('@clack/prompts'), initialProviderId = DEFAULT_SETUP_STUDIO_PROVIDER_ID): Promise<string | symbol> {
  const popularIds = [...POPULAR_SETUP_STUDIO_PROVIDER_IDS];
  const popularOptions = popularIds
    .map((providerId) => resolveSetupStudioProvider(providerId))
    .map((provider) => ({
      value: provider.id,
      label: provider.label,
      hint: providerHint(provider.id, provider.defaultModel),
    }));

  const selected = await p.select({
    message: 'Model/auth provider',
    options: [
      ...popularOptions,
      {
        value: '__more_providers__',
        label: 'More providers...',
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
    message: 'More communication surfaces...',
    options: [
      {
        value: 'continue',
        label: 'Continue with selected surfaces',
        hint: selectedBase.size > 0 ? `${selectedBase.size} selected` : 'none selected',
      },
      {
        value: 'all',
        label: 'Browse all native surfaces',
        hint: `${Math.max(0, snapshot.channelGuide.length - popularOptions.length - 2)} additional native routes`,
      },
      {
        value: 'none',
        label: 'Configure later',
        hint: 'keep remote surfaces disabled for now',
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
    message: 'Web/search provider',
    options: [
      { value: 'local', label: 'local/model context', hint: 'recommended first; no external web' },
      { value: 'brave', label: 'Brave Search', hint: 'managed web search; requires key' },
      { value: 'google', label: 'Google Search', hint: 'Google Search API key' },
      { value: 'grok', label: 'Grok', hint: 'xAI web search; requires key' },
      {
        value: '__more_search__',
        label: 'More search providers...',
        hint: 'Kimi, MiniMax, Ollama, Perplexity, Tavily, Firecrawl',
      },
      { value: 'skip', label: 'Skip for now', hint: 'keep the agent local-first' },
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
