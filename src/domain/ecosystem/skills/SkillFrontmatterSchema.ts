import { z } from 'zod';

/**
 * Structural contract for SKILL.md YAML frontmatter.
 *
 * Filtering is structural only: no skill or project names are ever listed here.
 * A skill is skipped when its frontmatter violates this schema, with the
 * structural reason surfaced through a warning. Optional metadata fields that
 * the loader does not consume (license, version, risk, requiredApproval, ...)
 * are passed through untouched, matching the previous permissive behavior.
 */

const SLUG_PATTERN = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;
const SLUG_MESSAGE = 'must be a lowercase slug of letters and digits joined by single hyphens';

export const SKILL_NAME_MIN_LENGTH = 3;
export const SKILL_NAME_MAX_LENGTH = 64;
export const SKILL_DESCRIPTION_MIN_LENGTH = 10;
export const SKILL_DESCRIPTION_MAX_LENGTH = 500;
export const SKILL_ALIASES_MAX = 5;

const slugSchema = z
  .string()
  .trim()
  .min(1, 'must not be empty')
  .max(SKILL_NAME_MAX_LENGTH, `must be at most ${SKILL_NAME_MAX_LENGTH} characters`)
  .regex(SLUG_PATTERN, SLUG_MESSAGE);

export const skillFrontmatterSchema = z
  .object({
    name: slugSchema.min(
      SKILL_NAME_MIN_LENGTH,
      `must be at least ${SKILL_NAME_MIN_LENGTH} characters`,
    ),
    description: z
      .string()
      .trim()
      .min(
        SKILL_DESCRIPTION_MIN_LENGTH,
        `must be at least ${SKILL_DESCRIPTION_MIN_LENGTH} characters`,
      )
      .max(
        SKILL_DESCRIPTION_MAX_LENGTH,
        `must be at most ${SKILL_DESCRIPTION_MAX_LENGTH} characters`,
      ),
    aliases: z
      .array(slugSchema)
      .max(SKILL_ALIASES_MAX, `must contain at most ${SKILL_ALIASES_MAX} entries`)
      .refine((aliases) => new Set(aliases).size === aliases.length, {
        message: 'must not contain duplicates',
      })
      .optional(),
  })
  .passthrough();

export type SkillFrontmatter = z.infer<typeof skillFrontmatterSchema>;

type FrontmatterIssue = {
  readonly path: ReadonlyArray<PropertyKey>;
  readonly message: string;
};

/**
 * Formats Zod validation issues into a single explicit structural reason,
 * e.g. `name: must be a lowercase slug ...; description: must be at least 10 characters`.
 */
export function formatSkillFrontmatterIssues(issues: ReadonlyArray<FrontmatterIssue>): string {
  return issues
    .map((issue) => `${issue.path.length > 0 ? issue.path.join('.') : 'frontmatter'}: ${issue.message}`)
    .join('; ');
}
