export interface ObservedRunPattern {
  readonly taskTitle: string;
  readonly promptTemplate: string;
  readonly occurrences: number;
  readonly averageIntervalHours: number;
  readonly toolsUsed: readonly string[];
}

export interface CronScheduleSuggestion {
  readonly id: string;
  readonly title: string;
  readonly cronExpression: string;
  readonly prompt: string;
  readonly confidence: number;
  readonly oneClickAcceptPayload: {
    readonly name: string;
    readonly schedule: string;
    readonly prompt: string;
    readonly enabled: boolean;
  };
}

export interface SkillBlueprintSuggestion {
  readonly id: string;
  readonly skillName: string;
  readonly summary: string;
  readonly requiredTools: readonly string[];
  readonly confidence: number;
}

function inferCronFromIntervalHours(hours: number): string {
  if (hours <= 2) return '0 * * * *';
  if (hours <= 12) return '0 */6 * * *';
  if (hours <= 36) return '0 9 * * *';
  return '0 9 * * 1';
}

function slugifySkillName(title: string): string {
  return title
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 40) || 'custom-workflow-skill';
}

/**
 * Generates proactive one-click Cron schedule suggestions and reusable Skill
 * blueprints from recurring observed agent runs.
 */
export class CronBlueprintSuggestionService {
  public generateSuggestions(patterns: readonly ObservedRunPattern[]): {
    readonly cronSuggestions: readonly CronScheduleSuggestion[];
    readonly skillBlueprints: readonly SkillBlueprintSuggestion[];
  } {
    const cronSuggestions: CronScheduleSuggestion[] = [];
    const skillBlueprints: SkillBlueprintSuggestion[] = [];

    for (const pattern of patterns) {
      if (pattern.occurrences < 2) continue;

      const cronExpression = inferCronFromIntervalHours(pattern.averageIntervalHours);
      const confidence = Math.min(0.98, Number((0.55 + pattern.occurrences * 0.1).toFixed(2)));

      cronSuggestions.push({
        id: `cron-sug-${slugifySkillName(pattern.taskTitle)}`,
        title: pattern.taskTitle,
        cronExpression,
        prompt: pattern.promptTemplate,
        confidence,
        oneClickAcceptPayload: {
          name: pattern.taskTitle,
          schedule: cronExpression,
          prompt: pattern.promptTemplate,
          enabled: true,
        },
      });

      if (pattern.toolsUsed.length >= 2) {
        skillBlueprints.push({
          id: `skill-bp-${slugifySkillName(pattern.taskTitle)}`,
          skillName: slugifySkillName(pattern.taskTitle),
          summary: `Reusable skill automating "${pattern.taskTitle}" across ${pattern.toolsUsed.join(', ')}.`,
          requiredTools: [...pattern.toolsUsed],
          confidence,
        });
      }
    }

    return { cronSuggestions, skillBlueprints };
  }
}
