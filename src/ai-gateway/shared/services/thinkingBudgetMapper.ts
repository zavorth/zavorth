import type { ThinkingBudgetConfig } from "@zavorth/ai-gateway/open-sse/services/thinkingBudget.ts";

export type ThinkingBudgetInput = {
  mode?: "passthrough" | "auto" | "custom" | "adaptive";
  customBudget?: number;
  effortLevel?: "none" | "low" | "medium" | "high";
  baseBudget?: number;
};

export function toThinkingBudgetConfig(body: ThinkingBudgetInput): ThinkingBudgetConfig {
  const mode = body.mode || "passthrough";
  if (mode === "custom") {
    return { mode: "budget", budgetTokens: body.customBudget ?? body.baseBudget };
  }
  if (mode === "auto" || mode === "adaptive") {
    const effortByLevel: Record<Exclude<ThinkingBudgetInput["effortLevel"], undefined>, "low" | "medium" | "high"> = {
      none: "low",
      low: "low",
      medium: "medium",
      high: "high",
    };
    return { mode: "effort", effort: body.effortLevel ? effortByLevel[body.effortLevel] : "medium" };
  }
  return { mode: "none" };
}
