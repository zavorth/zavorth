import { asOptionalRecord } from "@zavorth/normalization-core/record-coerce";
import { normalizeNullableString } from "@zavorth/normalization-core/string-coerce";

export function readMessageIdempotencyKey(message: unknown): string | null {
  return normalizeNullableString(asOptionalRecord(message)?.idempotencyKey);
}
