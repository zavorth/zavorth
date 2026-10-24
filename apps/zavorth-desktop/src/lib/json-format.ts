/**
 * Zavorth Safe JSON Formatter.
 * Formats JSON with 2-space indentation or returns descriptive error information.
 */

export type FormatJsonResult =
  | { ok: true; text: string }
  | { ok: false; error: string }

export function tryFormatJson(rawContent: string): FormatJsonResult {
  const trimmed = rawContent.trim()
  if (!trimmed) {
    return { ok: true, text: rawContent }
  }

  try {
    const parsedData: unknown = JSON.parse(trimmed)
    return { ok: true, text: JSON.stringify(parsedData, null, 2) }
  } catch (err: unknown) {
    const errorMessage = err instanceof Error ? err.message : String(err)
    return { ok: false, error: errorMessage }
  }
}
