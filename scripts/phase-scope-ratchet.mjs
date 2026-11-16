#!/usr/bin/env node
import fs from "node:fs";
import path from "node:path";
import { execSync } from "node:child_process";
import { fileURLToPath } from "node:url";
import picomatch from "picomatch";

const here = path.dirname(fileURLToPath(import.meta.url));
const repoRoot = path.resolve(here, "..");
const configPath = path.join(repoRoot, "config", "phase-scope.json");

if (!fs.existsSync(configPath)) {
  console.error(`[phase-scope] Error: Configuration file not found at ${configPath}`);
  process.exit(1);
}

const config = JSON.parse(fs.readFileSync(configPath, "utf8"));
const args = process.argv.slice(2);
const isCheckMode = args.includes("--check");
const isFixMode = args.includes("--fix");
const isStagedMode = args.includes("--staged");

function runGit(command) {
  try {
    return execSync(`git ${command}`, { cwd: repoRoot, encoding: "utf8" }).trim();
  } catch (error) {
    return "";
  }
}

function matchesBranchPattern(branch, pattern) {
  if (pattern === branch) return true;
  if (pattern.endsWith("*")) {
    const prefix = pattern.slice(0, -1);
    return branch.startsWith(prefix);
  }
  return false;
}

function getCurrentBranch() {
  const branch = runGit("rev-parse --abbrev-ref HEAD");
  return branch || "";
}

// Resolve current phase:
// 1. Explicit CLI argument: --phase F<n>
// 2. Branch map: config.branches[branchName]
const phaseFlagIndex = args.indexOf("--phase");
let currentPhase = phaseFlagIndex !== -1 && args[phaseFlagIndex + 1] ? args[phaseFlagIndex + 1] : null;

if (!currentPhase) {
  const currentBranch = getCurrentBranch();

  // Check mapped phases in config.branches
  if (config.branches && typeof config.branches === "object") {
    currentPhase = config.branches[currentBranch];
    if (!currentPhase) {
      for (const [branchPattern, phase] of Object.entries(config.branches)) {
        if (matchesBranchPattern(currentBranch, branchPattern)) {
          currentPhase = phase;
          break;
        }
      }
    }
  }

  // If not mapped, check config.unrestricted (FAIL-OPEN only for explicit unrestricted branches)
  if (!currentPhase) {
    const unrestricted = Array.isArray(config.unrestricted) ? config.unrestricted : [];
    const isUnrestricted = unrestricted.some((pattern) => matchesBranchPattern(currentBranch, pattern));
    if (isUnrestricted) {
      console.log(`[phase-scope] SKIP: Branch '${currentBranch}' is explicitly unrestricted in config/phase-scope.json.`);
      process.exit(0);
    }

    // FAIL-CLOSED: Any unmapped and non-unrestricted branch MUST fail
    console.error(`[phase-scope] FAILED (FAIL-CLOSED): Branch '${currentBranch}' has no phase scope defined and is not listed under 'unrestricted' in config/phase-scope.json.`);
    console.error(`[phase-scope] To resolve this, map the branch to a phase (e.g. "F0") under 'branches' or add it to 'unrestricted'.`);
    process.exit(1);
  }
}

const currentPhaseConfig = config.phases?.[currentPhase];

if (!currentPhaseConfig || !Array.isArray(currentPhaseConfig.allowlist)) {
  console.error(`[phase-scope] Error: Phase ${currentPhase} has no defined allowlist in configuration.`);
  process.exit(1);
}

function getChangedFiles() {
  const rangeIndex = args.indexOf("--range");
  if (rangeIndex !== -1 && args[rangeIndex + 1]) {
    const range = args[rangeIndex + 1];
    const diff = runGit(`diff --name-only ${range}`);
    return diff ? diff.split("\n").map((f) => f.trim()).filter(Boolean) : [];
  }

  const commitIndex = args.indexOf("--commit");
  if (commitIndex !== -1 && args[commitIndex + 1]) {
    const ref = args[commitIndex + 1];
    const diff = runGit(`diff-tree --no-commit-id --name-only -r ${ref}`);
    return diff ? diff.split("\n").map((f) => f.trim()).filter(Boolean) : [];
  }

  if (isStagedMode) {
    const diff = runGit("diff --cached --name-only");
    return diff ? diff.split("\n").map((f) => f.trim()).filter(Boolean) : [];
  }

  const explicitFiles = args.filter((a) => !a.startsWith("--") && a !== currentPhase);
  if (explicitFiles.length > 0) {
    return explicitFiles;
  }

  // Check working tree (staged + unstaged + untracked)
  const statusOutput = runGit("status --porcelain");
  const files = new Set();
  if (statusOutput) {
    for (const rawLine of statusOutput.split("\n")) {
      const line = rawLine.replace(/\r$/, "");
      if (!line.trim()) continue;
      const match = line.match(/^\s*[A-Z?]{1,2}\s+(.*)$/);
      if (!match) continue;
      let actualFile = match[1].trim();
      if (actualFile.startsWith('"') && actualFile.endsWith('"')) {
        actualFile = actualFile.slice(1, -1);
      }
      if (actualFile.includes("->")) {
        actualFile = actualFile.split("->")[1].trim();
      }
      files.add(actualFile);
    }
  }

  return Array.from(files);
}

const matchers = currentPhaseConfig.allowlist.map((pattern) => picomatch(pattern, { dot: true }));

function isAllowedInCurrentPhase(filePath) {
  const normalized = filePath.replace(/\\/g, "/");
  return matchers.some((matcher) => matcher(normalized));
}

function findAlternativePhase(filePath) {
  const normalized = filePath.replace(/\\/g, "/");
  for (const [phaseKey, phaseObj] of Object.entries(config.phases || {})) {
    if (phaseKey === currentPhase) continue;
    const phaseMatchers = (phaseObj.allowlist || []).map((pattern) => picomatch(pattern, { dot: true }));
    if (phaseMatchers.some((m) => m(normalized))) {
      return phaseKey;
    }
  }
  return null;
}

const targetFiles = getChangedFiles();

console.log("======================================================");
console.log(`   ZAVORTH PHASE SCOPE RATCHET: ${currentPhase}`);
console.log(`   Branch: ${getCurrentBranch()}`);
console.log(`   Allowlist rules: ${currentPhaseConfig.allowlist.length}`);
console.log(`   Inspecting ${targetFiles.length} file(s)...`);
console.log("======================================================");

if (targetFiles.length === 0) {
  console.log(`[phase-scope] PASS: Working tree / staged files are clean. Zero phase violations.`);
  process.exit(0);
}

const violations = [];

for (const file of targetFiles) {
  if (!isAllowedInCurrentPhase(file)) {
    const candidatePhase = findAlternativePhase(file);
    violations.push({
      file,
      candidatePhase: candidatePhase ? candidatePhase.toLowerCase() : "unknown",
    });
  }
}

if (violations.length === 0) {
  console.log(`[phase-scope] PASS: All ${targetFiles.length} file(s) strictly conform to phase ${currentPhase} allowlist.`);
  process.exit(0);
}

console.error(`\n[phase-scope] FAILED: ${violations.length} out-of-phase file(s) detected for phase ${currentPhase}:\n`);
for (const v of violations) {
  console.error(`  - ${v.file} (belongs to: ${v.candidatePhase.toUpperCase()})`);
}

if (isFixMode) {
  console.log(`\n[phase-scope] --fix mode: Stashing violating files into scoped wip branches...`);
  const groupedByPhase = new Map();
  for (const v of violations) {
    const list = groupedByPhase.get(v.candidatePhase) || [];
    list.push(v.file);
    groupedByPhase.set(v.candidatePhase, list);
  }

  for (const [phase, files] of groupedByPhase.entries()) {
    const branchName = `wip/${phase}`;
    console.log(`  -> Moving ${files.length} file(s) to ${branchName}`);
    try {
      execSync(`git stash push -m "wip-phase-scope-fix-${phase}" ${files.join(" ")}`, { cwd: repoRoot, stdio: "inherit" });
    } catch (e) {
      console.error(`  Failed to stash files for ${phase}: ${e.message}`);
    }
  }
}

console.error(`\nRatchet violation: Commit aborted or check failed.`);
console.error(`To proceed in ${currentPhase}, only modify paths declared in config/phase-scope.json for ${currentPhase}.`);
process.exit(1);
