import { loadZavorthYaml } from './zavorthYaml.js';

export interface ContextYamlSection {
  readonly conversationSummaryEnabled?: boolean;
  readonly conversationSummaryMaxTurns?: number;
  readonly conversationSummaryKeepTurns?: number;
  readonly conversationSummaryMaxChars?: number;
  readonly autoCompactTrajectory?: boolean;
  readonly promptCacheMaxSize?: number;
  readonly promptCacheMaxBytes?: number;
  readonly promptCacheTtlMs?: number;
  readonly semanticCacheMaxSize?: number;
  readonly semanticCacheMaxBytes?: number;
  readonly semanticCacheTtlMs?: number;
  readonly maxBodySizeBytes?: number;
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

export function loadContextYaml(projectRoot?: string): ContextYamlSection {
  const section = loadZavorthYaml(projectRoot).context;
  if (!section || typeof section !== 'object') {
    return {};
  }
  return {
    conversationSummaryEnabled: pickBoolean(section.conversationSummaryEnabled),
    conversationSummaryMaxTurns: pickNumber(section.conversationSummaryMaxTurns),
    conversationSummaryKeepTurns: pickNumber(section.conversationSummaryKeepTurns),
    conversationSummaryMaxChars: pickNumber(section.conversationSummaryMaxChars),
    autoCompactTrajectory: pickBoolean(section.autoCompactTrajectory),
    promptCacheMaxSize: pickNumber(section.promptCacheMaxSize),
    promptCacheMaxBytes: pickNumber(section.promptCacheMaxBytes),
    promptCacheTtlMs: pickNumber(section.promptCacheTtlMs),
    semanticCacheMaxSize: pickNumber(section.semanticCacheMaxSize),
    semanticCacheMaxBytes: pickNumber(section.semanticCacheMaxBytes),
    semanticCacheTtlMs: pickNumber(section.semanticCacheTtlMs),
    maxBodySizeBytes: pickNumber(section.maxBodySizeBytes),
  };
}
