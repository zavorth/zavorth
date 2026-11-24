/**
 * Context / cost discipline — keep tool and skill prompt surface bounded
 * so long sessions stay cache-friendly and affordable.
 */

import type { ContextDisciplineSnapshot } from '../../../../contracts/capability/UniversalPowerFabricContract.js';
import type { SkillDisclosureIndexEntry } from '../../../../../domain/ecosystem/skills/CanonicalSkillLoader.js';

export type ContextDisciplineInput = {
  visibleToolCount?: number;
  skillBytesInPrompt?: number;
  maxVisibleTools?: number;
  maxSkillBytesInPrompt?: number;
};

export type SkillDisciplineInput = {
  skillEntries: SkillDisclosureIndexEntry[];
  maxSkillBytesInPrompt?: number;
  alwaysInclude?: string[];
  hinted?: string[];
};

const DEFAULT_MAX_TOOLS = 24;
const DEFAULT_MAX_SKILL_BYTES = 12_000;
const TOKENS_PER_BYTE_EST = 0.25;

export class ContextDisciplineService {
  public buildSnapshot(input: ContextDisciplineInput = {}): ContextDisciplineSnapshot {
    const maxVisibleTools = Math.max(4, Number(input.maxVisibleTools || DEFAULT_MAX_TOOLS));
    const maxSkillBytesInPrompt = Math.max(2000, Number(input.maxSkillBytesInPrompt || DEFAULT_MAX_SKILL_BYTES));
    const visibleToolCount = Math.max(0, Number(input.visibleToolCount || 0));
    const skillBytesInPrompt = Math.max(0, Number(input.skillBytesInPrompt || 0));

    const estimatedToolSchemaBudgetTokens = Math.round(maxVisibleTools * 180);
    const estimatedSkillBudgetTokens = Math.round(maxSkillBytesInPrompt * TOKENS_PER_BYTE_EST);

    const recommendations: string[] = [];
    if (visibleToolCount > maxVisibleTools) {
      recommendations.push(
        `Trim visible tools from ${visibleToolCount} to ≤ ${maxVisibleTools}; use progressive tool search.`,
      );
    } else {
      recommendations.push(`Tool surface within budget (≤ ${maxVisibleTools} schemas).`);
    }
    if (skillBytesInPrompt > maxSkillBytesInPrompt) {
      recommendations.push(
        `Skill prompt payload ${skillBytesInPrompt}B exceeds ${maxSkillBytesInPrompt}B; load skill bodies on demand.`,
      );
    } else {
      recommendations.push('Skill progressive disclosure within byte budget.');
    }
    recommendations.push('Keep system prefix stable across turns to preserve prompt cache.');
    recommendations.push('Prefer capability absorb / skill names over inlining full SKILL.md every turn.');

    return {
      maxVisibleTools,
      maxSkillBytesInPrompt,
      progressiveSkillDisclosure: true,
      cacheStableSystemPrefix: true,
      estimatedToolSchemaBudgetTokens,
      estimatedSkillBudgetTokens,
      recommendations,
    };
  }

  public selectToolsForTurn(input: {
    toolIds: string[];
    alwaysInclude?: string[];
    maxVisibleTools?: number;
    hinted?: string[];
  }): { selected: string[]; deferred: string[]; reason: string } {
    const max = Math.max(4, Number(input.maxVisibleTools || DEFAULT_MAX_TOOLS));
    const always = new Set((input.alwaysInclude || []).filter(Boolean));
    const hinted = new Set((input.hinted || []).filter(Boolean));
    const all = [...new Set(input.toolIds.filter(Boolean))];

    const selected: string[] = [];
    for (const id of all) {
      if (always.has(id) || hinted.has(id)) selected.push(id);
      if (selected.length >= max) break;
    }
    for (const id of all) {
      if (selected.includes(id)) continue;
      selected.push(id);
      if (selected.length >= max) break;
    }
    const deferred = all.filter((id) => !selected.includes(id));
    return {
      selected,
      deferred,
      reason: deferred.length ? `${deferred.length} tool(s) deferred for progressive disclosure.`
        : 'All tools fit the visible budget.',
    };
  }

  /**
   * Select skills for the current turn based on byte budget and progressive disclosure.
   * Uses canonical skill metadata (from disclosure index) to estimate prompt size.
   */
  public selectSkillsForTurn(input: SkillDisciplineInput): {
    selected: SkillDisclosureIndexEntry[];
    deferred: SkillDisclosureIndexEntry[];
    reason: string;
    estimatedBytes: number;
  } {
    const maxSkillBytes = Math.max(2000, Number(input.maxSkillBytesInPrompt || DEFAULT_MAX_SKILL_BYTES));
    const alwaysInclude = new Set((input.alwaysInclude || []).filter(Boolean));
    const hinted = new Set((input.hinted || []).filter(Boolean));

    // Estimate bytes per skill entry in the prompt (compact metadata only)
    const estimateSkillEntryBytes = (entry: SkillDisclosureIndexEntry): number => {
      let bytes = 0;
      bytes += entry.name.length;
      bytes += entry.description?.length || 0;
      bytes += entry.sourceId?.length || 0;
      bytes += entry.bundleTags?.join(', ').length || 0;
      bytes += 100; // overhead for formatting (trust state, prefix, etc.)
      return bytes;
    };

    const allEntries = [...input.skillEntries];
    const selected: SkillDisclosureIndexEntry[] = [];
    let currentBytes = 0;

    // First pass: always include
    for (const entry of allEntries) {
      if (alwaysInclude.has(entry.name)) {
        const entryBytes = estimateSkillEntryBytes(entry);
        if (currentBytes + entryBytes <= maxSkillBytes) {
          selected.push(entry);
          currentBytes += entryBytes;
        }
      }
    }

    // Second pass: hinted skills
    for (const entry of allEntries) {
      if (selected.includes(entry)) continue;
      if (hinted.has(entry.name)) {
        const entryBytes = estimateSkillEntryBytes(entry);
        if (currentBytes + entryBytes <= maxSkillBytes) {
          selected.push(entry);
          currentBytes += entryBytes;
        }
      }
    }

    // Third pass: remaining skills by source trust priority (trusted first)
    const trustPriority: Record<string, number> = { trusted: 0, review: 1, blocked: 2 };
    const sortedRemaining = allEntries
      .filter((entry) => !selected.includes(entry))
      .sort((a, b) => (trustPriority[a.sourceTrust || 'review'] ?? 1) - (trustPriority[b.sourceTrust || 'review'] ?? 1));

    for (const entry of sortedRemaining) {
      const entryBytes = estimateSkillEntryBytes(entry);
      if (currentBytes + entryBytes <= maxSkillBytes) {
        selected.push(entry);
        currentBytes += entryBytes;
      }
    }

    const deferred = allEntries.filter((entry) => !selected.includes(entry));

    return {
      selected,
      deferred,
      reason: deferred.length
        ? `${deferred.length} skill(s) deferred for progressive disclosure (byte budget: ${maxSkillBytes}B).`
        : `All ${selected.length} skill(s) fit the skill byte budget (${currentBytes}B / ${maxSkillBytes}B).`,
      estimatedBytes: currentBytes,
    };
  }
}
