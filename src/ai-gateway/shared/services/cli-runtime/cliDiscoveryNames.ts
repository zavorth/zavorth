/**
 * Name leaf: pure, dependency-free normalization shared by the deterministic
 * resolver, the LLM expander and the adjudicator. No imports by design —
 * every layer above may depend on this module without creating cycles.
 */

const SAFE_ID_PATTERN = /^[a-z0-9][a-z0-9-]{1,47}$/;

export function normalizeDynamicToolId(rawName: string): string {
  const input = String(rawName || "").trim().toLowerCase();
  if (!input) return "";
  // Path traversal and separators are never valid tool names: reject outright
  // instead of silently collapsing "../../etc/passwd" into a clean-looking id.
  if (/[/\\]/.test(input) || input.includes("..")) return "";
  const collapsed = input
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/-+/g, "-")
    .replace(/^-|-$/g, "");
  return SAFE_ID_PATTERN.test(collapsed) ? collapsed : "";
}

export function sanitizeLlmNameList(values: unknown, limit = 12): string[] {
  if (!Array.isArray(values)) return [];
  const cleaned: string[] = [];
  for (const value of values) {
    if (typeof value !== "string") continue;
    const id = normalizeDynamicToolId(value.slice(0, 64));
    if (id && !cleaned.includes(id)) cleaned.push(id);
    if (cleaned.length >= limit) break;
  }
  return cleaned;
}

export function extractJsonObject(text: string): Record<string, unknown> | null {
  const raw = String(text || "").trim();
  if (!raw) return null;
  const candidates: string[] = [raw];
  const fenced = /```(?:json)?\s*([\s\S]*?)```/i.exec(raw);
  if (fenced) candidates.unshift(fenced[1].trim());
  const braced = raw.slice(raw.indexOf("{"), raw.lastIndexOf("}") + 1);
  if (braced && braced !== raw) candidates.push(braced);
  for (const candidate of candidates) {
    try {
      const parsed: unknown = JSON.parse(candidate);
      if (parsed && typeof parsed === "object" && !Array.isArray(parsed)) {
        return parsed as Record<string, unknown>;
      }
    } catch {
      continue;
    }
  }
  return null;
}
