/**
 * CLI plane snapshot formatting.
 *
 * Owns the memory, learning, layered memory and platform registry snapshot
 * renderers plus the small private formatting helpers they share.
 */

import { ZavorthMemoryPlaneService } from '../../../domain/memory/application/ZavorthMemoryPlaneService.js';
import {
  ZavorthLearningPlaneService,
  type LearningPlaneActionExecution,
  type LearningPlaneSnapshot,
} from '../../../application/services/ZavorthLearningPlaneService.js';
import type { ZavorthLayeredMemoryService } from '../../../domain/memory/application/ZavorthLayeredMemoryService.js';
import type {
  ZavorthPlatformRegistrySnapshot,
} from '../../../domain/platform-ecosystem/application/ZavorthPlatformRegistryService.js';
import type { ZavorthPlatformCatalogSyncService } from '../../../domain/ecosystem/application/ZavorthPlatformCatalogSyncService.js';

import { formatAdditionalCount, formatCliValue, formatCount, sanitizeHumanCliText } from '../ZavorthCliText.js';

function formatSurfaceSection(title: string, lines: Array<string | null | undefined>): string[] {
  const items = lines
    .map((line) => String(line || '').trim())
    .filter(Boolean);
  return items.length > 0 ? ['', title, ...items] : [];
}

function formatUsagePercent(value: number | null | undefined): string {
  if (typeof value !== 'number' || Number.isNaN(value)) {
    return 'not reported';
  }
  return `${Math.round(value * 100)}%`;
}

function normalizePlatformActionHint(actionHint: string | null | undefined): string | null {
  const normalized = String(actionHint || '').trim();
  if (!normalized) {
    return null;
  }

  if (normalized.startsWith('/platform ')) {
    return `zavorth platform ${normalized.slice('/platform '.length)}`.trim();
  }
  if (normalized.startsWith('/integrations ')) {
    return `zavorth plugins ${normalized.slice('/integrations '.length)}`.trim();
  }

  return normalized;
}

export type PlatformSnapshotRenderOptions = {
  focusExplicit?: boolean;
};

function formatPlatformOverflow(total: number, shown: number, singular: string, plural: string): string | null {
  const remaining = total - shown;
  return remaining > 0 ? `- ${formatAdditionalCount(remaining, singular, plural)}` : null;
}

function formatPlatformOverviewCollection(
  collection: ZavorthPlatformRegistrySnapshot['collections'][number],
): string {
  return `- ${collection.label}: ${formatCount(collection.itemCount, 'item', 'items')} | ${formatCount(collection.readyCount, 'ready', 'ready')} | ${formatCount(collection.adoptedCount, 'adopted', 'adopted')}`;
}

function formatPlatformOverviewRecipe(
  recipe: ZavorthPlatformRegistrySnapshot['recipes'][number],
): string {
  return `- ${recipe.label}: ${formatCount(recipe.itemCount, 'target', 'targets')} | ${formatCount(recipe.readyCount, 'ready', 'ready')} | ${formatCount(recipe.adoptedCount, 'adopted', 'adopted')}`;
}

function formatPlatformOverviewEntry(
  entry: ZavorthPlatformRegistrySnapshot['entries'][number],
): string {
  return `- ${entry.label} [${entry.kind}] ${entry.readiness}/${entry.installState} | trust ${formatCliValue(entry.trust)}`;
}

export function formatMemoryPlaneSnapshot(
  snapshot: Awaited<ReturnType<ZavorthMemoryPlaneService['buildSnapshot']>>,
): string {
  const recentArtifact = snapshot.artifacts.recent[0];
  const suggested = snapshot.suggestedActions[0];

  return [
    'Zavorth resume and deliveries',
    `- ${sanitizeHumanCliText(snapshot.narrative.headline)}`,
    `- ${sanitizeHumanCliText(snapshot.narrative.operatorSummary)}`,
    `- persisted memories: ${snapshot.summary.persistedMemories}`,
    `- relevant memories: ${snapshot.summary.relevantMemories}`,
    `- memories used: ${snapshot.summary.memoriesUsed ?? snapshot.summary.relevantMemories}`,
    `- replay tasks: ${snapshot.summary.replayTasks}`,
    `- artifacts: ${snapshot.summary.artifacts}`,
    `- recall receipt: ${snapshot.lastRecallReceipt?.receiptId || 'none'}`,
    recentArtifact ? `- recent artifact: ${recentArtifact.label}` : '- recent artifact: none',
    suggested ? `- next step: ${suggested.label} (${suggested.command})` : '- next step: none',
  ].join('\n');
}

export function formatLearningSnapshot(
  snapshot: LearningPlaneSnapshot,
  mode: 'status' | 'candidates' = 'status',
): string {
  const featuredCandidate = snapshot.candidates[0] || null;
  const lines = [
    'Zavorth learning',
    sanitizeHumanCliText(snapshot.narrative.headline),
    ...formatSurfaceSection('Now', [
      `- candidates: ${formatCount(snapshot.summary.total, 'total', 'total')} | ${formatCount(snapshot.summary.pending, 'pending', 'pending')} | ${formatCount(snapshot.summary.highConfidence, 'high confidence', 'high confidence')}`,
      `- review: ${formatCount(snapshot.summary.approved, 'approved', 'approved')} | ${formatCount(snapshot.summary.rejected, 'rejected', 'rejected')} | ${snapshot.summary.quarantined} quarantined`,
      `- rollout: ${formatCount(snapshot.summary.promoted, 'promoted', 'promoted')} | ${formatCount(snapshot.summary.published, 'published', 'published')}`,
      `- summary: ${sanitizeHumanCliText(snapshot.narrative.operatorSummary)}`,
    ]),
  ];

  if (mode === 'candidates' && snapshot.candidates.length > 0) {
    lines.push('', 'Focused candidates');
    for (const candidate of snapshot.candidates.slice(0, 5)) {
      lines.push(
        `- ${candidate.title} [${candidate.kind}]`,
        `  score ${candidate.score.toFixed(2)} | review ${candidate.reviewState} | state ${candidate.lifecycle}`,
      );
      lines.push(`  ${candidate.summary}`);
    }
  }

  lines.push(...formatSurfaceSection('Do now', [
    mode === 'candidates' && featuredCandidate ? `- zavorth learning approve ${featuredCandidate.id}`
      : '- zavorth learning candidates',
    featuredCandidate ? `- zavorth learning promote ${featuredCandidate.id}` : '- zavorth learning metrics',
  ]));

  return lines.join('\n');
}

export function formatLearningMetricsSnapshot(
  metrics: ReturnType<ZavorthLearningPlaneService['readMetrics']>,
): string {
  return [
    'Learning metrics',
    'Quality and throughput snapshot for the learning plane.',
    ...formatSurfaceSection('Now', [
      `- candidates: ${formatCount(metrics.summary.totalCandidates, 'candidate', 'candidates')}`,
      `- average score: ${metrics.summary.averageScore}`,
      `- queue: ${formatCount(metrics.counts.pending, 'pending', 'pending')} | ${metrics.counts.quarantined} quarantined | ${formatCount(metrics.counts.highConfidence, 'high confidence', 'high confidence')}`,
    ]),
    ...formatSurfaceSection('Quality', [
      `- accepted: ${metrics.summary.acceptedRate}`,
      `- rejected: ${metrics.summary.rejectedRate}`,
      `- promoted: ${metrics.summary.promotedRate}`,
    ]),
    ...formatSurfaceSection('Do now', [
      '- zavorth learning candidates',
    ]),
  ].join('\n');
}

export function formatLearningActionExecution(result: LearningPlaneActionExecution): string {
  return [
    'Learning updated',
    result.summary,
    ...formatSurfaceSection('Now', [
      `- candidate: ${result.candidateId}`,
      `- action: ${result.actionId}`,
      `- status: ${result.status}`,
    ]),
    ...formatSurfaceSection('Details', result.details.slice(0, 4).map((detail) => `- ${detail}`)),
    ...formatSurfaceSection('Do now', [
      '- zavorth learning candidates',
      '- zavorth learning metrics',
    ]),
  ].join('\n');
}

export function formatLayeredMemoryStatus(
  snapshot: Awaited<ReturnType<ZavorthLayeredMemoryService['buildStatus']>>,
): string {
  return [
    'Zavorth memory',
    sanitizeHumanCliText(snapshot.narrative.headline),
    ...formatSurfaceSection('Now', [
      `- entries: ${formatCount(snapshot.summary.total, 'entry', 'entries')}`,
      `- layers: episodic ${snapshot.summary.episodic} | semantic ${snapshot.summary.semantic} | procedural ${snapshot.summary.procedural}`,
      `- summary: ${sanitizeHumanCliText(snapshot.narrative.operatorSummary)}`,
    ]),
    ...formatSurfaceSection('Usage', [
      `- budget per layer: ${snapshot.budgets.perLayer}`,
      `- episodic: ${formatUsagePercent(snapshot.budgets.episodicUsage)}`,
      `- semantic: ${formatUsagePercent(snapshot.budgets.semanticUsage)}`,
      `- procedural: ${formatUsagePercent(snapshot.budgets.proceduralUsage)}`,
    ]),
    ...formatSurfaceSection('Do now', [
      '- zavorth memory search <topic>',
      '- zavorth memory procedures',
    ]),
  ].join('\n');
}

export function formatLayeredMemorySearch(
  snapshot: Awaited<ReturnType<ZavorthLayeredMemoryService['search']>>,
): string {
  const lines = [
    'Zavorth memory search',
    `Query: ${snapshot.query}`,
    ...formatSurfaceSection('Now', [
      `- results: ${formatCount(snapshot.total, 'result', 'results')}`,
    ]),
  ];

  if (snapshot.data.length === 0) {
    lines.push(...formatSurfaceSection('Results', [
      '- no relevant result found',
    ]));
    lines.push(...formatSurfaceSection('Do now', [
      '- zavorth memory procedures',
    ]));
    return lines.join('\n');
  }

  lines.push('', 'Focused results');
  for (const entry of snapshot.data.slice(0, 6)) {
    lines.push(
      `- ${entry.label} [${entry.memoryLayer}]`,
      `  confidence ${entry.confidence.toFixed(2)} | source ${entry.source}`,
    );
    lines.push(`  ${entry.summary}`);
  }

  lines.push(...formatSurfaceSection('Do now', [
    '- zavorth memory procedures',
  ]));

  return lines.join('\n');
}

export function formatLayeredMemoryProcedures(
  snapshot: Awaited<ReturnType<ZavorthLayeredMemoryService['readProcedures']>>,
): string {
  const lines = [
    'Zavorth procedures',
    snapshot.total > 0
      ? `There are ${formatCount(snapshot.total, 'validated procedure', 'validated procedures')} to reuse.`
      : 'There is no validated procedure to reuse yet.',
  ];

  if (snapshot.data.length === 0) {
    lines.push(...formatSurfaceSection('Now', [
      '- no validated procedure available',
    ]));
    return lines.join('\n');
  }

  lines.push(...formatSurfaceSection('Now', [
    `- validated procedures: ${formatCount(snapshot.total, 'procedure', 'procedures')}`,
  ]));
  lines.push('', 'Focused procedures');
  for (const procedure of snapshot.data.slice(0, 5)) {
    lines.push(`- ${procedure.label}`);
    lines.push(`  confidence ${procedure.confidence.toFixed(2)} | source ${procedure.source}`);
    lines.push(`  ${procedure.summary}`);
    for (const step of procedure.steps.slice(0, 3)) {
      lines.push(`  -> ${step}`);
    }
  }

  lines.push(...formatSurfaceSection('Do now', [
    '- zavorth memory search <topic>',
  ]));

  return lines.join('\n');
}

export function formatPlatformSnapshot(
  snapshot: ZavorthPlatformRegistrySnapshot,
  options: PlatformSnapshotRenderOptions = {},
): string {
  const focusExplicit = options.focusExplicit === true;
  const selected = focusExplicit ? snapshot.selected : null;
  const selectedCollection = focusExplicit ? (snapshot.selectedCollection || null) : null;
  const selectedRecipe = focusExplicit ? (snapshot.selectedRecipe || null) : null;
  const highlighted = snapshot.entries.slice(0, 3);
  const collections = Array.isArray(snapshot.collections) ? snapshot.collections.slice(0, 2) : [];
  const recipes = Array.isArray(snapshot.recipes) ? snapshot.recipes.slice(0, 2) : [];

  const lines = [
    'Zavorth platform',
    sanitizeHumanCliText(snapshot.narrative.headline),
    ...formatSurfaceSection('Now', [
      `- plugins: ${snapshot.summary.plugins} | skills: ${snapshot.summary.skills} | MCPs: ${snapshot.summary.mcps}`,
      `- collections: ${String(snapshot.summary.collections || 0)} | recipes: ${String(snapshot.summary.recipes || 0)}`,
      `- sync: ${formatCliValue(snapshot.catalogSync?.summary)}`,
      `- summary: ${sanitizeHumanCliText(snapshot.narrative.operatorSummary)}`,
    ]),
  ];

  if (selectedCollection) {
    lines.push(...formatSurfaceSection('Focused collection', [
      `- ${selectedCollection.label}`,
      `- items: ${formatCount(selectedCollection.itemCount, 'item', 'items')} | ${formatCount(selectedCollection.readyCount, 'ready', 'ready')} | ${formatCount(selectedCollection.adoptedCount, 'adopted', 'adopted')}`,
      `- next step: ${normalizePlatformActionHint(selectedCollection.actionHint) || formatCliValue(selectedCollection.actionHint)}`,
    ]));
    if (selectedCollection.items.length > 0) {
      lines.push('', 'Focused items');
      lines.push(...selectedCollection.items.slice(0, 4).map((item) =>
        `- ${item.label} [${item.kind}] ${item.readiness}/${item.installState}`));
    }
    return lines.join('\n');
  }

  if (selectedRecipe) {
    lines.push(...formatSurfaceSection('Focused recipe', [
      `- ${selectedRecipe.label}`,
      `- targets: ${formatCount(selectedRecipe.itemCount, 'target', 'targets')} | ${formatCount(selectedRecipe.readyCount, 'ready', 'ready')} | ${formatCount(selectedRecipe.adoptedCount, 'adopted', 'adopted')}`,
      `- next step: ${normalizePlatformActionHint(selectedRecipe.actionHint) || formatCliValue(selectedRecipe.actionHint)}`,
    ]));
    if (selectedRecipe.steps.length > 0) {
      lines.push('', 'Focused steps');
      lines.push(...selectedRecipe.steps.slice(0, 3).map((step) => `- ${step}`));
    }
    return lines.join('\n');
  }

  if (selected) {
    lines.push(...formatSurfaceSection('Focused item', [
      `- ${selected.label}`,
      `- type: ${selected.kind}`,
      `- state: ${selected.readiness} | trust: ${formatCliValue(selected.trust)} | install: ${selected.installState}`,
      `- next step: ${normalizePlatformActionHint(selected.actionHint) || formatCliValue(selected.actionHint)}`,
      `- summary: ${sanitizeHumanCliText(selected.summary)}`,
    ]));
    if (selected.details.length > 0) {
      lines.push('', 'Details');
      lines.push(...selected.details.slice(0, 3).map((detail) => `- ${detail}`));
    }
    return lines.join('\n');
  }

  if (collections.length > 0) {
    lines.push('', 'Focused collections');
    for (const collection of collections) {
      lines.push(formatPlatformOverviewCollection(collection));
    }
    const overflow = formatPlatformOverflow(snapshot.collections.length, collections.length, 'other collection in catalog', 'other collections in catalog');
    if (overflow) {
      lines.push(overflow);
    }
  }

  if (recipes.length > 0) {
    lines.push('', 'Focused recipes');
    for (const recipe of recipes) {
      lines.push(formatPlatformOverviewRecipe(recipe));
    }
    const overflow = formatPlatformOverflow(snapshot.recipes.length, recipes.length, 'other recipe in catalog', 'other recipes in catalog');
    if (overflow) {
      lines.push(overflow);
    }
  }

  if (highlighted.length > 0) {
    lines.push('', 'Focused items');
    for (const entry of highlighted) {
      lines.push(formatPlatformOverviewEntry(entry));
    }
    const overflow = formatPlatformOverflow(snapshot.entries.length, highlighted.length, 'other item in catalog', 'other items in catalog');
    if (overflow) {
      lines.push(overflow);
    }
  }

  lines.push(...formatSurfaceSection('Do now', [
    collections[0] ? `- zavorth platform ${collections[0].id}` : '- zavorth plugins list',
  ]));

  return lines.join('\n');
}

export function formatPlatformSyncResult(result: Awaited<ReturnType<ZavorthPlatformCatalogSyncService['sync']>>): string {
  return [
    'Plugin catalog synced',
    sanitizeHumanCliText(result.summary),
    ...formatSurfaceSection('Now', [
      `- status: ${result.status}`,
      `- items: ${formatCount(result.entryCount, 'item', 'items')} | collections: ${formatCount(result.collectionCount, 'collection', 'collections')} | recipes: ${formatCount(result.recipeCount, 'recipe', 'recipes')}`,
      `- cache: ${formatCliValue(result.cacheFile)}`,
      result.error ? `- error: ${result.error}` : null,
    ]),
    ...formatSurfaceSection('Do now', [
      '- zavorth plugins list',
    ]),
  ]
    .filter(Boolean)
    .join('\n');
}

export function formatLayeredMemoryMetrics(
  metrics: Awaited<ReturnType<ZavorthLayeredMemoryService['readMetrics']>>,
): string {
  return [
    'Memory metrics',
    'Pressure and distribution snapshot for layered memory.',
    ...formatSurfaceSection('Now', [
      `- entries: ${formatCount(metrics.summary.totalEntries, 'entry', 'entries')} | episodic ${metrics.summary.episodic} | semantic ${metrics.summary.semantic} | procedural ${metrics.summary.procedural}`,
      `- average budget usage: ${metrics.summary.averageBudgetUsage} | pressure: ${metrics.summary.pressure}`,
      `- procedures: ${formatCount(metrics.procedures.total, 'total', 'total')} | ${metrics.procedures.trustedLocal} trusted local | ${metrics.procedures.learnedDraft} draft`,
    ]),
    ...formatSurfaceSection('Do now', [
      '- zavorth memory status',
      '- zavorth memory procedures',
    ]),
  ].join('\n');
}
