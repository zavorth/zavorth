import fs from 'node:fs';
import path from 'node:path';
import { boundedText } from '../core/limits.mjs';
import { normalizeExecutionReport } from '../core/reports.mjs';

export function resolveInside(root, candidate) {
  const absoluteRoot = path.resolve(root);
  const resolved = path.resolve(absoluteRoot, candidate);
  const relative = path.relative(absoluteRoot, resolved);
  if (relative === '..' || relative.startsWith(`..${path.sep}`) || path.isAbsolute(relative)) {
    throw new Error(`Path escapes the allowed root: ${candidate}.`);
  }
  return resolved;
}

function assertNoSymlinkAncestors(root, target) {
  const relative = path.relative(root, target);
  let current = root;
  if (fs.existsSync(current) && fs.lstatSync(current).isSymbolicLink()) {
    throw new Error(`Symbolic-link roots are not accepted: ${root}.`);
  }
  for (const segment of relative.split(path.sep).filter(Boolean)) {
    current = path.join(current, segment);
    if (fs.existsSync(current) && fs.lstatSync(current).isSymbolicLink()) {
      throw new Error(`Symbolic-link input is not accepted: ${current}.`);
    }
  }
}

export function readJsonBounded(root, candidate, maxBytes) {
  const filePath = resolveInside(root, candidate);
  assertNoSymlinkAncestors(path.resolve(root), filePath);
  const stat = fs.statSync(filePath);
  if (!stat.isFile() || stat.size > maxBytes) {
    throw new Error(`JSON input is not a regular file within the ${maxBytes}-byte limit: ${candidate}.`);
  }
  return JSON.parse(fs.readFileSync(filePath, 'utf8'));
}

function demoteHistory(history) {
  return {
    ...history,
    observations: history.observations.map((observation) => ({ ...observation, trusted: false })),
    fileProfiles: history.fileProfiles.map((profile) => ({
      ...profile,
      samples: profile.samples.map((sample) => ({ ...sample, trusted: false })),
    })),
  };
}

export function readGovernanceDirectory({
  root,
  input,
  policy,
  validator,
  trustReports = false,
  trustHistory = false,
  contextOverride = null,
}) {
  const inputPath = resolveInside(root, input);
  assertNoSymlinkAncestors(path.resolve(root), inputPath);
  if (!fs.existsSync(inputPath) || !fs.statSync(inputPath).isDirectory()) {
    throw new Error(`Governance input directory not found: ${input}.`);
  }
  const reports = [];
  const histories = [];
  const invalidInputs = [];
  let fileCount = 0;
  let totalBytes = 0;

  function walk(directory, depth) {
    if (depth > policy.limits.maxDepth) {
      throw new Error(`Governance input exceeds directory depth ${policy.limits.maxDepth}.`);
    }
    const entries = fs.readdirSync(directory, { withFileTypes: true })
      .sort((left, right) => left.name.localeCompare(right.name));
    for (const entry of entries) {
      const entryPath = path.join(directory, entry.name);
      const reference = path.relative(root, entryPath).replace(/\\/g, '/');
      if (entry.isSymbolicLink()) {
        invalidInputs.push({ reference, reason: 'Symbolic-link inputs are rejected.' });
        continue;
      }
      if (entry.isDirectory()) {
        walk(entryPath, depth + 1);
        continue;
      }
      if (!entry.isFile() || !entry.name.endsWith('.json')) {
        continue;
      }
      fileCount += 1;
      if (fileCount > policy.limits.maxReports) {
        throw new Error(`Governance input exceeds ${policy.limits.maxReports} JSON files.`);
      }
      const size = fs.statSync(entryPath).size;
      totalBytes += size;
      if (totalBytes > policy.limits.maxHistoryBytes) {
        throw new Error(`Governance input exceeds ${policy.limits.maxHistoryBytes} aggregate bytes.`);
      }
      try {
        const inputValue = readJsonBounded(root, reference, policy.limits.maxHistoryBytes);
        if (inputValue?.kind === 'test-governance.history') {
          validator.validate('history', inputValue);
          histories.push(trustHistory ? inputValue : demoteHistory(inputValue));
          continue;
        }
        const looksLikeReport = inputValue?.kind === 'test-governance.execution-report'
          || (inputValue?.schemaVersion === 1 && Array.isArray(inputValue?.groups));
        if (!looksLikeReport) {
          continue;
        }
        if (size > policy.limits.maxReportBytes) {
          throw new Error(`Execution report exceeds ${policy.limits.maxReportBytes} bytes.`);
        }
        reports.push(normalizeExecutionReport(inputValue, {
          validate: validator.validate,
          source: reference,
          trusted: trustReports,
          contextOverride,
        }));
      } catch (error) {
        const reason = error instanceof SyntaxError
          ? 'Invalid JSON syntax.'
          : error instanceof Error ? error.message : String(error);
        invalidInputs.push({
          reference,
          reason: boundedText(reason, 1000),
        });
      }
    }
  }
  walk(inputPath, 0);
  return { reports, histories, invalidInputs };
}

export function writeJsonAtomic(root, candidate, value) {
  const absoluteRoot = path.resolve(root);
  const filePath = resolveInside(absoluteRoot, candidate);
  const directory = path.dirname(filePath);
  fs.mkdirSync(directory, { recursive: true });
  assertNoSymlinkAncestors(absoluteRoot, directory);
  if (fs.existsSync(filePath) && fs.lstatSync(filePath).isSymbolicLink()) {
    throw new Error(`Refusing to replace a symbolic link: ${candidate}.`);
  }
  const temporaryPath = `${filePath}.${process.pid}.tmp`;
  fs.writeFileSync(temporaryPath, `${JSON.stringify(value, null, 2)}\n`, { flag: 'wx' });
  fs.renameSync(temporaryPath, filePath);
  return filePath;
}

export function writeTextAtomic(root, candidate, value) {
  const absoluteRoot = path.resolve(root);
  const filePath = resolveInside(absoluteRoot, candidate);
  const directory = path.dirname(filePath);
  fs.mkdirSync(directory, { recursive: true });
  assertNoSymlinkAncestors(absoluteRoot, directory);
  if (fs.existsSync(filePath) && fs.lstatSync(filePath).isSymbolicLink()) {
    throw new Error(`Refusing to replace a symbolic link: ${candidate}.`);
  }
  const temporaryPath = `${filePath}.${process.pid}.tmp`;
  fs.writeFileSync(temporaryPath, value, { flag: 'wx' });
  fs.renameSync(temporaryPath, filePath);
  return filePath;
}
