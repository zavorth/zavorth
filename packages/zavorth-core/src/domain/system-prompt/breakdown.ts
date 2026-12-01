/**
 * Context breakdown: how one session's consumed window splits across messages,
 * files, tools, skills and the fixed system scaffold.
 *
 * The gateway records character counts, not tokens. Tokens are derived with one
 * documented ratio so every surface shows the same number; when a source size is
 * unknown its category stays `null` instead of collapsing to zero.
 */

import type { SessionContextWeight } from './report.js';

/** Characters per token used by every estimate in this module. */
export const CONTEXT_CHARS_PER_TOKEN = 4;

/** Share thresholds for the context meter; pure presentation hints. */
export const CONTEXT_WARNING_PERCENT = 70;
export const CONTEXT_CRITICAL_PERCENT = 90;

export type ContextBreakdownCategoryId = 'messages' | 'files' | 'tools' | 'skills' | 'system';

export type ContextBreakdownEntry = {
  key: string;
  name: string;
  tokens: number | null;
  /** Tool or file origin, when the report names one. */
  source?: string;
  path?: string;
};

export type ContextBreakdownCategory = {
  id: ContextBreakdownCategoryId;
  tokens: number | null;
  entries: readonly ContextBreakdownEntry[];
};

export type ContextBreakdown = {
  categories: readonly ContextBreakdownCategory[];
  /** Tokens actually consumed by the last turn, when the runtime reported it. */
  usedTokens: number | null;
  /** Model window size, when the catalog knows it. */
  contextLimitTokens: number | null;
  /** Whole-percent usage, clamped to 100; `null` when either side is unknown. */
  percentUsed: number | null;
  remainingTokens: number | null;
  isWarning: boolean;
  isCritical: boolean;
  /** Sum of the categories, or `null` when any category is unmeasured. */
  categorizedTokens: number | null;
};

export type ContextBreakdownInput = {
  weight: SessionContextWeight;
  usedTokens: number | null;
  contextLimitTokens: number | null;
};

/** Converts a producer character count into tokens. */
export function estimateTokens(chars: number): number {
  return Math.round(chars / CONTEXT_CHARS_PER_TOKEN);
}

/**
 * Builds the breakdown for one recorded report.
 *
 * The system category subtracts the embedded files, skills and tool list from
 * the whole prompt, so a category never counts content twice. When that
 * subtraction cannot be proven the category is unknown.
 */
export function buildContextBreakdown(input: ContextBreakdownInput): ContextBreakdown {
  const categories: ContextBreakdownCategory[] = [
    messagesCategory(input.weight, input.usedTokens),
    filesCategory(input.weight),
    toolsCategory(input.weight),
    skillsCategory(input.weight),
    systemCategory(input.weight),
  ];
  const usedTokens = input.usedTokens;
  const limit = input.contextLimitTokens;

  return {
    categories,
    usedTokens,
    contextLimitTokens: limit,
    percentUsed: percentUsedWithin(usedTokens, limit),
    remainingTokens: remainingWithin(usedTokens, limit),
    isWarning: atLeastPercent(usedTokens, limit, CONTEXT_WARNING_PERCENT),
    isCritical: atLeastPercent(usedTokens, limit, CONTEXT_CRITICAL_PERCENT),
    categorizedTokens: sumKnown(categories),
  };
}

function messagesCategory(
  weight: SessionContextWeight,
  usedTokens: number | null,
): ContextBreakdownCategory {
  const fixedChars =
    weight.tools.schemaChars === null ? null : weight.systemPromptChars + weight.tools.schemaChars;
  const spent = usedTokens === null || fixedChars === null ? null : usedTokens - estimateTokens(fixedChars);
  return {
    id: 'messages',
    // A negative remainder means the report and the runtime disagree; report
    // unknown rather than inventing a negative or a zero message cost.
    tokens: spent === null || spent < 0 ? null : spent,
    entries: [],
  };
}

function filesCategory(weight: SessionContextWeight): ContextBreakdownCategory {
  const entries = weight.files.map((file) => ({
    key: file.path,
    name: file.name,
    path: file.path,
    source: file.originKind,
    tokens: file.injectedChars === null ? null : estimateTokens(file.injectedChars),
  }));
  return { id: 'files', tokens: sumKnownEntries(entries), entries };
}

function toolsCategory(weight: SessionContextWeight): ContextBreakdownCategory {
  const entries = weight.tools.entries.map((tool) => ({
    key: tool.name,
    name: tool.name,
    source: tool.serverName ?? tool.sourceName ?? tool.source,
    tokens: estimateTokens(tool.schemaChars + tool.summaryChars),
  }));
  const totalChars =
    weight.tools.schemaChars === null || weight.tools.listChars === null
      ? null
      : weight.tools.schemaChars + weight.tools.listChars;
  return {
    id: 'tools',
    tokens: totalChars === null ? null : estimateTokens(totalChars),
    entries,
  };
}

function skillsCategory(weight: SessionContextWeight): ContextBreakdownCategory {
  return {
    id: 'skills',
    tokens: weight.skills.promptChars === null ? null : estimateTokens(weight.skills.promptChars),
    entries: weight.skills.entries.map((skill) => ({
      key: skill.name,
      name: skill.name,
      tokens: estimateTokens(skill.blockChars),
    })),
  };
}

function systemCategory(weight: SessionContextWeight): ContextBreakdownCategory {
  const scaffoldChars = scaffoldCharsFor(weight);
  return {
    id: 'system',
    tokens: scaffoldChars === null ? null : estimateTokens(scaffoldChars),
    entries: [],
  };
}

/** Prompt characters left once files, skills and the tool list are subtracted. */
function scaffoldCharsFor(weight: SessionContextWeight): number | null {
  const fileChars = summedFileChars(weight);
  if (fileChars === null || weight.skills.promptChars === null || weight.tools.listChars === null) {
    return null;
  }
  return Math.max(0, weight.systemPromptChars - fileChars - weight.skills.promptChars - weight.tools.listChars);
}

function summedFileChars(weight: SessionContextWeight): number | null {
  let total = 0;
  for (const file of weight.files) {
    if (file.injectedChars === null) {
      return null;
    }
    total += file.injectedChars;
  }
  return total;
}

function sumKnownEntries(entries: readonly ContextBreakdownEntry[]): number | null {
  let total = 0;
  for (const entry of entries) {
    if (entry.tokens === null) {
      return null;
    }
    total += entry.tokens;
  }
  return total;
}

function sumKnown(categories: readonly ContextBreakdownCategory[]): number | null {
  let total = 0;
  for (const category of categories) {
    if (category.tokens === null) {
      return null;
    }
    total += category.tokens;
  }
  return total;
}

function percentUsedWithin(used: number | null, limit: number | null): number | null {
  if (used === null || limit === null || limit <= 0) {
    return null;
  }
  return Math.min(100, Math.round((used / limit) * 100));
}

function remainingWithin(used: number | null, limit: number | null): number | null {
  if (used === null || limit === null) {
    return null;
  }
  return Math.max(0, limit - used);
}

function atLeastPercent(used: number | null, limit: number | null, threshold: number): boolean {
  const percent = percentUsedWithin(used, limit);
  return percent !== null && percent >= threshold;
}
