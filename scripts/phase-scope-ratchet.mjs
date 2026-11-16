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
const currentPhase = config.currentPhase;
const currentPhaseConfig = config.phases?.[currentPhase];

if (!currentPhaseConfig || !Array.isArray(currentPhaseConfig.allowlist)) {
  console.error(`[phase-scope] Error: Phase ${currentPhase} has no defined allowlist in configuration.`);
  process.exit(1);
}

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

  const explicitFiles = args.filter((a) => !a.startsWith("--"));
  if (explicitFiles.length > 0) {
    return explicitFiles;
  }

  // Check working tree (staged + unstaged + untracked)
  const statusOutput = runGit("status --porcelain");
  const files = new Set();
  if (statusOutput) {
    for (const line of statusOutput.split("\n")) {
      if (!line) continue;
      const match = line.match(/^..\s+(.*)$/);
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
console.log(`   Allowlist rules: ${currentPhaseConfig.allowlist.length}`);
console.log(`   Inspecting ${targetFiles.length} file(s)...`);
console.log("======================================================");

if (targetFiles.length === 0) {
  console.log(`[phase-scope] PASS: Zero files to inspect or working tree is clean.`);
  process.exit(0);
}

const violations = [];

for (const file of targetFiles) {
  if (!isAllowedInCurrentPhase(file)) {
    const candidatePhase = findAlternativePhase(file);
    violations.push({
      file,
      candidatePhase: candidatePhase ? candidatePhase.toUpperCase() : "UNKNOWN",
    });
  }
}

if (violations.length === 0) {
  console.log(`[phase-scope] PASS: All ${targetFiles.length} file(s) strictly conform to phase ${currentPhase} allowlist.`);
  process.exit(0);
}

console.error(`\n[phase-scope] FAILED: ${violations.length} out-of-phase file(s) detected for phase ${currentPhase}:\n`);
for (const v of violations) {
  console.error(`  - ${v.file} (belongs to: ${v.candidatePhase})`);
}

if (isFixMode) {
  console.log(`\n[phase-scope] --fix mode: Stashing violating files into scoped wip branches...`);
  const groupedByPhase = new Map();
  for (const v of violations) {
    const list = groupedByPhase.get(v.candidatePhase.toLowerCase()) || [];
    list.push(v.file);
    groupedByPhase.set(v.candidatePhase.toLowerCase(), list);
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

console.error(`\nRatchet violation: Commit aborted or verification failed.`);
console.error(`To proceed in ${currentPhase}, only touch paths declared in config/phase-scope.json for ${currentPhase}.`);
process.exit(1);
