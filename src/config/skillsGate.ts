import { loadZavorthYaml } from './zavorthYaml.js';

export interface SkillsCuratorYaml {
  readonly enabled?: boolean;
  readonly archiveAfterDays?: number;
  readonly backup?: boolean;
  readonly stateFile?: string;
  readonly reportsDir?: string;
  readonly intervalHours?: number;
  readonly minIdleHours?: number;
  readonly staleAfterDays?: number;
  readonly llmReviewEnabled?: boolean;
  readonly llmProvider?: string;
  readonly llmModel?: string;
  readonly llmMaxProposals?: number;
}

export interface SkillsCurationYaml {
  readonly enabled?: boolean;
  readonly archiveAfterDays?: number;
  readonly backup?: boolean;
}

export interface SkillsYamlSection {
  readonly governanceMode?: string;
  readonly operatorMode?: boolean;
  readonly allowForce?: boolean;
  readonly publishRepo?: string;
  readonly publishDryRun?: boolean;
  readonly learnMinTools?: number;
  readonly learnLlmCompact?: boolean;
  readonly learnLoop?: boolean;
  readonly learnNudgeCooldownMs?: number;
  readonly toolExposureIncludeMarketplace?: boolean;
  readonly toolExposureProfile?: string;
  readonly registryUrl?: string;
  readonly trustedDomains?: string;
  readonly trustProfile?: string;
  readonly profileRoot?: string;
  readonly catalogUrl?: string;
  readonly sourcePaths?: string;
  readonly hotPathCache?: boolean;
  readonly curator?: SkillsCuratorYaml;
  readonly curation?: SkillsCurationYaml;
}

function pickString(value: unknown): string | undefined {
  return typeof value === 'string' ? value : undefined;
}

function pickNumber(value: unknown): number | undefined {
  return typeof value === 'number' && Number.isFinite(value) ? value : undefined;
}

function pickBoolean(value: unknown): boolean | undefined {
  return typeof value === 'boolean' ? value : undefined;
}

function pickCurator(value: unknown): SkillsCuratorYaml | undefined {
  if (!value || typeof value !== 'object') {
    return undefined;
  }
  const record = value as Record<string, unknown>;
  return {
    enabled: pickBoolean(record.enabled),
    archiveAfterDays: pickNumber(record.archiveAfterDays),
    backup: pickBoolean(record.backup),
    stateFile: pickString(record.stateFile),
    reportsDir: pickString(record.reportsDir),
    intervalHours: pickNumber(record.intervalHours),
    minIdleHours: pickNumber(record.minIdleHours),
    staleAfterDays: pickNumber(record.staleAfterDays),
    llmReviewEnabled: pickBoolean(record.llmReviewEnabled),
    llmProvider: pickString(record.llmProvider),
    llmModel: pickString(record.llmModel),
    llmMaxProposals: pickNumber(record.llmMaxProposals),
  };
}

export function loadSkillsYaml(projectRoot?: string): SkillsYamlSection {
  const section = loadZavorthYaml(projectRoot).skills;
  if (!section || typeof section !== 'object') {
    return {};
  }
  return {
    governanceMode: pickString(section.governanceMode),
    operatorMode: pickBoolean(section.operatorMode),
    allowForce: pickBoolean(section.allowForce),
    publishRepo: pickString(section.publishRepo),
    publishDryRun: pickBoolean(section.publishDryRun),
    learnMinTools: pickNumber(section.learnMinTools),
    learnLlmCompact: pickBoolean(section.learnLlmCompact),
    learnLoop: pickBoolean(section.learnLoop),
    learnNudgeCooldownMs: pickNumber(section.learnNudgeCooldownMs),
    toolExposureIncludeMarketplace: pickBoolean(section.toolExposureIncludeMarketplace),
    toolExposureProfile: pickString(section.toolExposureProfile),
    registryUrl: pickString(section.registryUrl),
    trustedDomains: pickString(section.trustedDomains),
    trustProfile: pickString(section.trustProfile),
    profileRoot: pickString(section.profileRoot),
    catalogUrl: pickString(section.catalogUrl),
    sourcePaths: pickString(section.sourcePaths),
    hotPathCache: pickBoolean(section.hotPathCache),
    curator: pickCurator(section.curator),
    curation: pickBoolean(section.curation?.enabled) !== undefined || pickNumber(section.curation?.archiveAfterDays) !== undefined || pickBoolean(section.curation?.backup) !== undefined
      ? {
        enabled: pickBoolean((section.curation as Record<string, unknown> | undefined)?.enabled),
        archiveAfterDays: pickNumber((section.curation as Record<string, unknown> | undefined)?.archiveAfterDays),
        backup: pickBoolean((section.curation as Record<string, unknown> | undefined)?.backup),
      }
      : undefined,
  };
}
