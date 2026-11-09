export type FormatJsonResult = { ok: true; text: string } | { ok: false; error: string }

export function tryFormatJson(rawInput: string): FormatJsonResult {
  const content = rawInput.trim()

  if (!content) {
    return { ok: true, text: rawInput }
  }

  try {
    const parsed = JSON.parse(content) as unknown
    return {
      ok: true,
      text: JSON.stringify(parsed, null, 2)
    }
  } catch (error) {
    return {
      ok: false,
      error: error instanceof Error ? error.message : String(error)
    }
  }
}
