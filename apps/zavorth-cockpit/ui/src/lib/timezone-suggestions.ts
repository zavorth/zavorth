import {
  normalizeSortedUniqueTrimmedStringList,
  normalizeUniqueTrimmedStringList,
} from "@zavorth/normalization-core/string-normalization";

export function resolveTimezoneSuggestions(
  configuredTimezones: string[],
  browserTimezone = Intl.DateTimeFormat().resolvedOptions().timeZone,
  supportedTimezones = Intl.supportedValuesOf("timeZone"),
): string[] {
  return normalizeUniqueTrimmedStringList([
    browserTimezone,
    "UTC",
    ...configuredTimezones,
    ...normalizeSortedUniqueTrimmedStringList(supportedTimezones),
  ]);
}
