import { listModelRefsFromConfigValue } from "@zavorth/model-catalog-core/configured-model-refs";
import {
  asNullableObjectRecord,
  asNullableRecord,
} from "@zavorth/normalization-core/record-coerce";
import { normalizeSortedUniqueTrimmedStringList } from "@zavorth/normalization-core/string-normalization";

export function resolveConfiguredCronModelSuggestions(
  configForm: Record<string, unknown> | null | undefined,
): string[] {
  const agents = asNullableObjectRecord(configForm?.agents);
  if (!agents) {
    return [];
  }
  const defaults = asNullableObjectRecord(agents.defaults);
  return normalizeSortedUniqueTrimmedStringList([
    ...listModelRefsFromConfigValue(defaults?.model),
    ...Object.keys(asNullableObjectRecord(defaults?.models) ?? {}),
    ...Object.values(asNullableRecord(agents.entries) ?? {}).flatMap((entry) =>
      listModelRefsFromConfigValue(asNullableObjectRecord(entry)?.model),
    ),
  ]);
}
