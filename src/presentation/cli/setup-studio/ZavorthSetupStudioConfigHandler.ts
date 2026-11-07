import {
  resolveSetupStudioProvider,
  ZAVORTH_SETUP_STUDIO_PROVIDER_OPTIONS,
} from '../ZavorthSetupStudioService.js';
import { loadWakeYaml } from '../../../shared/config/wakeGate.js';
import { loadSkillsYaml } from '../../../shared/config/skillsGate.js';
import { yamlFirst } from '../../../shared/config/yamlPrecedence.js';
import { DEFAULT_SETUP_STUDIO_PROVIDER_ID } from './ZavorthSetupStudioPanels.js';
import type { ZavorthSetupStudioSection } from './ZavorthSetupStudioSchema.js';
import type { ZavorthSetupStudioProgressStore } from './ZavorthSetupStudioProgressStore.js';
import { normalizeSetupSection } from './ZavorthSetupStudioWizardContract.js';
import { readAllFlags, readFlag } from './ZavorthSetupStudioArguments.js';
import { envString } from '@zavorth/config/runtimeEnv';

export type SetupStudioCliAnswers = {
  mode: 'quickstart' | 'safe' | 'advanced' | 'blank-slate';
  configHandling: 'keep' | 'review' | 'reset' | undefined;
  setupSection: ZavorthSetupStudioSection;
  zavorthHome: string | null;
  skillsGovernanceMode: 'casual' | 'governed';
  wakeDetectorMode: 'disabled' | 'default-local' | 'custom-command';
  wakeCommand: string | null;
  wakeArgs: string | null;
  providerId: string;
  modelId: string | null;
  providerSecret: string | null;
  telegramBotToken: string | null;
  telegramAllowedUserIds: string | null;
  discordBotToken: string | null;
  slackBotToken: string | null;
  emailSmtpUrl: string | null;
  searchProvider: 'skip' | 'local' | 'ollama-web' | 'brave' | 'google' | 'grok' | 'kimi' | 'minimax' | 'perplexity' | 'tavily' | 'firecrawl';
  searchSecret: string | null;
  enableHooks: boolean;
  memoryMode: 'off' | 'local-metadata' | 'local-summary';
  vaultScope: 'skip' | 'documents' | 'downloads' | 'custom' | 'whole-pc';
  scanDirs: string[];
};

export type SetupModeDefaults = {
  providerId: string;
  skillGovernanceMode: SetupStudioCliAnswers['skillsGovernanceMode'];
  wakeDetectorMode: SetupStudioCliAnswers['wakeDetectorMode'];
  searchProvider: SetupStudioCliAnswers['searchProvider'];
  memoryMode: SetupStudioCliAnswers['memoryMode'];
  vaultScope: SetupStudioCliAnswers['vaultScope'];
  enableHooks: boolean;
  channelBrowseInitial: 'all' | 'none';
};

export type SetupModeExplicitFlags = {
  skillsGovernanceMode?: boolean;
  wakeDetectorMode?: boolean;
  searchProvider?: boolean;
  enableHooks?: boolean;
  memoryMode?: boolean;
  vaultScope?: boolean;
};

export function parseSetupStudioArgs(rawArgs: string[]): { args: string[]; section: ZavorthSetupStudioSection } {
  const explicitSection = readFlag(rawArgs, 'section') || readFlag(rawArgs, 'setup-section');
  let args = stripSetupSectionFlags(rawArgs);
  let section = normalizeSetupSection(explicitSection);
  const first = String(args[0] || '').trim();
  if (section === 'all' && first && !first.startsWith('-')) {
    const positionalSection = normalizeSetupSection(first);
    if (positionalSection !== 'all') {
      section = positionalSection;
      args = args.slice(1);
    }
  }
  return { args, section };
}

export function stripSetupSectionFlags(args: string[]): string[] {
  const stripped: string[] = [];
  for (let index = 0; index < args.length; index += 1) {
    const arg = args[index];
    if (arg === '--section' || arg === '--setup-section') {
      index += 1;
      continue;
    }
    if (arg.startsWith('--section=') || arg.startsWith('--setup-section=')) {
      continue;
    }
    stripped.push(arg);
  }
  return stripped;
}

export function collectArgsAnswers(args: string[], setupSection: ZavorthSetupStudioSection = 'all'): SetupStudioCliAnswers {
  const mode = normalizeSetupMode(readFlag(args, 'setup-mode') || readFlag(args, 'mode') || (args.includes('--blank-slate') ? 'blank-slate' : null));
  const configHandling = normalizeConfigHandling(readFlag(args, 'config-handling') || readFlag(args, 'config') || (args.includes('--reset') ? 'reset' : null), undefined);
  const providerId = readFlag(args, 'provider') || readFlag(args, 'provider-id') || resolveProviderQuery(readFlag(args, 'provider-query') || readFlag(args, 'search-provider-name')) || 'deferred';
  const provider = resolveSetupStudioProvider(providerId);
  const answers: SetupStudioCliAnswers = {
    mode,
    configHandling,
    setupSection,
    zavorthHome: readFlag(args, 'home') || readFlag(args, 'zavorth-home'),
    skillsGovernanceMode: normalizeSkillsGovernanceMode(
      readFlag(args, 'skills-governance') || readFlag(args, 'skill-governance') || readFlag(args, 'skills-governance-mode') || readFlag(args, 'skill-governance-mode') || loadSkillsYaml().governanceMode || yamlFirst(null, envString('ZAVORTH_SKILLS_GOVERNANCE_MODE'), 'ZAVORTH_SKILLS_GOVERNANCE_MODE', 'skills.governanceMode', (raw) => raw, '') || 'casual',
    ),
    wakeDetectorMode: normalizeWakeDetectorMode(
      readFlag(args, 'wake-detector') ||
        readFlag(args, 'wake-mode') ||
        (args.includes('--wake-disabled') ? 'disabled' : null) ||
        (args.includes('--wake-custom-command') ? 'custom-command' : null) ||
        (args.includes('--wake-default-local') ? 'default-local' : null),
    ),
    wakeCommand: readFlag(args, 'wake-command'),
    wakeArgs: readFlag(args, 'wake-args'),
    providerId,
    modelId: readFlag(args, 'model') || readFlag(args, 'model-id') || provider.defaultModel,
    providerSecret: readFlag(args, 'secret') || readFlag(args, 'provider-secret') || readFlag(args, 'key'),
    telegramBotToken: readFlag(args, 'telegram-token'),
    telegramAllowedUserIds: readFlag(args, 'telegram-users') || readFlag(args, 'allowed-users'),
    discordBotToken: readFlag(args, 'discord-token'),
    slackBotToken: readFlag(args, 'slack-token'),
    emailSmtpUrl: readFlag(args, 'email-smtp-url') || readFlag(args, 'smtp-url'),
    searchProvider: normalizeSearchProvider(readFlag(args, 'search-provider') || readFlag(args, 'web-search-provider')),
    searchSecret: readFlag(args, 'search-secret') || readFlag(args, 'web-search-secret'),
    enableHooks: args.includes('--enable-hooks') || args.includes('--hooks'),
    memoryMode: normalizeMemoryMode(readFlag(args, 'memory-mode')),
    vaultScope: normalizeVaultScope(readFlag(args, 'vault-scope')),
    scanDirs: readAllFlags(args, 'scan-dir'),
  };
  return applySetupModeDefaults(answers, {
    skillsGovernanceMode: hasAnyFlag(args, ['skills-governance', 'skill-governance', 'skills-governance-mode', 'skill-governance-mode']),
    wakeDetectorMode: hasAnyFlag(args, ['wake-detector', 'wake-mode', 'wake-disabled', 'wake-custom-command', 'wake-default-local']),
    searchProvider: hasAnyFlag(args, ['search-provider', 'web-search-provider']),
    enableHooks: args.includes('--enable-hooks') || args.includes('--hooks'),
    memoryMode: hasAnyFlag(args, ['memory-mode']),
    vaultScope: hasAnyFlag(args, ['vault-scope']),
  });
}

export function mergeAnswersWithProgress(answers: SetupStudioCliAnswers, progress: ReturnType<ZavorthSetupStudioProgressStore['read']>, args: string[]): SetupStudioCliAnswers {
  if (!progress || answers.configHandling === 'reset') {
    return answers;
  }
  const providerExplicit = hasAnyFlag(args, ['provider', 'provider-id', 'provider-query', 'search-provider-name']);
  const modelExplicit = hasAnyFlag(args, ['model', 'model-id']);
  const searchExplicit = hasAnyFlag(args, ['search-provider', 'web-search-provider']);
  const hooksExplicit = args.includes('--enable-hooks') || args.includes('--hooks');
  return {
    ...answers,
    providerId: !providerExplicit && answers.providerId === 'deferred' && progress.providerId ? progress.providerId : answers.providerId,
    modelId: !modelExplicit && progress.modelId ? progress.modelId : answers.modelId,
    searchProvider: !searchExplicit && progress.webSearchProvider ? progress.webSearchProvider : answers.searchProvider,
    enableHooks: !hooksExplicit && typeof progress.hooksEnabled === 'boolean' ? progress.hooksEnabled : answers.enableHooks,
  };
}

export function defaultAnswers(): SetupStudioCliAnswers {
  return {
    mode: 'quickstart',
    configHandling: undefined,
    setupSection: 'all',
    zavorthHome: null,
    skillsGovernanceMode: normalizeSkillsGovernanceMode(loadSkillsYaml().governanceMode || yamlFirst(null, envString('ZAVORTH_SKILLS_GOVERNANCE_MODE'), 'ZAVORTH_SKILLS_GOVERNANCE_MODE', 'skills.governanceMode', (raw) => raw, '') || 'casual'),
    wakeDetectorMode: normalizeWakeDetectorMode(
      loadWakeYaml().embedded === true || yamlFirst(null, envString('ZAVORTH_WAKE_EMBEDDED'), 'ZAVORTH_WAKE_EMBEDDED', 'wake.embedded', (raw) => raw, '') === '1'
        ? 'default-local'
        : loadWakeYaml().command || yamlFirst(null, envString('ZAVORTH_WAKE_COMMAND'), 'ZAVORTH_WAKE_COMMAND', 'wake.command', (raw) => raw, '')
          ? 'custom-command'
          : 'default-local',
    ),
    wakeCommand: loadWakeYaml().command || yamlFirst(null, envString('ZAVORTH_WAKE_COMMAND'), 'ZAVORTH_WAKE_COMMAND', 'wake.command', (raw) => raw, '') || null,
    wakeArgs: loadWakeYaml().args || yamlFirst(null, envString('ZAVORTH_WAKE_ARGS'), 'ZAVORTH_WAKE_ARGS', 'wake.args', (raw) => raw, '') || null,
    providerId: 'deferred',
    modelId: null,
    providerSecret: null,
    telegramBotToken: null,
    telegramAllowedUserIds: null,
    discordBotToken: null,
    slackBotToken: null,
    emailSmtpUrl: null,
    searchProvider: 'local',
    searchSecret: null,
    enableHooks: false,
    memoryMode: 'local-metadata',
    vaultScope: 'skip',
    scanDirs: [],
  };
}

export function hasAnyFlag(args: string[], names: string[]): boolean {
  return names.some((name) => args.some((arg) => arg === `--${name}` || arg.startsWith(`--${name}=`)));
}

export function hasDirectConfiguration(args: string[]): boolean {
  return args.some((arg) =>
    [
      '--setup-mode',
      '--mode',
      '--section',
      '--setup-section',
      '--blank-slate',
      '--config-handling',
      '--config',
      '--reset',
      '--provider',
      '--provider-id',
      '--provider-query',
      '--search-provider-name',
      '--model',
      '--model-id',
      '--telegram-token',
      '--telegram-users',
      '--discord-token',
      '--slack-token',
      '--email-smtp-url',
      '--smtp-url',
      '--search-provider',
      '--web-search-provider',
      '--search-secret',
      '--web-search-secret',
      '--memory-mode',
      '--vault-scope',
      '--scan-dir',
      '--home',
      '--zavorth-home',
      '--skills-governance',
      '--skill-governance',
      '--skills-governance-mode',
      '--skill-governance-mode',
      '--wake-detector',
      '--wake-mode',
      '--wake-command',
      '--wake-args',
      '--wake-disabled',
      '--wake-custom-command',
      '--wake-default-local',
      '--enable-hooks',
      '--hooks',
      '--key',
      '--skip-conversational',
    ].some((name) => arg === name || arg.startsWith(`${name}=`)),
  );
}

export function resolveSetupModeDefaults(value: string | null): SetupModeDefaults {
  const mode = normalizeSetupMode(value);
  if (mode === 'safe') {
    return {
      providerId: 'local',
      skillGovernanceMode: 'governed',
      wakeDetectorMode: 'disabled',
      searchProvider: 'local',
      memoryMode: 'local-summary',
      vaultScope: 'skip',
      enableHooks: false,
      channelBrowseInitial: 'none',
    };
  }

  if (mode === 'blank-slate') {
    return {
      providerId: 'local',
      skillGovernanceMode: 'governed',
      wakeDetectorMode: 'disabled',
      searchProvider: 'skip',
      memoryMode: 'off',
      vaultScope: 'skip',
      enableHooks: false,
      channelBrowseInitial: 'none',
    };
  }

  return {
    providerId: DEFAULT_SETUP_STUDIO_PROVIDER_ID,
    skillGovernanceMode: 'casual',
    wakeDetectorMode: 'default-local',
    searchProvider: 'local',
    memoryMode: 'local-metadata',
    vaultScope: 'skip',
    enableHooks: false,
    channelBrowseInitial: 'all',
  };
}

export function applySetupModeDefaults(answers: SetupStudioCliAnswers, explicit: SetupModeExplicitFlags): SetupStudioCliAnswers {
  const defaults = resolveSetupModeDefaults(answers.mode);

  if (answers.mode === 'safe') {
    return {
      ...answers,
      skillsGovernanceMode: explicit.skillsGovernanceMode ? answers.skillsGovernanceMode : defaults.skillGovernanceMode,
      wakeDetectorMode: explicit.wakeDetectorMode ? answers.wakeDetectorMode : defaults.wakeDetectorMode,
      wakeCommand: explicit.wakeDetectorMode ? answers.wakeCommand : null,
      wakeArgs: explicit.wakeDetectorMode ? answers.wakeArgs : null,
      searchProvider: explicit.searchProvider ? answers.searchProvider : defaults.searchProvider,
      enableHooks: explicit.enableHooks ? answers.enableHooks : defaults.enableHooks,
      memoryMode: explicit.memoryMode ? answers.memoryMode : defaults.memoryMode,
      vaultScope: explicit.vaultScope ? answers.vaultScope : defaults.vaultScope,
      scanDirs: explicit.vaultScope ? answers.scanDirs : [],
    };
  }

  if (answers.mode === 'blank-slate') {
    return {
      ...answers,
      skillsGovernanceMode: explicit.skillsGovernanceMode ? answers.skillsGovernanceMode : defaults.skillGovernanceMode,
      wakeDetectorMode: explicit.wakeDetectorMode ? answers.wakeDetectorMode : defaults.wakeDetectorMode,
      wakeCommand: explicit.wakeDetectorMode ? answers.wakeCommand : null,
      wakeArgs: explicit.wakeDetectorMode ? answers.wakeArgs : null,
      searchProvider: explicit.searchProvider ? answers.searchProvider : defaults.searchProvider,
      searchSecret: explicit.searchProvider ? answers.searchSecret : null,
      enableHooks: explicit.enableHooks ? answers.enableHooks : defaults.enableHooks,
      memoryMode: explicit.memoryMode ? answers.memoryMode : defaults.memoryMode,
      vaultScope: explicit.vaultScope ? answers.vaultScope : defaults.vaultScope,
      scanDirs: explicit.vaultScope ? answers.scanDirs : [],
      telegramBotToken: null,
      telegramAllowedUserIds: null,
      discordBotToken: null,
      slackBotToken: null,
      emailSmtpUrl: null,
    };
  }

  return answers;
}

export function normalizeSetupMode(value: string | null): SetupStudioCliAnswers['mode'] {
  const normalized = String(value || '')
    .trim()
    .toLowerCase();
  if (normalized === 'safe' || normalized === 'advanced' || normalized === 'blank-slate') {
    return normalized;
  }
  if (normalized === 'blank' || normalized === 'minimal') {
    return 'blank-slate';
  }
  return 'quickstart';
}

export function normalizeConfigHandling(value: string | null, fallback: SetupStudioCliAnswers['configHandling']): SetupStudioCliAnswers['configHandling'] {
  const normalized = String(value || '')
    .trim()
    .toLowerCase();
  if (normalized === 'keep' || normalized === 'review' || normalized === 'reset') {
    return normalized;
  }
  return fallback;
}

export function resolveProviderQuery(value: string | null): string | null {
  const query = String(value || '')
    .trim()
    .toLowerCase();
  if (!query) {
    return null;
  }
  const matches = ZAVORTH_SETUP_STUDIO_PROVIDER_OPTIONS.map((provider) => ({
    provider,
    score:
      provider.id === query
        ? 0
        : provider.id.startsWith(query)
          ? 1
          : provider.label.toLowerCase() === query
            ? 2
            : provider.label.toLowerCase().startsWith(query)
              ? 3
              : provider.id.includes(query)
                ? 4
                : provider.label.toLowerCase().includes(query)
                  ? 5
                  : provider.defaultModel.toLowerCase().includes(query)
                    ? 6
                    : 99,
  }))
    .filter((entry) => entry.score < 99)
    .sort((left, right) => left.score - right.score || left.provider.label.localeCompare(right.provider.label));
  const match = matches[0]?.provider || null;
  return match?.id || null;
}

export function normalizeSearchProvider(value: string | null): SetupStudioCliAnswers['searchProvider'] {
  return value === 'skip' || value === 'brave' || value === 'ollama-web' || value === 'google' || value === 'grok' || value === 'kimi' || value === 'minimax' || value === 'perplexity' || value === 'tavily' || value === 'firecrawl'
    ? value
    : 'local';
}

export function normalizeMemoryMode(value: string | null): SetupStudioCliAnswers['memoryMode'] {
  return value === 'off' || value === 'local-summary' ? value : 'local-metadata';
}

export function normalizeVaultScope(value: string | null): SetupStudioCliAnswers['vaultScope'] {
  return value === 'documents' || value === 'downloads' || value === 'custom' || value === 'whole-pc' ? value : 'skip';
}

export function normalizeSkillsGovernanceMode(value: string | null): SetupStudioCliAnswers['skillsGovernanceMode'] {
  const normalized = String(value || '')
    .trim()
    .toLowerCase();
  return normalized === 'governed' || normalized === 'strict' || normalized === 'enterprise' ? 'governed' : 'casual';
}

export function normalizeWakeDetectorMode(value: string | null): SetupStudioCliAnswers['wakeDetectorMode'] {
  const normalized = String(value || '')
    .trim()
    .toLowerCase();
  if (normalized === 'off' || normalized === 'disabled' || normalized === 'disable') return 'disabled';
  if (normalized === 'custom' || normalized === 'custom-command') return 'custom-command';
  return 'default-local';
}
