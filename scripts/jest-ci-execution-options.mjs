const RUNNER_VALUE_OPTIONS = new Set([
  '--group',
  '--timeout-ms',
  '--report',
  '--changed-since',
  '--shard',
  '--cache-directory',
]);
const RUNNER_BOOLEAN_OPTIONS = new Set(['--list', '--ci', '--fast', '--lite']);

export function collectJestPassThroughArgs(argv) {
  const passThroughArgs = [];
  for (let index = 0; index < argv.length; index += 1) {
    const arg = argv[index];
    if (RUNNER_BOOLEAN_OPTIONS.has(arg)) {
      continue;
    }
    if (RUNNER_VALUE_OPTIONS.has(arg)) {
      index += 1;
      continue;
    }
    if ([...RUNNER_VALUE_OPTIONS].some((option) => arg.startsWith(`${option}=`))) {
      continue;
    }
    passThroughArgs.push(arg);
  }
  return passThroughArgs;
}

export function parseShard(value) {
  const raw = String(value || '').trim();
  if (!raw) {
    return null;
  }

  const match = /^(\d+)\/(\d+)$/.exec(raw);
  if (!match) {
    throw new Error(`Invalid shard "${raw}". Expected <index>/<count>, for example 1/3.`);
  }

  const index = Number(match[1]);
  const count = Number(match[2]);
  if (!Number.isSafeInteger(index) || !Number.isSafeInteger(count) || index < 1 || count < 1 || index > count) {
    throw new Error(`Invalid shard "${raw}". Index and count must be positive, and index cannot exceed count.`);
  }

  return `${index}/${count}`;
}

export function resolveChangedSince(value, findMergeBase) {
  const revision = String(value || '').trim();
  if (!revision) {
    return null;
  }
  if (revision.startsWith('-') || /\s/.test(revision)) {
    throw new Error(`Invalid changed-since revision "${revision}".`);
  }

  const result = findMergeBase(revision);
  const mergeBase = String(result?.stdout || '').trim();
  return result?.status === 0 && mergeBase ? mergeBase : null;
}

export function createSelectionMetadata(requestedBase, resolvedBase, shard = null) {
  const mode = !requestedBase ? 'full' : resolvedBase ? 'affected' : 'full-fallback';
  return {
    mode,
    requestedBase: requestedBase || null,
    resolvedBase: resolvedBase || null,
    fallbackReason: mode === 'full-fallback' ? 'merge-base-unavailable' : null,
    shard,
  };
}

export function buildJestExecutionArgs({ changedSince = null, shard = null, cacheDirectory = null } = {}) {
  const args = [];
  if (changedSince) {
    args.push(`--changedSince=${changedSince}`);
  }
  if (changedSince || shard) {
    args.push('--passWithNoTests');
  }
  if (shard) {
    args.push(`--shard=${shard}`);
  }
  if (cacheDirectory) {
    args.push(`--cacheDirectory=${cacheDirectory}`);
  }
  return args;
}
