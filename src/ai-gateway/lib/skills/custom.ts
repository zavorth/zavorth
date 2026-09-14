import { skillRegistry } from "./registry";
import { SkillCreateInputSchema } from "./schemas";

export const CustomSkillSchema = SkillCreateInputSchema;

export async function registerCustomSkill(data: {
  name: string;
  version?: string;
  description?: string;
  schema: { input: Record<string, unknown>; output: Record<string, unknown> };
  handler: string;
  apiKeyId: string;
  enabled?: boolean;
}): Promise<unknown> {
  const parsed = SkillCreateInputSchema.parse(data);
  return skillRegistry.register({
    ...parsed,
    apiKeyId: data.apiKeyId,
  });
}

function asRecord(value: unknown): Record<string, unknown> {
  return value && typeof value === "object" && !Array.isArray(value)
    ? (value as Record<string, unknown>)
    : {};
}

export function validateCustomSkill(data: unknown): { valid: boolean; errors?: string[] } {
  const result = CustomSkillSchema.safeParse(data);
  if (result.success) {
    return { valid: true };
  }
  const error = asRecord(result.error);
  const issues = Array.isArray(error.issues) ? error.issues : [];
  return {
    valid: false,
    errors: issues.map((rawIssue) => {
      const issue = asRecord(rawIssue);
      const path = Array.isArray(issue.path) ? issue.path.map(String).join(".") : "";
      const message = typeof issue.message === "string" ? issue.message : "Unknown validation error";
      return `${path}: ${message}`;
    }),
  };
}

export function listCustomSkills(apiKeyId: string): unknown[] {
  return skillRegistry.list(apiKeyId);
}

export async function deleteCustomSkill(skillId: string, apiKeyId: string): Promise<boolean> {
  const skill = skillRegistry.getSkill(skillId, apiKeyId);
  if (!skill) return false;
  return skillRegistry.unregister(skill.name, skill.version, apiKeyId);
}
