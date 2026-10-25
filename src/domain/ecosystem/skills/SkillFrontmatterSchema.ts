import { z } from 'zod';
import { normalizeSkillName } from './SkillNameNormalizer.js';

/**
 * Structural contract for SKILL.md YAML frontmatter.
 *
 * The declared name is human text and is normalized, not rejected: the schema
 * derives the canonical slug through {@link normalizeSkillName} and keeps the
 * declared text as the display name. A skill is skipped only when a value is
 * structurally unusable (empty after normalization, out of bounds, duplicate
 * aliases). Optional metadata fields the loader does not consume (license,
 * version, risk, requiredApproval, ...) pass through untouched.
 */

export const SKILL_NAME_MIN_LENGTH = 3;
export const SKILL_NAME_MAX_LENGTH = 64;
export const SKILL_DESCRIPTION_MIN_LENGTH = 10;
export const SKILL_DESCRIPTION_MAX_LENGTH = 500;
export const SKILL_ALIASES_MAX = 5;

const declaredNameSchema = z
  .string()
  .trim()
  .min(SKILL_NAME_MIN_LENGTH, `must be at least ${SKILL_NAME_MIN_LENGTH} characters`)
  .max(SKILL_NAME_MAX_LENGTH, `must be at most ${SKILL_NAME_MAX_LENGTH} characters`);

const declaredAliasesSchema = z
  .array(z.string().trim().min(1, 'must not be empty'))
  .max(SKILL_ALIASES_MAX, `must contain at most ${SKILL_ALIASES_MAX} entries`);

type DeclaredFrontmatter = {
  name: string;
  description: string;
  displayName?: string;
  aliases?: string[];
  [key: string]: unknown;
};

function normalizeDeclaredFrontmatter(declared: DeclaredFrontmatter) {
  const declaredName = declared.name.trim();
  return {
    ...declared,
    name: normalizeSkillName(declaredName),
    displayName: declared.displayName?.trim() || declaredName,
    aliases: (declared.aliases ?? [])
      .map((alias) => normalizeSkillName(alias))
      .filter((alias) => alias.length > 0),
  };
}

export const skillFrontmatterSchema = z
  .object({
    name: declaredNameSchema,
    description: z
      .string()
      .trim()
      .min(SKILL_DESCRIPTION_MIN_LENGTH, `must be at least ${SKILL_DESCRIPTION_MIN_LENGTH} characters`)
      .max(SKILL_DESCRIPTION_MAX_LENGTH, `must be at most ${SKILL_DESCRIPTION_MAX_LENGTH} characters`),
    displayName: declaredNameSchema.optional(),
    aliases: declaredAliasesSchema.optional(),
  })
  .passthrough()
  .transform(normalizeDeclaredFrontmatter)
  .refine((frontmatter) => frontmatter.name.length > 0, {
    message: 'must keep at least one letter or digit after normalization',
    path: ['name'],
  })
  .refine((frontmatter) => new Set(frontmatter.aliases).size === frontmatter.aliases.length, {
    message: 'must not contain duplicate normalized aliases',
    path: ['aliases'],
  });

export type SkillFrontmatter = z.infer<typeof skillFrontmatterSchema>;

type FrontmatterIssue = {
  readonly path: ReadonlyArray<PropertyKey>;
  readonly message: string;
};

/**
 * Formats Zod validation issues into a single explicit structural reason,
 * e.g. `name: must keep at least one letter or digit after normalization;
 * description: must be at least 10 characters`.
 */
export function formatSkillFrontmatterIssues(issues: ReadonlyArray<FrontmatterIssue>): string {
  return issues
    .map((issue) => `${issue.path.length > 0 ? issue.path.join('.') : 'frontmatter'}: ${issue.message}`)
    .join('; ');
}
