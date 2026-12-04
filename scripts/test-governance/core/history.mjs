import { sha256 } from './canonical.mjs';
import { boundedDiscards } from './limits.mjs';
import { createObservation } from './reports.mjs';

const DAY_MS = 24 * 60 * 60 * 1000;

function addDiscard(map, reason, count = 1) {
  if (count > 0) {
    map.set(reason, (map.get(reason) || 0) + count);
  }
}

function mergeConflicts(target, source) {
  for (const conflict of source) {
    const hashes = target.get(conflict.identityHash) || new Set();
    for (const hash of conflict.contentHashes) {
      hashes.add(hash);
    }
    target.set(conflict.identityHash, hashes);
  }
}

function compareObservations(left, right) {
  return left.createdAt.localeCompare(right.createdAt)
    || left.identityHash.localeCompare(right.identityHash)
    || left.contentHash.localeCompare(right.contentHash);
}

function currentFileSamples(reports, policy) {
  const samples = [];
  for (const entry of reports) {
    const observations = createObservation(entry, policy);
    const byGroup = new Map(observations.map((observation) => [observation.identity.groupId, observation]));
    for (const file of entry.report.files) {
      const observation = byGroup.get(file.groupId);
      if (!observation) {
        continue;
      }
      const measurement = {
        groupId: file.groupId,
        path: file.path,
        status: file.status,
        durationMs: file.durationMs,
        testCounts: file.testCounts,
      };
      samples.push({
        groupId: file.groupId,
        path: file.path,
        sample: {
          identityHash: observation.identityHash,
          contentHash: sha256(measurement),
          observedAt: entry.report.createdAt,
          status: file.status,
          durationMs: file.durationMs,
          testCounts: file.testCounts,
          trusted: observation.trusted,
          shard: observation.identity.shard,
        },
      });
    }
  }
  return samples;
}

function previousFileSamples(histories) {
  return histories.flatMap((history) => history.fileProfiles.flatMap((profile) => (
    profile.samples.map((sample) => ({ groupId: profile.groupId, path: profile.path, sample }))
  )));
}

export function buildHistory({
  reports = [],
  histories = [],
  policy,
  generatedAt,
  discarded = [],
}) {
  const discardCounts = new Map();
  for (const entry of discarded) {
    addDiscard(discardCounts, entry.reason, entry.count);
  }
  for (const history of histories) {
    for (const entry of history.discarded) {
      addDiscard(discardCounts, entry.reason, entry.count);
    }
  }

  const conflictMap = new Map();
  mergeConflicts(conflictMap, histories.flatMap((history) => history.conflicts));
  const observationCandidates = [
    ...histories.flatMap((history) => history.observations),
    ...reports.flatMap((entry) => createObservation(entry, policy)),
  ].sort(compareObservations);
  const observationVersions = new Map();
  const seenObservations = new Set();
  for (const observation of observationCandidates) {
    const uniqueKey = `${observation.identityHash}:${observation.contentHash}`;
    if (seenObservations.has(uniqueKey)) {
      addDiscard(discardCounts, 'duplicate-observation');
      continue;
    }
    seenObservations.add(uniqueKey);
    const versions = observationVersions.get(observation.identityHash) || new Map();
    versions.set(observation.contentHash, observation);
    observationVersions.set(observation.identityHash, versions);
  }
  for (const [identityHash, versions] of observationVersions) {
    if (versions.size > 1) {
      mergeConflicts(conflictMap, [{
        identityHash,
        contentHashes: [...versions.keys()].sort(),
        reason: 'identity-content-conflict',
      }]);
    }
  }

  const nowMs = Date.parse(generatedAt);
  if (!Number.isFinite(nowMs)) {
    throw new Error('History generatedAt must be a valid ISO timestamp.');
  }
  const groupCutoff = nowMs - policy.retention.groupDays * DAY_MS;
  let observations = [...observationVersions.values()]
    .filter((versions) => versions.size === 1)
    .map((versions) => [...versions.values()][0])
    .filter((observation) => !conflictMap.has(observation.identityHash));
  const expiredObservations = observations.filter((observation) => Date.parse(observation.createdAt) < groupCutoff);
  addDiscard(discardCounts, 'group-retention-expired', expiredObservations.length);
  const expiredIds = new Set(expiredObservations.map((observation) => observation.identityHash));
  observations = observations.filter((observation) => !expiredIds.has(observation.identityHash));
  if (observations.length > policy.limits.maxObservations) {
    addDiscard(discardCounts, 'observation-limit', observations.length - policy.limits.maxObservations);
    observations = observations.slice(-policy.limits.maxObservations);
  }
  const retainedObservationIds = new Set(observations.map((observation) => observation.identityHash));

  const fileCandidates = [...previousFileSamples(histories), ...currentFileSamples(reports, policy)];
  const profileVersions = new Map();
  const seenFiles = new Set();
  for (const entry of fileCandidates) {
    const profileKey = `${entry.groupId}\u0000${entry.path}`;
    const uniqueKey = `${profileKey}\u0000${entry.sample.identityHash}:${entry.sample.contentHash}`;
    if (seenFiles.has(uniqueKey)) {
      addDiscard(discardCounts, 'duplicate-file-sample');
      continue;
    }
    seenFiles.add(uniqueKey);
    const versions = profileVersions.get(profileKey) || new Map();
    const versionKey = `${entry.sample.identityHash}:${entry.sample.contentHash}`;
    versions.set(versionKey, entry.sample);
    profileVersions.set(profileKey, versions);
  }

  const fileVersionsByIdentity = new Map();
  for (const versions of profileVersions.values()) {
    const byIdentity = new Map();
    for (const sample of versions.values()) {
      const hashes = byIdentity.get(sample.identityHash) || new Set();
      hashes.add(sample.contentHash);
      byIdentity.set(sample.identityHash, hashes);
    }
    for (const [identityHash, hashes] of byIdentity) {
      if (hashes.size > 1) {
        fileVersionsByIdentity.set(identityHash, new Set([
          ...(fileVersionsByIdentity.get(identityHash) || []),
          ...hashes,
        ]));
        mergeConflicts(conflictMap, [{
          identityHash,
          contentHashes: [...hashes].sort(),
          reason: 'identity-content-conflict',
        }]);
        addDiscard(discardCounts, 'file-content-conflict');
      }
    }
  }

  const fileCutoff = nowMs - policy.retention.fileDays * DAY_MS;
  let fileProfiles = [];
  for (const [profileKey, versions] of profileVersions) {
    const [groupId, filePath] = profileKey.split('\u0000');
    const allSamples = [...versions.values()].sort((left, right) => (
      left.observedAt.localeCompare(right.observedAt)
      || left.identityHash.localeCompare(right.identityHash)
      || left.contentHash.localeCompare(right.contentHash)
    ));
    const eligible = allSamples.filter((sample) => (
      retainedObservationIds.has(sample.identityHash)
      && !conflictMap.has(sample.identityHash)
      && !fileVersionsByIdentity.has(sample.identityHash)
    ));
    const fresh = eligible.filter((sample) => Date.parse(sample.observedAt) >= fileCutoff);
    addDiscard(discardCounts, 'file-retention-expired', eligible.length - fresh.length);
    const retained = fresh.slice(-policy.retention.fileSamples);
    addDiscard(discardCounts, 'file-sample-limit', fresh.length - retained.length);
    if (retained.length > 0) {
      fileProfiles.push({ groupId, path: filePath, samples: retained });
    }
  }
  fileProfiles.sort((left, right) => left.groupId.localeCompare(right.groupId) || left.path.localeCompare(right.path));
  if (fileProfiles.length > policy.limits.maxFileProfiles) {
    fileProfiles.sort((left, right) => {
      const leftLatest = left.samples[left.samples.length - 1].observedAt;
      const rightLatest = right.samples[right.samples.length - 1].observedAt;
      return leftLatest.localeCompare(rightLatest) || left.path.localeCompare(right.path);
    });
    addDiscard(discardCounts, 'file-profile-limit', fileProfiles.length - policy.limits.maxFileProfiles);
    fileProfiles = fileProfiles.slice(-policy.limits.maxFileProfiles);
    fileProfiles.sort((left, right) => left.groupId.localeCompare(right.groupId) || left.path.localeCompare(right.path));
  }

  observations.sort(compareObservations);
  let conflicts = [...conflictMap.entries()]
    .map(([identityHash, hashes]) => {
      const contentHashes = [...hashes].sort();
      const retainedHashes = contentHashes.slice(0, policy.limits.maxConflictHashes);
      addDiscard(discardCounts, 'conflict-hash-limit', contentHashes.length - retainedHashes.length);
      return {
        identityHash,
        contentHashes: retainedHashes,
        reason: 'identity-content-conflict',
      };
    })
    .filter((conflict) => conflict.contentHashes.length >= 2)
    .sort((left, right) => left.identityHash.localeCompare(right.identityHash));
  if (conflicts.length > policy.limits.maxConflicts) {
    addDiscard(discardCounts, 'conflict-limit', conflicts.length - policy.limits.maxConflicts);
    conflicts = conflicts.slice(0, policy.limits.maxConflicts);
  }

  return {
    schemaVersion: 1,
    kind: 'test-governance.history',
    generatedAt,
    retention: { ...policy.retention },
    observations,
    fileProfiles,
    conflicts,
    discarded: boundedDiscards(
      [...discardCounts.entries()].map(([reason, count]) => ({ reason, count })),
      policy.limits.maxDiscardReasons,
    ),
  };
}
