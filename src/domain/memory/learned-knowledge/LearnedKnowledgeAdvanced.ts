/**
 * Advanced Knowledge surface — file index (Mnemos vault) + dream cycle status.
 * Status and deterministic CLI paths only; never silent-promotes.
 */

import fs from 'node:fs';
import path from 'node:path';
import { knowledgeWikiPresent } from './KnowledgeFactsRecall.js';
import {
  readDreamLastPreview,
} from './LearnedKnowledgeDreamReceipt.js';
import {
  readDreamingPhaseReceipts,
  type DreamingPhaseName,
} from '../../../src/domain/memory/infrastructure/dreaming/DreamingPhaseReceipts.js';
import {
  resolveDreamingPhases,
  type ResolvedDreamingPhases,
} from '../../domain/memory/application/services/MemoryDreamingPhasesService.js';
import {
  isPathInside,
  safeRealpath,
  toPublicPath,
} from './LearnedKnowledgePathSafety.js';
import { logger } from '../../logger.js';
import { asErrorLike } from '../../utils/errorLike.js';
import { loadZavorthYaml } from '../../config/zavorthYaml.js';

const MNEMOS_VAULT_ENV_KEYS = ['MNEMOS_VAULT_DIR', 'ZAVORTH_MNEMOS_VAULT', 'ZAVORTH_MNEMOS_VAULT_DIR'] as const;

let mnemosVaultDeprecationWarned = false;

export type MnemosVaultDirSource = 'yaml' | 'env-deprecated' | 'none';

export function selectMnemosVaultDir(
  yamlDir?: string | null,
  env: NodeJS.ProcessEnv = process.env,
): { dir: string | null; source: MnemosVaultDirSource } {
  const yamlTrimmed = typeof yamlDir === 'string' ? yamlDir.trim() : '';
  if (yamlTrimmed) {
    return { dir: yamlTrimmed, source: 'yaml' };
  }
  for (const key of MNEMOS_VAULT_ENV_KEYS) {
    const value = typeof env[key] === 'string' ? (env[key] as string).trim() : '';
    if (value) {
      return { dir: value, source: 'env-deprecated' };
    }
  }
  return { dir: null, source: 'none' };
}

export type LearnedKnowledgeFileIndexStatus = {
  available: boolean;
  /** Public-safe path (project-relative or (external)/name) — never a full host path. */
  vaultPath: string | null;
  fileCount: number | null;
  directoryCount: number | null;
  lastModifiedAt: string | null;
  truncatedScan: boolean;
  dockerConsentPath: string;
  summary: string;
  cli: string;
  setupHint: string;
};

export type LearnedKnowledgeDreamCycleStatus = {
  available: boolean;
  previewOnly: true;
  summary: string;
  cli: string;
  slash: string;
  schedulerCli: string;
  lastRunAt: string | null;
  lastRunMode: 'preview' | 'unknown' | null;
  lastCandidateCount: number | null;
  lastQuarantineCount: number | null;
  lastStatus: string | null;
  nextEligibleHint: string;
};

export type LearnedKnowledgeDreamingPhaseStatus = {
  phase: DreamingPhaseName;
  enabled: boolean;
  minimumIntervalHours: number;
  lastRunAt: string | null;
  status: string | null;
  candidateCount: number | null;
  quarantineCount: number | null;
  nextEligibleHint: string;
};

export type LearnedKnowledgeDreamingPhasesStatus = {
  light: LearnedKnowledgeDreamingPhaseStatus;
  deep: LearnedKnowledgeDreamingPhaseStatus;
  rem: LearnedKnowledgeDreamingPhaseStatus;
};

export type LearnedKnowledgeAdvancedStatus = {
  fileIndex: LearnedKnowledgeFileIndexStatus;
  dreamCycle: LearnedKnowledgeDreamCycleStatus;
  dreamingPhases: LearnedKnowledgeDreamingPhasesStatus;
  preferenceSpineNote: string;
};

const MAX_VAULT_ENTRIES = 400;
const MAX_VAULT_DEPTH = 5;

function resolveDreamingPhasesForStatus(projectRoot: string): ResolvedDreamingPhases {
  try {
    return resolveDreamingPhases(loadZavorthYaml(projectRoot).memory?.dreaming);
  } catch (err: unknown) {
    logger.debug(`Failed to resolve memory.dreaming config: ${asErrorLike(err).message}`);
    return resolveDreamingPhases(undefined);
  }
}

function buildDreamingPhaseStatus(
  phase: DreamingPhaseName,
  resolved: ResolvedDreamingPhases[DreamingPhaseName],
  receipt: {
    lastRunAt: string;
    status: string;
    candidateCount: number;
    quarantineCount: number;
    actionCount: number;
    mode: 'preview';
  } | null,
): LearnedKnowledgeDreamingPhaseStatus {
  let nextEligibleHint: string;
  if (!resolved.enabled) {
    nextEligibleHint = `Phase disabled in zavorth.yml (memory.dreaming.${phase}.enabled: false).`;
  } else if (!receipt) {
    nextEligibleHint = `No ${phase} run recorded yet — eligible immediately when idle (preview still allowed anytime).`;
  } else {
    const lastMs = Date.parse(receipt.lastRunAt);
    if (!Number.isFinite(lastMs)) {
      nextEligibleHint = 'Last run timestamp unreadable — treat the phase as eligible.';
    } else {
      const nextMs = lastMs + resolved.minimumIntervalHours * 60 * 60 * 1000;
      const nextIso = new Date(nextMs).toISOString();
      nextEligibleHint = Date.now() >= nextMs
        ? `Cadence hint (${resolved.minimumIntervalHours}h): eligible again since ${nextIso.slice(0, 16)}Z`
        : `Cadence hint (${resolved.minimumIntervalHours}h): next eligible around ${nextIso.slice(0, 16)}Z (preview still allowed anytime)`;
    }
  }
  return {
    phase,
    enabled: resolved.enabled,
    minimumIntervalHours: resolved.minimumIntervalHours,
    lastRunAt: receipt?.lastRunAt || null,
    status: receipt?.status || null,
    candidateCount: receipt ? receipt.candidateCount : null,
    quarantineCount: receipt ? receipt.quarantineCount : null,
    nextEligibleHint,
  };
}

function resolveVaultAbsPath(projectRoot: string): string | null {
  let yamlDir: string | null = null;
  try {
    yamlDir = loadZavorthYaml(projectRoot).memory?.vaultDir ?? null;
  } catch (err: unknown) {
    logger.warn('[LearnedKnowledge] Failed to read memory.vaultDir from zavorth.yml:', err);
  }
  const selected = selectMnemosVaultDir(yamlDir);
  if (selected.source === 'env-deprecated' && !mnemosVaultDeprecationWarned) {
    mnemosVaultDeprecationWarned = true;
    logger.warn('[LearnedKnowledge] MNEMOS_VAULT_DIR / ZAVORTH_MNEMOS_VAULT_DIR are deprecated; set memory.vaultDir in zavorth.yml instead.');
  }
  const envVault = selected.dir || '';
  const candidates = [
    envVault || null,
    path.join(projectRoot, 'data', 'mnemos_vault'),
  ].filter(Boolean) as string[];

  for (const candidate of candidates) {
    try {
      const resolved = path.resolve(candidate);
      if (fs.existsSync(resolved) && fs.statSync(resolved).isDirectory()) {
        return resolved;
      }
    } catch (err) {
      logger.debug(`Vault candidate stat check failed for ${candidate}: ${asErrorLike(err).message}`);
    }
  }
  return null;
}

/**
 * Shallow vault inventory — capped walk contained under vault root (symlink-safe).
 */
export function scanVaultInventory(vaultPath: string): {
  fileCount: number;
  directoryCount: number;
  lastModifiedAt: string | null;
  truncatedScan: boolean;
} {
  let fileCount = 0;
  let directoryCount = 0;
  let newestMs = 0;
  let visited = 0;
  let truncatedScan = false;

  const vaultRoot = safeRealpath(vaultPath);
  if (!vaultRoot) {
    return { fileCount: 0, directoryCount: 0, lastModifiedAt: null, truncatedScan: false };
  }

  const walk = (dir: string, depth: number) => {
    if (truncatedScan || visited >= MAX_VAULT_ENTRIES) {
      truncatedScan = true;
      return;
    }
    let entries: fs.Dirent[];
    try {
      entries = fs.readdirSync(dir, { withFileTypes: true });
    } catch (err) {
      logger.debug(`Vault directory read failed for ${dir}: ${asErrorLike(err).message}`);
      return;
    }
    for (const entry of entries) {
      if (visited >= MAX_VAULT_ENTRIES) {
        truncatedScan = true;
        return;
      }
      if (
        entry.name === '.'
        || entry.name === '..'
        || entry.name === 'node_modules'
        || entry.name === '.git'
      ) {
        continue;
      }
      const full = path.join(dir, entry.name);
      const contained = safeRealpath(full);
      if (!contained || (!isPathInside(contained, vaultRoot) && contained !== vaultRoot)) {
        continue;
      }
      visited += 1;
      try {
        const st = fs.statSync(contained);
        if (st.mtimeMs > newestMs) newestMs = st.mtimeMs;
        if (entry.isDirectory() || st.isDirectory()) {
          directoryCount += 1;
          if (depth < MAX_VAULT_DEPTH) walk(contained, depth + 1);
        } else if (entry.isFile() || st.isFile()) {
          fileCount += 1;
        }
      } catch (err) {
        logger.debug(`Vault entry stat check failed for ${contained}: ${asErrorLike(err).message}`);
      }
    }
  };

  walk(vaultRoot, 0);
  return {
    fileCount,
    directoryCount,
    lastModifiedAt: newestMs > 0 ? new Date(newestMs).toISOString() : null,
    truncatedScan,
  };
}

export function buildLearnedKnowledgeAdvanced(options: {
  projectRoot?: string | null;
} = {}): LearnedKnowledgeAdvancedStatus {
  const projectRoot = path.resolve(String(options.projectRoot || process.cwd()));
  const vaultAbs = resolveVaultAbsPath(projectRoot);
  const vaultAvailable = Boolean(vaultAbs);
  const vaultPublic = toPublicPath(vaultAbs, projectRoot);
  const wiki = knowledgeWikiPresent(projectRoot);

  let fileCount: number | null = null;
  let directoryCount: number | null = null;
  let lastModifiedAt: string | null = null;
  let truncatedScan = false;

  if (vaultAbs) {
    try {
      const inv = scanVaultInventory(vaultAbs);
      fileCount = inv.fileCount;
      directoryCount = inv.directoryCount;
      lastModifiedAt = inv.lastModifiedAt;
      truncatedScan = inv.truncatedScan;
    } catch (err) {
      logger.debug(`Vault inventory scan failed for ${vaultAbs}: ${asErrorLike(err).message}`);
    }
  }

  const metricsBits: string[] = [];
  if (vaultAvailable && fileCount != null) {
    metricsBits.push(`${fileCount} file(s)`);
    if (directoryCount != null) metricsBits.push(`${directoryCount} dir(s)`);
    if (lastModifiedAt) metricsBits.push(`last change ${lastModifiedAt.slice(0, 10)}`);
    if (truncatedScan) metricsBits.push('scan capped');
  }

  const fileIndex: LearnedKnowledgeFileIndexStatus = {
    available: vaultAvailable,
    vaultPath: vaultPublic,
    fileCount,
    directoryCount,
    lastModifiedAt,
    truncatedScan,
    dockerConsentPath: 'plan_mnemos_scope → enable_mnemos · default data/mnemos_vault',
    summary: vaultAvailable
      ? `File vault present at ${vaultPublic}${metricsBits.length ? ` · ${metricsBits.join(' · ')}` : ''}. Consent-scoped scan only.`
      : 'File vault not found. Use plan_mnemos_scope → enable_mnemos to choose vault + scan scope (default data/mnemos_vault).',
    cli: 'zavorth knowledge advanced',
    setupHint: vaultAvailable ? 'Vault ready. Indexing still requires explicit enable_mnemos consent for scan dirs.'
      : 'PlanMnemosScope → enable_mnemos (vault_dir + scan_dirs); Docker path when Mnemos engine is needed.',
  };

  const last = readDreamLastPreview(projectRoot);
  let nextEligibleHint = 'Preview anytime: zavorth knowledge consolidate (no auto schedule in hub).';
  if (last?.generatedAt) {
    const lastMs = Date.parse(last.generatedAt);
    if (Number.isFinite(lastMs)) {
      const nextMs = lastMs + 24 * 60 * 60 * 1000;
      const nextIso = new Date(nextMs).toISOString();
      const ready = Date.now() >= nextMs;
      nextEligibleHint = ready ? `Cadence hint (24h): eligible again since ${nextIso.slice(0, 16)}Z · run consolidate when ready`
        : `Cadence hint (24h): next eligible around ${nextIso.slice(0, 16)}Z (preview still allowed anytime)`;
    }
  }

  const dreamParts = [
    'PREVIEW only (no durable write)',
    wiki ? 'wiki present' : 'wiki missing — ingest first',
  ];
  if (last) {
    dreamParts.push(
      `last preview ${last.generatedAt.slice(0, 16)}Z`,
      `candidates=${last.candidateCount}`,
      `quarantine=${last.quarantineCount}`,
      `status=${last.dreamStatus}`,
    );
  } else {
    dreamParts.push('no preview run recorded yet');
  }

  const dreamCycle: LearnedKnowledgeDreamCycleStatus = {
    available: true,
    previewOnly: true,
    summary: `Dream cycle · ${dreamParts.join(' · ')}. Promotion still requires explicit approval.`,
    cli: 'zavorth knowledge consolidate',
    slash: '/knowledge consolidate',
    schedulerCli: 'npm run mnemos:dream-cycle --silent',
    lastRunAt: last?.generatedAt || null,
    lastRunMode: last ? 'preview' : null,
    lastCandidateCount: last ? last.candidateCount : null,
    lastQuarantineCount: last ? last.quarantineCount : null,
    lastStatus: last?.dreamStatus || null,
    nextEligibleHint,
  };

  const dreamingReceipts = readDreamingPhaseReceipts(projectRoot);
  const resolvedPhases = resolveDreamingPhasesForStatus(projectRoot);
  const dreamingPhases: LearnedKnowledgeDreamingPhasesStatus = {
    light: buildDreamingPhaseStatus('light', resolvedPhases.light, dreamingReceipts.phases.light),
    deep: buildDreamingPhaseStatus('deep', resolvedPhases.deep, dreamingReceipts.phases.deep),
    rem: buildDreamingPhaseStatus('rem', resolvedPhases.rem, dreamingReceipts.phases.rem),
  };

  return {
    fileIndex,
    dreamCycle,
    dreamingPhases,
    preferenceSpineNote:
      'Preference / spine learning stays separate from Workflows (experience-skill drafts). Advanced file index does not auto-promote skills.',
  };
}

// Re-export receipt helpers for callers that imported them from Advanced.
export {
  dreamLastPreviewPath,
  readDreamLastPreview,
  writeDreamLastPreview,
  type DreamLastPreviewReceipt,
} from './LearnedKnowledgeDreamReceipt.js';

export {
  dreamingPhaseReceiptsPath,
  readDreamingPhaseReceipts,
  writeDreamingPhaseReceipt,
  type DreamingPhaseReceiptEntry,
  type DreamingPhaseReceipts,
  type DreamingPhaseName,
} from '../../../src/domain/memory/infrastructure/dreaming/DreamingPhaseReceipts.js';
