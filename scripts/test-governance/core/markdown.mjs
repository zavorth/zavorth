function bullets(values, empty = '- None.') {
  return values.length > 0 ? values.map((value) => `- ${value}`).join('\n') : empty;
}

export function renderAnalysisMarkdown(analysis) {
  const sections = [
    '# Test governance brief',
    '',
    `Generated: ${analysis.generatedAt}`,
    '',
    `Mode: **${analysis.mode}**. Applied changes: **${analysis.appliedChanges}**. Human approval required: **${analysis.requiresHumanApproval}**.`,
    '',
    '## Prioritized findings',
    '',
  ];
  if (analysis.findings.length === 0) {
    sections.push('No findings.', '');
  }
  for (const item of analysis.findings) {
    sections.push(`### ${item.severity.toUpperCase()} — ${item.id}`, '', item.summary, '');
    sections.push('**Facts**', '', bullets(item.facts), '');
    if (item.hypothesis) {
      sections.push(`**Hypothesis (not proven):** ${item.hypothesis}`, '');
    }
    sections.push('**Evidence**', '', bullets(item.evidence.map((entry) => `${entry.kind} \`${entry.reference}\`: ${entry.observed}`)), '');
    sections.push('**Next checks**', '', bullets(item.nextChecks), '');
    if (item.proposedActions.length > 0) {
      sections.push('**Proposed actions — not executed**', '', bullets(item.proposedActions), '');
    }
  }
  sections.push('## Baseline suggestions — not applied', '');
  if (analysis.baselineSuggestions.length === 0) {
    sections.push('No baseline has sufficient eligible evidence.', '');
  }
  for (const item of analysis.baselineSuggestions) {
    sections.push(
      `- **${item.groupId}** (${item.lane}): ${item.currentBudgetSeconds ?? 'unconfigured'}s → ${item.suggestedBudgetSeconds}s; p95 ${item.p95DurationMs}ms across ${item.sampleCount} samples; ${item.algorithmVersion}; input \`${item.inputHash}\`.`,
    );
  }
  sections.push('', '## Shard recommendations — advisory, not applied', '');
  if (analysis.shardRecommendations.length === 0) {
    sections.push('No shard change has sufficient eligible evidence or improvement.', '');
  }
  for (const item of analysis.shardRecommendations) {
    sections.push(
      `- **${item.groupId}**: ${item.currentShardCount} → ${item.suggestedShardCount} shard(s); estimated ${(item.improvementRatio * 100).toFixed(1)}% improvement; ${item.algorithmVersion}; input \`${item.inputHash}\`.`,
      ...item.limitations.map((limitation) => `  - Limitation: ${limitation}`),
    );
  }
  sections.push('', '## Data quality', '',
    `- Valid reports: ${analysis.dataQuality.validReports}`,
    `- Invalid reports: ${analysis.dataQuality.invalidReports}`,
    `- Trusted observations: ${analysis.dataQuality.trustedObservations}`,
    `- Untrusted observations: ${analysis.dataQuality.untrustedObservations}`,
    `- Conflicts: ${analysis.dataQuality.conflicts}`,
    '', '**Insufficient evidence**', '',
    bullets(analysis.dataQuality.insufficientEvidence),
    '', '**Discarded input**', '',
    bullets(analysis.dataQuality.discarded.map((entry) => `${entry.reason}: ${entry.count}`)),
    '',
  );
  return sections.join('\n');
}
