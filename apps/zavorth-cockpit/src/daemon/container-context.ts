import { normalizeOptionalString } from "@zavorth/normalization-core/string-coerce";

export function resolveDaemonContainerContext(
  env: Record<string, string | undefined> = process.env,
): string | null {
  return (
    normalizeOptionalString(env.ZAVORTH_CONTAINER_HINT) ||
    normalizeOptionalString(env.ZAVORTH_CONTAINER) ||
    null
  );
}
