import type { AgentPromptSurfaceKind } from "./types.js";

/** Normalizes legacy prompt surface names to current Zavorth surface names. */
export function normalizeAgentPromptSurfaceKind(
  surface: AgentPromptSurfaceKind,
): AgentPromptSurfaceKind {
  return surface === "pi_main" ? "zavorth_main" : surface;
}

/** True when a prompt surface targets the main Zavorth prompt. */
export function isZavorthMainPromptSurface(surface: AgentPromptSurfaceKind): boolean {
  return normalizeAgentPromptSurfaceKind(surface) === "zavorth_main";
}
