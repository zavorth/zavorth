export interface SkillSlashSource {
  readonly id: string;
  readonly name: string;
  readonly description?: string;
  readonly enabled?: boolean;
}

export interface ComposerSlashCandidate {
  readonly id: string;
  readonly argsHint?: string;
  readonly description: string;
  readonly skillName?: string;
}

export function normalizeSkillSlashSlug(raw: string): string {
  return raw
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '');
}

export function buildSkillSlashCandidates(
  skills: readonly SkillSlashSource[],
  reservedCommandIds: ReadonlySet<string>,
): readonly ComposerSlashCandidate[] {
  const seen = new Set<string>(reservedCommandIds);
  const result: ComposerSlashCandidate[] = [];

  for (const skill of skills) {
    if (skill.enabled === false) {
      continue;
    }
    const slug = normalizeSkillSlashSlug(skill.id || skill.name);
    if (!slug) {
      continue;
    }
    const commandId = `/${slug}`;
    if (seen.has(commandId)) {
      continue;
    }
    seen.add(commandId);
    result.push({
      id: commandId,
      argsHint: '[prompt]',
      description: skill.description?.trim() || `Run skill ${skill.name}`,
      skillName: skill.name,
    });
  }

  return result;
}

export function formatSkillSlashInvocation(skillName: string, rawArgs: string): string {
  const args = rawArgs.trim();
  return args ? `Use skill "${skillName}": ${args}` : `Use skill "${skillName}": `;
}
