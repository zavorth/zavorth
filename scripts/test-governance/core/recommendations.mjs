import { median, sha256 } from './canonical.mjs';

const DAY_MS = 24 * 60 * 60 * 1000;

function isTrustedFullPass(observation) {
  return observation.trusted
    && observation.status === 'passed'
    && observation.runState === 'complete'
    && observation.expectedScopeComplete
    && observation.selectionMode === 'full';
}

export function budgetForGroup(baseline, groupId, lane, shard) {
  if (lane === 'slow') {
    const overrides = (shard ? baseline?.shardBudgetSeconds : baseline?.slowBudgetSeconds) || {};
    return Object.prototype.hasOwnProperty.call(overrides, groupId) ? overrides[groupId] : null;
  }
  const overrides = baseline?.fastBudgetSeconds || {};
  return Object.prototype.hasOwnProperty.call(overrides, groupId)
    ? overrides[groupId]
    : baseline?.defaultFastBudgetSeconds ?? null;
}

function percentile95(values) {
  const ordered = [...values].sort((left, right) => left - right);
  return ordered[Math.max(0, Math.ceil(ordered.length * 0.95) - 1)];
}

export function buildBaselineSuggestions(history, baseline, policy, generatedAt) {
  const nowMs = Date.parse(generatedAt);
  const cutoff = nowMs - policy.baseline.windowDays * DAY_MS;
  const groups = new Map();
  for (const observation of history.observations) {
    const eligible = isTrustedFullPass(observation)
      && observation.identity.shard === null
      && Date.parse(observation.createdAt) >= cutoff;
    if (!eligible) {
      continue;
    }
    const key = `${observation.identity.groupId}\u0000${observation.lane}`;
    const samples = groups.get(key) || [];
    samples.push(observation);
    groups.set(key, samples);
  }

  const suggestions = [];
  const insufficientEvidence = [];
  for (const samples of groups.values()) {
    samples.sort((left, right) => left.createdAt.localeCompare(right.createdAt) || left.identityHash.localeCompare(right.identityHash));
    const first = samples[0];
    const groupId = first.identity.groupId;
    if (samples.length < policy.baseline.minimumSamples) {
      insufficientEvidence.push(
        `baseline:${groupId}: ${samples.length}/${policy.baseline.minimumSamples} eligible trusted samples`,
      );
      continue;
    }
    const durations = samples.map((sample) => sample.durationMs);
    const p95DurationMs = percentile95(durations);
    const suggestedBudgetSeconds = Math.max(
      policy.baseline.roundSeconds,
      Math.ceil((p95DurationMs * policy.baseline.margin / 1000) / policy.baseline.roundSeconds)
        * policy.baseline.roundSeconds,
    );
    suggestions.push({
      groupId,
      lane: first.lane,
      currentBudgetSeconds: budgetForGroup(baseline, groupId, first.lane, null),
      suggestedBudgetSeconds,
      sampleCount: samples.length,
      p95DurationMs,
      method: 'p95-plus-10-percent-rounded-to-30-seconds',
      algorithmVersion: policy.baseline.algorithmVersion,
      inputHash: sha256(samples.map((sample) => ({
        identityHash: sample.identityHash,
        contentHash: sample.contentHash,
      }))),
      confidence: samples.length >= 10 ? 'high' : 'medium',
      reason: 'Complete, passed, unsharded trusted executions within the 30-day window.',
      applied: false,
    });
  }
  suggestions.sort((left, right) => left.groupId.localeCompare(right.groupId));
  insufficientEvidence.sort();
  const discarded = [];
  let retainedSuggestions = suggestions;
  if (suggestions.length > policy.limits.maxGroups) {
    discarded.push({ reason: 'baseline-suggestion-limit', count: suggestions.length - policy.limits.maxGroups });
    retainedSuggestions = suggestions.slice(0, policy.limits.maxGroups);
  }
  return { suggestions: retainedSuggestions, insufficientEvidence, discarded };
}

export function assignLpt(files, shardCount) {
  const shards = Array.from({ length: shardCount }, (_, index) => ({
    shard: index + 1,
    estimatedDurationMs: 0,
    paths: [],
  }));
  const ordered = [...files].sort((left, right) => (
    right.durationMs - left.durationMs || left.path.localeCompare(right.path)
  ));
  for (const file of ordered) {
    const target = [...shards].sort((left, right) => (
      left.estimatedDurationMs - right.estimatedDurationMs || left.shard - right.shard
    ))[0];
    target.paths.push(file.path);
    target.estimatedDurationMs += file.durationMs;
  }
  for (const shard of shards) {
    shard.paths.sort();
  }
  return shards;
}

function latestShardCount(observations, groupId) {
  let latest = null;
  for (const observation of observations) {
    if (observation.identity.groupId !== groupId || !isTrustedFullPass(observation)) {
      continue;
    }
    if (!latest || observation.createdAt.localeCompare(latest.createdAt) > 0
      || (observation.createdAt === latest.createdAt && observation.identityHash.localeCompare(latest.identityHash) > 0)) {
      latest = observation;
    }
  }
  return latest?.identity.shard?.count || 1;
}

function matchingShard(sample, shardCount) {
  return shardCount === 1 ? sample.shard === null : sample.shard?.count === shardCount;
}

function currentEstimatedMax(observations, groupId, shardCount, files) {
  const byShard = new Map();
  for (const observation of observations) {
    const shapeMatches = shardCount === 1
      ? observation.identity.shard === null
      : observation.identity.shard?.count === shardCount;
    if (observation.identity.groupId !== groupId || !shapeMatches || !isTrustedFullPass(observation)) {
      continue;
    }
    const index = observation.identity.shard?.index || 1;
    const durations = byShard.get(index) || [];
    durations.push(observation.durationMs);
    byShard.set(index, durations);
  }
  if (byShard.size === 0) {
    return {
      durationMs: files.reduce((total, file) => total + file.durationMs, 0) / shardCount,
      measured: false,
    };
  }
  return {
    durationMs: Math.max(...[...byShard.values()].map((durations) => median(durations))),
    measured: true,
  };
}

export function buildShardRecommendations(history, policy) {
  const eligibleObservationIds = new Set(
    history.observations.filter(isTrustedFullPass).map((observation) => observation.identityHash),
  );
  const profilesByGroup = new Map();
  for (const profile of history.fileProfiles) {
    const profiles = profilesByGroup.get(profile.groupId) || [];
    profiles.push(profile);
    profilesByGroup.set(profile.groupId, profiles);
  }
  const recommendations = [];
  const insufficientEvidence = [];
  const discarded = [];
  for (const [groupId, profiles] of profilesByGroup) {
    const shardCount = latestShardCount(history.observations, groupId);
    const files = [];
    let usedSamples = 0;
    for (const profile of profiles) {
      const eligible = profile.samples.filter((sample) => (
        sample.trusted
        && sample.status === 'passed'
        && eligibleObservationIds.has(sample.identityHash)
        && matchingShard(sample, shardCount)
      ));
      if (eligible.length >= policy.shards.minimumSamples) {
        files.push({ path: profile.path, durationMs: median(eligible.map((sample) => sample.durationMs)) });
        usedSamples += eligible.length;
      }
    }
    if (files.length < policy.shards.minimumFiles) {
      if (profiles.length > 0) {
        insufficientEvidence.push(
          `shards:${groupId}: ${files.length}/${policy.shards.minimumFiles} files have ${policy.shards.minimumSamples} trusted samples in the current shape`,
        );
      }
      continue;
    }
    if (files.length > policy.limits.maxFilesPerReport) {
      insufficientEvidence.push(
        `shards:${groupId}: ${files.length} eligible files exceed the ${policy.limits.maxFilesPerReport}-file advisory limit`,
      );
      discarded.push({ reason: 'shard-file-limit', count: files.length - policy.limits.maxFilesPerReport });
      continue;
    }
    files.sort((left, right) => left.path.localeCompare(right.path));
    const current = currentEstimatedMax(history.observations, groupId, shardCount, files);
    if (!(current.durationMs > 0)) {
      insufficientEvidence.push(`shards:${groupId}: no positive current duration estimate`);
      continue;
    }
    const maximum = Math.min(policy.shards.maximumShardCount, files.length);
    const candidates = [];
    for (let count = 1; count <= maximum; count += 1) {
      const assignments = assignLpt(files, count);
      const durationMs = Math.max(...assignments.map((assignment) => assignment.estimatedDurationMs));
      candidates.push({
        count,
        assignments,
        durationMs,
        improvementRatio: (current.durationMs - durationMs) / current.durationMs,
      });
    }
    candidates.sort((left, right) => (
      right.improvementRatio - left.improvementRatio
      || left.count - right.count
      || left.durationMs - right.durationMs
    ));
    const best = candidates[0];
    if (best.improvementRatio < policy.shards.minimumImprovementRatio) {
      insufficientEvidence.push(
        `shards:${groupId}: best estimated improvement ${(best.improvementRatio * 100).toFixed(1)}% is below the configured threshold`,
      );
      continue;
    }
    recommendations.push({
      groupId,
      currentShardCount: shardCount,
      suggestedShardCount: best.count,
      currentEstimatedMaxDurationMs: current.durationMs,
      suggestedEstimatedMaxDurationMs: best.durationMs,
      improvementRatio: best.improvementRatio,
      sampleCount: usedSamples,
      algorithmVersion: policy.shards.algorithmVersion,
      inputHash: sha256({ groupId, shardCount, files }),
      advisory: true,
      applied: false,
      assignments: best.assignments,
      limitations: [
        'Native Jest sharding does not consume this assignment; review and explicit sequencer work are required before application.',
        'LPT estimates exclude orchestration, setup, worker contention and machine variance.',
        ...(current.measured ? [] : ['Current duration is an idealized estimate because matching measured shard observations are unavailable.']),
      ],
    });
  }
  recommendations.sort((left, right) => left.groupId.localeCompare(right.groupId));
  insufficientEvidence.sort();
  let retainedRecommendations = recommendations;
  if (recommendations.length > policy.limits.maxGroups) {
    discarded.push({ reason: 'shard-recommendation-limit', count: recommendations.length - policy.limits.maxGroups });
    retainedRecommendations = recommendations.slice(0, policy.limits.maxGroups);
  }
  return { recommendations: retainedRecommendations, insufficientEvidence, discarded };
}
