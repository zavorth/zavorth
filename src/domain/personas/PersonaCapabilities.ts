export interface CapabilitySurface {
  readonly tools: readonly string[];
}

export function effectiveTools(
  allowedTools: readonly string[] | null,
  surface: CapabilitySurface,
): readonly string[] {
  if (allowedTools === null) return [...surface.tools];
  const allowed = new Set(allowedTools);
  return surface.tools.filter((tool) => allowed.has(tool));
}

export function canUseTool(
  allowedTools: readonly string[] | null,
  surface: CapabilitySurface,
  tool: string,
): boolean {
  return effectiveTools(allowedTools, surface).includes(tool);
}
