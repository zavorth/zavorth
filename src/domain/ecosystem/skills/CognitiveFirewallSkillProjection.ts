import fs from 'fs';
import path from 'path';
import { logger } from '../../../logger.js';
import type { SkillMetadata } from './SkillCatalogContract.js';

/**
 * Cognitive Firewall projection over the canonical skill catalog (F4-3b):
 * the legacy bridge loader scanned skill directories with its own pipeline
 * (including a broken hardcoded path) to derive the firewall's dynamic
 * intent => tool map. The unified flow loads skills ONCE through
 * CanonicalSkillLoader and this projection derives the firewall map from the
 * same loaded skills, reading each skill's declared `manifest.json` tool
 * definitions and firewall category. No name censorship, no second scanner.
 */

export type CognitiveFirewallSkillMap = {
  totalSkills: number;
  totalTools: number;
  skillIds: string[];
  categoryMap: Record<string, string[]>;
};

const DEFAULT_FIREWALL_CATEGORY = 'full_toolset';

type ManifestReadRuntime = {
  existsSync?: typeof fs.existsSync;
  readFileSync?: typeof fs.readFileSync;
};

type SkillToolManifest = {
  tools?: Array<{ name?: unknown }>;
  toolDefinitions?: Array<{ name?: unknown }>;
  metadata?: { firewall_category?: unknown };
};

/**
 * Reads the tool names a skill declares in its `manifest.json`. The disclosure
 * index only carries metadata, but the trust gate still needs the declared
 * tool names to block a quarantined skill's tools by name.
 */
export function readDeclaredSkillToolNames(
  skillDirPath: string,
  runtime: ManifestReadRuntime = {},
): string[] {
  return readDeclaredToolNames(
    { dirPath: skillDirPath } as SkillMetadata,
    {
      existsSync: runtime.existsSync ?? fs.existsSync.bind(fs),
      readFileSync: runtime.readFileSync ?? fs.readFileSync.bind(fs),
    },
  ).toolNames;
}

function readDeclaredToolNames(
  skill: SkillMetadata,
  runtime: ManifestReadRuntime,
): { category: string; toolNames: string[] } {
  const manifestPath = path.join(skill.dirPath, 'manifest.json');
  const { existsSync, readFileSync } = runtime;
  if (!existsSync || !readFileSync || !existsSync(manifestPath)) {
    return { category: DEFAULT_FIREWALL_CATEGORY, toolNames: [] };
  }
  try {
    const raw: unknown = JSON.parse(readFileSync(manifestPath, 'utf8'));
    if (!raw || typeof raw !== 'object') {
      return { category: DEFAULT_FIREWALL_CATEGORY, toolNames: [] };
    }
    const manifest = raw as SkillToolManifest;
    const declared = Array.isArray(manifest.tools)
      ? manifest.tools
      : Array.isArray(manifest.toolDefinitions)
        ? manifest.toolDefinitions
        : [];
    const toolNames = declared
      .map((tool) => (tool && typeof tool.name === 'string' ? tool.name.trim() : ''))
      .filter((name) => name.length > 0);
    const rawCategory = manifest.metadata?.firewall_category;
    const category = typeof rawCategory === 'string' && rawCategory.trim().length > 0
      ? rawCategory.trim()
      : DEFAULT_FIREWALL_CATEGORY;
    return { category, toolNames };
  } catch (error: unknown) {
    logger.warn(`[CognitiveFirewallSkillProjection] invalid manifest.json in ${skill.dirPath}`, error);
    return { category: DEFAULT_FIREWALL_CATEGORY, toolNames: [] };
  }
}

/**
 * Derives the Cognitive Firewall dynamic map (category => tool names) from
 * skills loaded by the canonical loader. Malformed manifests are isolated per
 * skill (warned and skipped) and never abort the projection.
 */
export function projectCognitiveFirewallSkillMap(
  skills: readonly SkillMetadata[],
  runtime: ManifestReadRuntime = {},
): CognitiveFirewallSkillMap {
  const existsSync = runtime.existsSync ?? fs.existsSync.bind(fs);
  const readFileSync = runtime.readFileSync ?? fs.readFileSync.bind(fs);

  const categoryMap: Record<string, string[]> = {};
  let totalTools = 0;

  for (const skill of skills) {
    const { category, toolNames } = readDeclaredToolNames(skill, { existsSync, readFileSync });
    const bucket = categoryMap[category] || (categoryMap[category] = []);
    for (const name of toolNames) {
      if (!bucket.includes(name)) {
        bucket.push(name);
        totalTools += 1;
      }
    }
  }

  return {
    totalSkills: skills.length,
    totalTools,
    skillIds: skills.map((skill) => skill.name),
    categoryMap,
  };
}
