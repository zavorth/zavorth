export type ThinkingMode = "none" | "budget" | "effort";

export interface ThinkingBudgetConfig {
  mode: ThinkingMode;
  budgetTokens?: number;
  effort?: "low" | "medium" | "high";
}

let thinkingBudgetConfig: ThinkingBudgetConfig = { mode: "none" };

export function getThinkingBudgetConfig(): ThinkingBudgetConfig {
  return thinkingBudgetConfig;
}

export function setThinkingBudgetConfig(config: ThinkingBudgetConfig): void {
  thinkingBudgetConfig = config;
}

export function translateThinkingBudget(config: ThinkingBudgetConfig): { budgetTokens: number; effort: "low" | "medium" | "high" } {
  if (config.mode === "effort") {
    const effort = config.effort ?? "medium";
    const budgetTokens = effort === "high" ? 16384 : effort === "low" ? 2048 : 4096;
    return { budgetTokens, effort };
  }
  const budgetTokens = config.budgetTokens ?? 4096;
  const effort: "low" | "medium" | "high" = budgetTokens > 8192 ? "high" : budgetTokens <= 2048 ? "low" : "medium";
  return { budgetTokens, effort };
}

export function applyThinkingBudget(
  body: Record<string, unknown>
): Record<string, unknown> {
  if (thinkingBudgetConfig.mode === "none") return body;
  const result: Record<string, unknown> = { ...body };
  const translated = translateThinkingBudget(thinkingBudgetConfig);
  if (thinkingBudgetConfig.mode === "effort") {
    result.reasoning_effort = translated.effort;
    result.thinking = { budget_tokens: translated.budgetTokens };
  } else if (thinkingBudgetConfig.mode === "budget") {
    result.thinking = { budget_tokens: translated.budgetTokens };
    result.reasoning_effort = translated.effort;
  }
  return result;
}
